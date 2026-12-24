import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Physics } from '../game/client/physics';
import { City } from '../game/city/map';

/** Сел в машину, стоя вплотную, — машина остаётся на месте. */
async function sit(gap: number, neighbour?: number) {
  const city = new City(), phys = await Physics.load(city), x = 0, z = 4, y = city.ground(x, z);
  const other = phys.add(KIND, x, y, z, 0); Object.assign(other.target, { x, y, z, yaw: 0 }); phys.autos.set(1, other);
  if (neighbour) { const n = phys.add(KIND, x + neighbour, y, z, 0); Object.assign(n.target, { x: x + neighbour, y, z, yaw: 0 }); phys.autos.set(2, n); }
  for (let i = 0; i < 30; i++) phys.step(1 / 60, { x: x + gap, y, z, foot: true }, () => {});
  phys.autos.delete(1); phys.remove(other); const mine = phys.add(KIND, x, y + 0.02, z, 0, true); mine.calm = 0.8; phys.car = mine;
  let far = 0, high = 0; for (let i = 0; i < 120; i++) { phys.step(1 / 60, { x, y, z, foot: false }, () => {}); const p = mine.body.translation(); far = Math.max(far, Math.hypot(p.x - x, p.z - z)); high = Math.max(high, p.y - y); }
  phys.dispose(); return { far, high };
}
import { CARS } from '../game/city/data';
const KIND = Object.keys(CARS).find((k) => CARS[k].body === 'sedan')!;
test('посадка в машину не отбрасывает её', async () => {
  for (const [gap, n] of [[1.1, 0], [0.7, 0], [0.2, 0], [1.5, 1.6]]) { const r = await sit(gap, n || undefined); console.log(gap, n, r); assert.ok(r.far < 1.2 && r.high < 0.6, `${gap} ${n}: ${r.far} ${r.high}`); }
});
