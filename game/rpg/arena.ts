import { ARENA, type World } from '../shared/world';

export type ArenaPhase = 'lobby' | 'countdown' | 'fight' | 'over';
export const ARENA_GOAL = 10;
/** 16 точек по краю и 8 ближе к центру: хватает на полный сервер. */
export const SPAWNS = 24;
const TIMES: Record<ArenaPhase, number> = { lobby: Infinity, countdown: 5_000, fight: 180_000, over: 8_000 };

export interface ArenaState { phase: ArenaPhase; left: number; members: { id: number; score: number }[]; winner: number }

/** Матч «каждый за себя»: lobby → countdown → fight → over → countdown… Урон проходит только в fight. */
export class Arena {
  phase: ArenaPhase = 'lobby';
  private until = Infinity;
  private winner = 0;
  private scores = new Map<number, number>();

  /** onStart — вылечить и расставить бойцов, onWin — наградить победителя. */
  constructor(private w: World, private onStart: (ids: number[]) => void, private onWin: (id: number) => void) {}

  has(id: number) { return this.scores.has(id); }
  get fighting() { return this.phase === 'fight'; }

  join(id: number, now: number) {
    if (this.has(id)) return;
    this.scores.set(id, 0);
    if (this.phase === 'lobby' && this.scores.size >= 2) this.enter('countdown', now);
  }

  leave(id: number, now: number) {
    if (!this.scores.delete(id) || this.scores.size >= 2) return;
    if (this.fighting && this.scores.size === 1) this.finish(now); else if (this.phase !== 'over') this.enter('lobby', now);
  }

  knockout(by: number, now: number) {
    if (!this.fighting || !this.has(by)) return;
    const n = this.scores.get(by)! + 1;
    this.scores.set(by, n);
    if (n >= ARENA_GOAL) this.finish(now);
  }

  update(now: number) {
    if (now < this.until) return;
    if (this.phase === 'countdown') {
      for (const id of this.scores.keys()) this.scores.set(id, 0);
      this.enter('fight', now);
      this.onStart([...this.scores.keys()]);
    } else if (this.phase === 'fight') this.finish(now);
    else this.enter(this.scores.size >= 2 ? 'countdown' : 'lobby', now);
  }

  /** Точки по кругу: соседние бойцы появляются далеко друг от друга. */
  spawn(slot: number) {
    const s = slot % SPAWNS, outer = s < 16, a = outer ? ((s * 7) % 16) * (Math.PI / 8) + 0.2 : (s - 16) * (Math.PI / 4) + 0.4, r = outer ? 20 : 6;
    return this.w.freeSpot(ARENA.x + Math.sin(a) * r, ARENA.z + Math.cos(a) * r);
  }

  state(now: number): ArenaState {
    return {
      phase: this.phase, left: Number.isFinite(this.until) ? Math.max(0, this.until - now) : 0, winner: this.winner,
      members: [...this.scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score),
    };
  }

  private finish(now: number) {
    const top = [...this.scores].sort((a, b) => b[1] - a[1]);
    this.winner = top[0] && top[0][1] > 0 && top[0][1] !== top[1]?.[1] ? top[0][0] : 0;
    this.enter('over', now);
    if (this.winner) this.onWin(this.winner);
  }

  private enter(p: ArenaPhase, now: number) { this.phase = p; this.until = now + TIMES[p]; if (p === 'countdown' || p === 'lobby') this.winner = 0; }
}
