import type { EventBus } from './eventBus';
import type { BarkContext, CompanionDef, PersonalityId, SocialEvents } from './types';

const GAP_MS = 15_000;
/** Реакции на событие важнее фоновой болтовни, но и они не чаще раза в 4 секунды. */
const URGENT: BarkContext[] = ['fall', 'item', 'reunion', 'combat'];

export class BarkDirector {
  private at = new Map<string, number>();
  private last = new Map<string, string>();

  constructor(
    private cast: Map<string, CompanionDef>,
    private lines: Record<PersonalityId, Record<BarkContext, string[]>>,
    private bus: EventBus<SocialEvents>,
    private random: () => number,
  ) {}

  say(id: string, context: BarkContext, now: number): boolean {
    const gap = URGENT.includes(context) ? 4_000 : GAP_MS + this.random() * 9_000;
    if (now - (this.at.get(id) ?? -Infinity) < gap) return false;
    const all = this.lines[this.cast.get(id)!.personality][context];
    const pool = all.filter((t) => t !== this.last.get(id));
    const text = (pool.length ? pool : all)[Math.floor(this.random() * (pool.length || all.length))];
    this.at.set(id, now);
    this.last.set(id, text);
    this.bus.emit('bark', { id, text, context });
    return true;
  }
}
