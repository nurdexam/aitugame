import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import next from 'next';
import { WebSocket, WebSocketServer } from 'ws';
import { DeltaEncoder } from '../game/shared/delta';
import { NpcSim } from '../game/shared/npc';
import { COATS, MAX_PLAYERS, TICK_MS, type ClientMsg, type NpcState, type PlayerState, type ServerMsg } from '../game/shared/protocol';
import { CombatSim, type Fx } from '../game/rpg/combat';
import { restore, XP } from '../game/rpg/profile';
import { QUESTS } from '../game/social/data/quests';
import { EMOTES } from '../game/social/types';
import { CENTER, HEIGHT, SIZE, World } from '../game/shared/world';

const dev = !process.argv.includes('--prod');
const port = Number(process.env.PORT) || 3000;

async function main() {
  const server = createServer();
  // Next сам вешает обработчик upgrade на переданный httpServer и закрыл бы наш /ws.
  // Поэтому отдаём ему сервер-посредник и пересылаем туда всё, кроме /ws (в dev это hot reload).
  const relay = createServer();
  const app = next({ dev, httpServer: relay, port, hostname: 'localhost' });
  await app.prepare();
  const handle = app.getRequestHandler();
  server.on('request', (req, res) => void handle(req, res));

  const world = new World();
  const sim = new NpcSim(world);
  const questIds = new Set(QUESTS.map((q) => q.id));
  const combat = new CombatSim(world, {
    busy: (id) => sim.isTalking(id),
    hasCompanion: (id) => sim.hasCompanion(id),
    onDown: (id) => sim.playerRespawned(id, Date.now()),
  });
  sim.onHelp = (id) => combat.revive(id);
  sim.onRide = (id) => { combat.reward(id, XP.ride); combat.deed(id, 'ride'); };
  const players = new Map<number, PlayerState>();
  const sockets = new Map<number, WebSocket>();
  let nextId = 1;

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://x').pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
    } else if (!relay.emit('upgrade', req, socket, head)) {
      socket.destroy();
    }
  });

  const send = (ws: WebSocket, msg: ServerMsg) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };

  wss.on('connection', (ws: WebSocket) => {
    let me: PlayerState | undefined;
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      if (!me) return;
      players.delete(me.id);
      sim.playerLeft(me.id, Date.now());
      combat.leave(me.id);
      sockets.delete(me.id);
      behind.delete(me.id);
      console.log(`- ${me.name} вышел (${players.size} онлайн)`);
    });
    ws.on('message', (raw) => {
      let msg: ClientMsg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'join' && !me) {
        if (players.size >= MAX_PLAYERS) { send(ws, { t: 'full' }); ws.close(); return; }
        const id = nextId++;
        const spot = world.freeSpot(CENTER, CENTER);
        const color = Number.isInteger(msg.color) && msg.color >= 0 && msg.color < COATS.length ? msg.color : 0;
        const saved = Number((msg.profile as { savedAt?: number } | null)?.savedAt);
        combat.join(id, restore(msg.profile, questIds), saved > 0 ? Date.now() - saved : 0);
        me = { id, v: combat.vitals(id)!, name: String(msg.name ?? '').trim().slice(0, 16) || `Анон ${id}`, color, ...spot, yaw: 0, air: false, cd: 0, emote: { kind: '', n: 0 } };
        players.set(id, me);
        sockets.set(id, ws);
        behind.set(id, []);
        send(ws, { t: 'welcome', id });
        console.log(`+ ${me.name} зашёл (${players.size} онлайн)`);
      } else if (me && combat.isDown(me.id)) {
        // Лежачий ждёт возрождения: ни движения, ни действий.
      } else if (msg.t === 'attack' && me && Number.isFinite(msg.yaw)) {
        combat.attack(me, msg.yaw, Date.now(), players);
      } else if (msg.t === 'throw' && me && Number.isFinite(msg.yaw) && Number.isFinite(msg.pitch)) {
        combat.throwParcel(me, msg.yaw, msg.pitch, Date.now(), players);
      } else if (msg.t === 'buy' && me) {
        combat.buy(me.id, msg.i, msg.n);
      } else if (msg.t === 'forge' && me && (msg.what === 'blade' || msg.what === 'cloak')) {
        combat.forge(me.id, msg.what);
      } else if (msg.t === 'rebirth' && me) {
        combat.rebirth(me.id);
      } else if (msg.t === 'ult' && me) {
        combat.ult(me, Date.now(), players);
      } else if (msg.t === 'skill' && me) {
        combat.learn(me.id, String(msg.id));
      } else if (msg.t === 'respec' && me) {
        combat.respec(me.id, Date.now());
      } else if (msg.t === 'peace' && me) {
        combat.setPeace(me.id, !!msg.on, Date.now());
      } else if (msg.t === 'arena' && me) {
        combat.toggleArena(me.id, Date.now());
      } else if (msg.t === 'quest' && me && questIds.has(msg.id)) {
        combat.claimQuest(me.id, msg.id);
      } else if (msg.t === 'move' && me) {
        const { x, y, z, yaw } = msg;
        if (![x, y, z, yaw].every((n) => Number.isFinite(n))) return;
        me.x = Math.min(SIZE, Math.max(0, x));
        me.y = Math.min(HEIGHT * 2, Math.max(-5, y));
        me.z = Math.min(SIZE, Math.max(0, z));
        me.yaw = yaw;
        me.air = !!msg.air;
      } else if (msg.t === 'interact' && me) {
        sim.interact(me, Date.now(), Number.isInteger(msg.npc) ? msg.npc : -1);
      } else if (msg.t === 'talk' && me && Number.isInteger(msg.npc)) {
        sim.talk(me, msg.npc, !!msg.on);
      } else if (msg.t === 'emote' && me && Number.isInteger(msg.npc) && EMOTES.includes(msg.emote)) {
        sim.gesture(me, msg.npc, msg.emote);
      } else if (msg.t === 'respawn' && me) {
        sim.playerRespawned(me.id, Date.now());
      }
    });
  });

  const playerDelta = new DeltaEncoder<PlayerState>(), npcDelta = new DeltaEncoder<NpcState>();
  const behind = new Map<number, Fx[]>();
  let lastArena = '', lastDummies = '';
  /** Округляем то, что меняется каждый тик, иначе дельта всегда была бы полной. */
  const wire = (p: PlayerState): PlayerState => ({ ...p, cd: Math.ceil(p.cd / 500) * 500, v: { ...p.v, hp: Math.ceil(p.v.hp), rage: Math.floor(p.v.rage) } });

  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    sim.update(dt, now, players);
    combat.update(dt, now, players);
    const fx = combat.drain();
    for (const id of combat.dirty) {
      const ws = sockets.get(id), profile = combat.profile(id);
      if (ws && profile) {
        send(ws, { t: 'profile', profile });
        profile.eco.away = 0;
      }
    }
    combat.dirty.clear();
    if (!sockets.size) return;
    const people = [...players.values()].map(wire), npcs = sim.snapshot(now).map((n) => ({ ...n, left: Math.ceil(n.left / 500) * 500 }));
    const state = combat.arena.state(now), arena = { ...state, left: Math.ceil(state.left / 1000) * 1000 };
    const dummies = combat.dummies.map((d) => Math.ceil(d.hp));
    const arenaKey = JSON.stringify(arena), dummyKey = dummies.join();
    const delta: ServerMsg = { t: 'snap', players: playerDelta.next(people), npcs: npcDelta.next(npcs), fx };
    if (arenaKey !== lastArena) delta.arena = arena;
    if (dummyKey !== lastDummies) delta.dummies = dummies;
    lastArena = arenaKey;
    lastDummies = dummyKey;
    // Один JSON на всех: сериализация не зависит от числа игроков.
    const data = JSON.stringify(delta);
    for (const [id, ws] of sockets) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const missed = behind.get(id);
      if (ws.bufferedAmount > 65536) { behind.set(id, [...(missed ?? []), ...fx].slice(-60)); continue; }
      if (!missed) { ws.send(data); continue; }
      // Новичок или отставший: полный снимок и пропущенные события.
      behind.delete(id);
      send(ws, { t: 'snap', players: DeltaEncoder.full(people), npcs: DeltaEncoder.full(npcs), fx: [...missed, ...fx], arena, dummies });
    }
  }, TICK_MS);

  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `Порт ${port} занят. Закрой другую программу или задай переменную PORT.` : e);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`\n  ANON SKIES запущена\n  Играть:   http://localhost:${port}`);
    for (const list of Object.values(networkInterfaces())) {
      for (const a of list ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  Друзьям:  http://${a.address}:${port}  (та же Wi-Fi сеть)`);
      }
    }
    console.log('');
  });
}

void main();
