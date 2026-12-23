import { CENTER, type World } from '../shared/world';
import { Arena, SPAWNS } from './arena';
import { addXp, DUMMY_MAX_LEVEL, freshProfile, learn, progress, XP, type Profile } from './profile';
import { SHOT_GRAVITY, SHOT_LIFE_MS, SHOT_SPEED, stepShot, type Shot } from './shot';
import { buy, collectAway, deed, forge, gain, income, rebirth, type Deed, type Gear } from './tycoon';
import { derive, type Stats } from './skills';

export const SAFE_RADIUS = 9;
export const THROW_MS = 2_000;
/** Ульта «Вихрь»: копится от нанесённого и полученного урона. */
export const RAGE_MAX = 100;
export const ULT_RADIUS = 4.6;
const ULT_DAMAGE = 38;
export const DOWN_MS = 3_500;
const SHIELD_MS = 2_500;
const REGEN_DELAY_MS = 6_000;
const PEACE_DELAY_MS = 8_000;
const COMBO_MS = 2_500;
const SECOND_WIND_MS = 60_000;
const FARM_MS = 60_000;
const DUMMY_HP = 60;
const DUMMY_RESET_MS = 4_000;
/** Половина угла удара клинком. */
const ARC = 0.95;

export const DUMMY_SPOTS: [number, number][] = [[13, 5], [15, 8], [12, 11]];
export const isSafe = (x: number, z: number) => Math.hypot(x - CENTER, z - CENTER) < SAFE_RADIUS;

/** То, что бою нужно знать об игроке; остальное его не касается. */
export interface Actor { id: number; x: number; y: number; z: number; yaw: number }

export interface Vitals {
  hp: number; maxHp: number; level: number;
  down: boolean; peace: boolean; safe: boolean; shield: boolean;
  kills: number; deaths: number;
  /** растёт с каждым замахом: по нему клиенты запускают анимацию */
  swing: number;
  rage: number;
  blade: number;
  rebirths: number;
}

/** Событие боя для клиентов. Манекены имеют отрицательные id: −1, −2, −3. */
export type Fx =
  | { k: 'hit'; id: number; by: number; dmg: number; big: boolean; kx: number; kz: number }
  | { k: 'shot'; shot: Shot }
  | { k: 'end'; shot: number; x: number; y: number; z: number }
  | { k: 'down'; id: number; by: number }
  | { k: 'spawn'; id: number; x: number; y: number; z: number; stay?: boolean }
  | { k: 'wind'; id: number }
  | { k: 'rebirth'; id: number }
  | { k: 'ult'; id: number }
  | { k: 'level'; id: number; level: number };

interface Fighter {
  profile: Profile; stats: Stats; v: Vitals;
  attackAt: number; throwAt: number; hurtAt: number; foughtAt: number; shieldUntil: number;
  downUntil: number; windAt: number; combo: number; comboAt: number;
  /** когда кого вынес: против накрутки опыта на одном друге */
  farmed: Map<number, number>;
}
interface Dummy { id: number; x: number; y: number; z: number; hp: number; resetAt: number }
interface Flying extends Shot { dmg: number; born: number }

export interface CombatHooks {
  /** разговаривает: не может ни бить, ни получать */
  busy: (id: number) => boolean;
  hasCompanion: (id: number) => boolean;
  onDown: (id: number) => void;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Весь бой считает сервер: клиент присылает только «бью туда» и «бросаю туда». */
export class CombatSim {
  private fighters = new Map<number, Fighter>();
  private players = new Map<number, Actor>();
  readonly dummies: Dummy[];
  private shots: Flying[] = [];
  private fx: Fx[] = [];
  private nextShot = 1;
  readonly arena: Arena;
  private now = 0;
  private paidAt = 0;
  /** чьи профили изменились с прошлой отправки */
  readonly dirty = new Set<number>();

  constructor(private w: World, private hooks: CombatHooks) {
    this.arena = new Arena(w, (ids) => ids.forEach((id, i) => this.place(id, i)), (id) => { this.reward(id, XP.arena); this.deed(id, 'arena'); });
    this.dummies = DUMMY_SPOTS.map(([x, z], i) => ({ id: -1 - i, ...w.freeSpot(CENTER + x, CENTER + z), hp: DUMMY_HP, resetAt: 0 }));
  }

  join(id: number, profile: Profile = freshProfile(), awayMs = 0) {
    collectAway(profile.eco, awayMs);
    const stats = derive(profile.skills, profile.eco.gear);
    this.fighters.set(id, {
      profile, stats,
      v: { hp: stats.maxHp, maxHp: stats.maxHp, level: progress(profile.xp).level, down: false, peace: false, safe: true, shield: false, kills: 0, deaths: 0, swing: 0, rage: 0, blade: profile.eco.gear.blade, rebirths: profile.eco.rebirths },
      attackAt: 0, throwAt: 0, hurtAt: -1e9, foughtAt: -1e9, shieldUntil: 0, downUntil: 0, windAt: -1e9, combo: 0, comboAt: 0, farmed: new Map(),
    });
    this.dirty.add(id);
  }

  /** B: войти на арену или вернуться на площадь. */
  toggleArena(id: number, now: number) {
    const f = this.fighters.get(id);
    if (!f || f.v.down || this.hooks.busy(id)) return;
    if (this.arena.has(id)) this.arena.leave(id, now);
    else if (now - f.foughtAt < PEACE_DELAY_MS) return;
    else this.arena.join(id, now);
    this.hooks.onDown(id);
    this.place(id, Math.floor(Math.random() * SPAWNS));
  }

  /** Вылечить и поставить на точку появления: на арене или на площади. */
  private place(id: number, slot: number) {
    const f = this.fighters.get(id), p = this.players.get(id);
    if (!f || !p) return;
    const a = Math.random() * 6.28;
    Object.assign(p, this.arena.has(id) ? this.arena.spawn(slot) : this.w.freeSpot(CENTER + Math.sin(a) * 4, CENTER + Math.cos(a) * 4));
    f.v.down = false;
    f.v.hp = f.v.maxHp;
    f.shieldUntil = this.now + SHIELD_MS;
    this.fx.push({ k: 'spawn', id, x: p.x, y: p.y, z: p.z });
  }

  /** Спутница подняла на ноги: встаём на месте с 40% здоровья. */
  revive(id: number) {
    const f = this.fighters.get(id), p = this.players.get(id);
    if (!f || !p || !f.v.down) return;
    f.v.down = false;
    f.v.hp = f.v.maxHp * 0.4;
    f.shieldUntil = this.now + SHIELD_MS;
    this.fx.push({ k: 'spawn', id, x: p.x, y: p.y, z: p.z, stay: true });
  }

  leave(id: number) { this.arena.leave(id, this.now); this.fighters.delete(id); this.dirty.delete(id); }
  vitals(id: number) { return this.fighters.get(id)?.v; }
  profile(id: number) { return this.fighters.get(id)?.profile; }
  isDown(id: number) { return !!this.fighters.get(id)?.v.down; }
  drain(): Fx[] { const f = this.fx; this.fx = []; return f; }

  attack(p: Actor, yaw: number, now: number, players: Map<number, Actor>): boolean {
    const f = this.fighters.get(p.id);
    if (!f || !this.canAct(p.id) || now < f.attackAt) return false;
    // 10% запаса: пакеты приходят неравномерно.
    f.attackAt = now + f.stats.meleeMs * 0.9;
    f.v.swing++;
    f.shieldUntil = 0;
    let hits = 0;
    for (const t of this.targets(p.id, players)) {
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      if (d > f.stats.range || Math.abs(t.y - p.y) > 1.9 || (d > 0.6 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) > ARC)) continue;
      if (!this.clear(p.x, p.y + 1.1, p.z, t.x, t.y + 1.1, t.z)) continue;
      this.deed(p.id, 'hit');
      f.combo = now - f.comboAt < COMBO_MS ? f.combo + 1 : 1;
      f.comboAt = now;
      const big = f.stats.triple && f.combo % 3 === 0;
      const push = big ? 13 : 7.5;
      this.damage(t.id, p.id, f.stats.melee * (big ? 1.6 : 1), big, (d > 0.05 ? dx / d : Math.sin(yaw)) * push, (d > 0.05 ? dz / d : Math.cos(yaw)) * push, now);
      if (++hits >= 2) break;
    }
    return true;
  }

  throwParcel(p: Actor, yaw: number, pitch: number, now: number, players: Map<number, Actor>): boolean {
    const f = this.fighters.get(p.id);
    if (!f || !this.canAct(p.id) || now < f.throwAt) return false;
    f.throwAt = now + THROW_MS * 0.95;
    f.shieldUntil = 0;
    const up = Math.max(-0.6, Math.min(1, pitch));
    const x = p.x + Math.sin(yaw) * 0.5, y = p.y + 1.35, z = p.z + Math.cos(yaw) * 0.5;
    let v = { vx: Math.sin(yaw) * Math.cos(up) * SHOT_SPEED, vy: Math.sin(up) * SHOT_SPEED, vz: Math.cos(yaw) * Math.cos(up) * SHOT_SPEED };
    // Лёгкая помощь в прицеливании: камера от третьего лица закрывает прицел самим героем.
    let best = 0.22;
    for (const t of this.targets(p.id, players)) {
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz), off = Math.abs(wrap(Math.atan2(dx, dz) - yaw));
      if (d > 24 || d < 1 || off > best || !this.clear(x, y, z, t.x, t.y + 1.1, t.z)) continue;
      best = off;
      const time = d / SHOT_SPEED;
      v = { vx: dx / time, vy: (t.y + 1 - y + 0.5 * SHOT_GRAVITY * time * time) / time, vz: dz / time };
    }
    const shot: Flying = { id: this.nextShot++, by: p.id, x, y, z, ...v, dmg: f.stats.throwDamage, born: now };
    this.shots.push(shot);
    const { dmg: _dmg, born: _born, ...open } = shot;
    void _dmg; void _born;
    this.fx.push({ k: 'shot', shot: open });
    return true;
  }

  /** Вихрь: бьёт всех вокруг, но не сквозь стены. */
  ult(p: Actor, now: number, players: Map<number, Actor>): boolean {
    const f = this.fighters.get(p.id);
    if (!f || !this.canAct(p.id) || f.v.rage < RAGE_MAX) return false;
    f.v.rage = 0;
    f.shieldUntil = 0;
    this.fx.push({ k: 'ult', id: p.id });
    for (const t of this.targets(p.id, players)) {
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      if (d > ULT_RADIUS || Math.abs(t.y - p.y) > 3 || !this.clear(p.x, p.y + 1.1, p.z, t.x, t.y + 1.1, t.z)) continue;
      this.damage(t.id, p.id, ULT_DAMAGE, true, (d > 0.05 ? dx / d : 1) * 15, (d > 0.05 ? dz / d : 0) * 15, now);
    }
    f.v.rage = 0;
    return true;
  }

  setPeace(id: number, on: boolean, now: number): boolean {
    const f = this.fighters.get(id);
    if (!f || f.v.down || now - f.foughtAt < PEACE_DELAY_MS) return false;
    f.v.peace = on;
    return true;
  }

  learn(id: number, skill: string) {
    const f = this.fighters.get(id);
    if (f && learn(f.profile, skill)) this.refresh(id, f);
  }

  /** Сброс навыков бесплатный, но не посреди драки. */
  respec(id: number, now: number) {
    const f = this.fighters.get(id);
    if (!f || now - f.foughtAt < PEACE_DELAY_MS) return;
    f.profile.skills = {};
    this.refresh(id, f);
  }

  /** Дело из контракта. Вместе с ним капают и обычные ветрики. */
  deed(id: number, d: Deed) {
    const f = this.fighters.get(id);
    if (!f) return;
    if (d === 'ko' || d === 'ride' || d === 'arena') gain(f.profile.eco, 20 + income(f.profile.eco) * 20);
    const paid = deed(f.profile.eco, d);
    if (paid) this.reward(id, XP.contract * paid);
    this.dirty.add(id);
  }

  buy(id: number, i: number, n: number) { const f = this.fighters.get(id); if (f && buy(f.profile.eco, i, n)) this.dirty.add(id); }

  forge(id: number, g: Gear) {
    const f = this.fighters.get(id);
    if (!f || !forge(f.profile.eco, g)) return;
    f.v.blade = f.profile.eco.gear.blade;
    this.refresh(id, f);
  }

  rebirth(id: number) {
    const f = this.fighters.get(id);
    if (!f || !rebirth(f.profile.eco)) return;
    f.v.rebirths = f.profile.eco.rebirths;
    this.dirty.add(id);
    this.fx.push({ k: 'rebirth', id });
  }

  reward(id: number, xp: number) {
    const f = this.fighters.get(id);
    if (!f) return;
    const up = addXp(f.profile, xp * (1 + f.profile.eco.rebirths * 0.05));
    this.dirty.add(id);
    if (!up) return;
    f.v.level = progress(f.profile.xp).level;
    if (!f.v.down) f.v.hp = f.v.maxHp;
    this.fx.push({ k: 'level', id, level: f.v.level });
  }

  /** Опыт за каждый квест даётся один раз. */
  claimQuest(id: number, quest: string) {
    const f = this.fighters.get(id);
    if (!f || f.profile.claimed.includes(quest)) return;
    f.profile.claimed.push(quest);
    gain(f.profile.eco, 200 + income(f.profile.eco) * 120);
    this.reward(id, XP.quest);
  }

  update(dt: number, now: number, players: Map<number, Actor>) {
    this.now = now;
    this.players = players;
    this.arena.update(now);
    const pay = now - this.paidAt > 2_000;
    if (pay) this.paidAt = now;
    for (const [id, f] of this.fighters) {
      const p = players.get(id);
      if (!p) continue;
      const eco = f.profile.eco;
      gain(eco, income(eco) * dt);
      if (pay && income(eco) > 0) this.dirty.add(id);
      if (f.v.down && now >= f.downUntil) {
        this.place(id, Math.floor(Math.random() * SPAWNS));
      }
      f.v.safe = isSafe(p.x, p.z);
      f.v.shield = now < f.shieldUntil;
      if (!f.v.down && f.v.hp < f.v.maxHp && now - f.hurtAt > REGEN_DELAY_MS) f.v.hp = Math.min(f.v.maxHp, f.v.hp + f.stats.regen * dt);
    }
    for (const d of this.dummies) if (d.hp <= 0 && now >= d.resetAt) d.hp = DUMMY_HP;
    this.shots = this.shots.filter((s) => this.fly(s, dt, now, players));
  }

  private fly(s: Flying, dt: number, now: number, players: Map<number, Actor>): boolean {
    const steps = Math.max(1, Math.ceil(dt * 120));
    const end = () => { this.fx.push({ k: 'end', shot: s.id, x: s.x, y: s.y, z: s.z }); return false; };
    if (now - s.born > SHOT_LIFE_MS) return end();
    const targets = this.targets(s.by, players);
    for (let i = 0; i < steps; i++) {
      stepShot(s, dt / steps);
      if (s.y < 0 || this.w.get(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z))) return end();
      for (const t of targets) {
        if (Math.hypot(s.x - t.x, s.z - t.z) > 0.6 || s.y < t.y - 0.1 || s.y > t.y + 2) continue;
        const v = Math.hypot(s.vx, s.vz) || 1;
        this.deed(s.by, 'parcel');
        this.damage(t.id, s.by, s.dmg, false, (s.vx / v) * 6, (s.vz / v) * 6, now);
        return end();
      }
    }
    return true;
  }

  private canAct(id: number) {
    const f = this.fighters.get(id);
    return !!f && !f.v.down && !this.hooks.busy(id);
  }

  /** Кого этот игрок может ударить. Мирный режим и площадь защищают обе стороны. */
  private targets(by: number, players: Map<number, Actor>): Actor[] {
    const out: Actor[] = this.dummies.filter((d) => d.hp > 0).map((d) => ({ ...d, yaw: 0 }));
    const me = players.get(by), mine = this.fighters.get(by);
    const ring = this.arena.has(by);
    if (!me || !mine || (ring ? !this.arena.fighting : mine.v.peace || isSafe(me.x, me.z))) return out;
    for (const p of players.values()) {
      const f = this.fighters.get(p.id);
      if (p.id === by || !f || f.v.down || f.v.shield || this.arena.has(p.id) !== ring || (!ring && (f.v.peace || isSafe(p.x, p.z))) || this.hooks.busy(p.id)) continue;
      out.push(p);
    }
    return out;
  }

  private damage(id: number, by: number, amount: number, big: boolean, kx: number, kz: number, now: number) {
    const a = this.fighters.get(by);
    if (id < 0) {
      const d = this.dummies[-1 - id];
      if (d.hp <= 0) return;
      d.hp = Math.max(0, d.hp - amount);
      this.fx.push({ k: 'hit', id, by, dmg: Math.round(amount), big, kx, kz });
      if (d.hp > 0) return;
      d.resetAt = now + DUMMY_RESET_MS;
      this.fx.push({ k: 'down', id, by });
      this.deed(by, 'dummy');
      if (a && a.v.level < DUMMY_MAX_LEVEL) this.reward(by, XP.dummy);
      return;
    }
    const f = this.fighters.get(id);
    if (!f || f.v.down) return;
    const dealt = amount * (f.stats.team && this.hooks.hasCompanion(id) ? 0.88 : 1);
    f.v.hp -= dealt;
    f.hurtAt = f.foughtAt = now;
    f.combo = 0;
    f.v.rage = Math.min(RAGE_MAX, f.v.rage + dealt * 0.4);
    if (a) { a.foughtAt = now; a.v.rage = Math.min(RAGE_MAX, a.v.rage + dealt * 0.6); }
    this.fx.push({ k: 'hit', id, by, dmg: Math.round(dealt), big, kx, kz });
    if (f.v.hp > 0) return;
    if (f.stats.secondWind && now - f.windAt > SECOND_WIND_MS) {
      f.windAt = now;
      f.v.hp = 25;
      f.shieldUntil = now + 800;
      f.v.shield = true;
      this.fx.push({ k: 'wind', id });
      return;
    }
    f.v.hp = 0;
    f.v.down = true;
    f.v.rage *= 0.5;
    f.v.deaths++;
    f.downUntil = now + DOWN_MS;
    this.hooks.onDown(id);
    this.fx.push({ k: 'down', id, by });
    if (!a) return;
    a.v.kills++;
    this.deed(by, 'ko');
    this.arena.knockout(by, now);
    const again = now - (a.farmed.get(id) ?? -1e9) < FARM_MS;
    a.farmed.set(id, now);
    this.reward(by, (XP.knockout + f.v.level * 8) * (again ? 0.25 : 1));
  }

  private refresh(id: number, f: Fighter) {
    f.stats = derive(f.profile.skills, f.profile.eco.gear);
    f.v.hp = Math.min(f.stats.maxHp, f.v.hp + Math.max(0, f.stats.maxHp - f.v.maxHp));
    f.v.maxHp = f.stats.maxHp;
    this.dirty.add(id);
  }

  /** Прямая видимость: через стены не достать. */
  private clear(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    const n = Math.ceil(Math.hypot(tx - x, ty - y, tz - z) * 4);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (this.w.get(Math.floor(x + (tx - x) * k), Math.floor(y + (ty - y) * k), Math.floor(z + (tz - z) * k))) return false;
    }
    return true;
  }
}
