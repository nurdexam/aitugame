import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import next from 'next';
import { WebSocket, WebSocketServer } from 'ws';
import { City } from '../game/city/map';
import { level, restore } from '../game/city/profile';
import { MAX_PLAYERS, ROLE_NAME, SEND_EVERY, starsOf, TICK_MS, type ClientMsg, type Fx, type ServerMsg } from '../game/city/protocol';
import { Sim, View } from '../game/city/sim';
import { fits, money, STARTERS } from '../game/city/data';
import { cloudReady, load, log, merge, patch, probe, revisions, save, settings, toData, toProfile, verify, type Data, type Row } from './cloud';
import { donate } from './donate';
import { command } from './staff';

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
  server.on('request', (req, res) => {
    if (req.url?.split('?')[0] !== '/api/donate') return void handle(req, res);
    donate(req, res, async (uid) => { if (accounts.has(uid)) await persist(uid); }).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"Ошибка сервера"}'); });
  });

  const sockets = new Map<number, WebSocket>(), views = new Map<number, View>();
  const send = (ws: WebSocket, msg: ServerMsg) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };
  const sim = new Sim(new City(), (id, msg) => { const ws = sockets.get(id); if (ws) send(ws, msg); });
  interface Account { ws: WebSocket; id: number; email?: string; /** номер последней виденной правки; 0 — строку ещё не читали */ revision: number; /** что лежало в таблице после прошлой синхронизации */ base: Data | null; busy?: Promise<boolean>; leave: () => Promise<void> }
  const accounts = new Map<string, Account>();
  /** последняя запись вышедших: новый вход ждёт её, чтобы не прочитать старое */
  const closingSaves = new Map<string, Promise<boolean>>();
  const kick = (id: number, why: string) => { const ws = sockets.get(id); if (ws) { send(ws, { t: 'out', why }); ws.close(); } };
  /** Переносит правки из таблицы в живую игру. */
  const absorb = (a: Account, row: Row) => {
    const p = sim.players.get(a.id);
    a.revision = row.revision;
    if (!p) return;
    const was = p.role, cash = p.profile.cash, data = merge(toData(p.name, p.profile), a.base, row);
    Object.assign(p.profile, toProfile(data, Date.now()));
    p.name = data.name; p.role = row.role; p.dirty = true;
    a.base = toData(p.name, p.profile);
    if (p.profile.cash !== cash) sim.tell(p, `Администрация изменила твои деньги: ${money(p.profile.cash)}`);
    if (row.role !== was) sim.tell(p, `Твоя роль: ${ROLE_NAME[row.role]}`);
    if (row.banned) kick(a.id, `Аккаунт заблокирован${row.ban_reason ? `: ${row.ban_reason}` : ''}`);
  };
  /** Снимок берётся сразу, поэтому сохранять можно и на выходе игрока. Записи одного игрока идут строго по очереди. */
  const persist = (uid: string): Promise<boolean> => {
    const a = accounts.get(uid), p = a && sim.players.get(a.id);
    if (!a || !p) return Promise.resolve(false);
    let snap = toData(p.name, p.profile);
    const job = async (): Promise<boolean> => {
      const report = (ok: boolean) => { send(a.ws, { t: 'cloud', ok }); return ok; };
      if (!a.revision) {
        const row = await load(uid);
        if (row === undefined) return report(false);
        // Пока облако молчало, старый прогресс нашёлся: берём его, а не затираем новым.
        if (row) { absorb(a, row); return report(true); }
        a.revision = 1;
      }
      for (let i = 0; i < 3; i++) {
        const r = await save(uid, a.revision, snap, a.email);
        if (r === undefined) return report(false);
        if (r === true) { a.base = snap; return report(true); }
        // Строку поправили руками: сначала применяем правку к снимку, потом сохраняем.
        const next = merge(snap, a.base, r), live = sim.players.has(a.id);
        absorb(a, r);
        snap = live ? toData(p.name, p.profile) : { ...next, ...toData(next.name, toProfile(next, Date.now())) };
      }
      return report(false);
    };
    return (a.busy = (a.busy ?? Promise.resolve(true)).then(job, job));
  };
  /** Раз в несколько секунд смотрим, не поменяли ли что-то в панели Supabase. */
  const watch = async () => {
    const uids = [...accounts].filter(([, a]) => a.revision).map(([u]) => u);
    if (!cloudReady() || !sockets.size) return;
    const [fresh, rules] = await Promise.all([uids.length ? revisions(uids) : new Map<string, number>(), settings()]);
    for (const [uid, n] of fresh) if (accounts.has(uid) && accounts.get(uid)!.revision !== n) void persist(uid);
    if (rules && JSON.stringify(rules) !== JSON.stringify(sim.rules)) { sim.rules = rules; for (const ws of sockets.values()) send(ws, { t: 'rules', rules }); }
  };
  const loop = () => { void watch().catch((e) => console.error(e)).finally(() => setTimeout(loop, 4000)); };
  setTimeout(loop, 4000);
  const uidOf = (id: number) => [...accounts].find(([, a]) => a.id === id)?.[0];
  sim.onCommand = (p, text) => {
    void command(sim, p, text, { uidOf, patch, refresh: persist, kick, log: (who, t) => { const uid = uidOf(who.id); console.log(`${who.name}: ${t}`); if (uid) void log(uid, who.name, t); } })
      .then((answer) => sim.tell(p, answer)).catch((e) => console.error(e));
  };
  setInterval(() => { for (const uid of accounts.keys()) void persist(uid); }, 30_000);
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await Promise.allSettled([...accounts.keys()].map(persist));
    process.exit(0);
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void shutdown());

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://x').pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
    } else if (!relay.emit('upgrade', req, socket, head)) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let me = 0, joining = false, budget = 60, stamp = Date.now();
    const enter = async (msg: Extract<ClientMsg, { t: 'join' }>) => {
      // Пока Supabase отвечает, игрок уже занял место в очереди, но в мире его ещё нет.
      const who = await verify(msg.token), uid = who?.id;
      if (uid) {
        const old = accounts.get(uid);
        if (old) { send(old.ws, { t: 'moved' }); old.ws.close(); await old.leave(); }
      }
      if (msg.token && !uid) { console.log('Вход не подтвердился: проверь NEXT_PUBLIC_SUPABASE_URL и ключ sb_publishable_… в .env.local'); send(ws, { t: 'toast', text: 'Вход не подтвердился, ты играешь гостем. Войди в аккаунт заново' }); }
      if (uid) await closingSaves.get(uid);
      const row = uid ? await load(uid) : null;
      if (row?.banned) { send(ws, { t: 'out', why: `Аккаунт заблокирован${row.ban_reason ? `: ${row.ban_reason}` : ''}` }); ws.close(); return; }
      if (ws.readyState !== WebSocket.OPEN) return;
      if (sim.players.size >= MAX_PLAYERS) { send(ws, { t: 'full' }); ws.close(); return; }
      const now = Date.now();
      sim.now = now;
      // Есть запись в облаке — верим ей; нет — первый вход, переносим гостевой прогресс.
      const profile = row ? toProfile(row, now) : restore(msg.profile, now, true);
      if (!row && !(msg.profile as { v?: number } | null)?.v) profile.cash = sim.rules.startCash;
      // Пол, первый образ и имя выбирают один раз. Дальше сервер берёт их из сохранения, что бы ни прислал браузер.
      if (!profile.sex) { profile.sex = msg.sex === 'f' ? 'f' : 'm'; const first = STARTERS[profile.sex].some((q) => q.skin === Number(msg.skin)) ? Number(msg.skin) : STARTERS[profile.sex][1].skin; profile.skins = profile.skins.filter((i) => fits(i, profile.sex)); profile.skin = first; }
      const typed = String(msg.name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16), p = sim.join((row && row.name !== 'Студент' ? row.name : typed) || row?.name || 'Студент', -1, profile);
      if (row) p.role = row.role;
      me = p.id;
      sockets.set(me, ws);
      views.set(me, new View());
      send(ws, { t: 'welcome', id: me, now });
      send(ws, { t: 'rules', rules: sim.rules });
      // Если облако не ответило (undefined), сначала дочитаем запись, чтобы ничего не затереть: см. persist.
      if (uid) { accounts.set(uid, { ws, id: me, email: who?.email, revision: row ? row.revision : row === null ? 1 : 0, base: row ? toData(row.name, profile) : null, leave }); void persist(uid); }
      console.log(`+ ${p.name} зашёл${uid ? ' с аккаунтом' : ''} (${sim.players.size} онлайн)`);
    };
    const leave = async () => {
      if (!me) return;
      const id = me, name = sim.players.get(id)?.name;
      me = 0;
      const entry = [...accounts].find(([, a]) => a.id === id), saving = entry && persist(entry[0]);
      if (entry && saving) { const uid = entry[0]; closingSaves.set(uid, saving); void saving.finally(() => { if (closingSaves.get(uid) === saving) closingSaves.delete(uid); }); accounts.delete(uid); }
      sim.leave(id);
      sockets.delete(id); views.delete(id);
      console.log(`- ${name} вышел (${sim.players.size} онлайн)`);
      await saving;
    };
    ws.on('error', () => ws.terminate());
    ws.on('close', () => void leave());
    ws.on('message', (raw) => {
      // Не больше 60 сообщений в секунду с одного соединения.
      const now = Date.now();
      budget = Math.min(90, budget + ((now - stamp) / 1000) * 60);
      stamp = now;
      if (budget < 1) return;
      budget--;
      let msg: ClientMsg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'join') { if (!me && !joining) { joining = true; void enter(msg); } } else if (me) { sim.now = now; sim.handle(me, msg); }
    });
  });

  if (cloudReady()) sim.rules = (await settings()) ?? sim.rules;
  let last = Date.now(), beat = 0;
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Пустой сервер ничего не считает и не греет процессор.
    if (!sockets.size) { if (sim.cars.size) sim.update(dt, now); return; }
    sim.update(dt, now);
    beat++;
    if (beat % SEND_EVERY) return;
    const all = [...sim.entities()].map((e) => ({ ...e, json: JSON.stringify(e.info) })), fx = sim.drain();
    for (const [id, ws] of sockets) {
      const p = sim.players.get(id), view = views.get(id);
      // Отставшему не копим очередь: разницу он получит следующим снимком.
      if (!p || !view || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 65536) continue;
      const near = fx.filter((f) => Math.hypot(f.ax - p.x, f.az - p.z) < 120).map(({ ax, az, ...f }) => { void ax; void az; return f; }) as Fx[];
      send(ws, { t: 's', now, ...view.diff(all, p), ...(near.length && { f: near }) });
      if (p.dirty && beat % 4 === 0) { p.dirty = false; send(ws, { t: 'me', me: sim.me(p) }); }
    }
    if (beat % 40 === 0) { const list = [...sim.players.values()].map((p) => ({ id: p.id, name: p.name, level: level(p.profile.xp).level, stars: starsOf(p.heat), role: p.role })); for (const ws of sockets.values()) send(ws, { t: 'online', list }); }
  }, TICK_MS);

  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `Порт ${port} занят. Закрой другую программу или задай переменную PORT.` : e);
    process.exit(1);
  });
  server.listen(port, () => {
    if (cloudReady()) void probe().then((why) => console.log(why ? `\n  ВНИМАНИЕ: прогресс не сохраняется: ${why}\n` : '  Таблицы Supabase на месте, прогресс сохраняется'));
    console.log(cloudReady() ? '\n  Аккаунты: Supabase подключён' : '\n  Аккаунты: выключены (нет ключей в .env.local)');
    console.log(`\n  «Жизнь студента AITU» запущена\n  Играть:   http://localhost:${port}`);
    for (const list of Object.values(networkInterfaces())) {
      for (const a of list ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  Друзьям:  http://${a.address}:${port}  (та же Wi-Fi сеть)`);
      }
    }
    console.log('');
  });
}

void main();
