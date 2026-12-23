import type * as THREE from 'three';
import type { ClientMsg } from '../shared/protocol';
import type { World } from '../shared/world';
import { CompanionSystem } from '../social/companionSystem';
import { PERSONALITIES } from '../social/data/personalities';
import type { Embrace } from '../social/data/embrace';
import type { Emote, Level, Mood } from '../social/types';
import { QuestMarkers } from './questMarkers';
import { social, type CompanionCard, type Toast } from './socialStore';

const SAVE_KEY = 'anon-skies:companions';
export const LEVEL_NAMES: Record<Level, string> = { stranger: 'Незнакомка', acquaintance: 'Знакомая', friend: 'Подруга', close: 'Близкая подруга', romantic: 'Пара' };
export const MOOD_NAMES: Record<Mood, string> = { neutral: 'спокойна', happy: 'рада', annoyed: 'сердится', embarrassed: 'смущена', playful: 'игривая' };

export interface Nearby { index: number; distance: number; following: boolean }
interface Host {
  send: (m: ClientMsg) => void;
  sound: (kind: 'talk' | 'good' | 'item') => void;
  /** Освободить курсор для интерфейса или вернуть его игре. */
  cursor: (free: boolean) => void;
}

/** Связывает чистую систему отношений с миром, сетью и интерфейсом через события. */
export class SocialBridge {
  readonly system = new CompanionSystem();
  readonly barks = new Map<number, { text: string; until: number }>();
  private ids = [...this.system.cast.keys()];
  private markers: QuestMarkers;
  private talkingTo = -1;
  private still = 0;
  private moved = 0;
  private toastId = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private dirty = true;
  private saveIn = 0;
  private known = new Set<number>();

  constructor(scene: THREE.Scene, world: World, private host: Host) {
    const { bus, quests } = this.system;
    this.markers = new QuestMarkers(scene, world, quests);
    try { this.system.load(localStorage.getItem(SAVE_KEY)); } catch { /* хранилище недоступно: играем без сохранения */ }

    bus.on('stats', (e) => {
      this.dirty = true;
      const part = (v: number, n: string) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} ${n}` : '');
      const text = [part(e.dTrust, 'доверие'), part(e.dAffection, 'симпатия')].filter(Boolean).join(', ');
      this.toast(`${this.name(e.id)}: ${text}`, e.dTrust + e.dAffection >= 0 ? 'good' : 'bad');
    });
    bus.on('level', (e) => { this.dirty = true; this.toast(`${this.name(e.id)} теперь: ${LEVEL_NAMES[e.to].toLowerCase()}`, 'info'); host.sound('good'); });
    bus.on('mood', () => { this.dirty = true; });
    bus.on('dialogue', () => { this.dirty = true; host.sound('talk'); if (!this.system.dialogue.view()) this.endTalk(); });
    bus.on('emote', (e) => host.send({ t: 'emote', npc: this.ids.indexOf(e.id), emote: e.emote }));
    bus.on('bark', (e) => this.barks.set(this.ids.indexOf(e.id), { text: e.text, until: performance.now() + 3400 }));
    bus.on('progress', () => { this.dirty = true; });
    bus.on('quest', (e) => {
      this.dirty = true;
      this.markers.sync();
      const q = quests.def(e.quest)!, who = this.name(q.companion);
      if (e.status === 'available') this.toast(`У неё к тебе дело: ${who}. Поговори с ней`, 'info');
      if (e.status === 'ready') this.toast(`«${q.title}»: готово. Вернись, ждёт ${who}`, 'info');
      if (e.status === 'done') host.send({ t: 'quest', id: e.quest });
      if (e.status === 'done') { this.toast(`Квест «${q.title}» завершён`, 'good'); host.sound('good'); }
    });
    this.markers.sync();
  }

  /** Открыт интерфейс, которому нужен курсор. */
  get busy() { return this.talkingTo >= 0 || social.get().journal; }
  get talking() { return this.talkingTo; }
  mood(index: number): Mood { return this.system.relations.get(this.ids[index]).mood; }

  talk(index: number) {
    if (this.talkingTo >= 0) return;
    this.talkingTo = index;
    if (!this.system.dialogue.open(this.ids[index])) { this.talkingTo = -1; return; }
    this.barks.delete(index);
    this.host.send({ t: 'talk', npc: index, on: true });
    this.host.cursor(true);
  }

  choose(i: number) { this.system.dialogue.choose(i); }
  closeTalk() { this.system.dialogue.close(); }
  gesture(index: number): Emote { return this.system.gesture(this.ids[index]); }
  embrace(index: number, kind: Embrace) { return this.system.embrace(this.ids[index], kind); }
  toggleJournal() {
    const journal = !social.get().journal;
    social.set({ journal });
    if (this.talkingTo < 0) this.host.cursor(journal);
  }

  ride(index: number, completed: boolean) { this.system.action({ name: completed ? 'ride.completed' : 'ride.cancelled', companion: this.ids[index] }); }
  rideJump(index: number) { this.system.action({ name: 'ride.jump', companion: this.ids[index] }); }

  doneQuests() { const { quests } = this.system; return quests.defs.filter((q) => quests.status(q.id) === 'done').map((q) => q.id); }
  combat(near: Nearby[]) { const n = near.find((g) => g.following && g.distance < 12); if (n) this.system.bark(this.ids[n.index], 'combat'); }

  /** Игрок неудачно приземлился на глазах у спутницы. */
  fell(near: Nearby[]) {
    const n = near.find((g) => g.following && g.distance < 10);
    if (!n) return;
    this.system.action({ name: 'fall', companion: this.ids[n.index] });
    this.system.bark(this.ids[n.index], 'fall');
  }

  update(dt: number, player: { x: number; y: number; z: number }, speed: number, near: Nearby[], canTalk: number) {
    this.system.update();
    this.still = speed < 0.3 ? this.still + dt : 0;
    this.moved = speed > 1 ? this.moved + dt : 0;

    if (this.talkingTo < 0) for (const n of near) {
      const id = this.ids[n.index];
      if (!n.following || n.distance > 10) { if (n.distance > 18) this.known.delete(n.index); continue; }
      if (!this.known.has(n.index)) {
        this.known.add(n.index);
        if (this.system.relations.get(id).level !== 'stranger') this.system.bark(id, 'reunion');
      } else if (this.still > 8) this.system.bark(id, 'idle');
      else if (this.moved > 4) this.system.bark(id, 'explore');
    }

    for (const m of this.markers.update(dt, player)) {
      if (m.kind === 'item') {
        this.markers.take(m.key);
        this.system.action({ name: 'item', target: m.target });
        this.markers.sync();
        this.host.sound('item');
        const buddy = near.find((n) => n.following && n.distance < 10);
        if (buddy) this.system.bark(this.ids[buddy.index], 'item');
      } else {
        const who = this.system.quests.def(m.quest)!.companion;
        const n = near.find((g) => this.ids[g.index] === who);
        if (n && n.following && n.distance < 7) { this.system.action({ name: 'place', companion: who, target: m.target }); this.markers.sync(); }
      }
    }

    const nearId = canTalk >= 0 ? this.ids[canTalk] : null;
    if (this.dirty || (social.get().near?.id ?? null) !== nearId) this.publish(nearId);
    this.saveIn -= dt;
    if (this.saveIn <= 0) { this.saveIn = 5; this.save(); }
  }

  reset() {
    this.closeTalk();
    this.system.load(JSON.stringify({ v: 1, relations: Object.fromEntries(this.ids.map((id) => [id, {}])), quests: Object.fromEntries(this.system.quests.defs.map((q) => [q.id, { status: 'locked' }])) }));
    this.markers.forget();
    this.markers.sync();
    this.dirty = true;
    this.save();
  }

  dispose() {
    this.talkingTo = -1;
    this.save();
    this.system.bus.clear();
    this.markers.dispose();
    this.timers.forEach(clearTimeout);
    social.reset();
  }

  private endTalk() {
    if (this.talkingTo < 0) return;
    this.host.send({ t: 'talk', npc: this.talkingTo, on: false });
    this.talkingTo = -1;
    if (!social.get().journal) this.host.cursor(false);
    this.save();
  }

  private save() { try { localStorage.setItem(SAVE_KEY, this.system.save()); } catch { /* приватный режим */ } }
  private name(id: string) { return this.system.cast.get(id)!.name; }

  private card(id: string): CompanionCard {
    const { trust, affection, level, mood } = this.system.relations.get(id), c = this.system.cast.get(id)!;
    return { id, name: c.name, trait: PERSONALITIES[c.personality].title, level, mood, trust, affection };
  }

  private publish(nearId: string | null) {
    this.dirty = false;
    const v = this.system.dialogue.view(), { quests } = this.system;
    social.set({
      near: nearId ? this.card(nearId) : null,
      talk: v && { ...v, card: this.card(v.companion) },
      companions: this.ids.map((id) => this.card(id)),
      quests: quests.defs.filter((q) => quests.status(q.id) !== 'locked').map((q) => ({
        id: q.id, title: q.title, who: this.name(q.companion), summary: q.summary, status: quests.status(q.id),
        objectives: q.objectives.map((o) => ({ text: o.text, count: o.count, done: quests.progress(q.id, o.id) })),
      })),
    });
  }

  private toast(text: string, tone: Toast['tone']) {
    const id = ++this.toastId;
    social.set({ toasts: [...social.get().toasts.slice(-3), { id, text, tone }] });
    const t = setTimeout(() => {
      this.timers.delete(t);
      social.set({ toasts: social.get().toasts.filter((x) => x.id !== id) });
    }, tone === 'info' ? 5500 : 2600);
    this.timers.add(t);
  }
}
