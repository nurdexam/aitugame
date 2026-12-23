import { BarkDirector } from './barks';
import { check, type ConditionContext } from './conditions';
import { DialogueManager } from './dialogue';
import { EventBus } from './eventBus';
import { QuestManager } from './quests';
import { RelationshipManager } from './relationship';
import { ACTIONS } from './data/actions';
import { BARKS } from './data/barks';
import { COMPANIONS } from './data/companions';
import { DIALOGUES } from './data/dialogues';
import { EMBRACE, EMBRACE_NO, EMBRACE_YES, type Embrace } from './data/embrace';
import { GESTURES } from './data/gestures';
import { PERSONALITIES } from './data/personalities';
import { QUESTS } from './data/quests';
import type { BarkContext, Effects, Emote, GameAction, SocialEvents, Tone } from './types';

const VERSION = 1;

/** Фасад: собирает менеджеры и связывает их последствиями. Не зависит от Three.js, React и сети. */
export class CompanionSystem {
  readonly bus = new EventBus<SocialEvents>();
  readonly cast = new Map(COMPANIONS.map((c) => [c.id, c]));
  readonly relations = new RelationshipManager(this.cast, PERSONALITIES, this.bus);
  readonly quests = new QuestManager(QUESTS, this.bus);
  readonly dialogue: DialogueManager;
  private barks: BarkDirector;
  private ctx: ConditionContext;

  constructor(private now: () => number = Date.now, private random: () => number = Math.random) {
    this.ctx = { relations: this.relations, cast: this.cast, questStatus: (id) => this.quests.status(id) };
    this.quests.bind(this.ctx);
    this.dialogue = new DialogueManager(DIALOGUES, this.ctx, this.bus, this.applyEffects, now, random);
    this.barks = new BarkDirector(this.cast, BARKS, this.bus, random);
    this.bus.on('level', () => this.quests.refresh());
  }

  private applyEffects = (id: string, e: Effects, tone?: Tone, tag?: string) => {
    this.relations.apply(id, e, this.now(), tone, tag);
    if (e.emote) this.bus.emit('emote', { id, emote: e.emote });
    if (e.startQuest) this.quests.start(e.startQuest);
    if (e.completeQuest) {
      const q = this.quests.complete(e.completeQuest);
      if (q) this.relations.apply(id, { ...q.reward, mood: 'happy' }, this.now());
    }
    this.quests.refresh();
  };

  /** Поступок игрока в мире: влияет и на отношения, и на квесты. */
  action(a: GameAction) {
    const rule = ACTIONS[a.name];
    if (a.companion && rule) this.relations.apply(a.companion, rule.effects, this.now(), rule.tone, `act:${a.name}`);
    this.quests.onAction(a);
    this.quests.refresh();
  }

  /** Кнопка жеста: первая подходящая строка таблицы. */
  gesture(id: string): Emote {
    const s = this.relations.get(id), greeted = s.seen['act:greet'];
    const fresh = !greeted || this.now() - greeted.at > 180_000;
    const rows = GESTURES.filter((g) => (!g.greeting || fresh) && check(g.when, id, this.ctx));
    const first = rows[0];
    // Среди строк с одинаковым условием выбираем случайную, чтобы жесты не повторялись.
    const pool = rows.filter((g) => g.group === first.group);
    const g = pool[Math.floor(this.random() * pool.length)];
    if (g.greeting) s.seen['act:greet'] = { n: (greeted?.n ?? 0) + 1, at: this.now() };
    this.bus.emit('emote', { id, emote: g.emote });
    this.relations.apply(id, g.effects ?? {}, this.now(), g.tone, 'act:gesture');
    this.quests.onAction({ name: 'gesture', companion: id, target: g.emote });
    return g.emote;
  }

  /** Объятие или поцелуй в щёку. Согласие зависит от отношений и настроения; отказ ничего не портит. */
  embrace(id: string, kind: Embrace): boolean {
    const rule = EMBRACE[kind], who = this.cast.get(id)!.personality, yes = check(rule.when, id, this.ctx);
    const lines = (yes ? EMBRACE_YES : EMBRACE_NO)[who];
    this.bus.emit('bark', { id, text: lines[Math.floor(this.random() * lines.length)], context: 'idle' });
    if (!yes) return false;
    this.bus.emit('emote', { id, emote: kind });
    this.relations.apply(id, { trust: rule.trust, affection: rule.affection, mood: kind === 'kiss' ? 'embarrassed' : 'happy' }, this.now(), 'kind', `act:${kind}`);
    this.quests.refresh();
    return true;
  }

  bark(id: string, context: BarkContext) { return this.barks.say(id, context, this.now()); }
  update() { this.relations.update(this.now()); }

  save(): string { return JSON.stringify({ v: VERSION, relations: this.relations.export(), quests: this.quests.export() }); }

  load(json: string | null): boolean {
    if (!json) return false;
    try {
      const d = JSON.parse(json);
      if (d?.v !== VERSION || typeof d.relations !== 'object' || typeof d.quests !== 'object') return false;
      this.relations.import(d.relations ?? {});
      this.quests.import(d.quests ?? {});
      this.quests.refresh();
      return true;
    } catch { return false; }
  }
}
