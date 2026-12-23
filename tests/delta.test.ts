import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DeltaDecoder, DeltaEncoder } from '../game/shared/delta';

interface E { id: number; x: number; y: number; z: number; yaw: number; name: string; v: { hp: number } }
const make = (id: number): E => ({ id, x: id, y: 1, z: 2, yaw: 0, name: `n${id}`, v: { hp: 100 } });

test('дельты восстанавливают мир, стоящие и неизменные ничего не стоят', () => {
  const enc = new DeltaEncoder<E>(), dec = new DeltaDecoder<E>();
  let w = [make(1), make(2), make(3)];
  assert.deepEqual(dec.apply(enc.next(w)), w);
  assert.deepEqual(enc.next(w), { p: [], i: [], gone: [] });
  w = [{ ...w[0], x: 9 }, { ...w[2], v: { hp: 5 } }, make(4)];
  assert.deepEqual(dec.apply(enc.next(w)), w);
  const late = new DeltaDecoder<E>();
  late.apply(DeltaEncoder.full([make(7)]));
  assert.deepEqual(late.apply(DeltaEncoder.full(w)), w, 'полный снимок заменяет устаревший мир');
});
