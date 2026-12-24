import { SKINS } from '../game/city/data';
import { EXIT_DOOR } from '../game/city/rooms';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BIZ, CARS, MISSIONS, WEAPONS } from '../game/city/data';
import { canDrive, City, line, LINES } from '../game/city/map';
import { fresh, restore, till } from '../game/city/profile';
import { starsOf, STARS, type ServerMsg } from '../game/city/protocol';
import { Sim, View, type Player } from '../game/city/sim';

const city = new City();
function world() {
  let s = 7;
  const log: ServerMsg[] = [], sim = new Sim(city, (_, m) => log.push(m), () => (s = (s * 16807) % 2147483647) / 2147483647);
  let now = 1_000_000;
  sim.now = now;
  const run = (sec: number, f?: () => void) => { for (let i = 0; i < sec * 20; i++) { now += 50; f?.(); sim.update(0.05, now); } };
  const p = sim.join('Тест', 0, fresh());
  const go = (q: Player, x: number, z: number) => { q.x = x; q.z = z; q.moved = sim.now; };
  return { sim, log, run, p, go };
}

test('карта: точки, парковки и тротуары не внутри стен', () => {
  for (const o of [...city.pois, ...city.walk]) { const q = { x: o.x, z: o.z }; city.collide(q, 0.2, 0.3); assert.ok(Math.hypot(q.x - o.x, q.z - o.z) < 0.6, JSON.stringify(o)); }
  for (const s of city.spots) assert.ok(!city.buildings.some((b) => b.y < 2 && Math.abs(b.x - s.x) < b.w / 2 && Math.abs(b.z - s.z) < b.d / 2), JSON.stringify(s));
  for (const m of MISSIONS) for (const s of m.steps) if ('at' in s) assert.ok(city.poiById(s.at), s.at);
  for (const b of BIZ) assert.ok(city.poiById(b.id), b.id);
});

test('дороги: по середине каждой полосы можно проехать', () => {
  for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) for (const d of [0, 1]) if (canDrive(i, j, d)) for (let s = 0; s < 96; s += 4) {
    const q = { x: line(i) + (d ? 5.6 : s), z: line(j) + (d ? s : 5.6) };
    assert.equal(city.collide(q, 0.2, 1).hit, 0, `${i} ${j} ${d} ${s}`);
  }
});

test('луч упирается в здание', () => {
  const b = city.buildings.find((x) => x.h > 20 && !x.y)!;
  assert.ok(city.ray(b.x - b.w / 2 - 10, 1.5, b.z, b.x, 1.5, b.z) < 0.99);
  assert.equal(city.ray(line(1), 1.5, line(1) + 5, line(1), 1.5, line(1) + 40), 1);
});

test('город живёт: люди ходят, машины едут и не проваливаются в дома', () => {
  const { sim, run } = world();
  run(40);
  const traffic = [...sim.cars.values()].filter((c) => c.ai);
  assert.ok(sim.npcs.size >= 20 && traffic.length >= 12, `${sim.npcs.size} ${traffic.length}`);
  const was = new Map(traffic.map((c) => [c.id, { x: c.x, z: c.z }]));
  run(16);
  const moved = [...was].filter(([id, a]) => { const c = sim.cars.get(id); return !c || Math.hypot(c.x - a.x, c.z - a.z) > 10; }).length;
  assert.ok(moved > traffic.length * 0.7, `${moved}/${traffic.length}`);
  for (const n of sim.npcs.values()) assert.ok(!city.buildings.some((b) => b.y < 0.1 && b.h > 3 && Math.abs(b.x - n.x) < b.w / 2 - 0.1 && Math.abs(b.z - n.z) < b.d / 2 - 0.1));
});

test('угон: водителя высаживают, даётся звезда, приезжает полиция', () => {
  const { sim, run, p, go } = world();
  run(12);
  const c = [...sim.cars.values()].find((x) => x.ai && x.kind !== 'bus')!;
  go(p, c.x + 1, c.z);
  sim.handle(p.id, { t: 'enter', id: c.id });
  assert.equal(p.car, c.id);
  assert.equal(starsOf(p.heat), 1);
  run(3, () => { p.seen = sim.now; });
  assert.ok([...sim.cars.values()].some((x) => x.chase === p.id));
  p.heat = 0;
});

test('стоящего нарушителя арестовывают и отвозят в отдел', () => {
  const { sim, run, p, go, log } = world();
  go(p, line(3) + 5.6, line(4) + 40); p.safe = 0; p.heat = STARS[0] + 5;
  run(60, () => { if (p.heat) { p.seen = sim.now; p.heat = Math.max(p.heat, 25); p.next = 0; } });
  assert.ok(log.some((m) => m.t === 'toast' && m.text.startsWith('Штраф')), 'арест');
});

test('розыск спадает, если скрыться', () => {
  const { sim, run, p } = world();
  p.heat = 60; p.seen = sim.now;
  for (let i = 0; i < 30 && p.heat; i++) { run(1); for (const [id, c] of sim.cars) if (c.chase) sim.cars.delete(id); for (const [id, n] of sim.npcs) if (n.role === 'cop') sim.npcs.delete(id); }
  assert.equal(p.heat, 0);
});

test('на кампусе игроки не могут ранить друг друга, в городе могут', () => {
  const { sim, p, go } = world(), q = sim.join('Второй', 1, fresh());
  p.safe = q.safe = 0;
  go(p, 0, -40); go(q, 0, -39); q.y = p.y;
  sim.handle(p.id, { t: 'atk', yaw: 0, pitch: 0 });
  assert.equal(q.hp, 100);
  go(p, 0, 60); go(q, 0, 61); p.next = 0;
  sim.handle(p.id, { t: 'atk', yaw: 0, pitch: 0 });
  assert.ok(q.hp < 100);
});

test('пистолет: стена защищает, патроны тратятся', () => {
  const { sim, p, go } = world(), q = sim.join('Второй', 1, fresh());
  p.safe = q.safe = 0; p.profile.guns.pistol = 2; p.w = 'pistol';
  const b = city.buildings.find((x) => x.h > 20 && !x.y)!;
  go(p, b.x - b.w / 2 - 3, b.z); go(q, b.x + b.w / 2 + 3, b.z);
  sim.handle(p.id, { t: 'atk', yaw: Math.PI / 2, pitch: 0 });
  assert.equal(q.hp, 100);
  assert.equal(p.profile.guns.pistol, 1);
});

test('магазин: только рядом и только за деньги', () => {
  const { sim, p, go } = world(), g = city.poiById('guns');
  p.profile.cash = 1_000_000;
  sim.handle(p.id, { t: 'buy', poi: 'guns', buy: { what: 'gun', id: 'pistol' } });
  assert.equal(p.profile.guns.pistol, undefined);
  go(p, g.x, g.z);
  sim.handle(p.id, { t: 'buy', poi: 'guns', buy: { what: 'gun', id: 'pistol' } });
  assert.equal(p.profile.cash, 1_000_000 - WEAPONS.pistol.price);
  sim.handle(p.id, { t: 'buy', poi: 'guns', buy: { what: 'gun', id: 'constructor' as never } });
  sim.handle(p.id, { t: 'buy', poi: 'guns', buy: { what: 'gun', id: 'smg' } });
  sim.handle(p.id, { t: 'buy', poi: 'guns', buy: { what: 'gun', id: 'smg' } });
  assert.equal(p.profile.cash, 1_000_000 - WEAPONS.pistol.price - WEAPONS.smg.price);
});

test('своя машина приезжает, чужой её не угонит, друг садится пассажиром', () => {
  const { sim, p, go } = world(), q = sim.join('Друг', 1, fresh());
  p.profile.cars.push({ kind: 'sedan', color: 3 });
  sim.handle(p.id, { t: 'garage', i: 0 });
  const c = sim.cars.get(p.myCar)!;
  go(q, c.x + 1.5, c.z); sim.handle(q.id, { t: 'enter', id: c.id });
  assert.equal(q.car, 0);
  go(p, c.x + 1.5, c.z); sim.handle(p.id, { t: 'enter', id: c.id });
  assert.equal(p.car, c.id);
  sim.handle(q.id, { t: 'enter', id: c.id });
  assert.equal(q.car, c.id); assert.equal(q.seat, 1);
  assert.equal(p.heat, 0);
});

test('курьер: пять доставок и премия', () => {
  const { sim, run, p, go } = world(), a = city.poiById('courier'), cash = p.profile.cash;
  go(p, a.x, a.z); sim.handle(p.id, { t: 'job', id: 'courier' });
  for (let i = 0; i < 5; i++) { const t = p.task!; go(p, t.points[t.step].x, t.points[t.step].z); run(0.1); }
  assert.equal(p.task, undefined);
  assert.ok(p.profile.cash > cash + 50_000);
});

test('весь сюжет проходится от начала до конца', () => {
  const { sim, run, p, go } = world();
  for (const m of MISSIONS) {
    const s = city.poiById('story');
    go(p, s.x, s.z); sim.handle(p.id, { t: 'mission' });
    assert.equal(p.task?.id, m.id);
    for (let guard = 0; p.task && guard < 40; guard++) {
      const step = m.steps[p.task.step];
      p.hp = 100; p.down = 0;
      if (step.do === 'get' || step.do === 'drive') {
        if (!p.car) { const kind = ('car' in step && step.car) || 'van', c = (sim as unknown as { spawnCar: (k: string, x: number, z: number, y: number) => { id: number; free: boolean } }).spawnCar(kind, p.x + 1, p.z, 0); c.free = true; sim.handle(p.id, { t: 'enter', id: c.id }); }
        if ('at' in step) { const a = city.poiById(step.at), c = sim.cars.get(p.car)!; go(p, a.x, a.z); c.x = a.x; c.z = a.z; }
      } else {
        if (p.car) sim.handle(p.id, { t: 'exit', x: p.x, z: p.z });
        if ('at' in step) { const a = city.poiById(step.at); go(p, a.x, a.z); }
        if (step.do === 'chase') p.heat = 0;
        if (step.do === 'fight') for (const id of p.task.foes) { const n = sim.npcs.get(id); if (n) n.mood = 'ko'; }
      }
      run(0.1);
    }
    assert.equal(p.task, undefined, m.id);
    if (p.car) sim.handle(p.id, { t: 'exit', x: p.x, z: p.z });
  }
  assert.equal(p.profile.missions, MISSIONS.length);
});

test('телепорт сервер отклоняет', () => {
  const { sim, run, p } = world(), x = p.x;
  run(0.5);
  sim.handle(p.id, { t: 'm', x: x + 200, y: 0, z: p.z, yaw: 0 });
  assert.equal(p.x, x);
});

test('сохранение: мусор отбрасывается, гостевые богатства ограничены', () => {
  const now = 1e12;
  assert.deepEqual(restore('мусор', now), fresh());
  const rich = { ...fresh(), cash: 1e11, cars: [{ kind: 'sport', color: 1 }, { kind: 'classic', color: 99 }, { kind: 'police', color: 0 }], biz: { 'biz-factory': 0, 'biz-market': 0 }, guns: { pistol: 1e9 }, skins: [17, 5] };
  const g = restore(rich, now, true), full = restore(rich, now);
  assert.equal(g.cash, 3_000_000); assert.deepEqual(g.cars.map((c) => c.kind), ['classic']); assert.equal(g.biz['biz-factory'], undefined);
  assert.equal(full.cash, 1e11); assert.equal(full.cars.length, 2); assert.ok(!full.skins.includes(17));
  assert.equal(till(full, 'biz-market', now), BIZ[0].income * 480);
  assert.equal(restore({ xp: 500, eco: {} }, now).xp, 500);
  assert.ok(Object.values(CARS).every((c) => c.top < 90));
});

test('сеть: новичку всё рядом, потом только изменения', () => {
  const { sim, run, p } = world();
  run(3);
  const v = new View(), all = () => [...sim.entities()].map((e) => ({ ...e, json: JSON.stringify(e.info) })), a = v.diff(all(), p), b = v.diff(all(), p);
  assert.ok(a.i!.length > 20); assert.equal(b.p.length, 0); assert.equal(b.i, undefined);
  assert.ok(v.diff(all(), { ...p, x: 2000 }).g!.length === a.i!.length);
});

const still = { x: 0, y: 0, z: 0, foot: false };
async function track(kind: string, x: number, z: number, yaw = 0) {
  const { Physics } = await import('../game/client/physics');
  const own = new City(), p = await Physics.load(own), v = p.add(kind, x, 0.02, z, yaw, true);
  p.car = v;
  const run = (sec: number, c = { gas: 0, steer: 0, hand: false }, f?: () => void) => { for (let i = 0; i < sec * 60; i++) { v.controls = c; p.step(1 / 60, still, () => {}); f?.(); } };
  return { own, p, v, run };
}

test('физика: машина стоит на колёсах, разгоняется, тормозит и поворачивает в нужную сторону', async () => {
  for (const kind of Object.keys(CARS)) {
    const { p, v, run } = await track(kind, line(0) + 3, -280);
    run(1.5);
    assert.ok(Math.abs(v.body.translation().y) < 0.05 && v.tyres.every((t) => t.ground), `${kind} ${v.body.translation().y}`);
    run(5, { gas: 1, steer: 0, hand: false });
    const top = v.forward;
    assert.ok(top > CARS[kind].top * 0.28 && Math.abs(v.body.translation().x - line(0) - 3) < 0.6, `${kind} ${top}`);
    run(6, { gas: -1, steer: 0, hand: false }, () => { if (v.forward < 0.5) v.controls.gas = 0; });
    p.dispose();
    const l = await track(kind, -200, -400), r = await track(kind, -200, -400);
    for (const [t, steer] of [[l, 1], [r, -1]] as const) { t.v.body.setLinvel({ x: 0, y: 0, z: 9 }, true); t.run(1, { gas: 0.3, steer, hand: false }); }
    const { angles } = await import('../game/client/physics');
    assert.ok(angles(l.v.body.rotation()).yaw > 0.15 && angles(r.v.body.rotation()).yaw < -0.15, kind);
    l.p.dispose(); r.p.dispose();
  }
});

test('физика: дом останавливает, фонарь ломается, мокрая дорога длиннее', async () => {
  const b = city.buildings.find((x) => x.h > 20 && !x.y)!, a = await track('sedan', b.x, b.z + b.d / 2 + 12, Math.PI);
  a.run(0.3); a.v.body.setLinvel({ x: 0, y: 0, z: -14 }, true); a.run(2, { gas: 1, steer: 0, hand: false });
  assert.ok(a.v.body.translation().z > b.z + b.d / 2 && a.v.hit > 3, `${a.v.body.translation().z} ${a.v.hit}`);
  a.p.dispose();
  const i = city.lamps.findIndex((l) => l.yaw === 0 && Math.abs(l.x) > 20), lamp = city.lamps[i], c = await track('suv', lamp.x, lamp.z + 7, Math.PI);
  c.run(0.3); c.v.body.setLinvel({ x: 0, y: 0, z: -15 }, true); c.run(0.6);
  assert.ok(c.p.broken.some((q) => q.kind === 'pole' && q.i === i), 'столб'); assert.ok(Math.abs(c.v.forward) > 5, `${c.v.forward}`);
  c.p.dispose();
  const stop = async (wet: number) => { const t = await track('sedan', line(0) + 3, -280); t.p.wet = wet; t.run(0.5); t.v.body.setLinvel({ x: 0, y: 0, z: 25 }, true); const z = t.v.body.translation().z; let far = 0; t.run(7, { gas: -1, steer: 0, hand: false }, () => { if (t.v.forward > 0.7) far = t.v.body.translation().z - z; }); t.p.dispose(); return far; };
  const dry = await stop(0), wet = await stop(1);
  assert.ok(dry > 20 && dry < 45 && wet > dry * 1.2, `${dry} ${wet}`);
});

test('физика: упавшее тело лежит на земле и не разваливается', async () => {
  const { Physics } = await import('../game/client/physics'), p = await Physics.load(new City()), x = 0, z = 60, q = { x: 0, y: 0, z: 0, w: 1 };
  const j: Record<string, { x: number; y: number; z: number }> = { pelvis: { x, y: 0.95, z }, chest: { x, y: 1.25, z }, neck: { x, y: 1.5, z }, head: { x, y: 1.58, z }, top: { x, y: 1.78, z } };
  for (const [s, k] of [['l', 1], ['r', -1]] as const) Object.assign(j, { [`${s}Arm`]: { x: x + k * 0.18, y: 1.42, z }, [`${s}Fore`]: { x: x + k * 0.22, y: 1.14, z }, [`${s}Hand`]: { x: x + k * 0.24, y: 0.88, z }, [`${s}Thigh`]: { x: x + k * 0.1, y: 0.92, z }, [`${s}Calf`]: { x: x + k * 0.1, y: 0.5, z }, [`${s}Foot`]: { x: x + k * 0.1, y: 0.1, z } });
  const d = p.doll(j, Object.fromEntries(Object.keys(j).map((k) => [k, q])), { x: 6, y: 2, z: 0 });
  for (let i = 0; i < 240; i++) p.step(1 / 60, { x, y: 0, z, foot: false }, () => {});
  const at = d.bodies.map((b) => b.translation());
  assert.ok(at.every((t) => t.y > -0.05 && t.y < 0.7), JSON.stringify(at.map((t) => +t.y.toFixed(2))));
  assert.ok(at.every((t) => Math.hypot(t.x - at[0].x, t.z - at[0].z) < 1.4) && at[0].x > 1, 'целое и отлетело');
  p.drop(d); p.dispose();
});

test('сбитая машина: сервер верит только правдоподобному', () => {
  const { sim, run, p, go } = world();
  run(10);
  const c = [...sim.cars.values()].find((x) => x.ai && x.rail && x.kind !== 'bus')!, m = (x: number, force = 9) => sim.handle(p.id, { t: 'shove', id: c.id, x, y: 0, z: c.z, yaw: 1, pitch: 0, roll: 0.1, v: 2, force });
  const x0 = c.x;
  go(p, c.x + 60, c.z); m(c.x + 1); assert.equal(c.x, x0);
  go(p, c.x + 3, c.z); m(c.x + 50); assert.equal(c.x, x0);
  m(x0 + 1.5); assert.ok(Math.abs(c.x - x0 - 1.5) < 1e-6 && c.ai === 0 && c.hp < CARS[c.kind].hp && p.heat > 0);
});

test('степь: физика и сервер видят одну высоту, по трассе можно ехать', async () => {
  const { Physics } = await import('../game/client/physics'), { RING } = await import('../game/city/map');
  const own = new City(), p = await Physics.load(own), v = p.add('suv', 0, -50, 0, 0, true); p.world.step();
  let worst = 0;
  for (let i = 0; i < 400; i++) {
    const x = Math.sin(i * 12.9) * 980, z = Math.cos(i * 7.3) * 980; if (Math.max(Math.abs(x), Math.abs(z)) < 520 || own.collide({ x, z }, own.land(x, z) + 0.1, 1).hit) continue;
    const hit = p.ray({ x, y: 200, z }, { x: 0, y: -1, z: 0 }, 400, v.body); assert.ok(hit, `${x} ${z}`); worst = Math.max(worst, Math.abs(200 - hit.toi - own.land(x, z)));
  }
  assert.ok(worst < 0.6, `высота расходится на ${worst}`); p.dispose();
  const a = 0.5, x = Math.cos(a) * RING, z = Math.sin(a) * RING, t = await track('suv', x, z, -a); t.v.body.setTranslation({ x, y: own.land(x, z) + 0.4, z }, true);
  t.run(1); t.run(5, { gas: 1, steer: 0, hand: false }); const q = t.v.body.translation();
  assert.ok(t.v.forward > 12 && Math.abs(q.y - own.land(q.x, q.z)) < 1.2 && !t.v.flipped, `${t.v.forward} ${q.y} ${own.land(q.x, q.z)}`); t.p.dispose();
});

test('аэродром: заезд по прямой начинается и заканчивается на полосе', () => {
  const { sim, run, p, go } = world(), at = city.poiById('drag'); p.profile.cash = 50_000; go(p, at.x, at.z);
  const c = (sim as unknown as { spawnCar: (k: string, x: number, z: number, y: number) => { id: number; free: boolean; x: number; z: number; v: number } }).spawnCar('sport', p.x + 1, p.z, 0); c.free = true;
  sim.handle(p.id, { t: 'enter', id: c.id }); sim.handle(p.id, { t: 'job', id: 'race' }); assert.equal(p.task?.of, 1);
  const end = p.task!.points[0]; assert.ok(city.paved(end.x, end.z)); c.x = p.x = end.x; c.z = p.z = end.z; run(0.2); assert.ok(!p.task && p.profile.cash > 50_000);
});

test('арена магии: вход, меч, блок, огонь, лёд, победа и выход', async () => {
  const { inRealm, REALM, SPELLS, WIN, EXIT } = await import('../game/city/realm'), hit = (n = 0) => sim.handle(p.id, { t: 'atk', yaw: aim(p, q), pitch: 0, n });
  const { sim, run, p, go } = world(), q = sim.join('Друг', 1, fresh()), gate = city.poiById('portal'), aim = (a: Player, b: Player) => Math.atan2(b.x - a.x, b.z - a.z);
  for (const o of [p, q]) { go(o, gate.x, gate.z); sim.handle(o.id, { t: 'portal' }); assert.ok(inRealm(o.x) && o.w === 'sword'); }
  const face = (d: number) => { go(p, REALM.x, REALM.z - d / 2); go(q, REALM.x, REALM.z + d / 2); p.y = q.y = 0.9; for (const o of [p, q]) { o.hp = 100; o.mana = 100; o.safe = 0; o.down = 0; o.next = 0; o.aim = false; o.waits = {}; o.stun = 0; o.cut = undefined; o.guard = 0; } };
  for (const n of [0, 1, 2]) { face(1.6); hit(n); run(0.1); assert.equal(q.hp, 100, 'замах не ранит'); run(0.5); assert.equal(q.hp, n === 2 ? 66 : 76, `удар ${n}`); }
  face(3); hit(); run(0.7); assert.equal(q.hp, 100, 'не дотянулся');
  face(1.6); sim.handle(p.id, { t: 'atk', yaw: aim(p, q) + Math.PI, pitch: 0, n: 0 }); run(0.7); assert.equal(q.hp, 100, 'мимо');
  face(1.6); q.aim = true; q.yaw = aim(q, p); hit(); run(0.4); assert.ok(q.hp > 94 && p.stun > sim.now, `${q.hp}`);
  face(1.6); hit(); run(0.1); q.aim = true; q.guard = sim.now; q.yaw = aim(q, p); run(0.3); assert.ok(p.stun > sim.now + 500, 'точный блок');
  face(12); sim.handle(p.id, { t: 'cast', id: 'fire', yaw: aim(p, q), pitch: 0 }); assert.equal(p.mana, 100 - SPELLS.fire.mana); run(1); assert.equal(q.hp, 100 - SPELLS.fire.damage);
  sim.handle(p.id, { t: 'cast', id: 'meteor', yaw: aim(p, q), pitch: 0 }); const m = p.mana; sim.handle(p.id, { t: 'cast', id: 'meteor', yaw: aim(p, q), pitch: 0 }); assert.equal(p.mana, m, 'второй раз сразу нельзя');
  face(10); sim.handle(p.id, { t: 'cast', id: 'ice', yaw: aim(p, q), pitch: 0 }); run(0.6); assert.ok(q.cold > sim.now && q.hp < 100);
  face(10); sim.handle(p.id, { t: 'cast', id: 'bolt', yaw: aim(p, q), pitch: 0 }); assert.ok(q.hp < 100);
  face(10); sim.handle(p.id, { t: 'cast', id: 'blink', yaw: 0, pitch: 0 }); assert.ok(p.z - REALM.z > 1);
  const cash = p.profile.cash; for (let i = p.score; i < WIN; i++) { face(1.6); q.hp = 5; hit(); run(0.5); assert.ok(q.down); run(3.2); assert.ok(!q.down && q.hp === 100); }
  assert.ok(p.profile.cash > cash && p.score === 0 && !p.heat); assert.equal(q.profile.cash, fresh().cash);
  sim.leave(q.id); run(10); assert.ok(![...sim.npcs.values()].some((n) => inRealm(n.x)), 'ботов на арене нет');
  go(p, EXIT.x, EXIT.z); p.down = 0; sim.handle(p.id, { t: 'portal' }); assert.ok(!inRealm(p.x) && p.w === 'fist');
});

test('госслужба: приём, форма, вызовы, звания, задержание и увольнение', async () => {
  const { ORG_IDS, ORGS } = await import('../game/city/orgs'), { SKINS } = await import('../game/city/data');
  for (const id of ORG_IDS) {
    const { sim, run, p, go } = world(), o = ORGS[id], hq = city.poiById(o.poi); p.profile.sex = 'f'; p.safe = 1e15;
    assert.ok(CARS[o.car] && !SKINS[o.skin.m].female && SKINS[o.skin.f].female && city.spots.some((s) => s.kind === o.car), id);
    go(p, hq.x, hq.z); if (o.level > 1) { sim.handle(p.id, { t: 'org', do: 'join', id }); assert.equal(p.profile.org, '', 'рано'); }
    p.profile.xp = 5000; sim.handle(p.id, { t: 'org', do: 'join', id }); sim.handle(p.id, { t: 'org', do: 'duty' }); assert.ok(p.duty); assert.equal(sim.me(p).look, o.skin.f);
    const cash = p.profile.cash; sim.handle(p.id, { t: 'org', do: 'call' }); assert.equal(p.task?.kind, 'org');
    const car = (sim as unknown as { spawnCar: (k: string, x: number, z: number, y: number) => { id: number; free: boolean; x: number; z: number } }).spawnCar(o.car, hq.x, hq.z + 3, 0);
    for (let i = 0; i < 9 && p.task; i++) {
      const s = p.task.steps![p.task.step]; if (p.car && !s.car) sim.handle(p.id, { t: 'exit', x: car.x + 2, z: car.z });
      car.x = s.x; car.z = s.z; go(p, s.x, s.z); if (s.car && !p.car) sim.handle(p.id, { t: 'enter', id: car.id });
      run(0.2); if (s.do === 'fight') for (const f of p.task.foes) sim.npcs.get(f)!.mood = 'ko'; run((s.sec ?? 0) + 1);
    }
    assert.ok(!p.task && p.profile.orgXp === 12 && p.profile.cash > cash, `${id} ${p.profile.orgXp}`); assert.ok(!p.heat, 'служебная машина не угон');
    p.profile.orgXp = 59; if (id === 'police') { const q = sim.join('Вор', 0, fresh()); go(q, p.x + 1, p.z); q.heat = STARS[0] + 5; sim.handle(p.id, { t: 'org', do: 'help' }); assert.ok(q.busted && p.profile.orgXp > 60); }
    const back = restore(p.profile, 1); assert.ok(back.org === id && back.sex === 'f' && back.skins.every((i) => SKINS[i].female));
    sim.handle(p.id, { t: 'org', do: 'leave' }); assert.ok(!p.duty && p.profile.org === '');
  }
});

test('помещения: вход, покупка у стойки, стены и выход', () => {
  const { sim, p, go } = world(); p.profile.cash = 1_000_000;
  for (const r of city.rooms) {
    const door = city.poiById(r.id); go(p, door.x, door.z); sim.handle(p.id, { t: 'door', id: r.id });
    assert.ok(p.x < -2500, `вошли: ${r.id}`);
    const spot = { x: p.x, z: p.z }; assert.ok(!city.collide(spot, 0, 0.36).hit, `у двери свободно: ${r.id}`);
    if (r.desk) { const d = { ...r.desk }; assert.ok(!city.collide(d, 0, 0.36).hit, `у стойки свободно: ${r.id}`); }
    // От двери можно дойти до стойки.
    if (r.desk) { const seen = new Set<string>(), todo = [[Math.round(p.x * 2), Math.round(p.z * 2)]]; let ok = false; while (todo.length) { const [a, b] = todo.pop()!, key = `${a},${b}`; if (seen.has(key)) continue; seen.add(key); const q = { x: a / 2, z: b / 2 }; if (Math.abs(q.x - r.x) > r.w / 2 || Math.abs(q.z - r.z) > r.d / 2 || city.collide(q, 0, 0.34).hit) continue; if (Math.hypot(q.x - r.desk.x, q.z - r.desk.z) < 0.8) { ok = true; break; } todo.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]); } assert.ok(ok, `проход к стойке: ${r.id}`); }
    sim.handle(p.id, { t: 'door', id: EXIT_DOOR + r.id }); assert.ok(p.x > -1000, `вышли: ${r.id}`);
    assert.ok(Math.hypot(p.x - door.x, p.z - door.z) < 6, `вышли у двери: ${r.id}`);
  }
  const g = city.poiById('guns'), room = city.rooms.find((r) => r.id === 'guns')!; go(p, g.x, g.z); sim.handle(p.id, { t: 'door', id: 'guns' }); go(p, room.desk!.x, room.desk!.z);
  sim.handle(p.id, { t: 'buy', poi: 'in:guns', buy: { what: 'gun', id: 'pistol' } }); assert.equal(p.profile.cash, 1_000_000 - WEAPONS.pistol.price);
  const admin = SKINS.findIndex((s) => s.role === 'admin'); sim.handle(p.id, { t: 'buy', poi: 'in:guns', buy: { what: 'skin', id: admin } as never }); assert.ok(!p.profile.skins.includes(admin));
});
