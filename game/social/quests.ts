import { check, type ConditionContext } from './conditions';
import type { EventBus } from './eventBus';
import type { GameAction, Quest, QuestStatus, SocialEvents } from './types';

interface Entry { status: QuestStatus; progress: Record<string, number> }

export class QuestManager {
  private entries = new Map<string, Entry>();
  private ctx!: ConditionContext;

  constructor(readonly defs: Quest[], private bus: EventBus<SocialEvents>) {
    for (const q of defs) this.entries.set(q.id, { status: 'locked', progress: {} });
  }

  bind(ctx: ConditionContext) { this.ctx = ctx; }
  def(id: string) { return this.defs.find((q) => q.id === id); }
  status(id: string): QuestStatus { return this.entries.get(id)?.status ?? 'locked'; }
  progress(id: string, objective: string) { return this.entries.get(id)?.progress[objective] ?? 0; }

  /** Открывает квесты, условия которых выполнились. */
  refresh() {
    for (const q of this.defs) {
      if (this.status(q.id) === 'locked' && check(q.unlock, q.companion, this.ctx)) this.set(q.id, 'available');
    }
  }

  start(id: string): boolean {
    if (this.status(id) !== 'available') return false;
    this.entries.get(id)!.progress = {};
    this.set(id, 'active');
    return true;
  }

  complete(id: string): Quest | undefined {
    if (this.status(id) !== 'ready') return undefined;
    this.set(id, 'done');
    return this.def(id);
  }

  /** Любое игровое событие проходит через этот метод и двигает подходящие цели. */
  onAction(a: GameAction) {
    for (const q of this.defs) {
      const e = this.entries.get(q.id)!;
      if (e.status !== 'active' || (a.companion && a.companion !== q.companion)) continue;
      for (const o of q.objectives) {
        const n = e.progress[o.id] ?? 0;
        if (o.action !== a.name || (o.target && o.target !== a.target) || n >= o.count) continue;
        e.progress[o.id] = n + 1;
        this.bus.emit('progress', { quest: q.id, objective: o.id, count: n + 1 });
      }
      if (q.objectives.every((o) => (e.progress[o.id] ?? 0) >= o.count)) this.set(q.id, 'ready');
    }
  }

  private set(id: string, status: QuestStatus) {
    this.entries.get(id)!.status = status;
    this.bus.emit('quest', { quest: id, status });
  }

  export() { return Object.fromEntries(this.entries); }

  import(data: Record<string, Partial<Entry>>) {
    const all: QuestStatus[] = ['locked', 'available', 'active', 'ready', 'done'];
    for (const [id, e] of this.entries) {
      const d = data[id];
      if (!d || !all.includes(d.status as QuestStatus)) continue;
      e.status = d.status as QuestStatus;
      e.progress = d.progress && typeof d.progress === 'object' ? { ...d.progress } : {};
    }
  }
}
