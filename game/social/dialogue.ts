import { check, type ConditionContext } from './conditions';
import type { EventBus } from './eventBus';
import type { Choice, Dialogue, Effects, SocialEvents, Tone } from './types';

export interface DialogueView { companion: string; line: string; options: { text: string; tone?: Tone }[] }

interface Active { companion: string; def: Dialogue; line: string; choices: Choice[] }

export class DialogueManager {
  private active: Active | null = null;
  private last = new Map<string, string>();

  constructor(
    private defs: Dialogue[],
    private ctx: ConditionContext,
    private bus: EventBus<SocialEvents>,
    private onEffects: (companion: string, e: Effects, tone: Tone | undefined, tag: string | undefined) => void,
    private now: () => number,
    private random: () => number,
  ) {}

  get companion() { return this.active?.companion ?? null; }

  available(id: string): Dialogue[] {
    const who = this.ctx.cast.get(id)!;
    return this.defs.filter((d) =>
      (d.companions ? d.companions.includes(id) : d.personality === who.personality)
      && !(d.once && this.ctx.relations.has(id, `dlg:${d.id}`))
      && !(d.retryMs && this.now() - (this.ctx.relations.get(id).seen[`dlg:${d.id}`]?.at ?? -Infinity) < d.retryMs)
      && check(d.when, id, this.ctx));
  }

  /** Самый важный доступный диалог; среди равных — случайный, но не тот же, что в прошлый раз. */
  open(id: string): boolean {
    if (this.active) return false;
    const all = this.available(id);
    if (!all.length) return false;
    const top = Math.max(...all.map((d) => d.priority));
    let pool = all.filter((d) => d.priority === top);
    if (pool.length > 1) pool = pool.filter((d) => d.id !== this.last.get(id));
    const def = pool[Math.floor(this.random() * pool.length)];
    this.last.set(id, def.id);
    this.active = { companion: id, def, line: '', choices: [] };
    this.enter('start');
    return true;
  }

  view(): DialogueView | null {
    const a = this.active;
    return a && { companion: a.companion, line: a.line, options: a.choices.map(({ text, tone }) => ({ text, tone })) };
  }

  choose(index: number) {
    const a = this.active, c = a?.choices[index];
    if (!a || !c) return;
    // Разовый диалог засчитывается с первого ответа, а не с открытия.
    const flags = [...(c.effects?.flags ?? []), ...(a.def.once ? [`dlg:${a.def.id}`] : [])];
    this.onEffects(a.companion, { ...c.effects, flags }, c.tone, a.def.once ? undefined : `dlg:${a.def.id}`);
    if (c.next) this.enter(c.next); else this.close();
  }

  close() {
    if (!this.active) return;
    this.active = null;
    this.bus.emit('dialogue', { id: null });
  }

  private enter(key: string) {
    const a = this.active!, node = a.def.nodes[key];
    if (!node) return this.close();
    if (typeof node.say === 'string') a.line = node.say;
    else {
      const special = node.say.filter((l) => l.when && check(l.when, a.companion, this.ctx));
      const pool = special.length ? special : node.say.filter((l) => !l.when);
      a.line = pool[Math.floor(this.random() * pool.length)].text;
    }
    const choices = (node.choices ?? []).filter((c) => check(c.when, a.companion, this.ctx));
    a.choices = choices.length ? choices : [{ text: node.next ? 'Дальше' : 'Пока', next: node.next }];
    if (node.emote) this.bus.emit('emote', { id: a.companion, emote: node.emote });
    this.bus.emit('dialogue', { id: a.companion });
  }
}
