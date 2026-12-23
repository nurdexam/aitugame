import { rank, type RelationshipManager } from './relationship';
import type { CompanionDef, Condition, QuestStatus } from './types';

export interface ConditionContext {
  relations: RelationshipManager;
  cast: Map<string, CompanionDef>;
  questStatus: (id: string) => QuestStatus;
}

/** Одна проверка для диалогов, квестов и жестов. */
export function check(c: Condition | undefined, id: string, x: ConditionContext): boolean {
  if (!c) return true;
  const s = x.relations.get(id);
  return (!c.minLevel || rank(s.level) >= rank(c.minLevel))
    && (!c.maxLevel || rank(s.level) <= rank(c.maxLevel))
    && (!c.mood || c.mood.includes(s.mood))
    && (!c.personality || c.personality.includes(x.cast.get(id)!.personality))
    && s.trust >= (c.minTrust ?? 0)
    && s.affection >= (c.minAffection ?? 0)
    && (c.flags ?? []).every((f) => s.flags.includes(f))
    && !(c.notFlags ?? []).some((f) => s.flags.includes(f))
    && (!c.questAvailable || x.questStatus(c.questAvailable) === 'available')
    && (!c.questReady || x.questStatus(c.questReady) === 'ready')
    && (c.questDone ?? []).every((q) => x.questStatus(q) === 'done');
}
