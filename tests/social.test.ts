import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAST } from '../game/shared/protocol';
import { CENTER, World } from '../game/shared/world';
import { CompanionSystem } from '../game/social/companionSystem';
import { COMPANIONS } from '../game/social/data/companions';
import { DIALOGUES } from '../game/social/data/dialogues';
import { PLACES } from '../game/social/data/places';
import { QUESTS } from '../game/social/data/quests';
import type { Condition } from '../game/social/types';

function make() {
  let now = 1_000_000, seed = 3;
  const s = new CompanionSystem(() => now, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  return { s, wait: (ms: number) => { now += ms; s.update(); } };
}

test('контент целый: узлы, квесты, места и героини существуют', () => {
  assert.deepEqual(COMPANIONS.map((c) => c.name), CAST.map((c) => c.name));
  const quests = new Set(QUESTS.map((q) => q.id)), people = new Set(COMPANIONS.map((c) => c.id));
  assert.equal(new Set(DIALOGUES.map((d) => d.id)).size, DIALOGUES.length, 'id диалогов уникальны');
  const cond = (c?: Condition) => [c?.questAvailable, c?.questReady, ...(c?.questDone ?? [])].forEach((q) => q && assert.ok(quests.has(q), q));
  for (const d of DIALOGUES) {
    assert.ok(d.companions || d.personality, d.id);
    d.companions?.forEach((c) => assert.ok(people.has(c), c));
    cond(d.when);
    const seen = new Set<string>(), walk = (k: string) => {
      if (seen.has(k)) return;
      seen.add(k);
      const n = d.nodes[k];
      assert.ok(n, `${d.id}: нет узла ${k}`);
      if (typeof n.say !== 'string') assert.ok(n.say.some((l) => !l.when), `${d.id}.${k}: нужна реплика без условия`);
      assert.ok((n.choices?.length ?? 0) <= 4);
      if (n.next) walk(n.next);
      n.choices?.forEach((c) => { cond(c.when); if (c.next) walk(c.next); for (const q of [c.effects?.startQuest, c.effects?.completeQuest]) if (q) assert.ok(quests.has(q)); });
    };
    walk('start');
    assert.equal(seen.size, Object.keys(d.nodes).length, `${d.id}: есть недостижимые узлы`);
  }
  for (const q of QUESTS) {
    assert.ok(people.has(q.companion)); cond(q.unlock);
    for (const s of ['offer', 'done']) assert.ok(DIALOGUES.some((d) => d.id === `${q.id}:${s}`), `${q.id}:${s}`);
    for (const o of q.objectives) {
      if (o.action === 'place') assert.ok(PLACES[o.target!]);
      if (o.action === 'item') assert.ok(q.item?.id === o.target && q.item?.at.length === o.count);
    }
  }
});

test('до всех предметов и мест можно дойти пешком', () => {
  const w = new World();
  const cell = (dx: number, dz: number) => { const p = w.freeSpot(CENTER + dx, CENTER + dz); return [Math.floor(p.x), Math.floor(p.z)]; };
  const free = (x: number, z: number) => { const g = w.groundAt(x, z); return g >= 0 && !w.get(x, g + 1, z) && !w.get(x, g + 2, z); };
  const start = cell(0, 0), seen = new Set([start.join()]), queue = [start];
  while (queue.length) {
    const [x, z] = queue.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [x + dx, z + dz];
      if (seen.has(n.join()) || !free(n[0], n[1]) || w.groundAt(n[0], n[1]) - w.groundAt(x, z) > 1) continue;
      seen.add(n.join()); queue.push(n);
    }
  }
  for (const q of QUESTS) for (const [x, z] of q.item?.at ?? []) assert.ok(seen.has(cell(x, z).join()), `${q.id}: ${x},${z}`);
  for (const [id, p] of Object.entries(PLACES)) assert.ok(seen.has(cell(...p.at).join()), id);
});

test('характер меняет цену одного и того же ответа', () => {
  const { s } = make();
  for (const id of ['rin', 'sora']) s.relations.apply(id, { trust: 10, affection: 10 }, 0, 'tease');
  assert.ok(s.relations.get('sora').affection > s.relations.get('rin').affection * 1.5);
  assert.equal(s.relations.get('sora').mood, 'playful');
  assert.equal(s.relations.get('rin').mood, 'annoyed');
  s.relations.apply('hana', { trust: 20 }, 0); s.relations.apply('rin', { trust: 12 }, 0);
  const rin = s.relations.get('rin').trust;
  s.action({ name: 'ride.cancelled', companion: 'rin' }); s.action({ name: 'ride.cancelled', companion: 'hana' });
  assert.ok(rin - s.relations.get('rin').trust > 1); assert.ok(20 - s.relations.get("hana").trust < 0.11);
});

test('настроение остывает, повтор действия даёт меньше', () => {
  const { s, wait } = make();
  s.action({ name: 'ride.completed', companion: 'mika' });
  const a = s.relations.get('mika').trust;
  s.action({ name: 'ride.completed', companion: 'mika' });
  assert.ok(s.relations.get('mika').trust - a < a * 0.5);
  assert.equal(s.relations.get('mika').mood, 'playful');
  wait(120_000);
  assert.equal(s.relations.get('mika').mood, 'neutral');
});

test('персонаж помнит грубость и даёт помириться', () => {
  const { s, wait } = make();
  s.dialogue.open('mika'); s.dialogue.choose(2); s.dialogue.choose(0);
  assert.ok(s.relations.has('mika', 'met:rude'));
  wait(1000);
  assert.equal(s.dialogue.available('mika').some((d) => d.id === 'joker:sorry'), true);
  assert.equal(s.dialogue.available('sora').some((d) => d.id === 'witty:sorry'), false);
});

test('жест зависит от настроения и уровня', () => {
  const { s } = make();
  assert.equal(s.gesture('sora'), 'wave');
  s.relations.setMood('sora', 'annoyed', 1_000_000);
  assert.equal(s.gesture('sora'), 'huff');
  s.relations.setMood('sora', 'neutral', 1_000_000);
  s.relations.apply('sora', { trust: 40, affection: 40 }, 0);
  assert.ok(['highfive', 'cheer'].includes(s.gesture('sora')));
});

for (const id of COMPANIONS.map((c) => c.id)) test(`${id}: путь от незнакомки до романтики со всеми квестами`, () => {
  const { s, wait } = make();
  const levels: string[] = [];
  s.bus.on('level', (e) => { if (e.id === id) levels.push(e.to); });
  let talks = 0;
  for (; talks < 60 && s.relations.get(id).level !== 'romantic'; talks++) {
    wait(60_000);
    assert.ok(s.dialogue.open(id), 'всегда есть о чём поговорить');
    while (s.dialogue.view()) s.dialogue.choose(0);
    if (talks % 2) s.action({ name: 'ride.completed', companion: id });
    for (const q of QUESTS) if (q.companion === id && s.quests.status(q.id) === 'active') {
      for (const o of q.objectives) for (let i = 0; i < o.count; i++) s.action({ name: o.action, companion: o.action === 'item' ? undefined : id, target: o.target });
      assert.equal(s.quests.status(q.id), 'ready');
    }
  }
  assert.deepEqual(levels, ['acquaintance', 'friend', 'close', 'romantic']);
  assert.ok(talks >= 8 && talks <= 40, `бесед: ${talks}`);
  for (let i = 0; i < 6; i++) { wait(130_000); s.dialogue.open(id); while (s.dialogue.view()) s.dialogue.choose(0); for (const q of QUESTS) if (q.companion === id && s.quests.status(q.id) === 'active') for (const o of q.objectives) for (let k = 0; k < o.count; k++) s.action({ name: o.action, companion: id, target: o.target }); }
  for (const q of QUESTS) if (q.companion === id) assert.equal(s.quests.status(q.id), 'done', q.id);

  const copy = make().s;
  assert.equal(copy.load(s.save()), true);
  assert.equal(copy.relations.get(id).level, 'romantic');
  assert.ok(copy.relations.has(id, 'romance:yes'));
});

test('дружба без романтики остаётся дружбой, битое сохранение не ломает игру', () => {
  const { s, wait } = make();
  s.relations.apply('hana', { trust: 100, affection: 100 }, 0);
  assert.equal(s.relations.get('hana').level, 'close');
  for (let i = 0; i < 12; i++) { wait(130_000); s.dialogue.open('hana'); while (s.dialogue.view()) { const n = s.dialogue.view()!.options.findIndex((o) => o.text.includes('дружба')); s.dialogue.choose(Math.max(0, n)); } }
  assert.ok(s.relations.has('hana', 'romance:no'));
  assert.equal(s.relations.get('hana').level, 'close');
  for (const bad of ['', '{', 'null', '{"v":9}', '{"v":1,"relations":{"rin":{"trust":"x","level":"boss"}},"quests":{"rin_gears":5}}']) make().s.load(bad);
});

test('обнять можно близких, поцеловать — только пару, сердитых не трогаем', () => {
  const { s } = make();
  assert.equal(s.embrace('amir', 'hug'), false);
  assert.equal(s.relations.get('amir').trust, 0, 'отказ ничего не портит');
  s.relations.apply('amir', { trust: 80, affection: 80 }, 0);
  assert.equal(s.embrace('amir', 'hug'), true);
  assert.equal(s.embrace('amir', 'kiss'), false);
  s.relations.apply('amir', { flags: ['romance:yes'] }, 0);
  assert.equal(s.embrace('amir', 'kiss'), true);
  s.relations.setMood('amir', 'annoyed', 1_000_000);
  assert.equal(s.embrace('amir', 'hug'), false);
});
