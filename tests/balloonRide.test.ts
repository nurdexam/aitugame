import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BalloonRide, CANCEL_GUARD_MS, COOLDOWN_MS, FLOAT_MS, INFLATE_MS, LineBag } from '../game/shared/balloonRide';
import { NpcSim } from '../game/shared/npc';
import { overlaps } from '../game/shared/physics';
import type { PlayerState } from '../game/shared/protocol';
import { ROPE_MAX } from '../game/shared/tether';
import { CENTER, World } from '../game/shared/world';

const STEP = 50;
const world = new World();

function setup(x = CENTER + 0.5, z = CENTER + 0.5) {
  const sim = new NpcSim(world);
  const p: PlayerState = { id: 1, name: 'A', color: 0, yaw: 0, air: false, cd: 0, v: {} as PlayerState['v'], emote: { kind: '', n: 0 }, ...world.freeSpot(x, z) };
  const players = new Map([[1, p]]);
  const girl = sim.npcs[0];
  Object.assign(girl.body, world.freeSpot(p.x + 1, p.z));
  let now = 1000;
  const run = (ms: number, each?: () => void) => {
    for (let t = 0; t < ms; t += STEP) { now += STEP; sim.update(STEP / 1000, now, players); each?.(); }
  };
  return { sim, p, players, girl, run, press: () => sim.interact(p, now), time: () => now };
}

test('FSM проходит idle → inflating → floating (10 с) → returning → idle', () => {
  const r = new BalloonRide(() => 0.5);
  assert.equal(r.start(1, 0), true);
  assert.equal(r.phase, 'inflating');
  r.update(INFLATE_MS - 1); assert.equal(r.phase, 'inflating');
  assert.deepEqual(r.update(INFLATE_MS), ['floating']);
  r.update(INFLATE_MS + FLOAT_MS - 1); assert.equal(r.phase, 'floating');
  assert.deepEqual(r.update(INFLATE_MS + FLOAT_MS), ['returning']);
  r.landed(); assert.equal(r.phase, 'idle'); assert.equal(r.owner, 0);
});

test('повторный старт запрещён, отмена работает только после защиты от дребезга', () => {
  const r = new BalloonRide();
  r.start(1, 0);
  assert.equal(r.start(2, 10), false);
  assert.equal(r.cancel(CANCEL_GUARD_MS - 1), false);
  assert.equal(r.cancel(CANCEL_GUARD_MS), true);
  assert.equal(r.phase, 'returning');
  assert.equal(r.cancel(CANCEL_GUARD_MS + 50), false);
});

test('за полёт звучит несколько реплик, и они не повторяются подряд', () => {
  const r = new BalloonRide(() => 0.5);
  r.start(1, 0);
  let n = 0;
  for (let t = 0; t < 13_000; t += STEP) n += r.update(t).filter((e) => e === 'taunt').length;
  assert.ok(n >= 3 && n <= 4, `реплик: ${n}`);
  const bag = new LineBag(['a', 'b', 'c']);
  assert.deepEqual(new Set([bag.next(), bag.next(), bag.next()]).size, 3);
});

test('спам E не сбивает полёт, после приземления действует кулдаун', () => {
  const s = setup();
  assert.equal(s.press(), true);
  for (let i = 0; i < 8; i++) { s.run(STEP); s.press(); }
  assert.equal(s.girl.ride.phase, 'inflating');
  s.run(INFLATE_MS + FLOAT_MS);
  let guard = 0;
  while (s.girl.ride.active && guard++ < 300) s.run(STEP);
  assert.equal(s.girl.mode, 'follow');
  assert.equal(s.press(), false);
  assert.ok(s.p.cd > 0);
  s.run(COOLDOWN_MS);
  Object.assign(s.girl.body, world.freeSpot(s.p.x + 1, s.p.z));
  assert.equal(s.press(), true);
});

test('выход и возрождение игрока отцепляют трос', () => {
  const left = setup();
  left.press(); left.run(3000);
  assert.equal(left.girl.ride.phase, 'floating');
  left.players.delete(1); left.sim.playerLeft(1, left.time()); left.run(STEP);
  assert.equal(left.girl.ride.phase, 'returning');
  left.run(12_000);
  assert.equal(left.girl.ride.phase, 'idle');

  const dead = setup();
  dead.press(); dead.run(2000);
  dead.sim.playerRespawned(1, dead.time());
  assert.equal(dead.girl.ride.phase, 'returning');
});

test('в мастерской с потолком и в лесу девушка не проходит сквозь блоки, трос не рвётся', () => {
  let checked = 0;
  const spots: [number, number][] = [[CENTER + 13.5, CENTER - 11.5]];
  for (let a = 0; a < 6.28; a += 0.35) spots.push([CENTER + Math.sin(a) * 26, CENTER + Math.cos(a) * 26]);
  for (const [x, z] of spots) {
    const s = setup(x, z);
    if (!s.press()) continue;
    let k = 0;
    s.run(11_000, () => {
      assert.equal(overlaps(world, s.girl.body), false, `внутри блока у ${x},${z}`);
      if (s.girl.ride.phase === 'floating') {
        assert.ok(Math.hypot(s.girl.body.x - s.p.x, s.girl.body.y - s.p.y, s.girl.body.z - s.p.z) <= ROPE_MAX + 0.01);
        checked++;
      }
      k += 0.05;
      // Игрок ходит кругами, заходя под кроны и за стены.
      Object.assign(s.p, world.freeSpot(x + Math.sin(k) * 3, z + Math.cos(k) * 3));
    });
  }
  assert.ok(checked > 2000);
});

test('Амир замечает издалека и догоняет и не остывает', () => {
  const sim = new NpcSim(world), amir = sim.npcs[6], start = world.freeSpot(CENTER + 0.5, CENTER + 0.5);
  sim.npcs.splice(0, 7, amir);
  const p: PlayerState = { id: 1, name: 'A', color: 0, yaw: 0, air: false, cd: 0, v: {} as PlayerState['v'], emote: { kind: '', n: 0 }, ...start };
  Object.assign(amir.body, world.freeSpot(CENTER - 28, CENTER));
  const players = new Map([[1, p]]), dist = () => Math.hypot(amir.body.x - p.x, amir.body.z - p.z);
  let now = 0, t = 0;
  for (; t < 20_000 && dist() > 2.6; t += STEP) sim.update(STEP / 1000, (now += STEP), players);
  assert.ok(t < 15_000, `догнала за ${t / 1000} с`);
  for (let i = 0; i < 1200; i++) sim.update(STEP / 1000, (now += STEP), players);
  assert.equal(amir.mode, 'follow', 'через минуту не заскучала');
});
