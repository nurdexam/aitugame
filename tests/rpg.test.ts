import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CombatSim, DOWN_MS, isSafe, type Actor } from '../game/rpg/combat';
import { addXp, blocked, freePoints, freshProfile, learn, MAX_LEVEL, progress, restore, spent } from '../game/rpg/profile';
import { derive, SKILLS, type Skills } from '../game/rpg/skills';
import { CENTER, World } from '../game/shared/world';

const world = new World();
const quests = new Set(['q1', 'q2']);

function arena(skills: Skills[] = [{}, {}]) {
  const players = new Map<number, Actor>();
  const flags = { busy: new Set<number>(), buddy: new Set<number>(), down: [] as number[] };
  const sim = new CombatSim(world, { busy: (id) => flags.busy.has(id), hasCompanion: (id) => flags.buddy.has(id), onDown: (id) => flags.down.push(id) });
  // Ровная тропа за пределами мирной площади.
  let spot = { x: 0, y: 0, z: 0 };
  search: for (let x = 12; x < 34; x++) for (let z = -8; z < 8; z++) {
    const g = world.groundAt(CENTER + x, CENTER + z);
    let ok = true;
    for (let i = -1; i <= 9 && ok; i++) for (let y = 1; y < 4; y++) if (world.groundAt(CENTER + x + i, CENTER + z) !== g || world.get(CENTER + x + i, g + y, CENTER + z)) ok = false;
    if (ok) { spot = { x: CENTER + x + 0.5, y: g + 1, z: CENTER + z + 0.5 }; break search; }
  }
  assert.ok(spot.x, 'есть ровная арена');
  skills.forEach((s, i) => {
    players.set(i + 1, { id: i + 1, ...spot, x: spot.x + i * 1.8, yaw: 0 });
    sim.join(i + 1, { ...freshProfile(), skills: s });
  });
  let now = 10_000;
  const run = (ms: number) => { for (let t = 0; t < ms; t += 50) { now += 50; sim.update(0.05, now, players); } };
  run(50);
  const [a, b] = [players.get(1)!, players.get(2)!];
  return { sim, players, a, b, flags, run, now: () => now, hit: () => sim.attack(a, Math.PI / 2, now, players), hp: (id: number) => sim.vitals(id)!.hp };
}

test('уровни, очки и дерево: нельзя взять навык без очков и требований', () => {
  const p = freshProfile();
  assert.equal(progress(0).level, 1);
  assert.equal(learn(p, 'heavy'), false);
  assert.equal(addXp(p, 1e9), MAX_LEVEL - 1);
  assert.equal(progress(p.xp).level, MAX_LEVEL);
  assert.equal(freePoints(p), MAX_LEVEL - 1);
  assert.match(blocked(p, 'triple')!, /Нужно/);
  for (const id of ['heavy', 'quick', 'reach', 'triple']) assert.equal(learn(p, id), true, id);
  assert.equal(learn(p, 'triple'), false);
  assert.ok(SKILLS.reduce((n, s) => n + s.ranks, 0) > MAX_LEVEL - 1, 'на всё очков не хватает: нужен выбор');
  for (const s of SKILLS) if (s.needs) assert.ok(SKILLS.some((x) => x.id === s.needs!.skill && x.branch === s.branch && x.ranks >= s.needs!.rank));
});

test('каждый навык что-то меняет', () => {
  const base = JSON.stringify(derive({}));
  for (const s of SKILLS) assert.notEqual(JSON.stringify(derive({ [s.id]: 1 })), base, s.id);
});

test('подделанное сохранение не даёт лишних навыков', () => {
  const p = restore({ xp: 100, skills: { triple: 1, heavy: 99, health: 3 }, claimed: ['q1', 'нет', 'q1'] }, quests);
  assert.ok(spent(p.skills) <= progress(p.xp).level - 1);
  assert.deepEqual(p.claimed, ['q1']);
  for (const bad of [null, 5, 'x', { xp: NaN }, { xp: -4, skills: [] }]) assert.equal(restore(bad, quests).xp, 0);
  const full = freshProfile(); addXp(full, 1e9);
  for (const id of ['health', 'health', 'health', 'second', 'regen', 'team']) learn(full, id);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(full)), quests).skills, full.skills);
});

test('удар попадает вперёд, но не назад, и не чаще перезарядки', () => {
  const s = arena();
  assert.equal(s.hit(), true);
  assert.equal(s.hp(2), 82);
  assert.equal(s.hit(), false);
  s.run(600);
  s.sim.attack(s.a, -Math.PI / 2, s.now(), s.players);
  assert.equal(s.hp(2), 82);
  const hit = s.sim.drain().find((f) => f.k === 'hit');
  assert.ok(hit && hit.k === 'hit' && hit.kx > 0, 'отброс от нападающего');
});

test('мирный режим, площадь, разговор и стены защищают', () => {
  for (const guard of ['peace', 'safe', 'busy', 'myPeace', 'far'] as const) {
    const s = arena();
    if (guard === 'peace') s.sim.setPeace(2, true, s.now());
    if (guard === 'myPeace') s.sim.setPeace(1, true, s.now());
    if (guard === 'busy') s.flags.busy.add(2);
    if (guard === 'far') s.b.x += 4;
    if (guard === 'safe') { Object.assign(s.a, world.freeSpot(CENTER, CENTER)); Object.assign(s.b, s.a, { id: 2, x: s.a.x + 1.5 }); assert.ok(isSafe(s.a.x, s.a.z)); }
    s.hit();
    assert.equal(s.hp(2), 100, guard);
  }
  const s = arena();
  s.hit();
  assert.equal(s.sim.setPeace(2, true, s.now()), false, 'нельзя сбежать в мирный режим посреди драки');
});

test('нокаут, счёт, опыт и возрождение на площади со щитом', () => {
  const s = arena();
  for (let i = 0; i < 6; i++) { s.hit(); s.run(600); }
  assert.equal(s.sim.isDown(2), true);
  assert.deepEqual(s.flags.down, [2]);
  assert.equal(s.sim.vitals(1)!.kills, 1);
  const first = s.sim.profile(1)!.xp;
  assert.ok(first > 0);
  assert.equal(s.sim.attack(s.b, 0, s.now(), s.players), false, 'лежачий не бьёт');
  s.run(DOWN_MS);
  assert.equal(s.sim.isDown(2), false);
  assert.equal(s.hp(2), 100);
  assert.ok(isSafe(s.b.x, s.b.z));
  assert.equal(s.sim.vitals(2)!.shield, true);
  s.run(3000);
  Object.assign(s.b, { x: s.a.x + 1.8, y: s.a.y, z: s.a.z });
  s.run(50);
  for (let i = 0; i < 6; i++) { s.hit(); s.run(600); }
  assert.ok(s.sim.profile(1)!.xp - first <= first * 0.3, 'накрутка на одном друге невыгодна');
});

test('посылка летит, попадает и не проходит сквозь стены', () => {
  const s = arena();
  s.b.x = s.a.x + 8;
  assert.equal(s.sim.throwParcel(s.a, Math.PI / 2 + 0.1, 0, s.now(), s.players), true);
  assert.equal(s.sim.throwParcel(s.a, Math.PI / 2, 0, s.now(), s.players), false);
  s.run(900);
  assert.equal(s.hp(2), 86);
  const fx = s.sim.drain();
  assert.ok(fx.some((f) => f.k === 'shot') && fx.some((f) => f.k === 'end'));
  const wall = arena();
  // Мастерская: один снаружи, другой внутри за стеной.
  const inside = { x: CENTER + 13.5, z: CENTER - 9.5 }, g = world.groundAt(CENTER + 13, CENTER - 10) + 1;
  Object.assign(wall.b, inside, { y: g });
  Object.assign(wall.a, { x: CENTER + 8.4, z: inside.z, y: g });
  wall.sim.throwParcel(wall.a, Math.PI / 2, 0, wall.now(), wall.players);
  wall.run(1500);
  assert.equal(wall.hp(2), 100);
});

test('навыки работают в бою: третий удар, поддержка, «рано списали», восстановление', () => {
  const s = arena([{ heavy: 1, quick: 1, reach: 1, triple: 1 }, {}]);
  for (let i = 0; i < 3; i++) { s.hit(); s.run(550); }
  const hits = s.sim.drain().filter((f) => f.k === 'hit');
  assert.deepEqual(hits.map((h) => h.k === 'hit' && h.big), [false, false, true]);
  const t = arena([{}, { health: 3, second: 1, regen: 1, team: 1 }]);
  t.flags.buddy.add(2);
  t.hit();
  assert.ok(Math.abs(145 - t.hp(2) - 18 * 0.88) < 0.01);
  for (let i = 0; i < 9; i++) { t.run(1000); t.hit(); }
  assert.ok(t.sim.drain().some((f) => f.k === 'wind'));
  assert.equal(t.sim.isDown(2), false);
  const r = arena();
  r.hit(); r.run(5000);
  assert.equal(r.hp(2), 82);
  r.run(8000);
  assert.equal(r.hp(2), 100);
});

test('квест даёт опыт один раз, манекены учат только новичков', () => {
  const s = arena();
  s.sim.claimQuest(1, 'q1');
  const xp = s.sim.profile(1)!.xp;
  s.sim.claimQuest(1, 'q1');
  assert.equal(s.sim.profile(1)!.xp, xp);
  const d = s.sim.dummies[0];
  Object.assign(s.a, { x: d.x - 1.5, y: d.y, z: d.z });
  s.b.x += 30;
  for (let i = 0; i < 5; i++) { s.hit(); s.run(600); }
  assert.equal(s.sim.profile(1)!.xp, xp + 5);
  s.run(4500);
  assert.equal(d.hp, 60);
});

test('арена: сбор, отсчёт, урон только в бою, победа и выход', () => {
  const s = arena();
  s.sim.toggleArena(1, s.now());
  s.run(6000);
  assert.equal(s.sim.arena.phase, 'lobby');
  s.sim.toggleArena(2, s.now());
  assert.equal(s.sim.arena.phase, 'countdown');
  const near = () => Object.assign(s.b, { x: s.a.x + 1.2, y: s.a.y, z: s.a.z });
  s.run(3000); near(); s.hit();
  assert.equal(s.hp(2), 100, 'до старта урона нет');
  s.run(2500);
  assert.equal(s.sim.arena.phase, 'fight');
  for (let i = 0; i < 400 && s.sim.arena.phase === 'fight'; i++) { s.run(600); Object.assign(s.a, s.sim.arena.spawn(0)); if (!s.sim.isDown(2)) near(); s.hit(); }
  const st = s.sim.arena.state(s.now());
  assert.equal(st.phase, 'over');
  assert.equal(st.winner, 1);
  s.run(9000);
  assert.equal(s.sim.arena.phase, 'countdown');
  s.run(9000);
  s.sim.leave(2);
  assert.equal(s.sim.arena.state(s.now()).members.length, 1);
});

test('ульта копится от урона, бьёт вокруг и тратится целиком', () => {
  const s = arena();
  assert.equal(s.sim.ult(s.a, s.now(), s.players), false);
  s.sim.vitals(1)!.rage = 100;
  s.b.x = s.a.x - 3;
  assert.equal(s.sim.ult(s.a, s.now(), s.players), true);
  assert.equal(s.hp(2), 62);
  assert.equal(s.sim.vitals(1)!.rage, 0);
  assert.ok(s.sim.vitals(2)!.rage > 0);
  assert.equal(s.sim.ult(s.a, s.now(), s.players), false);
});

test('спутница поднимает на месте', () => {
  const s = arena();
  for (let i = 0; i < 6; i++) { s.hit(); s.run(600); }
  const at = { x: s.b.x, z: s.b.z };
  s.sim.revive(2);
  assert.equal(s.sim.isDown(2), false);
  assert.equal(s.hp(2), 40);
  assert.deepEqual({ x: s.b.x, z: s.b.z }, at);
});
