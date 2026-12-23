import type { Emote } from '../social/types';
import { BalloonRide, Cooldowns, LineBag } from './balloonRide';
import { makeBody, moveBody, type Body } from './physics';
import { CAST, INTERACT_RANGE, type EmoteState, type NpcMode, type NpcState, type PlayerState } from './protocol';
import { ROPE_MAX, stepTether } from './tether';
import { CENTER, type World } from './world';

const NOTICE_RANGE = 9;
const LOSE_RANGE = 15;
const STOP_RANGE = 2.1;
const GRAVITY = 24;
const TALK_RANGE = 6;
const BORED_AFTER = 26;
/** После разговора или полёта спутница ходит за игроком дольше: успевает дойти до любой точки острова. */
const LOYAL_FOR = 110;

/** Амир: замечает издалека, мчится сломя голову и не остывает. Бегом от неё всё же можно оторваться. */
const CHASER = CAST.findIndex((c) => c.name === 'Амир');
const CHASE_RANGE = 60;
const CHASE_SPEED = 6.8;
const CHASE_CRY = ['СОЛНЫШКО, ПОДОЖДИ!', 'Я БЕГУ К ТЕБЕ!', 'Это судьба! Не убегай от судьбы!', 'Я испекла печенье! ДВЕСТИ ШТУК!', 'Куда ты? Нам в одну сторону! В любую!'];
const CHASE_CATCH = ['Догнала! Обожаю тебя!', 'Вот ты где! Минуту не виделись!', 'Попался, моё солнышко!'];
const HELLO = [
  'О, живой анон! Не спугнуть бы.',
  'Ты чего без шарика? Непорядок.',
  'Стоять. У тебя лицо человека, который не сохранился.',
  'Я не слежу, нам просто по пути.',
  'Привет! Ты трогал траву? Вот она, кстати.',
  'Такой капюшон — и без охраны?',
];
const BORED = ['Ладно, у меня дела. Важные. Наверное.', 'Скучно идёшь. Я гулять.', 'Всё, лимит общения исчерпан.'];
const ROAST = [
  'Отсюда видно всё. Даже твой пинг.',
  'Ты бегаешь, как будто дедлайн через пять минут.',
  'Держи крепче, я в тебя верю. Чуть-чуть.',
  'Сверху ты ещё ниже, чем казался.',
  'Рули ровнее, меня укачивает от твоих решений.',
  'Прыгай! Это единственное, что у тебя получается.',
  'Если врежемся в дерево, скажу, что так и задумано.',
  'Твоя походка — это отдельный жанр комедии.',
  'Я бы помогла, но тут такой вид.',
  'Не смотри вниз. А, это же ты внизу.',
];
const BYE = ['Десять секунд славы окончены.', 'Мягкая посадка! Почти.', 'Пять звёзд, но водителю чаевых не дам.', 'Повторим, когда научишься поворачивать.'];

const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];

function turn(from: number, to: number, max: number) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
}

class Npc {
  body: Body;
  yaw = Math.random() * 6.28;
  mode: NpcMode = 'idle';
  owner = 0;
  say = '';
  private sayFor = 0;
  /** сколько секунд длится текущий режим */
  private clock = 0;
  private wait = 1 + Math.random() * 2;
  private cooldown = 0;
  private tx = 0;
  private tz = 0;
  /** обход препятствий: сколько ещё идти в сторону и в какую */
  private detour = 0;
  private side = 1;
  private stuck = 0;
  private bestDist = Infinity;
  readonly ride = new BalloonRide();
  emote: EmoteState = { kind: '', n: 0 };
  private patience = BORED_AFTER;
  private cryAt = 0;
  private caught = false;
  private helping = 0;
  /** заполняется, когда спутница подняла игрока на ноги */
  helped = 0;
  private roasts = new LineBag(ROAST);

  constructor(readonly id: number, private w: World, x: number, z: number) {
    const p = w.freeSpot(x, z);
    this.body = makeBody(p.x, p.y, p.z);
  }

  private setMode(m: NpcMode) { this.mode = m; this.clock = 0; this.cryAt = 0; this.detour = this.stuck = 0; this.bestDist = Infinity; }
  private speak(text: string, sec = 2.8) { this.say = text; this.sayFor = sec; }

  attach(p: PlayerState, now: number) {
    if (!this.ride.start(p.id, now)) return false;
    this.setMode('ride');
    this.owner = p.id;
    this.body.vx = this.body.vz = 0;
    this.speak('Так, надуваем. Верёвку не отпускай!', 1.6);
    return true;
  }

  private updateRide(dt: number, now: number, p: PlayerState | undefined) {
    const b = this.body, ride = this.ride;
    if (!p && ride.abort(now)) this.speak(pick(BYE));
    for (const e of ride.update(now)) {
      if (e === 'taunt') this.speak(this.roasts.next(), 2.4);
      if (e === 'returning') this.speak(pick(BYE));
    }

    if (ride.phase === 'floating' && p) {
      stepTether(this.w, b, p, p.yaw, ride.age(now), dt);
      this.yaw = turn(this.yaw, p.yaw + Math.PI, dt * 4);
    } else if (ride.phase === 'inflating' && p) {
      this.yaw = turn(this.yaw, Math.atan2(p.x - b.x, p.z - b.z), dt * 6);
      b.vx = b.vz = 0;
      b.vy = Math.max(-30, b.vy - GRAVITY * dt);
      moveBody(this.w, b, dt);
      if (Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) > ROPE_MAX - 1) ride.launch(now);
    } else if (ride.phase === 'returning') {
      // Плавный спуск рядом с игроком, а не ему на голову.
      b.vx = b.vz = 0;
      const dx = p ? p.x - b.x : 0, dz = p ? p.z - b.z : 0, d = Math.hypot(dx, dz);
      if (p && (d > 2.2 || d < 1.4)) {
        const nx = d > 0.05 ? dx / d : Math.sin(p.yaw), nz = d > 0.05 ? dz / d : Math.cos(p.yaw);
        const v = d > 2.2 ? 3 : -2.4;
        b.vx = nx * v; b.vz = nz * v;
        this.yaw = turn(this.yaw, Math.atan2(dx, dz), dt * 4);
      }
      b.vy = -2.6;
      moveBody(this.w, b, dt);
      if (b.grounded) ride.landed();
    }

    if (!ride.active) {
      this.cooldown = 4;
      if (p) this.accompany(); else this.rest();
    }
  }

  update(dt: number, now: number, players: Map<number, PlayerState>, all: Npc[]) {
    this.clock += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.sayFor -= dt;
    if (this.sayFor <= 0) this.say = '';
    const b = this.body;

    if (this.mode === 'ride') return this.updateRide(dt, now, players.get(this.owner));

    let speed = 0;
    if (this.mode === 'idle' || this.mode === 'walk') {
      const seen = this.cooldown > 0 ? undefined : this.nearest(players, this.chaser ? CHASE_RANGE : NOTICE_RANGE);
      if (seen) {
        this.owner = seen.id;
        this.setMode('notice');
        this.speak(pick(this.chaser ? CHASE_CRY : HELLO));
      } else if (this.mode === 'idle') {
        if (this.clock > this.wait) this.chooseTarget();
      } else {
        speed = 1.7;
        if (Math.hypot(this.tx - b.x, this.tz - b.z) < 0.6 || this.clock > 9) this.rest();
      }
    }
    if (this.mode === 'talk') {
      const p = players.get(this.owner);
      if (!p || this.distance(p) > TALK_RANGE + 2) this.rest();
      else if (this.clock > 180) this.accompany();
      else { this.tx = p.x; this.tz = p.z; }
    }
    if (this.mode === 'notice' || this.mode === 'follow') {
      const p = players.get(this.owner);
      const d = p ? Math.hypot(p.x - b.x, p.z - b.z) : Infinity;
      if (!p || d > (this.chaser ? CHASE_RANGE + 10 : LOSE_RANGE)) {
        this.cooldown = 3; this.rest();
      } else if (!this.chaser && this.mode === 'follow' && this.clock > this.patience) {
        this.cooldown = 12; this.speak(pick(BORED)); this.rest(); this.wait = 0.2;
      } else {
        this.tx = p.x; this.tz = p.z;
        // Игрока вынесли: подбегаем и подаём руку.
        if (p.v?.down && d < 2.8) {
          if (!this.helping) { this.emote = { kind: 'help', n: this.emote.n + 1, who: p.id }; this.speak('Держи руку. Вставай!', 1.8); }
          this.helping += dt;
          if (this.helping > 1.4) { this.helped = p.id; this.helping = 0; }
        } else this.helping = 0;
        if (this.mode === 'notice' && this.clock > 0.7) this.setMode('follow');
        if (this.mode === 'follow' && d > STOP_RANGE) speed = this.chaser ? (d > 3.5 ? CHASE_SPEED : 4) : d > 6 ? 4.4 : 2.7;
        if (this.chaser && this.mode === 'follow' && !p.v?.down) this.adore(p, d);
      }
    }

    const active = this.mode !== 'idle';
    const aim = Math.atan2(this.tx - b.x, this.tz - b.z) + this.steer(dt, speed);
    if (active) this.yaw = turn(this.yaw, aim, dt * (this.detour > 0 ? 12 : 6));
    let vx = Math.sin(this.yaw) * speed, vz = Math.cos(this.yaw) * speed;
    for (const o of all) {
      if (o === this || o.mode === 'ride') continue;
      const dx = b.x - o.body.x, dz = b.z - o.body.z, d = Math.hypot(dx, dz);
      if (d < 1.1 && Math.abs(b.y - o.body.y) < 2) {
        const k = (1.1 - d) * 3 / Math.max(d, 0.05);
        vx += (dx || 0.01 * (this.id - o.id)) * k; vz += dz * k;
      }
    }
    // Уступаем дорогу игроку, который идёт прямо на нас: назад и чуть вбок.
    for (const p of players.values()) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > 1.3 || Math.abs(b.y - p.y) > 1.7) continue;
      const nx = d > 0.05 ? dx / d : 1, nz = d > 0.05 ? dz / d : 0, k = (1.3 - d) * 7;
      vx += (nx - nz * 0.8 * this.side) * k;
      vz += (nz + nx * 0.8 * this.side) * k;
    }
    b.vx = vx; b.vz = vz;
    b.vy = Math.max(-30, b.vy - GRAVITY * dt);
    moveBody(this.w, b, dt);
    if (b.hitWall && b.grounded && speed > 0) b.vy = 8.4;
    if (b.hitWall && this.mode === 'walk' && this.clock > 5) this.rest();
  }

  /** Не приближаемся к цели — значит, упёрлись в дерево или стену: обходим, меняя сторону. */
  private steer(dt: number, speed: number) {
    if (!speed) { this.stuck = this.detour = 0; this.bestDist = Infinity; return 0; }
    if (this.detour > 0) {
      this.detour -= dt;
      if (this.detour <= 0) { this.stuck = 0; this.bestDist = Infinity; }
      return this.side * 1.45;
    }
    const d = Math.hypot(this.tx - this.body.x, this.tz - this.body.z);
    if (d < this.bestDist - 0.05) { this.bestDist = d; this.stuck = Math.max(0, this.stuck - dt); } else this.stuck += dt;
    if (this.stuck > 0.35) {
      this.side = Math.random() < 0.7 ? this.side : -this.side;
      this.detour = 0.45 + Math.random() * 0.6;
    }
    return 0;
  }

  private accompany() { this.setMode('follow'); this.patience = LOYAL_FOR; }

  /** Начало и конец разговора: на это время девушка стоит лицом к игроку. */
  talk(p: PlayerState, on: boolean) {
    if (this.ride.active || (this.mode === 'talk' && this.owner !== p.id)) return;
    if (!on) { if (this.mode === 'talk') this.accompany(); return; }
    if (this.distance(p) > TALK_RANGE) return;
    this.setMode('talk');
    this.owner = p.id;
    this.say = '';
  }

  gesture(p: PlayerState, kind: Emote): boolean {
    if (this.ride.active || this.distance(p) > TALK_RANGE || (this.mode === 'talk' && this.owner !== p.id)) return false;
    this.emote = { kind, n: this.emote.n + 1, who: p.id };
    return true;
  }

  private distance(p: PlayerState) { return Math.hypot(p.x - this.body.x, p.y - this.body.y, p.z - this.body.z); }

  private get chaser() { return this.id === CHASER; }

  /** Крики на бегу и радость, когда догнала. */
  private adore(p: PlayerState, d: number) {
    if (d < 2.6 && !this.caught) {
      this.caught = true;
      this.emote = { kind: 'cheer', n: this.emote.n + 1, who: p.id };
      this.speak(pick(CHASE_CATCH));
    } else if (d > 7) this.caught = false;
    if (d > 7 && this.clock > this.cryAt) { this.speak(pick(CHASE_CRY), 2.2); this.cryAt = this.clock + 5; }
  }

  private rest() { this.patience = BORED_AFTER; this.setMode('idle'); this.owner = 0; this.wait = 1 + Math.random() * 3; }

  private chooseTarget() {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28, r = 4 + Math.random() * 9;
      const x = this.body.x + Math.sin(a) * r, z = this.body.z + Math.cos(a) * r;
      // Держим героинь в пределах центральной части, чтобы их было легко найти.
      if (Math.hypot(x - CENTER, z - CENTER) > 36) continue;
      const g = this.w.groundAt(Math.floor(x), Math.floor(z));
      if (g < 0 || this.w.get(Math.floor(x), g + 1, Math.floor(z))) continue;
      this.tx = x; this.tz = z;
      return this.setMode('walk');
    }
    this.tx = CENTER; this.tz = CENTER;
    this.setMode('walk');
  }

  private nearest(players: Map<number, PlayerState>, range: number) {
    let best: PlayerState | undefined, bd = range;
    for (const p of players.values()) {
      const d = Math.hypot(p.x - this.body.x, p.y - this.body.y, p.z - this.body.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  state(now: number): NpcState {
    const r = (n: number) => Math.round(n * 1000) / 1000;
    return {
      id: this.id, x: r(this.body.x), y: r(this.body.y), z: r(this.body.z), yaw: r(this.yaw),
      mode: this.mode, ride: this.ride.phase, owner: this.owner, say: this.say,
      left: this.ride.left(now), emote: this.emote,
    };
  }
}

export class NpcSim {
  readonly npcs: Npc[];
  private cooldowns = new Cooldowns();
  /** полёт дотянул до конца, а не был отменён */
  onHelp: (player: number) => void = () => {};
  onRide: (player: number) => void = () => {};

  constructor(w: World) {
    this.npcs = CAST.map((_, i) => {
      const a = (i / CAST.length) * Math.PI * 2 + 0.5, r = 13 + (i % 3) * 7;
      return new Npc(i, w, CENTER + Math.sin(a) * r, CENTER + Math.cos(a) * r);
    });
  }

  update(dt: number, now: number, players: Map<number, PlayerState>) {
    for (const n of this.npcs) {
      const owner = n.ride.owner, last = n.ride.phase === 'floating' && n.ride.left(now) <= 0;
      n.update(dt, now, players, this.npcs);
      if (n.helped) { this.onHelp(n.helped); n.helped = 0; }
      if (last && players.has(owner)) this.onRide(owner);
      if (owner && !n.ride.active) this.cooldowns.begin(owner, now);
    }
    for (const p of players.values()) p.cd = this.cooldowns.left(p.id, now);
  }

  /**
   * Нажатие E: старт рядом со свободной девушкой или досрочная отмена своего полёта.
   * Во время посадки, на кулдауне и вдали от всех не делает ничего.
   */
  interact(p: PlayerState, now: number, wanted = -1): boolean {
    const mine = this.npcs.find((n) => n.ride.owner === p.id);
    if (mine) return mine.ride.cancel(now);
    if (this.cooldowns.left(p.id, now) > 0) return false;
    let best: Npc | undefined, bd = INTERACT_RANGE + 0.8;
    for (const n of this.npcs) {
      if (n.ride.active || (n.mode === 'talk' && n.owner !== p.id)) continue;
      const d = Math.hypot(n.body.x - p.x, n.body.y - p.y, n.body.z - p.z);
      // Игрок указал конкретную девушку, и она рядом: берём именно её.
      if (n.id === wanted && d < INTERACT_RANGE + 0.8) { best = n; break; }
      if (d < bd) { bd = d; best = n; }
    }
    return best?.attach(p, now) ?? false;
  }

  talk(p: PlayerState, npc: number, on: boolean) { this.npcs[npc]?.talk(p, on); }

  /** Жест видят все: и девушка, и игрок показывают его одновременно. */
  gesture(p: PlayerState, npc: number, kind: Emote) {
    if (this.npcs[npc]?.gesture(p, kind)) p.emote = { kind, n: p.emote.n + 1 };
  }

  isTalking(id: number) { return this.npcs.some((n) => n.mode === 'talk' && n.owner === id); }
  hasCompanion(id: number) { return this.npcs.some((n) => n.owner === id && (n.mode === 'follow' || n.mode === 'ride')); }

  playerRespawned(id: number, now: number) {
    for (const n of this.npcs) if (n.ride.owner === id) n.ride.abort(now);
  }

  playerLeft(id: number, now: number) {
    this.playerRespawned(id, now);
    this.cooldowns.forget(id);
  }

  snapshot(now: number) { return this.npcs.map((n) => n.state(now)); }
}
