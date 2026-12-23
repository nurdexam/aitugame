/**
 * Логика «Воздушный подъём и подколка». Чистый конечный автомат: ничего не знает
 * о Three.js, сети и DOM. Время приходит снаружи, setTimeout не используется,
 * поэтому при выходе игрока или закрытии сцены чистить нечего.
 *
 *   idle ──start──▶ inflating ──1.2 с──▶ floating ──10 с / отмена──▶ returning ──приземлилась──▶ idle
 */
export type RidePhase = 'idle' | 'inflating' | 'floating' | 'returning';
export type RideEvent = 'floating' | 'taunt' | 'returning' | 'done';

export const INFLATE_MS = 1_200;
export const FLOAT_MS = 10_000;
export const COOLDOWN_MS = 4_000;
/** Пока шар надувается и сразу после взлёта повторное E — это спам, а не отмена. */
export const CANCEL_GUARD_MS = 1_800;
const RETURN_TIMEOUT_MS = 9_000;
const FIRST_TAUNT_MS = 1_000;
/** Последняя реплика должна успеть прочитаться до посадки. */
const LAST_TAUNT_LEFT_MS = 1_800;

export class BalloonRide {
  phase: RidePhase = 'idle';
  /** id игрока, к которому привязан трос; 0 — ни к кому */
  owner = 0;
  private startedAt = 0;
  private since = 0;
  private nextTaunt = 0;

  constructor(private random: () => number = Math.random) {}

  get active() { return this.phase !== 'idle'; }
  /** Трос натянут между игроком и девушкой. */
  get roped() { return this.phase === 'inflating' || this.phase === 'floating'; }

  start(owner: number, now: number): boolean {
    if (this.active) return false;
    this.owner = owner;
    this.startedAt = now;
    this.enter('inflating', now);
    return true;
  }

  /** Досрочная отмена по повторному E. */
  cancel(now: number): boolean {
    if (!this.roped || now - this.startedAt < CANCEL_GUARD_MS) return false;
    this.enter('returning', now);
    return true;
  }

  /** Игрок вышел или возродился: отцепляем немедленно, без защиты от дребезга. */
  abort(now: number): boolean {
    if (!this.roped) return false;
    this.enter('returning', now);
    return true;
  }

  /** Взлететь, не дожидаясь конца надувания: игрок убежал на длину троса. */
  launch(now: number) {
    if (this.phase !== 'inflating') return;
    this.enter('floating', now);
    this.nextTaunt = now + FIRST_TAUNT_MS;
  }

  /** Ноги коснулись земли. */
  landed() {
    if (this.phase !== 'returning') return;
    this.phase = 'idle';
    this.owner = 0;
  }

  update(now: number): RideEvent[] {
    const age = now - this.since;
    if (this.phase === 'inflating' && age >= INFLATE_MS) {
      this.launch(now);
      return ['floating'];
    }
    if (this.phase === 'floating') {
      if (age >= FLOAT_MS) {
        this.enter('returning', now);
        return ['returning'];
      }
      if (now >= this.nextTaunt && FLOAT_MS - age > LAST_TAUNT_LEFT_MS) {
        this.nextTaunt = now + 2_700 + this.random() * 700;
        return ['taunt'];
      }
    }
    if (this.phase === 'returning' && age >= RETURN_TIMEOUT_MS) {
      this.landed();
      return ['done'];
    }
    return [];
  }

  /** Сколько миллисекунд полёта осталось. */
  left(now: number) { return this.phase === 'floating' ? Math.max(0, FLOAT_MS - (now - this.since)) : 0; }
  /** Сколько секунд длится текущая фаза. */
  age(now: number) { return (now - this.since) / 1000; }

  private enter(p: RidePhase, now: number) { this.phase = p; this.since = now; }
}

/** Перезарядка E, отдельная для каждого игрока. */
export class Cooldowns {
  private until = new Map<number, number>();
  begin(id: number, now: number) { this.until.set(id, now + COOLDOWN_MS); }
  left(id: number, now: number) { return Math.max(0, (this.until.get(id) ?? 0) - now); }
  forget(id: number) { this.until.delete(id); }
}

/** Выдаёт реплики вперемешку и не повторяется, пока не закончится весь список. */
export class LineBag {
  private bag: string[] = [];
  constructor(private lines: readonly string[], private random: () => number = Math.random) {}
  next(): string {
    if (!this.bag.length) this.bag = [...this.lines];
    return this.bag.splice(Math.floor(this.random() * this.bag.length), 1)[0];
  }
}
