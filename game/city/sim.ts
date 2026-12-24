import { ADMIN_SKIN, AMMO_MAX, ARMOR_PRICE, BIZ, CARS, CIVILIANS, COP_SKIN, DEALER, fits, GARAGE_MAX, HOMES, JOBS, MISSIONS, money, PAINTS, PARKED, RACE_FEE, SHOWROOM, SKINS, TRAFFIC, WEAPONS, type JobId, type WeaponId } from './data';
import { BOUND, canDrive, City, DX, DZ, HALF, KERB, light, line, LINES, PITCH, ROAD, STRIP } from './map';
import { DOORS, EXIT_DOOR, INSIDE, inRoom, SNACKS } from './rooms';
import { isOrg, ORGS, PAY_EVERY, rankOf, type OrgId, type OrgStep } from './orgs';
import { blade, CUT, CUTS, EXIT, inRealm, METEOR_FALL, REALM, SLOW, spawnAt, SPELLS, WIN, WIN_CASH, type SpellId } from './realm';
import { hasGun, level, till, type Profile } from './profile';
import { DEFAULT_RULES, EMOTES, starsOf, STARS, VIEW, VIP_BONUS, type Buy, type CarInfo, type ClientMsg, type Fx, type Info, type Me, type Mood, type PersonInfo, type Pos, type Role, type Rules, type ServerMsg, type TaskView } from './protocol';

interface Body { id: number; x: number; y: number; z: number; yaw: number }
export interface Player extends Body {
  name: string; profile: Profile; hp: number; armor: number; w: WeaponId; car: number; seat: number; aim: boolean; down: number; busted: boolean;
  heat: number; seen: number; arrest: number; safe: number; next: number; moved: number; emote: [string, number]; task?: Task; hurt: number; ride: number; chat: number; metres: number; call: number; dirty: boolean; myCar: number; role: Role; mute: number;
  /** бой на арене */
  mana: number; score: number; cold: number; waits: Partial<Record<SpellId, number>>; shown: number; /** идущий удар мечом */ cut?: { n: number; at: number; last: number; done: Set<number> }; /** до этого времени боец оглушён */ stun: number; /** когда поднял меч в блок */ guard: number;
  /** смена в организации */ duty: boolean; payAt: number; helped: Map<number, number>; /** админ показывает свой особый образ */ regal: boolean;
}
interface Npc extends Body { skin: number; hp: number; role: 'civil' | 'cop' | 'thug' | 'fare'; mood: Mood; node: number; to: number; side: number; speed: number; wait: number; target: number; next: number; until: number; stuck: number; brave: boolean }
/** Летящее заклинание или падающий метеор. */
interface Orb { n: number; s: SpellId; by: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; until: number }
interface Rail { i: number; j: number; d: number; turn: number; s: number; off: number; bend: number }
export interface Car extends Body { pitch: number; roll: number; claim: number; claimed: number; kind: string; color: number; hp: number; v: number; seats: number[]; ai: number; rail?: Rail; chase: number; siren: boolean; owner: number; spot: number; idle: number; boom: number; stuck: number; dodge: number; free: boolean }
interface Task { kind: 'job' | 'mission' | 'org'; steps?: OrgStep[]; hold?: number; beat?: number; id: string; step: number; of: number; points: { x: number; z: number }[]; until: number; start: number; paid: number; foes: number[]; view: TaskView; hp: number; fare: number }

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const turn = (from: number, to: number, max: number) => from + Math.max(-max, Math.min(max, wrap(to - from)));
const YAW = [Math.PI / 2, 0, -Math.PI / 2, Math.PI];

/** Весь мир города. Не знает про сокеты: сообщения отдаёт через send. */
export class Sim {
  readonly players = new Map<number, Player>();
  readonly npcs = new Map<number, Npc>();
  readonly cars = new Map<number, Car>();
  private nextId = 1;
  private fx: (Fx & { ax: number; az: number })[] = [];
  private spots = new Map<number, number>();
  private emptied = new Map<number, number>();
  private slow = 0; private orbs: Orb[] = []; private orbId = 1;
  private busStops: { x: number; z: number }[] = [];
  now = 0;
  rules: Rules = DEFAULT_RULES;
  /** команды, которые начинаются с / */
  onCommand?: (p: Player, text: string) => void;

  constructor(readonly city: City, private send: (id: number, msg: ServerMsg) => void, private rnd: () => number = Math.random) {
    for (const [i, j, d] of [[3, 7, 0], [5, 7, 0], [7, 6, 3], [7, 4, 3], [6, 3, 2], [4, 3, 2], [3, 4, 1], [3, 6, 1]]) this.busStops.push(this.lane(i, j, d, 48, 5.6));
  }

  // ---------- вход и выход ----------
  join(name: string, skin: number, profile: Profile): Player {
    const s = this.city.poiById('spawn'), id = this.nextId++;
    if (profile.skins.includes(skin)) profile.skin = skin;
    const p: Player = { id, name, profile, x: s.x + (this.rnd() - 0.5) * 8, y: KERB, z: s.z + this.rnd() * 6, yaw: 0, hp: 100, armor: 0, w: 'fist', car: 0, seat: 0, aim: false, down: 0, busted: false, heat: 0, seen: 0, arrest: 0, safe: this.now + 5000, next: 0, moved: this.now, emote: ['', 0], hurt: 0, ride: 0, chat: 0, metres: 0, call: 0, dirty: true, myCar: 0, role: 'player', mute: 0, mana: 100, score: 0, cold: 0, waits: {}, shown: 100, stun: 0, guard: 0, duty: false, payAt: 0, helped: new Map(), regal: true };
    this.players.set(id, p);
    return p;
  }
  leave(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    this.dropTask(p); p.duty = false;
    this.unseat(p);
    this.cars.delete(p.myCar);
    this.players.delete(id);
  }

  me(p: Player): Me { return { profile: p.profile, hp: Math.ceil(p.hp), armor: Math.ceil(p.armor), stars: starsOf(p.heat), down: p.down, busted: p.busted, role: p.role, duty: p.duty, look: this.look(p), realm: inRealm(p.x) ? { mana: Math.floor(p.mana), score: p.score, cold: p.cold, top: this.fighters().sort((a, b) => b.score - a.score).slice(0, 6).map((q) => ({ name: q.name, score: q.score })) } : undefined }; }
  /** На смене игрок в форме, свой образ возвращается после неё. */
  private look(p: Player) { return p.duty && p.profile.org ? ORGS[p.profile.org].skin[p.profile.sex ?? 'm'] : p.role === 'admin' && p.regal ? ADMIN_SKIN[p.profile.sex ?? 'm'] : p.profile.skin; }
  tell(p: Player, text: string) { this.send(p.id, { t: 'chat', from: '', text }); }
  grant(p: Player, sum: number) { this.pay(p, sum, 'От администрации'); }
  warp(p: Player, x: number, z: number) { this.unseat(p); const s = { x, z }; this.city.collide(s, 0.2, 0.35); p.x = s.x; p.z = s.z; p.y = this.city.ground(s.x, s.z); p.moved = this.now; this.send(p.id, { t: 'tp', x: p.x, z: p.z, yaw: p.yaw }); if (inRealm(p.x)) this.arrive(p); else if (p.w === 'sword') this.disarm(p); }
  gift(p: Player, kind: string) { const b = this.nearestLane(p), c = this.spawnCar(kind, b.x, b.z, b.yaw); c.free = true; }
  private wage(p: Player, n: number) { return n * this.rules.salary * (p.role === 'vip' ? VIP_BONUS : 1); }
  private toast(p: Player, text: string, good = false) { this.send(p.id, { t: 'toast', text, good }); }
  private pay(p: Player, sum: number, why = '') { p.profile.cash = Math.max(0, p.profile.cash + Math.round(sum)); p.dirty = true; if (why) this.toast(p, `${why}: ${sum >= 0 ? '+' : '−'}${money(Math.abs(sum))}`, sum >= 0); }
  private xp(p: Player, n: number) {
    const was = level(p.profile.xp).level;
    p.profile.xp += Math.round(n * this.rules.xp); p.dirty = true;
    const now = level(p.profile.xp).level;
    if (now > was) { this.pay(p, now * 10_000); this.send(p.id, { t: 'big', title: `Уровень ${now}`, text: `Премия ${money(now * 10_000)}`, good: true }); }
  }

  // ---------- сообщения игрока ----------
  handle(id: number, m: ClientMsg) {
    const p = this.players.get(id);
    if (!p || !m || typeof m !== 'object') return;
    if (m.t === 'chat') return this.say(p, m.text);
    if (p.down) return;
    const ok = (...n: unknown[]) => n.every((v) => typeof v === 'number' && Number.isFinite(v)), car = this.cars.get(p.car);
    switch (m.t) {
      case 'm': {
        if (car || !ok(m.x, m.y, m.z, m.yaw)) return;
        if (!this.legal(p, m.x, m.z, 13)) return;
        p.y = Math.max(-3, Math.min(160, m.y)); p.yaw = wrap(m.yaw); p.aim = !!m.aim && !!WEAPONS[p.w].ammo;
        if (inRealm(p.x)) { const up = !!m.aim && !p.cut && this.now > p.stun; if (up && !p.aim) p.guard = this.now; p.aim = up; }
        if (p.aim) p.emote = ['', p.emote[1]];
        return;
      }
      case 'd': {
        if (!car || p.seat !== 0 || !ok(m.x, m.y, m.z, m.yaw, m.pitch, m.roll, m.v)) return;
        const far = dist(p, m);
        if (!this.legal(p, m.x, m.z, CARS[car.kind].top * 1.25 + 6)) return;
        car.x = m.x; car.z = m.z; car.y = Math.max(-4, Math.min(120, m.y)); car.pitch = wrap(m.pitch); car.roll = wrap(m.roll); car.yaw = wrap(m.yaw); car.v = Math.max(-20, Math.min(90, m.v)); car.idle = this.now; car.free = true;
        p.metres += far;
        if (p.metres > 1000) { p.metres -= 1000; p.profile.stats.km++; }
        return;
      }
      case 'enter': return this.enter(p, m.id);
      case 'exit': {
        if (!car) return;
        const spot = ok(m.x, m.z) && Math.hypot(m.x - car.x, m.z - car.z) < 9 ? { x: m.x, z: m.z } : { x: car.x + Math.cos(car.yaw) * 1.6, z: car.z - Math.sin(car.yaw) * 1.6 };
        this.unseat(p);
        this.city.collide(spot, 0.2, 0.35);
        p.x = spot.x; p.z = spot.z; p.y = this.city.ground(p.x, p.z); p.moved = this.now;
        return;
      }
      case 'atk': if (!car && ok(m.yaw, m.pitch)) { if (inRealm(p.x)) this.swing(p, m.yaw, m.n); else this.attack(p, m.yaw, m.pitch); } return;
      case 'door': return this.door(p, String(m.id));
      case 'regal': if (p.role === 'admin') { p.regal = !p.regal; p.dirty = true; } return;
      case 'org': return this.orgAct(p, m.do, m.id);
      case 'portal': return this.portal(p);
      case 'cast': if (ok(m.yaw, m.pitch) && Object.hasOwn(SPELLS, m.id)) this.cast(p, m.id, m.yaw, m.pitch); return;
      case 'gun': if (!inRealm(p.x) && hasGun(p.profile, m.id) && Object.hasOwn(WEAPONS, m.id)) p.w = m.id; return;
      case 'crash': if (car && p.seat === 0 && ok(m.dmg)) { const d = Math.max(0, Math.min(60, m.dmg)); this.hurtCar(car, d, p); if (d > 22) this.damage(p, (d - 22) * 0.5, 0); } return;
      case 'bump': return this.bump(p, m.id, m.vx, m.vz);
      case 'shove': return this.shove(p, m);
      case 'run': return this.runOver(p, m.id);
      case 'buy': return this.buy(p, m.buy, String(m.poi));
      case 'job': if (Object.hasOwn(JOBS, m.id)) this.startJob(p, m.id); return;
      case 'mission': return this.startMission(p);
      case 'quit': if (p.task) { this.dropTask(p); this.toast(p, 'Задание отменено'); } return;
      case 'garage': return this.callCar(p, m.i);
      case 'siren': if (car && p.seat === 0 && ['police', 'ambulance', 'fire'].includes(CARS[car.kind].livery ?? '')) car.siren = !car.siren; return;
      case 'horn': if (car && p.seat === 0) { this.at(car, { k: 'horn', id: car.id }); for (const n of this.npcs.values()) if (n.role === 'civil' && n.mood === 'walk' && dist(n, car) < 9) n.wait = 0; } return;
      case 'emote': if (!car && Object.hasOwn(EMOTES, m.id)) p.emote = [m.id, p.emote[1] + 1]; return;
    }
  }

  /** Клиент сам считает своё движение, а сервер следит, чтобы никто не телепортировался. */
  private legal(p: Player, x: number, z: number, speed: number): boolean {
    const dt = Math.min(1.5, (this.now - p.moved) / 1000), d = Math.hypot(x - p.x, z - p.z);
    if (d > speed * dt + 4 || (inRoom(p.x) ? !this.city.rooms.some((o) => Math.abs(x - o.x) < o.w / 2 + 0.6 && Math.abs(z - o.z) < o.d / 2 + 0.6) : inRealm(p.x) ? Math.hypot(x - REALM.x, z - REALM.z) > REALM.r + 3 : Math.abs(x) > BOUND + 5 || Math.abs(z) > BOUND + 5)) { if (this.now - p.moved > 400) { p.moved = this.now; this.send(p.id, { t: 'tp', x: p.x, z: p.z, yaw: p.yaw }); } return false; }
    p.x = x; p.z = z; p.moved = this.now;
    return true;
  }

  private say(p: Player, raw: unknown) {
    const text = String(raw ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, ' ').trim().slice(0, 120);
    if (!text || this.now < p.chat) return;
    p.chat = this.now + 1000;
    // /r — рация: слышат только свои на смене.
    if (/^\/r\s/.test(text)) { if (!p.duty) return this.tell(p, 'Рация работает только на смене'); if (this.now < p.mute) return this.tell(p, 'Тебе пока нельзя писать в чат'); for (const o of this.players.values()) if (o.duty && o.profile.org === p.profile.org) this.send(o.id, { t: 'chat', from: `Рация, ${p.name}`, text: text.slice(3).trim() }); return; }
    if (text.startsWith('/')) return this.onCommand?.(p, text);
    if (this.now < p.mute) return this.tell(p, 'Тебе пока нельзя писать в чат');
    for (const id of this.players.keys()) this.send(id, { t: 'chat', from: p.name, text, role: p.role });
  }

  // ---------- машины ----------
  private enter(p: Player, id: number) {
    const c = this.cars.get(id);
    if (!c || p.car || c.hp <= 0 || dist(p, c) > CARS[c.kind].len / 2 + 3.4) return;
    const holder = this.players.get(c.seats[0]);
    if (holder) {
      for (let s = 1; s < CARS[c.kind].seats; s++) if (!c.seats[s]) { c.seats[s] = p.id; p.car = c.id; p.seat = s; return; }
      return this.toast(p, 'Мест нет');
    }
    if (c.owner && c.owner !== p.id) return this.toast(p, 'Чужая машина закрыта');
    if (c.ai) {
      // Водителя высаживаем, он убегает или лезет в драку.
      const cop = c.chase > 0 || c.kind === 'police', side = c.yaw + Math.PI / 2;
      const n = this.person(c.x + Math.sin(side) * 2.2, c.z + Math.cos(side) * 2.2, cop ? 'cop' : 'civil');
      n.target = p.id; n.mood = cop || this.rnd() < 0.25 ? 'fight' : 'walk'; n.speed = 5; n.until = this.now + 14_000;
      this.crime(p, cop ? 70 : 24);
    } else if (!c.owner && !this.jobCar(p, c) && !c.free) {
      if (c.kind === 'police') this.crime(p, 60);
      else if (this.witness(p)) this.crime(p, 21);
    }
    if (c.spot >= 0) { this.spots.delete(c.spot); this.emptied.set(c.spot, this.now); c.spot = -1; }
    c.ai = 0; c.chase = 0; c.rail = undefined; c.siren = false; c.v = 0; c.free = true; c.idle = this.now;
    if (Math.abs(c.roll) + Math.abs(c.pitch) > 0.9) { c.roll = c.pitch = 0; c.y = this.city.ground(c.x, c.z); }
    c.seats = [p.id]; p.car = c.id; p.seat = 0; p.aim = false; p.moved = this.now;
    p.x = c.x; p.z = c.z;
  }
  private jobCar(p: Player, c: Car) { return (p.duty && !!p.profile.org && ORGS[p.profile.org].car === c.kind) || p.task?.view.car === c.kind || (p.task?.kind === 'job' && JOBS[p.task.id as JobId].car === c.kind); }
  private witness(p: Player) { for (const n of this.npcs.values()) if (n.mood !== 'ko' && dist(n, p) < 22) return true; return false; }
  private unseat(p: Player) {
    const c = this.cars.get(p.car);
    if (c) { c.seats[p.seat] = 0; if (p.seat === 0) { c.v = 0; c.idle = this.now; c.siren = false; } }
    p.car = 0; p.seat = 0;
  }
  private spawnCar(kind: string, x: number, z: number, yaw: number, color?: number): Car {
    const c: Car = { id: this.nextId++, kind, color: color ?? CARS[kind].color ?? Math.floor(this.rnd() * 8), pitch: 0, roll: 0, claim: 0, claimed: 0, x, y: this.city.ground(x, z), z, yaw, hp: CARS[kind].hp, v: 0, seats: [], ai: 0, chase: 0, siren: false, owner: 0, spot: -1, idle: this.now, boom: 0, stuck: 0, dodge: 0, free: false };
    this.cars.set(c.id, c);
    return c;
  }
  private lane(i: number, j: number, d: number, s: number, off: number) { const r = (d + 1) % 4; return { x: line(i) + DX[d] * s + DX[r] * off, z: line(j) + DZ[d] * s + DZ[r] * off }; }

  /** Случайный перекрёсток не дальше n улиц от точки. */
  private corner(p: { x: number; z: number }, n: number): [number, number] { const f = (v: number) => Math.max(0, Math.min(LINES - 1, Math.round((v + HALF) / PITCH) + Math.floor(this.rnd() * (n * 2 + 1)) - n)); return [f(p.x), f(p.z)]; }
  private callCar(p: Player, i: number) {
    const own = p.profile.cars[i];
    if (!own || p.car) return;
    if (inRealm(p.x) || inRoom(p.x)) return this.toast(p, 'Машина сюда не доедет, выйди на улицу');
    if (this.now < p.call) return this.toast(p, 'Машина уже едет, подожди');
    const best = this.nearestLane(p);
    p.call = this.now + 12_000;
    this.cars.delete(p.myCar);
    const c = this.spawnCar(own.kind, best.x, best.z, best.yaw, own.color);
    c.owner = p.id; p.myCar = c.id;
    this.toast(p, `${CARS[own.kind].name} ждёт на дороге рядом`, true);
  }
  private nearestLane(p: { x: number; z: number }) {
    // За городом улиц нет: машина ждёт прямо рядом.
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > HALF + 60) { const s = { x: p.x + 5, z: p.z + 2 }; this.city.collide(s, this.city.ground(s.x, s.z) + 0.3, 1.6); return { ...s, yaw: 0 }; }
    let best = { x: 0, z: 0, yaw: 0 }, far = Infinity;
    for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) for (let d = 0; d < 4; d++) if (canDrive(i, j, d)) for (let s = 16; s <= 80; s += 8) {
      const a = this.lane(i, j, d, s, 6.4), k = dist(a, p);
      if (k > 6 && k < far && ![...this.cars.values()].some((c) => dist(c, a) < 5)) { far = k; best = { ...a, yaw: YAW[d] }; }
    }
    return best;
  }

  private hurtCar(c: Car, n: number, by?: Player) {
    if (c.hp <= 0) return;
    c.hp -= n;
    if (by && c.ai && c.kind === 'police') this.crime(by, n * 0.5);
    if (c.hp <= 0) { c.hp = 0; c.boom = this.now + 4500; for (const id of c.seats) { const p = this.players.get(id); if (p) this.toast(p, 'Машина горит, выходи!'); } }
  }
  private boom(c: Car) {
    this.at(c, { k: 'boom', x: c.x, z: c.z });
    for (const id of [...c.seats]) { const p = this.players.get(id); if (p) { this.unseat(p); p.y = this.city.ground(p.x, p.z); this.damage(p, 80, 0); } }
    for (const p of this.players.values()) if (dist(p, c) < 6) this.damage(p, 45, 0);
    for (const n of this.npcs.values()) if (dist(n, c) < 6) this.knock(n);
    for (const o of this.cars.values()) if (o !== c && dist(o, c) < 6) this.hurtCar(o, 60);
    this.cars.delete(c.id);
  }
  private bump(p: Player, id: number, vx: number, vz: number) {
    const mine = this.cars.get(p.car), c = this.cars.get(id);
    if (!mine || p.seat || !c || c === mine || dist(mine, c) > 14 || !Number.isFinite(vx) || !Number.isFinite(vz)) return;
    const k = Math.min(1, 30 / Math.max(0.01, Math.hypot(vx, vz))), v = Math.hypot(vx, vz) * k, holder = this.players.get(c.seats[0]);
    if (!holder) return;
    this.send(holder.id, { t: 'push', vx: vx * k * 0.7, vz: vz * k * 0.7 }); this.hurtCar(c, v * 0.5, p);
  }
  /** Сбитую машину ведёт физика ударившего игрока, сервер следит за правдоподобием. */
  private shove(p: Player, m: Extract<ClientMsg, { t: 'shove' }>) {
    const c = this.cars.get(m.id);
    if (!c || c.seats.some((s) => this.players.has(s)) || dist(p, c) > 70 || ![m.x, m.y, m.z, m.yaw, m.pitch, m.roll, m.v, m.force].every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    const held = c.claim && c.claim !== p.id && this.now - c.claimed < 1200, jump = Math.hypot(m.x - c.x, m.z - c.z);
    // Начать может только тот, кто рядом, а двигаться машина может не быстрее гоночной.
    if (held || (c.claim !== p.id && dist(p, c) > 12) || jump > (c.claim === p.id ? 45 * Math.min(1, (this.now - c.claimed) / 1000) + 3 : 6)) return;
    c.claim = p.id; c.claimed = this.now;
    const at = { x: Math.max(-BOUND, Math.min(BOUND, m.x)), z: Math.max(-BOUND, Math.min(BOUND, m.z)) };
    c.x = at.x; c.z = at.z; c.y = Math.max(-4, Math.min(120, m.y)); c.yaw = wrap(m.yaw); c.pitch = wrap(m.pitch); c.roll = wrap(m.roll); c.v = 0; c.idle = this.now; c.stuck = this.now + 1600;
    if (c.spot >= 0) { this.spots.delete(c.spot); this.emptied.set(c.spot, this.now); c.spot = -1; }
    const force = Math.max(0, Math.min(40, m.force));
    if (force > 1.5) { this.hurtCar(c, force * 2.2, p); if (c.ai && force > 4) this.crime(p, c.kind === 'police' ? 24 : 6); }
    if (!c.ai || c.chase) { if (c.chase) c.rail = undefined; return; }
    // Водителя сильно сбитой машины видно: он выходит разбираться или убегает.
    const tipped = Math.abs(c.pitch) + Math.abs(c.roll) > 0.6;
    if ((force > 7 || tipped) && c.rail) { c.rail = undefined; c.ai = 0; const n = this.person(c.x + Math.cos(c.yaw) * 2, c.z - Math.sin(c.yaw) * 2, 'civil'); n.target = p.id; n.until = this.now + 15_000; if (n.brave && !tipped) n.mood = 'fight'; else n.speed = 5; }
  }
  private runOver(p: Player, id: number) {
    const c = this.cars.get(p.car);
    if (!c || p.seat || Math.abs(c.v) < 4) return;
    const n = this.npcs.get(id), o = this.players.get(id);
    if (n && n.mood !== 'ko' && dist(n, c) < CARS[c.kind].len) { this.knock(n, p); this.crime(p, n.role === 'cop' ? 80 : n.role === 'thug' ? 0 : 30); }
    else if (o && !o.car && !o.down && dist(o, c) < CARS[c.kind].len && this.now > o.hurt) { o.hurt = this.now + 1200; this.damage(o, Math.abs(c.v) * 2.4, p.id); }
  }

  // ---------- бой ----------
  /** Кампус — мирная зона для боёв между игроками. */
  private peaceful(p: { x: number; z: number }) { return inRoom(p.x) || Math.abs(p.x) < PITCH && p.z > line(4) && p.z < line(5); }
  private attack(p: Player, yaw: number, pitch: number) {
    const w = WEAPONS[p.w];
    if (this.now < p.next) return;
    p.next = this.now + w.rate - 40;
    p.yaw = wrap(yaw); p.emote = ['', p.emote[1]];
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    if (!w.ammo) {
      let best: Npc | Player | undefined, far = w.range + 0.5;
      for (const o of [...this.npcs.values(), ...this.players.values()]) {
        const d = dist(o, p);
        if (o === p || d >= far || ('brave' in o ? o.mood === 'ko' : o.down || o.car) || Math.abs(o.y - p.y) > 1.5) continue;
        if (d > 0.5 && ((o.x - p.x) * sx + (o.z - p.z) * sz) / d < 0.4) continue;
        best = o; far = d;
      }
      this.at(p, { k: 'swing', id: p.id, w: p.w, hit: !!best });
      if (best) this.strike(p, best, w.damage);
      return;
    }
    if (!this.rules.guns) { p.w = 'fist'; return this.toast(p, 'Оружие сейчас выключено'); }
    const ammo = p.profile.guns[p.w] ?? 0;
    if (ammo <= 0) return this.toast(p, 'Нет патронов');
    p.profile.guns[p.w] = ammo - 1; p.dirty = true;
    const s = w.spread ?? 0, a = yaw + (this.rnd() - 0.5) * 2 * s, b = Math.max(-1.2, Math.min(1.2, pitch)) + (this.rnd() - 0.5) * 2 * s;
    const hit = this.shoot(p, a, b, w.range);
    if (this.witness(p)) this.crime(p, 7);
    if (hit.who) this.strike(p, hit.who, w.damage);
    if (hit.car) { this.hurtCar(hit.car, w.damage, p); const o = this.players.get(hit.car.seats[0]); if (o) this.damage(o, w.damage * 0.4, p.id); else if (hit.car.ai && !hit.car.chase) this.crime(p, 8); }
  }
  private shoot(from: Player | Npc, yaw: number, pitch: number, range: number) {
    const y = from.y + 1.5, dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
    let t = range * this.city.ray(from.x, y, from.z, from.x + dx * range, y + dy * range, from.z + dz * range), who: Npc | Player | undefined, car: Car | undefined;
    for (const o of [...this.npcs.values(), ...this.players.values()]) {
      if (o === from || ('brave' in o ? o.mood === 'ko' : o.down || o.car)) continue;
      const k = (o.x - from.x) * dx + (o.z - from.z) * dz, flat = dx * dx + dz * dz, at = k / Math.max(0.01, flat);
      if (at < 0.4 || at >= t || Math.hypot(from.x + dx * at - o.x, from.z + dz * at - o.z) > 0.42) continue;
      const h = y + dy * at - o.y;
      if (h > 0 && h < 1.9) { t = at; who = o; }
    }
    for (const c of this.cars.values()) {
      const s = CARS[c.kind], ca = Math.cos(c.yaw), sa = Math.sin(c.yaw), rx = from.x - c.x, rz = from.z - c.z;
      const ox = rx * ca - rz * sa, oz = rx * sa + rz * ca, ex = dx * ca - dz * sa, ez = dx * sa + dz * ca;
      let a = 0, b = t;
      for (const [o, d, h] of [[ox, ex, s.wid / 2], [oz, ez, s.len / 2]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) b = -1; continue; } const u = (-h - o) / d, v = (h - o) / d; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
      const h = y + dy * a;
      if (a < b && a > 0.3 && h > 0.2 && h < s.high) { t = a; car = c; who = undefined; }
    }
    this.at(from, { k: 'shot', id: from.id, x: from.x + dx * t, y: y + dy * t, z: from.z + dz * t, w: 'w' in from ? from.w : 'pistol', hit: who ? 2 : t < range - 0.1 ? 1 : 0 });
    // Стрельба пугает прохожих.
    for (const n of this.npcs.values()) if (n.role === 'civil' && n.mood === 'walk' && dist(n, from) < 35) { n.target = from.id; n.speed = 5; n.wait = 0; n.until = this.now + 12_000; }
    return { who, car };
  }
  private strike(p: Player, o: Npc | Player, dmg: number) {
    if (!('brave' in o)) return this.damage(o, dmg, p.id);
    o.hp -= dmg;
    const l = dist(o, p) || 1; this.at(o, { k: 'hurt', id: o.id, by: p.id, dx: Math.round(((o.x - p.x) / l) * 100) / 100, dz: Math.round(((o.z - p.z) / l) * 100) / 100, f: Math.min(5, dmg / 7) });
    if (o.role !== 'thug') this.crime(p, o.role === 'cop' ? 45 : 9);
    if (o.hp <= 0) { this.knock(o, p); if (o.role !== 'thug') this.crime(p, o.role === 'cop' ? 60 : 16); return; }
    if (o.role === 'cop' || o.role === 'thug' || o.brave) { o.mood = 'fight'; o.target = p.id; o.until = this.now + 20_000; }
    else { o.target = p.id; o.speed = 5.2; o.wait = 0; o.until = this.now + 15_000; }
  }
  private knock(n: Npc, by?: Player) {
    if (n.mood === 'ko') return;
    n.mood = 'ko'; n.hp = 0; n.until = this.now + (n.role === 'civil' ? 14_000 : 9_000);
    if (by) { by.profile.stats.ko++; by.dirty = true; if (n.role === 'thug') this.pay(by, 4000 + this.rnd() * 4000); }
  }
  private damage(p: Player, n: number, by: number) {
    if (inRealm(p.x)) return;
    const o = this.players.get(by);
    if (p.down || this.now < p.safe || n <= 0) return;
    if (o && o !== p && (this.peaceful(p) || this.peaceful(o))) return this.toast(o, inRoom(p.x) ? 'В помещении драться нельзя' : 'На кампусе драться нельзя');
    if (o && o !== p && !this.rules.pvp) return this.toast(o, 'Бои между игроками сейчас выключены');
    const soak = Math.min(p.armor, n * 0.7);
    p.armor -= soak; p.hp -= n - soak; p.hurt = Math.max(p.hurt, this.now); p.dirty = true;
    this.at(p, { k: 'hurt', id: p.id });
    if (o && o !== p) this.crime(o, 12);
    if (p.hp > 0) return;
    if (o && o !== p) { o.profile.stats.ko++; this.xp(o, 40); this.crime(o, 25); for (const id of this.players.keys()) this.send(id, { t: 'chat', from: '', text: `${o.name} нокаутировал ${p.name}` }); }
    this.fall(p, false);
  }
  private fall(p: Player, busted: boolean) {
    p.hp = busted ? p.hp : 0; p.down = this.now + 4500; p.busted = busted; p.profile.stats[busted ? 'jail' : 'down']++; p.dirty = true;
    const c = this.cars.get(p.car);
    if (c) { this.unseat(p); const s = { x: c.x + Math.cos(c.yaw) * 1.7, z: c.z - Math.sin(c.yaw) * 1.7 }; this.city.collide(s, 0.2, 0.35); p.x = s.x; p.z = s.z; p.y = this.city.ground(s.x, s.z); }
    if (p.task) this.fail(p, busted ? 'Тебя задержали' : 'Ты потерял сознание');
  }
  private revive(p: Player) {
    if (inRealm(p.x)) return this.arrive(p);
    const at = this.city.poiById(p.busted ? 'police' : 'hospital'), fee = Math.min(p.busted ? 60_000 : 40_000, Math.floor(p.profile.cash * (p.busted ? 0.1 : 0.06)));
    if (p.busted) for (const w of ['pistol', 'smg'] as const) if (p.profile.guns[w]) p.profile.guns[w] = Math.floor(p.profile.guns[w]! / 2);
    p.x = at.x; p.z = at.z + 2; p.y = KERB; p.yaw = 0; p.hp = 100; p.armor = 0; p.heat = 0; p.arrest = 0; p.down = 0; p.safe = this.now + 6000; p.moved = this.now; p.w = 'fist'; p.aim = false;
    this.pay(p, -fee, p.busted ? 'Штраф' : 'Счёт из больницы');
    p.busted = false;
    this.send(p.id, { t: 'tp', x: p.x, z: p.z, yaw: 0 });
  }

  // ---------- розыск ----------
  private crime(p: Player, n: number) {
    if (n <= 0 || !this.rules.police || inRealm(p.x)) return;
    const was = starsOf(p.heat);
    // Одно нарушение не поднимает розыск больше чем на звезду.
    p.heat = Math.min(p.heat + n, (STARS[Math.min(4, was + 1)] ?? 400) + (was >= 4 ? 80 : -1), 480); p.seen = this.now;
    if (starsOf(p.heat) > was) p.dirty = true;
  }
  private police(p: Player) {
    const stars = starsOf(p.heat);
    if (!stars) return;
    let units = 0;
    for (const c of this.cars.values()) if (c.chase === p.id) units++;
    for (const n of this.npcs.values()) if (n.role === 'cop' && n.target === p.id && n.mood !== 'ko') units += 0.5;
    if (units >= stars + 0.5) return;
    const spots: Rail[] = [];
    for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) for (let d = 0; d < 4; d++) if (canDrive(i, j, d)) { const k = dist(this.lane(i, j, d, 48, 5.6), p); if (k > 75 && k < 150) spots.push({ i, j, d, turn: d, s: 40, off: 5.6, bend: 0 }); }
    if (!spots.length) return;
    const r = spots[Math.floor(this.rnd() * spots.length)], at = this.lane(r.i, r.j, r.d, r.s, r.off);
    if ([...this.cars.values()].some((c) => dist(c, at) < 9)) return;
    const c = this.spawnCar('police', at.x, at.z, YAW[r.d]);
    c.ai = 1; c.chase = p.id; c.siren = true; c.rail = r; r.turn = this.choose(r, p); c.v = 14;
  }

  // ---------- помещения ----------
  private roomOf(p: { x: number; z: number }) { return inRoom(p.x) ? this.city.rooms.find((o) => Math.abs(o.z - p.z) < 30) : undefined; }
  private streetOf(id: string) { const a = this.city.poiById(id), s = { x: a.x, z: a.z + 1.2 }; this.city.collide(s, 0.2, 0.36); return s; }
  private door(p: Player, id: string) {
    if (p.car) return;
    const to = (x: number, z: number, yaw: number) => { p.x = x; p.z = z; p.y = this.city.ground(x, z); p.yaw = yaw; p.moved = this.now; p.aim = false; this.send(p.id, { t: 'tp', x, z, yaw }); };
    const o = this.roomOf(p);
    if (o) { if (id !== EXIT_DOOR + o.id || dist(this.city.poiById(id), p) > 4) return; const s = this.streetOf(o.id); return to(s.x, s.z, 0); }
    const r = Object.hasOwn(DOORS, id) ? this.city.rooms.find((q) => q.id === id) : undefined; if (!r || dist(this.city.poiById(id), p) > 5) return;
    if (starsOf(p.heat)) return this.toast(p, 'Пока тебя ищет полиция, внутрь не пускают');
    to(r.x, r.z + r.d / 2 - 1.8, Math.PI);
  }

  // ---------- арена магии ----------
  private fighters() { return [...this.players.values()].filter((p) => inRealm(p.x)); }
  private disarm(p: Player) { p.w = 'fist'; p.aim = false; p.score = 0; p.cold = 0; p.cut = undefined; p.stun = 0; p.hp = 100; p.dirty = true; }
  /** Вход на арену и возрождение на ней. */
  private arrive(p: Player) {
    // Из нескольких мест выбираем самое далёкое от соперников.
    const foes = this.fighters().filter((o) => o !== p && !o.down), far = (s: { x: number; z: number }) => Math.min(99, ...foes.map((o) => dist(o, s)));
    const s = Array.from({ length: 6 }, () => spawnAt(this.rnd())).reduce((a, b) => (far(b) > far(a) ? b : a));
    this.city.collide(s, 0.1, 0.5); Object.assign(p, { x: s.x, z: s.z, y: this.city.ground(s.x, s.z), yaw: Math.atan2(REALM.x - s.x, REALM.z - s.z), hp: 100, armor: 0, mana: 100, shown: 100, cut: undefined, stun: 0, down: 0, busted: false, aim: false, cold: 0, w: 'sword', safe: this.now + 2500, moved: this.now, dirty: true });
    this.send(p.id, { t: 'tp', x: p.x, z: p.z, yaw: p.yaw });
  }
  private portal(p: Player) {
    if (p.car) return;
    if (inRealm(p.x)) {
      if (dist(p, EXIT) > 5) return;
      const at = this.city.poiById('portal'); p.x = at.x; p.z = at.z + 2; p.y = this.city.ground(p.x, p.z); p.yaw = 0; p.moved = this.now; p.safe = this.now + 3000; this.disarm(p);
      return this.send(p.id, { t: 'tp', x: p.x, z: p.z, yaw: 0 });
    }
    if (dist(p, this.city.poiById('portal')) > 5) return;
    if (starsOf(p.heat)) return this.toast(p, 'Портал не пускает, пока тебя ищет полиция');
    if (p.task) return this.toast(p, 'Сначала закончи или отмени задание');
    p.score = 0; p.waits = {}; p.heat = 0; p.x = REALM.x; p.z = REALM.z; this.arrive(p);
    this.send(p.id, { t: 'big', title: 'Арена магии', text: `Победит тот, кто первым наберёт ${WIN} очков`, good: true });
    for (const id of this.players.keys()) this.send(id, { t: 'chat', from: '', text: `${p.name} вошёл на арену магии` });
  }
  private cast(p: Player, s: SpellId, yaw: number, pitch: number) {
    const q = SPELLS[s]; if (!inRealm(p.x) || p.mana < q.mana || this.now < (p.waits[s] ?? 0) || (this.now < p.stun && s !== 'blink')) return;
    if (s === 'heal' && p.hp >= 100) return;
    p.mana -= q.mana; p.shown = p.mana; p.waits[s] = this.now + q.wait - 60; p.dirty = true; p.aim = false; p.safe = 0;
    const b = Math.max(-1.3, Math.min(1.3, pitch)), y = p.y + 1.45, dx = Math.sin(yaw) * Math.cos(b), dy = Math.sin(b), dz = Math.cos(yaw) * Math.cos(b), n = this.orbId++, r = (v: number) => Math.round(v * 100) / 100;
    const show = (x: number, h: number, z: number) => this.at(p, { k: 'cast', id: p.id, s, n, x: r(x), y: r(h), z: r(z), dx: r(dx * 10) / 10, dy: r(dy * 10) / 10, dz: r(dz * 10) / 10 });
    if (s === 'heal') { p.hp = Math.min(100, p.hp - q.damage); return show(p.x, p.y, p.z); }
    if (s === 'blink') {
      const free = this.city.ray(p.x, p.y + 1, p.z, p.x + Math.sin(yaw) * 9, p.y + 1, p.z + Math.cos(yaw) * 9) * 9 - 0.5, to = { x: p.x + Math.sin(yaw) * Math.max(0, free), z: p.z + Math.cos(yaw) * Math.max(0, free) };
      show(p.x, p.y, p.z); this.city.collide(to, p.y, 0.36); p.x = to.x; p.z = to.z; p.y = this.city.ground(to.x, to.z); p.moved = this.now; return this.send(p.id, { t: 'tp', x: p.x, z: p.z, yaw });
    }
    if (s === 'meteor') {
      const t = 38 * this.city.ray(p.x, y, p.z, p.x + dx * 38, y + dy * 38, p.z + dz * 38), at = { x: p.x + dx * t, z: p.z + dz * t }; this.city.collide(at, 0, 0.2); const g = this.city.ground(at.x, at.z);
      this.orbs.push({ n, s, by: p.id, x: at.x, y: g, z: at.z, dx: 0, dy: 0, dz: 0, until: this.now + METEOR_FALL }); return show(at.x, g, at.z);
    }
    if (s === 'bolt') {
      let t = 42 * this.city.ray(p.x, y, p.z, p.x + dx * 42, y + dy * 42, p.z + dz * 42), who: Player | undefined;
      for (const o of this.targets(p.id)) { const k = (o.x - p.x) * dx + (o.z - p.z) * dz, a = k / Math.max(0.01, dx * dx + dz * dz), h = y + dy * a - o.y; if (a > 0.4 && a < t && h > -0.2 && h < 2.1 && Math.hypot(p.x + dx * a - o.x, p.z + dz * a - o.z) < 0.7) { t = a; who = o; } }
      show(p.x, y, p.z); this.at(p, { k: 'end', s, n, x: r(p.x + dx * t), y: r(y + dy * t), z: r(p.z + dz * t) }); if (who) this.wound(who, q.damage, p.id, p, 3); return;
    }
    this.orbs.push({ n, s, by: p.id, x: p.x + dx * 0.7, y, z: p.z + dz * 0.7, dx, dy, dz, until: this.now + 2200 }); show(p.x + dx * 0.7, y, p.z + dz * 0.7);
  }
  private targets(by: number) { return this.fighters().filter((o) => o.id !== by && !o.down); }
  /** Клинок проходит дугу и ранит каждого, кого задел, один раз и ровно в момент касания. */
  private swing(p: Player, yaw: number, n?: number) {
    if (this.now < p.next || this.now < p.stun) return;
    const kind = n === 1 || n === 2 ? n : 0; p.next = this.now + CUT.end - 60; p.safe = 0; p.aim = false; p.yaw = wrap(yaw); p.cut = { n: kind, at: this.now, last: 0, done: new Set() };
    this.at(p, { k: 'swing', id: p.id, w: 'sword', hit: false, n: kind });
  }
  private slash(p: Player) {
    const c = p.cut!, ms = this.now - c.at, from = Math.max(c.last, CUT.wind), to = Math.min(ms, CUT.cut); c.last = ms;
    for (let i = 1; i <= 8 && to > from; i++) {
      const b = blade(c.n, from + ((to - from) * i) / 8); if (Math.cos(b.e) < 0.45) continue;
      for (const o of this.targets(p.id)) {
        const d = dist(o, p), off = wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.yaw - b.a); if (c.done.has(o.id) || d > CUT.reach + 0.3 || Math.cos(off) < 0.1 || Math.abs(Math.sin(off)) * d > 0.36 || Math.abs(o.y - p.y) > 1.3 || this.city.ray(p.x, p.y + 1.1, p.z, o.x, o.y + 1.1, o.z) < 0.97) continue;
        c.done.add(o.id); const q = CUTS[c.n];
        // У рукояти удар слабее, концом клинка сильнее.
        if (!this.wound(o, q.damage * (d < 0.8 ? 0.6 : 1), p.id, p, q.push)) continue;
        // Попал в блок: меч отскакивает, а после точного блока атакующий теряет равновесие.
        const parry = this.now - o.guard < 260; p.cut = undefined; p.stun = this.now + (parry ? 900 : 380); p.next = Math.max(p.next, p.stun); this.shoveMan(p, p.x - o.x, p.z - o.z, parry ? 3.6 : 1.8);
        return this.at(o, { k: 'block', id: o.id, by: p.id, parry });
      }
    }
    if (ms >= CUT.end) p.cut = undefined;
  }
  private shoveMan(o: Player, dx: number, dz: number, v: number, up = 0) { const l = Math.hypot(dx, dz) || 1; this.send(o.id, { t: 'push', vx: (dx / l) * v, vz: (dz / l) * v, vy: up }); }
  private magic(dt: number) {
    for (const p of this.fighters()) if (p.cut) { if (p.down) p.cut = undefined; else this.slash(p); }
    const left: Orb[] = [], r = (v: number) => Math.round(v * 100) / 100;
    for (const o of this.orbs) {
      const q = SPELLS[o.s]; let end = this.now >= o.until, hit: Player | undefined;
      if (q.speed) {
        const step = q.speed * dt, wall = this.city.ray(o.x, o.y, o.z, o.x + o.dx * step, o.y + o.dy * step, o.z + o.dz * step); let t = wall * step;
        for (const v of this.targets(o.by)) { const k = Math.max(0, Math.min(t, (v.x - o.x) * o.dx + (v.y + 1 - o.y) * o.dy + (v.z - o.z) * o.dz)); if (Math.hypot(o.x + o.dx * k - v.x, o.z + o.dz * k - v.z) < 0.75 && Math.abs(o.y + o.dy * k - v.y - 1) < 1.25) { t = k; hit = v; } }
        o.x += o.dx * t; o.y += o.dy * t; o.z += o.dz * t; end ||= !!hit || wall < 1 || Math.hypot(o.x - REALM.x, o.z - REALM.z) > 60;
      }
      if (!end) { left.push(o); continue; }
      this.at(o, { k: 'end', s: o.s, n: o.n, x: r(o.x), y: r(o.y), z: r(o.z) });
      const from = o.s === 'meteor' ? undefined : { x: o.x - o.dx * 3, z: o.z - o.dz * 3 };
      if (q.area) for (const v of this.targets(o.by)) { const d = Math.hypot(v.x - o.x, v.y + 0.9 - o.y, v.z - o.z); if (v === hit || d < q.area) this.wound(v, q.damage * (v === hit ? 1 : 1 - (d / q.area) * 0.65), o.by, from, (o.s === 'meteor' ? 11 : 6) * Math.max(0.35, 1 - d / q.area), o); }
      else if (hit) { this.wound(hit, q.damage, o.by, from, 2.4); hit.cold = this.now + SLOW; hit.dirty = true; }
    }
    this.orbs = left;
  }
  /** Урон на арене. from — откуда прилетело, blast — центр взрыва. Возвращает true, если меч принял удар на себя. */
  private wound(o: Player, dmg: number, by: number, from?: { x: number; z: number }, push = 0, blast?: { x: number; z: number }): boolean {
    const killer = this.players.get(by), src = blast && dist(blast, o) > 0.25 ? blast : from; let held = false;
    if (o.down || this.now < o.safe || dmg <= 0) return false;
    if (o.aim && o.mana >= 6 && from) { const a = Math.atan2(from.x - o.x, from.z - o.z); if (Math.cos(a - o.yaw) > 0.25) { held = true; dmg *= 0.2; push *= 0.45; o.mana -= 6; if (blast || !killer?.cut) this.at(o, { k: 'block', id: o.id, by: 0, parry: false }); } }
    const dx = src ? o.x - src.x : 0, dz = src ? o.z - src.z : 0, l = Math.hypot(dx, dz) || 1, r = (v: number) => Math.round(v * 100) / 100;
    o.hp -= dmg; o.hurt = this.now; o.dirty = true;
    if (!held) { this.at(o, { k: 'hurt', id: o.id, by, dx: r(dx / l), dz: r(dz / l), f: r(push) }); if (push > 2) { o.stun = Math.max(o.stun, this.now + 220); if (o.cut && this.now - o.cut.at < CUT.wind) o.cut = undefined; } }
    if (push) this.shoveMan(o, dx, dz, push, push > 5 ? push * 0.42 : 0);
    if (o.hp > 0) return held;
    o.hp = 0; o.down = this.now + 3000; o.busted = false; o.aim = false;
    if (!killer || killer === o) return held;
    killer.score++; killer.profile.stats.ko++; this.xp(killer, 25); for (const p of this.fighters()) { p.dirty = true; this.send(p.id, { t: 'chat', from: '', text: `${killer.name} победил ${o.name}: ${killer.score} из ${WIN}` }); }
    if (killer.score < WIN) return held;
    this.pay(killer, WIN_CASH); this.xp(killer, 80); for (const p of this.fighters()) { this.send(p.id, { t: 'big', title: p === killer ? 'Победа!' : `Победил ${killer.name}`, text: p === killer ? `Награда ${money(WIN_CASH)}` : 'Новый бой уже начался', good: p === killer }); p.score = 0; }
    return held;
  }

  // ---------- такт ----------
  update(dt: number, now: number) {
    this.now = now;
    this.slow -= dt;
    if (this.slow <= 0) { this.slow = 0.5; this.populate(); }
    for (const c of this.cars.values()) {
      if (c.boom && now > c.boom) { this.boom(c); continue; }
      if (c.ai) this.drive(c, dt);
      for (let s = 0; s < c.seats.length; s++) { const p = this.players.get(c.seats[s]); if (p) { p.x = c.x; p.z = c.z; p.y = c.y; if (s) { p.moved = now; p.yaw = c.yaw; } } }
    }
    for (const n of this.npcs.values()) this.think(n, dt);
    this.magic(dt);
    for (const p of this.players.values()) this.tick(p, dt);
  }

  private tick(p: Player, dt: number) {
    if (p.down) { if (this.now > p.down) this.revive(p); return; }
    if (inRealm(p.x)) {
      p.mana = Math.min(100, p.mana + dt * 9); if (Math.abs(p.mana - p.shown) >= 3 || (p.mana === 100 && p.shown !== 100)) { p.shown = p.mana; p.dirty = true; }
      return;
    }
    if (p.hp < 50 && this.now - p.hurt > 8000) { const was = Math.ceil(p.hp); p.hp = Math.min(50, p.hp + dt * 4); if (Math.ceil(p.hp) !== was) p.dirty = true; }
    if (p.heat > 0 && this.now - p.seen > 9000) {
      const was = starsOf(p.heat);
      p.heat = Math.max(0, p.heat - dt * (8 + p.heat * 0.03));
      if (was && p.heat < STARS[0]) p.heat = 0;
      if (starsOf(p.heat) !== was) { p.dirty = true; if (!p.heat) this.toast(p, 'Полиция потеряла след', true); }
    }
    // Арест: полицейский рядом, а игрок не сопротивляется и почти стоит.
    let near = false;
    if (p.heat >= STARS[0] && p.heat < STARS[2]) for (const n of this.npcs.values()) if (n.role === 'cop' && n.mood !== 'ko' && n.target === p.id && dist(n, p) < 2.6) near = true;
    const c = this.cars.get(p.car);
    p.arrest = near && (!c || Math.abs(c.v) < 1.5) && this.now > p.next + 900 ? p.arrest + dt : Math.max(0, p.arrest - dt * 2);
    if (p.arrest > 2.2) return this.fall(p, true);
    if (p.duty && this.now > p.payAt) { p.payAt = this.now + PAY_EVERY; const o = ORGS[p.profile.org as OrgId]; this.pay(p, this.wage(p, o.pay * (1 + rankOf(p.profile.orgXp) * 0.5)), 'Зарплата'); }
    if (p.task) this.follow(p, p.task);
  }

  // ---------- население ----------
  private populate() {
    const list = [...this.players.values()].filter((p) => !inRealm(p.x)).map((p) => { const o = this.roomOf(p); return o ? { ...p, ...this.streetOf(o.id) } : p; });
    const near = (o: { x: number; z: number }, r: number) => list.some((p) => dist(p, o) < r);
    for (const [id, n] of this.npcs) if (!near(n, VIEW) || (n.role === 'cop' && !this.players.get(n.target)?.heat && !near(n, 45)) || (n.role === 'cop' && !near(n, 90))) if (n.role !== 'thug') this.npcs.delete(id);
    for (const [id, c] of this.cars) {
      const empty = !c.seats.some((s) => this.players.has(s));
      if (c.spot >= 0) { if (!near(c, VIEW + 30)) { this.cars.delete(id); this.spots.delete(c.spot); } }
      else if (empty && !c.owner && (!near(c, VIEW + 10) || (!c.ai && this.now - c.idle > 90_000 && !near(c, 40)))) this.cars.delete(id);
    }
    if (!list.length) { this.npcs.clear(); for (const [id, c] of this.cars) if (!this.players.has(c.owner)) this.cars.delete(id); this.spots.clear(); return; }
    this.city.spots.forEach((s, i) => {
      if (this.spots.has(i) || this.now - (this.emptied.get(i) ?? -1e9) < 60_000 || !near(s, VIEW + 10) || (this.emptied.has(i) && near(s, 60))) return;
      if ([...this.cars.values()].some((c) => dist(c, s) < 3)) return;
      // Одно и то же место каждый раз получает одну и ту же машину.
      const k = (i * 7919) % 97, c = this.spawnCar(s.kind === 'show' ? SHOWROOM[i % SHOWROOM.length] : s.kind ?? PARKED[(i * 7919) % PARKED.length], s.x, s.z, s.yaw, CARS[s.kind ?? '']?.color ?? k % 8);
      c.spot = i; this.spots.set(i, c.id);
    });
    const civil = [...this.npcs.values()].filter((n) => n.role === 'civil').length, wantCivil = Math.min(64, 22 + list.length * 8);
    for (let k = civil; k < Math.min(wantCivil, civil + 6); k++) {
      const p = list[Math.floor(this.rnd() * list.length)], opts = this.city.walk.map((w, i) => ({ w, i })).filter(({ w }) => { const d = dist(w, p); return d < 140 && !list.some((q) => dist(w, q) < 12); });
      if (!opts.length) break;
      const o = opts[Math.floor(this.rnd() * opts.length)], to = o.w.next[Math.floor(this.rnd() * 2)], q = this.city.walk[to], t = this.rnd();
      const at = { x: o.w.x + (q.x - o.w.x) * t, z: o.w.z + (q.z - o.w.z) * t };
      if (list.some((x) => dist(x, at) < 25)) continue;
      const n = this.person(at.x, at.z, 'civil'); n.node = o.i; n.to = to;
    }
    let miss = 0;
    const traffic = [...this.cars.values()].filter((c) => c.ai && !c.chase).length, wantCars = Math.min(44, 16 + list.length * 5);
    for (let k = traffic; k < Math.min(wantCars, traffic + 4); k++) {
      const [i, j] = this.corner(list[Math.floor(this.rnd() * list.length)], 2), d = Math.floor(this.rnd() * 4), off = this.rnd() < 0.6 ? 5.6 : 2;
      if (!canDrive(i, j, d)) { k--; if (++miss > 40) break; continue; }
      const s = 20 + this.rnd() * 60, at = this.lane(i, j, d, s, off);
      if (!near(at, 170) || near(at, 45) || [...this.cars.values()].some((c) => dist(c, at) < 14)) continue;
      const kind = TRAFFIC[Math.floor(this.rnd() * TRAFFIC.length)], c = this.spawnCar(kind, at.x, at.z, YAW[d]);
      c.ai = 1; c.v = 8; c.rail = { i, j, d, turn: d, s, off, bend: 0 }; c.rail.turn = this.choose(c.rail);
    }
    list.forEach((p) => this.police(p));
  }
  private person(x: number, z: number, role: Npc['role']): Npc {
    const skin = role === 'cop' ? COP_SKIN : role === 'thug' ? [4, 7, 5][Math.floor(this.rnd() * 3)] : CIVILIANS[Math.floor(this.rnd() * CIVILIANS.length)];
    const p = { x, z };
    this.city.collide(p, 0.2, 0.35);
    let node = 0, far = Infinity;
    this.city.walk.forEach((w, i) => { const d = dist(w, p); if (d < far) { far = d; node = i; } });
    const n: Npc = { id: this.nextId++, x: p.x, y: this.city.ground(p.x, p.z), z: p.z, yaw: this.rnd() * 6, skin, hp: role === 'cop' ? 90 : role === 'thug' ? 60 : 45, role, mood: 'walk', node, to: node, side: (this.rnd() - 0.5) * 1.8, speed: 1.2 + this.rnd() * 0.5, wait: 0, target: 0, next: 0, until: 0, stuck: 0, brave: this.rnd() < 0.3 };
    this.npcs.set(n.id, n);
    return n;
  }

  // ---------- движение по дорогам ----------
  private choose(r: Rail, goal?: { x: number; z: number }): number {
    const i = r.i + DX[r.d], j = r.j + DZ[r.d], opts = [r.d, (r.d + 1) % 4, (r.d + 3) % 4].filter((d) => canDrive(i, j, d));
    if (!opts.length) return (r.d + 2) % 4;
    if (goal) return opts.reduce((a, b) => (Math.hypot(line(i + DX[b]) - goal.x, line(j + DZ[b]) - goal.z) < Math.hypot(line(i + DX[a]) - goal.x, line(j + DZ[a]) - goal.z) ? b : a));
    // Направо сворачивают из правого ряда, налево из левого.
    const fit = opts.filter((d) => d === r.d || (r.off > 4) === (d === (r.d + 1) % 4)), l = fit.length ? fit : opts;
    return l.includes(r.d) && this.rnd() < 0.55 ? r.d : l[Math.floor(this.rnd() * l.length)];
  }

  private drive(c: Car, dt: number) {
    const prey = c.chase ? this.players.get(c.chase) : undefined, spec = CARS[c.kind];
    if (c.chase && (!prey || !prey.heat)) { c.chase = 0; c.siren = false; if (!c.rail) { c.ai = 0; c.idle = this.now; return; } }
    if (this.now < c.stuck) { c.v = 0; return; }
    if (prey) {
      const d = dist(c, prey);
      if (d < 75 && this.now - prey.seen > 700 && this.city.ray(c.x, 1.4, c.z, prey.x, prey.y + 1.4, prey.z) > 0.96) prey.seen = this.now;
      const pv = Math.abs(this.cars.get(prey.car)?.v ?? 0);
      if (d < 13 && pv < 5 && !prey.down) return this.dismount(c, prey);
      if (d < 34 || !c.rail) return this.hunt(c, prey, dt);
    }
    const r = c.rail!, max = Math.min(spec.top, prey ? 24 : c.kind === 'bus' ? 9 : 12.5);
    // Свободно ли впереди: смотрим на машины и людей в своём коридоре.
    let gap = 60;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), look = 5 + c.v * 1.3;
    const see = (o: { x: number; z: number }, half: number, wide: number) => { const dx = o.x - c.x, dz = o.z - c.z, a = dx * fx + dz * fz; if (a > 0 && a < look + 12 && Math.abs(dx * fz - dz * fx) < wide) gap = Math.min(gap, a - half - spec.len / 2); };
    for (const o of this.cars.values()) if (o !== c && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 50) see(o, CARS[o.kind].len / 2, 1.9);
    if (!prey) { for (const p of this.players.values()) if (!p.car && !p.down) see(p, 0.4, 1.6); for (const n of this.npcs.values()) if (n.mood !== 'ko') see(n, 0.4, 1.5); }
    const go = light(this.now), stop = PITCH - ROAD - 3;
    if (!r.bend && !prey && go !== r.d % 2 && r.s < stop + 1.5) gap = Math.min(gap, stop - r.s - spec.len / 2 + 2);
    let want = r.bend ? (r.turn === r.d ? max : 6.5) : r.turn !== r.d && r.s > 66 ? Math.max(6.5, max * 0.55) : max;
    want = Math.min(want, Math.max(0, (gap - 1.6) * 1.1));
    // Если кто-то долго перекрывает дорогу, объезжаем.
    c.dodge = want < 0.3 && gap < 3 && go === r.d % 2 ? c.dodge + dt : 0;
    if (c.dodge > 9) { this.cars.delete(c.id); return; }
    c.v += Math.max(-14 * dt, Math.min((prey ? 9 : 3.6) * dt, want - c.v));
    c.v = Math.max(0, c.v);
    r.s += c.v * dt;
    if (!r.bend) {
      const at = this.lane(r.i, r.j, r.d, r.s, r.off);
      this.place(c, at.x, at.z, YAW[r.d], dt);
      if (r.s >= PITCH - ROAD) { r.bend = 1; r.s -= PITCH - ROAD; }
      return;
    }
    // Перекрёсток: кривая от выезда с одной полосы до въезда на другую.
    const ni = r.i + DX[r.d], nj = r.j + DZ[r.d], a = this.lane(r.i, r.j, r.d, PITCH - ROAD, r.off), b = this.lane(ni, nj, r.turn, ROAD, r.off), len = Math.max(4, Math.hypot(b.x - a.x, b.z - a.z) * 1.1), t = Math.min(1, r.s / len);
    const m = r.d % 2 ? { x: a.x, z: b.z } : { x: b.x, z: a.z }, u = 1 - t;
    this.place(c, u * u * a.x + 2 * u * t * m.x + t * t * b.x, u * u * a.z + 2 * u * t * m.z + t * t * b.z, YAW[r.d] + wrap(YAW[r.turn] - YAW[r.d]) * t, dt);
    if (t >= 1) { const nd = r.turn; r.i = ni; r.j = nj; r.d = nd; r.s = ROAD; r.bend = 0; if (!canDrive(ni, nj, nd)) { this.cars.delete(c.id); return; } r.turn = this.choose(r, prey); }
  }
  private place(c: Car, x: number, z: number, yaw: number, dt: number) {
    // После толчка машина плавно возвращается в свою полосу.
    const k = dist(c, { x, z }) > 0.6 ? Math.min(1, dt * 4 + 0.05) : 1;
    c.x += (x - c.x) * k; c.z += (z - c.z) * k; c.yaw = wrap(c.yaw + wrap(yaw - c.yaw) * Math.min(1, dt * 12)); c.y = 0; c.pitch = c.roll = 0;
  }
  /** Погоня без дороги: рулит прямо на цель, об стены скользит. */
  private hunt(c: Car, p: Player, dt: number) {
    c.rail = undefined;
    const d = dist(c, p);
    if (d > 85) { this.cars.delete(c.id); return; }
    const back = c.dodge > 0;
    c.dodge -= dt;
    c.yaw = wrap(turn(c.yaw, Math.atan2(p.x - c.x, p.z - c.z) + (back ? 1 : 0), dt * 2.1));
    c.v += ((back ? -6 : Math.min(24, 7 + d * 0.7)) - c.v) * Math.min(1, dt * 2);
    const at = { x: c.x + Math.sin(c.yaw) * c.v * dt, z: c.z + Math.cos(c.yaw) * c.v * dt }, hit = this.city.collide(at, 0.2, 1.15).hit;
    for (const o of this.cars.values()) if (o !== c) { const k = dist(o, at); if (k < 2.6 && k > 0.01) { at.x += ((at.x - o.x) / k) * (2.6 - k); at.z += ((at.z - o.z) / k) * (2.6 - k); c.v *= 0.9; } }
    c.x = at.x; c.z = at.z; c.y = this.city.ground(c.x, c.z); c.pitch = c.roll = 0;
    if (hit > 0.02 && !back) { c.v *= 0.5; if (this.rnd() < 0.08) c.dodge = 1.1; }
  }
  private dismount(c: Car, p: Player) {
    c.v = 0; c.ai = 0; c.chase = 0; c.rail = undefined; c.idle = this.now;
    for (const s of starsOf(p.heat) > 2 ? [-1, 1] : [1]) { const n = this.person(c.x + Math.cos(c.yaw) * 1.9 * s, c.z - Math.sin(c.yaw) * 1.9 * s, 'cop'); n.target = p.id; n.mood = 'fight'; }
  }

  // ---------- пешеходы ----------
  private think(n: Npc, dt: number) {
    if (n.mood === 'ko') {
      if (this.now > n.until) { if (n.role === 'civil') { n.mood = 'walk'; n.hp = 45; n.speed = 1.3; n.target = 0; } else this.npcs.delete(n.id); }
      return;
    }
    if (n.mood === 'fight') return this.fight(n, dt);
    if (n.role === 'fare') return;
    if (n.wait > 0) { n.wait -= dt; return; }
    const scare = n.speed > 3 ? this.players.get(n.target) : undefined;
    if (n.speed > 3 && this.now > n.until) { n.speed = 1.3; n.target = 0; }
    const to = this.city.walk[n.to], from = this.city.walk[n.node], along = Math.atan2(to.x - from.x, to.z - from.z), gx = to.x + Math.cos(along) * n.side, gz = to.z - Math.sin(along) * n.side, d = Math.hypot(gx - n.x, gz - n.z);
    if (d < 0.7 || n.node === n.to) {
      const here = this.city.walk[n.to], cross = here.cross.filter((c) => light(this.now) === c.axis || scare);
      let next: number;
      if (scare) next = [...here.next, ...here.cross.map((c) => c.to)].reduce((a, b) => (dist(this.city.walk[b], scare) > dist(this.city.walk[a], scare) ? b : a));
      else if (cross.length && this.rnd() < 0.4) next = cross[Math.floor(this.rnd() * cross.length)].to;
      else { const f = here.next.filter((x) => x !== n.node); next = f[Math.floor(this.rnd() * f.length)] ?? here.next[0]; }
      n.node = n.to; n.to = next;
      if (!scare && this.rnd() < 0.12) n.wait = 2 + this.rnd() * 5;
      return;
    }
    this.step(n, gx, gz, n.speed, dt);
  }
  private step(n: Npc, gx: number, gz: number, speed: number, dt: number): number {
    n.yaw = wrap(turn(n.yaw, Math.atan2(gx - n.x, gz - n.z), dt * 7));
    const at = { x: n.x + Math.sin(n.yaw) * speed * dt, z: n.z + Math.cos(n.yaw) * speed * dt }, hit = this.city.collide(at, n.y, 0.32).hit;
    // Застрял у стены: обходим боком.
    if (hit > 0.01) { n.stuck += dt; const a = n.yaw + (n.id % 2 ? 1.4 : -1.4); at.x += Math.sin(a) * speed * dt; at.z += Math.cos(a) * speed * dt; this.city.collide(at, n.y, 0.32); } else n.stuck = Math.max(0, n.stuck - dt);
    n.x = at.x; n.z = at.z; n.y = this.city.ground(n.x, n.z);
    return hit;
  }
  private fight(n: Npc, dt: number) {
    const p = this.players.get(n.target);
    if (!p || p.down || (n.role === 'civil' && this.now > n.until) || (n.role === 'cop' && !p.heat)) { n.mood = 'walk'; n.speed = 1.3; n.target = n.role === 'thug' ? n.target : 0; n.to = n.node; return; }
    const d = dist(n, p), c = this.cars.get(p.car);
    if (n.role === 'thug' && d > 45) return;
    if (n.role === 'cop' && d < 70 && this.city.ray(n.x, n.y + 1.5, n.z, p.x, p.y + 1.4, p.z) > 0.96) p.seen = this.now;
    const armed = n.role === 'cop' && p.heat >= STARS[2];
    if (armed && d < 26 && d > 2 && this.city.ray(n.x, n.y + 1.5, n.z, p.x, p.y + 1.3, p.z) > 0.96) {
      n.yaw = Math.atan2(p.x - n.x, p.z - n.z);
      if (this.now > n.next) {
        n.next = this.now + 900 + this.rnd() * 700;
        const calm = 1 - Math.min(0.75, d / 40 + (c ? 0.25 : 0)), aim = n.yaw + (this.rnd() < calm ? 0 : (this.rnd() - 0.5) * 0.35), hit = this.shoot(n, aim, Math.atan2(p.y + 1.1 - n.y - 1.5, d), 60);
        if (hit.who && !('brave' in hit.who)) this.damage(hit.who, 8, 0);
        if (hit.car) { this.hurtCar(hit.car, 7); if (hit.car === c) this.damage(p, 3, 0); }
      }
      return;
    }
    if (d > 1.35) { this.step(n, p.x, p.z, n.role === 'cop' ? 5.9 : 5.1, dt); return; }
    n.yaw = Math.atan2(p.x - n.x, p.z - n.z);
    if (this.now > n.next && !(n.role === 'cop' && !armed)) { n.next = this.now + 900 + this.rnd() * 500; this.at(n, { k: 'swing', id: n.id, w: 'fist', hit: true }); if (!c) this.damage(p, n.role === 'thug' ? 7 : 5, 0); }
  }

  // ---------- магазины ----------
  private buy(p: Player, b: Buy, poi: string) {
    const at = this.city.pois.find((x) => x.id === poi);
    if (!b || !at || dist(at, p) > 7) return;
    if (poi.startsWith(INSIDE)) poi = poi.slice(INSIDE.length);
    const f = p.profile, can = (price: number) => { if (f.cash >= price) return true; this.toast(p, `Не хватает ${money(price - f.cash)}`); return false; };
    const shop = at.kind;
    if (!this.rules.guns && (b.what === 'ammo' || (b.what === 'gun' && b.id !== 'bat'))) return this.toast(p, 'Оружие сейчас выключено');
    if (b.what === 'gun' && shop === 'guns') { const w = Object.hasOwn(WEAPONS, b.id) ? WEAPONS[b.id] : null; if (w && w.price && !hasGun(f, b.id) && can(w.price)) { f.guns[b.id] = w.ammo ?? 1; this.pay(p, -w.price, w.name); p.w = b.id; } }
    else if (b.what === 'ammo' && shop === 'guns') { const w = Object.hasOwn(WEAPONS, b.id) ? WEAPONS[b.id] : null; if (w?.ammo && w.ammoPrice && hasGun(f, b.id) && f.guns[b.id]! < AMMO_MAX && can(w.ammoPrice)) { f.guns[b.id] = Math.min(AMMO_MAX, f.guns[b.id]! + w.ammo); this.pay(p, -w.ammoPrice, 'Патроны'); } }
    else if (b.what === 'armor' && shop === 'guns') { if (p.armor < 100 && can(ARMOR_PRICE)) { p.armor = 100; this.pay(p, -ARMOR_PRICE, 'Бронежилет'); } }
    else if (b.what === 'skin' && (shop === 'clothes' || (shop === 'home' && f.homes.includes(poi)))) { const s = SKINS[b.id]; if (!s || s.price < 0 || !fits(b.id, f.sex)) return; if (!f.skins.includes(b.id)) { if (shop !== 'clothes' || !can(s.price)) return; f.skins.push(b.id); this.pay(p, -s.price, s.name); } f.skin = b.id; p.dirty = true; }
    else if (b.what === 'car' && shop === 'dealer') { if (!DEALER.includes(b.id)) return; if (f.cars.length >= GARAGE_MAX) return this.toast(p, 'Гараж полон'); if (can(CARS[b.id].price)) { f.cars.push({ kind: b.id, color: PAINTS[b.color] ? b.color : 0 }); this.pay(p, -CARS[b.id].price, CARS[b.id].name); p.call = 0; if (!p.car) this.callCar(p, f.cars.length - 1); } }
    else if (b.what === 'food' && shop === 'cafe') { if (p.hp < 100 && can(2500)) { p.hp = Math.min(100, p.hp + 40); this.pay(p, -2500, 'Перекус'); } }
    else if (b.what === 'snack' && shop === 'shop') { const q = SNACKS.find((x) => x.id === b.id && x.shop === (poi === 'pharmacy' ? 'pharmacy' : 'market')); if (q && p.hp < 100 && can(q.price)) { p.hp = Math.min(100, p.hp + q.heal); this.pay(p, -q.price, q.name); } }
    else if (b.what === 'heal' && shop === 'hospital') { if (p.hp < 100 && can(8000)) { p.hp = 100; this.pay(p, -8000, 'Лечение'); } }
    else if ((b.what === 'repair' || b.what === 'paint') && shop === 'repair') {
      const c = this.cars.get(p.car);
      if (!c || p.seat) return this.toast(p, 'Заедь сюда на машине');
      if (b.what === 'repair' && c.hp < CARS[c.kind].hp && can(12_000)) { c.hp = CARS[c.kind].hp; c.boom = 0; this.pay(p, -12_000, 'Ремонт'); }
      if (b.what === 'paint' && PAINTS[b.color] && !CARS[c.kind].job && can(20_000)) {
        c.color = b.color; this.pay(p, -20_000, 'Покраска');
        if (c.owner === p.id) { const own = f.cars.find((o) => o.kind === c.kind); if (own) own.color = b.color; }
        // Перекрашенную машину не узнают, если полиция не смотрит.
        if (p.heat && this.now - p.seen > 3000) { p.heat = 0; this.toast(p, 'Полиция потеряла след', true); }
      }
    }
    else if (b.what === 'biz' && shop === 'biz' && b.id === poi) { const x = BIZ.find((q) => q.id === b.id); if (x && f.biz[x.id] === undefined && can(x.price)) { f.biz[x.id] = this.now; this.pay(p, -x.price, x.name); this.xp(p, 100); this.send(p.id, { t: 'big', title: 'Бизнес твой', text: `${x.name}: ${money(x.income)} в минуту`, good: true }); } }
    else if (b.what === 'till' && shop === 'biz' && b.id === poi) { const n = Math.floor(till(f, b.id, this.now) * this.rules.business); if (n > 0) { f.biz[b.id] = this.now; this.pay(p, n, 'Касса'); } }
    else if (b.what === 'home' && shop === 'home' && b.id === poi) { const h = HOMES.find((q) => q.id === b.id); if (h && !f.homes.includes(h.id) && can(h.price)) { f.homes.push(h.id); this.pay(p, -h.price, h.name); } else if (h) { p.hp = 100; p.dirty = true; this.toast(p, 'Ты отдохнул', true); } }
    p.dirty = true;
  }

  // ---------- работа и сюжет ----------
  private curb(from: { x: number; z: number }, min: number, max: number) {
    for (let k = 0; k < 80; k++) {
      const [i, j] = this.corner(from, Math.ceil(max / PITCH) + 1), d = Math.floor(this.rnd() * 4);
      if (!canDrive(i, j, d)) continue;
      const a = this.lane(i, j, d, 20 + this.rnd() * 56, 5.8), l = dist(a, from);
      if (l > min && l < max) return a;
    }
    return this.lane(4, 5, 0, 40, 5.8);
  }
  private begin(p: Player, t: Omit<Task, 'view' | 'start' | 'paid' | 'foes' | 'hp' | 'fare'>) {
    this.dropTask(p);
    p.task = { ...t, start: this.now, paid: 0, foes: [], hp: 0, fare: 0, view: { title: '', text: '', step: 0, of: t.of } };
  }
  private startJob(p: Player, id: JobId) {
    const at = this.city.pois.filter((x) => x.kind === id).reduce((a, b) => (dist(b, p) < dist(a, p) ? b : a));
    if (dist(at, p) > 8) return;
    if (id === 'race') {
      if (!p.car || p.seat) return this.toast(p, 'На гонку приезжай на машине');
      if (p.profile.cash < RACE_FEE) return this.toast(p, `Взнос ${money(RACE_FEE)}`);
      this.pay(p, -RACE_FEE, 'Взнос');
      if (at.id === 'drag') { this.begin(p, { kind: 'job', id, step: 0, of: 1, points: [{ x: STRIP.x0 + 480, z: STRIP.z }], until: this.now + 26_000 }); return this.show(p); }
      const points: { x: number; z: number }[] = [];
      let [i, j] = this.corner(p, 0), last = -1;
      while (points.length < 10) { const o = [0, 1, 2, 3].filter((d) => canDrive(i, j, d) && d !== (last + 2) % 4), d = o[Math.floor(this.rnd() * o.length)]; i += DX[d]; j += DZ[d]; last = d; points.push({ x: line(i), z: line(j) }); }
      this.begin(p, { kind: 'job', id, step: 0, of: 10, points, until: this.now + 95_000 });
    } else if (id === 'bus') this.begin(p, { kind: 'job', id, step: 0, of: 8, points: this.busStops, until: this.now + 420_000 });
    else if (id === 'courier') { const points: { x: number; z: number }[] = []; let a: { x: number; z: number } = p; for (let k = 0; k < 5; k++) points.push((a = this.curb(a, 90, 260))); this.begin(p, { kind: 'job', id, step: 0, of: 5, points, until: this.now + 330_000 }); }
    else this.begin(p, { kind: 'job', id, step: 0, of: 0, points: [this.curb(p, 60, 200)], until: 0 });
    this.show(p);
  }
  private startMission(p: Player) {
    const m = MISSIONS[p.profile.missions];
    if (!m || dist(this.city.poiById('story'), p) > 7) return;
    this.begin(p, { kind: 'mission', id: m.id, step: 0, of: m.steps.length, points: [], until: 0 });
    this.arm(p);
  }
  /** Готовит текущий шаг сюжета. */
  private arm(p: Player) {
    const t = p.task!, m = MISSIONS.find((x) => x.id === t.id)!, s = m.steps[t.step];
    t.until = 'time' in s && s.time ? this.now + s.time * 1000 : 0;
    if ('at' in s) t.points[t.step] = this.city.poiById(s.at);
    if (s.do === 'fight') { const a = this.city.poiById(s.at); for (let k = 0; k < s.n; k++) { const n = this.person(a.x + (this.rnd() - 0.5) * 9, a.z + 3 + this.rnd() * 7, 'thug'); n.role = 'thug'; n.wait = 1e9; t.foes.push(n.id); } }
    if (s.do === 'chase') { p.heat = Math.max(p.heat, STARS[s.stars - 1] + 30); p.seen = this.now; p.dirty = true; }
    this.show(p);
  }
  private show(p: Player) {
    const t = p.task!, at = t.points[t.kind === 'job' && t.id === 'taxi' ? t.points.length - 1 : t.step];
    if (t.kind === 'org') {
      const o = ORGS[t.id as OrgId], s = t.steps![t.step], left = s.sec && t.hold ? `: ${Math.ceil(s.sec - t.hold)}` : '';
      t.view = { title: `${o.short}: вызов`, text: s.text + left, step: t.step, of: t.of, x: s.x, z: s.z, r: s.do === 'fight' ? 12 : 5, car: s.car ? o.car : undefined, fx: s.fx === 'fire' ? 'fire' : undefined };
    } else if (t.kind === 'mission') {
      const m = MISSIONS.find((x) => x.id === t.id)!, s = m.steps[t.step];
      t.view = { title: m.name, text: s.text, step: t.step, of: t.of, until: t.until || undefined, x: at?.x, z: at?.z, r: s.do === 'fight' ? 12 : 5, car: 'car' in s ? s.car : undefined };
    } else {
      const j = JOBS[t.id as JobId], text = t.id === 'taxi' ? (t.fare ? 'Отвези пассажира' : 'Забери пассажира') : t.id === 'courier' ? 'Доставь посылку' : t.id === 'bus' ? 'Остановись на остановке' : 'Следующая точка';
      if (t.id === 'taxi' && !t.fare && !t.foes.length) { const side = this.person(at.x, at.z, 'fare'); t.foes.push(side.id); }
      t.view = { title: j.name, text, step: t.step, of: t.of, until: t.until || undefined, x: at.x, z: at.z, r: t.id === 'race' ? 11 : 7, car: j.needs?.[0] };
    }
    this.send(p.id, { t: 'task', task: t.view });
  }
  private dropTask(p: Player) {
    if (!p.task) return;
    for (const id of p.task.foes) this.npcs.delete(id);
    p.task = undefined;
    this.send(p.id, { t: 'task', task: null });
  }
  private fail(p: Player, why: string) { const t = p.task!; this.dropTask(p); this.send(p.id, { t: 'big', title: t.kind === 'org' ? 'Вызов сорван' : t.kind === 'job' ? 'Работа сорвана' : 'Задание провалено', text: why, good: false }); }

  private follow(p: Player, t: Task) {
    if (t.until && this.now > t.until) return this.fail(p, 'Время вышло');
    if (t.kind === 'org') return this.serve(p, t);
    const c = this.cars.get(p.car), drives = !!c && p.seat === 0, slow = !c || Math.abs(c.v) < 4;
    if (t.kind === 'mission') {
      const m = MISSIONS.find((x) => x.id === t.id)!, s = m.steps[t.step], at = t.points[t.step];
      let done = false;
      if (s.do === 'go') done = dist(at, p) < 5;
      else if (s.do === 'drive') done = drives && (!s.car || c!.kind === s.car) && dist(at, p) < 12;
      else if (s.do === 'get') done = drives && c!.kind === s.car;
      else if (s.do === 'chase') done = !p.heat;
      else {
        const left = t.foes.filter((id) => this.npcs.has(id) && this.npcs.get(id)!.mood !== 'ko');
        if (dist(at, p) < 20 && !p.car) for (const id of left) { const n = this.npcs.get(id)!; if (n.mood !== 'fight') { n.mood = 'fight'; n.target = p.id; } }
        done = !left.length;
      }
      if (!done) return;
      if (++t.step < t.of) return this.arm(p);
      p.profile.missions = Math.max(p.profile.missions, MISSIONS.indexOf(m) + 1);
      this.dropTask(p);
      this.pay(p, m.cash); this.xp(p, m.xp);
      this.send(p.id, { t: 'big', title: 'Задание выполнено', text: `${m.name}: +${money(m.cash)}, +${m.xp} опыта`, good: true });
      return;
    }
    const at = t.points[t.id === 'taxi' ? t.points.length - 1 : t.step], d = dist(at, p);
    if (d > (t.id === 'race' ? 13 : 8) || (JOBS[t.id as JobId].needs && (!drives || !JOBS[t.id as JobId].needs!.includes(c!.kind))) || (t.id === 'race' ? !drives : !slow)) return;
    if (t.id === 'taxi') {
      if (!t.fare) { for (const id of t.foes) this.npcs.delete(id); t.foes = []; t.fare = 1; t.hp = c!.hp; const to = this.curb(at, 150, 420); t.start = this.now; t.points = [at, to]; return this.show(p); }
      const sum = 2500 + dist(t.points[0], t.points[1]) * 45, tip = c!.hp >= t.hp - 3 ? sum * 0.25 : 0;
      this.pay(p, this.wage(p, sum + tip), tip ? 'Поездка с чаевыми' : 'Поездка'); this.xp(p, 25); p.profile.stats.jobs++;
      const n = this.person(p.x + Math.cos(c!.yaw) * 2.2, p.z - Math.sin(c!.yaw) * 2.2, 'civil'); n.wait = 1;
      t.fare = 0; t.step++; t.points = [this.curb(p, 60, 200)];
      return this.show(p);
    }
    t.step++;
    if (t.id === 'courier') { this.pay(p, this.wage(p, 9000), 'Доставлено'); this.xp(p, 15); }
    if (t.id === 'bus') { this.pay(p, this.wage(p, 7000), 'Остановка'); this.xp(p, 12); }
    if (t.step < t.of) return this.show(p);
    const left = Math.max(0, (t.until - this.now) / 1000), bonus = this.wage(p, t.id === 'race' ? (t.of > 1 ? 45_000 + left * 1600 : 12_000 + left * 2500) : t.id === 'courier' ? 10_000 + left * 120 : 20_000);
    this.dropTask(p); p.profile.stats.jobs++;
    this.pay(p, bonus); this.xp(p, t.id === 'race' ? 90 : 60);
    this.send(p.id, { t: 'big', title: t.id === 'race' ? 'Финиш' : 'Смена окончена', text: `Премия ${money(bonus)}`, good: true });
  }

  // ---------- госслужба ----------
  private orgAct(p: Player, what: string, id?: OrgId) {
    const f = p.profile, mine = f.org ? ORGS[f.org] : null, at = (o: OrgId) => dist(this.city.poiById(ORGS[o].poi), p) < 7;
    if (inRealm(p.x) || inRoom(p.x)) return this.toast(p, 'Сначала выйди на улицу');
    if (what === 'join') {
      if (!isOrg(id) || !at(id) || f.org === id) return;
      if (f.org) return this.toast(p, `Сначала уволься: ты служишь в «${mine!.name}»`);
      if (level(f.xp).level < ORGS[id].level) return this.toast(p, `Берут с ${ORGS[id].level} уровня`);
      if (starsOf(p.heat)) return this.toast(p, 'С розыском на службу не берут');
      f.org = id; f.orgXp = 0; p.dirty = true; return this.send(p.id, { t: 'big', title: ORGS[id].name, text: `Тебя приняли на службу. Звание: ${ORGS[id].ranks[0].toLowerCase()}`, good: true });
    }
    if (!f.org || !mine) return;
    if (what === 'leave') { this.offDuty(p); f.org = ''; f.orgXp = 0; p.dirty = true; return this.toast(p, 'Ты уволился со службы'); }
    if (what === 'duty') {
      if (p.duty) { this.offDuty(p); return this.toast(p, 'Смена окончена'); }
      if (!at(f.org)) return this.toast(p, 'Смену начинают в здании своей организации');
      if (starsOf(p.heat)) return this.toast(p, 'С розыском на смену нельзя');
      p.duty = true; p.payAt = this.now + PAY_EVERY; p.dirty = true; return this.toast(p, `Смена началась. ${CARS[mine.car].name} ждёт на парковке`, true);
    }
    if (!p.duty) return this.toast(p, 'Сначала выйди на смену');
    if (what === 'call') { if (p.task) return this.toast(p, 'Сначала закончи текущее задание'); return this.call(p, f.org); }
    if (what === 'help') return this.help(p, f.org);
  }
  private offDuty(p: Player) { if (p.task?.kind === 'org') this.dropTask(p); p.duty = false; p.dirty = true; }
  /** Собирает случайный вызов из шагов. */
  private call(p: Player, id: OrgId) {
    const base = this.city.poiById(ORGS[id].poi), spot = (min = 120, max = 380) => { const s = this.curb(p, min, max), q = this.nearWalk(s); return { x: q.x, z: q.z }; }, home = (text: string, car = true): OrgStep => ({ do: 'base', text, x: base.x, z: base.z, car });
    let steps: OrgStep[];
    if (id === 'police') steps = [{ do: 'fight', n: 2 + rankOf(p.profile.orgXp) % 3, text: 'Утихомирь хулиганов', ...spot() }, home('Вернись в отдел с рапортом', false)];
    else if (id === 'med') steps = [{ do: 'hold', sec: 5, foot: true, fx: 'patient', text: 'Выйди и помоги пострадавшему', ...spot() }, home('Отвези его в больницу на скорой')];
    else if (id === 'fire') steps = [{ do: 'hold', sec: 9, foot: true, fx: 'fire', text: 'Подойди и потуши пожар', ...spot() }, home('Вернись в часть на служебной машине')];
    else if (id === 'akimat') { const l = this.city.pois.filter((q) => ['biz', 'cafe', 'dealer', 'repair', 'clothes', 'guns'].includes(q.kind) && !q.id.includes(':') && Math.abs(q.x) < HALF && Math.abs(q.z) < HALF).map((q) => ({ q, k: this.rnd() })).sort((a, b) => a.k - b.k).slice(0, 3); steps = [...l.map(({ q }): OrgStep => ({ do: 'hold', sec: 4, foot: true, text: `Проверь документы: ${q.name}`, x: q.x, z: q.z })), home('Сдай отчёт в акимате', false)]; }
    else { const d = this.city.poiById('depot'), a = this.nearLaneTo(d), b = this.curb(d, 150, 480); steps = [{ do: 'hold', sec: 4, car: true, text: 'Загрузи тягач у склада', x: a.x, z: a.z }, { do: 'hold', sec: 4, car: true, text: 'Доставь груз на объект', x: b.x, z: b.z }, home('Верни тягач в часть', false)]; }
    this.begin(p, { kind: 'org', id, step: 0, of: steps.length, points: [], until: 0 }); p.task!.steps = steps; this.arrange(p);
  }
  private nearWalk(s: { x: number; z: number }) { return this.city.walk.reduce((a, b) => (dist(b, s) < dist(a, s) ? b : a)); }
  private nearLaneTo(s: { x: number; z: number }) { let best = this.lane(4, 5, 0, 40, 5.8), far = Infinity; for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) for (let d = 0; d < 4; d++) if (canDrive(i, j, d)) { const a = this.lane(i, j, d, 48, 5.8), k = dist(a, s); if (k < far) { far = k; best = a; } } return best; }
  private arrange(p: Player) {
    const t = p.task!, s = t.steps![t.step]; t.hold = 0; t.beat = this.now;
    if (s.do === 'fight') for (let k = 0; k < (s.n ?? 2); k++) { const n = this.person(s.x + (this.rnd() - 0.5) * 5, s.z + (this.rnd() - 0.5) * 5, 'thug'); n.wait = 1e9; t.foes.push(n.id); }
    if (s.fx === 'patient') { const n = this.person(s.x, s.z, 'civil'); n.mood = 'ko'; n.until = this.now + 3_600_000; t.foes.push(n.id); }
    this.show(p);
  }
  private serve(p: Player, t: Task) {
    const o = ORGS[t.id as OrgId], s = t.steps![t.step], c = this.cars.get(p.car), dt = Math.min(0.2, (this.now - (t.beat ?? this.now)) / 1000), slow = !c || Math.abs(c.v) < 4; t.beat = this.now;
    const near = dist(s, p) < (s.do === 'base' ? 14 : p.car ? 9 : 4.5) && slow && (!s.car || (c?.kind === o.car && p.seat === 0)) && (!s.foot || !p.car); let done = false;
    if (s.do === 'fight') { const left = t.foes.filter((id) => this.npcs.has(id) && this.npcs.get(id)!.mood !== 'ko'); if (dist(s, p) < 18 && !p.car) for (const id of left) { const n = this.npcs.get(id)!; if (n.mood !== 'fight') { n.mood = 'fight'; n.target = p.id; } } done = !left.length; }
    else if (s.do === 'hold') { const was = Math.ceil((s.sec ?? 3) - (t.hold ?? 0)); if (near) t.hold = (t.hold ?? 0) + dt; done = (t.hold ?? 0) >= (s.sec ?? 3); if (!done && near && Math.ceil((s.sec ?? 3) - t.hold!) !== was) this.show(p); }
    else done = near;
    if (!done) return;
    if (s.fx === 'patient') { for (const id of t.foes) this.npcs.delete(id); t.foes = []; }
    if (++t.step < t.of) return this.arrange(p);
    this.dropTask(p); p.profile.stats.jobs++; this.pay(p, this.wage(p, o.call * (1 + rankOf(p.profile.orgXp) * 0.35)), 'Вызов выполнен'); this.xp(p, 45); this.merit(p, 12);
  }
  private merit(p: Player, n: number) {
    const f = p.profile, was = rankOf(f.orgXp); f.orgXp += n; p.dirty = true; const now = rankOf(f.orgXp);
    if (now > was && f.org) this.send(p.id, { t: 'big', title: 'Новое звание', text: `${ORGS[f.org].name}: ${ORGS[f.org].ranks[now].toLowerCase()}`, good: true });
  }
  /** G на смене: полицейский задерживает, врач лечит. */
  private help(p: Player, id: OrgId) {
    if (p.car || (id !== 'police' && id !== 'med')) return;
    const ok = (o: Player) => o !== p && !o.down && dist(o, p) < 3.2 && this.now > (p.helped.get(o.id) ?? 0) && (id === 'police' ? starsOf(o.heat) > 0 && Math.abs(this.cars.get(o.car)?.v ?? 0) < 2 : o.hp < 95), o = [...this.players.values()].filter(ok).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!o) return this.toast(p, id === 'police' ? 'Рядом нет игроков в розыске' : 'Рядом некого лечить');
    p.helped.set(o.id, this.now + 60_000);
    if (id === 'police') { const stars = starsOf(o.heat); this.toast(o, `Тебя задержал ${p.name}`); this.fall(o, true); this.pay(p, this.wage(p, 6000 * stars), 'Задержание'); this.xp(p, 30); this.merit(p, 8); }
    else { o.hp = Math.min(100, o.hp + 60); o.dirty = true; this.toast(o, `${p.name} вылечил тебя`, true); this.pay(p, this.wage(p, 2500), 'Лечение'); this.merit(p, 3); }
  }

  // ---------- что видит игрок ----------
  private at(o: { x: number; z: number }, f: Fx) { this.fx.push({ ...f, ax: o.x, az: o.z }); }
  drain() { const f = this.fx; this.fx = []; return f; }

  *entities(): Generator<{ pos: Pos; info: Info }> {
    const r = Math.round, pos = (e: Body): Pos => [e.id, r(e.x * 100), r(e.y * 100), r(e.z * 100), r(e.yaw * 100)], tilt = (c: Car): Pos => { const p = pos(c), a = r(c.pitch * 100), b = r(c.roll * 100); return a || b ? [p[0], p[1], p[2], p[3], p[4], a, b] : p; };
    for (const c of this.cars.values()) {
      const info: CarInfo = { id: c.id, k: 'c', kind: c.kind, color: c.color, hp: Math.ceil((c.hp / CARS[c.kind].hp) * 4), driver: this.players.has(c.seats[0]) ? c.seats[0] : c.ai ? -1 : 0, siren: c.siren, owner: c.owner || undefined };
      yield { pos: tilt(c), info };
    }
    for (const p of this.players.values()) {
      const info: PersonInfo = { id: p.id, k: 'p', player: true, name: p.name, skin: this.look(p), tag: p.duty && p.profile.org ? `${ORGS[p.profile.org].short}, ${ORGS[p.profile.org].ranks[rankOf(p.profile.orgXp)].toLowerCase()}` : undefined, hp: Math.ceil(p.hp / 5) * 5, w: p.w, car: p.car, seat: p.seat, mood: p.down && !p.busted ? 'ko' : p.aim ? (inRealm(p.x) ? 'block' : 'aim') : 'walk', cold: (inRealm(p.x) && p.cold > this.now) || undefined, stars: starsOf(p.heat), role: p.role === 'player' ? undefined : p.role, emote: p.emote };
      yield { pos: pos(p), info };
    }
    for (const n of this.npcs.values()) {
      const armed = n.role === 'cop' && n.mood === 'fight' && (this.players.get(n.target)?.heat ?? 0) >= STARS[2];
      const info: PersonInfo = { id: n.id, k: 'p', skin: n.skin, hp: 100, w: armed ? 'pistol' : 'fist', car: 0, seat: 0, mood: n.mood === 'fight' && armed ? 'aim' : n.mood, cop: n.role === 'cop' || undefined, emote: ['', 0] };
      yield { pos: pos(n), info };
    }
  }
}

/** Что уже отправлено одному игроку. Шлём только изменения и только то, что рядом. */
export class View {
  private known = new Map<number, { pos: string; info: string }>();
  diff(all: { pos: Pos; info: Info; json: string }[], me: { id: number; x: number; z: number }): { p: Pos[]; i?: Info[]; g?: number[] } {
    const p: Pos[] = [], i: Info[] = [], g: number[] = [], seen = new Set<number>();
    for (const e of all) {
      const old = this.known.get(e.pos[0]), far = Math.hypot(e.pos[1] / 100 - me.x, e.pos[3] / 100 - me.z);
      if (far > (old ? VIEW + 15 : VIEW)) continue;
      const pos = e.pos.join();
      seen.add(e.pos[0]);
      if (!old || old.info !== e.json) i.push(e.info);
      if (!old || old.pos !== pos) p.push(e.pos);
      this.known.set(e.pos[0], { pos, info: e.json });
    }
    for (const id of this.known.keys()) if (!seen.has(id)) { g.push(id); this.known.delete(id); }
    return { p, ...(i.length && { i }), ...(g.length && { g }) };
  }
}
