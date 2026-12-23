import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUSINESSES, buy, collectAway, CONTRACTS, deed, feathersFor, forge, freshEconomy, gain, income, money, price, rebirth, restoreEconomy } from '../game/rpg/tycoon';

/** Жадный игрок: каждую секунду берёт то, что быстрее окупается. */
function play(e = freshEconomy(), limit = 4 * 3600) {
  for (let s = 1; s <= limit; s++) {
    gain(e, income(e));
    for (let k = 0; k < 20; k++) {
      const best = BUSINESSES.map((b, i) => ({ i, r: b.income / price(e, i) })).filter((x) => price(e, x.i) <= e.coins).sort((a, b) => b.r - a.r)[0];
      if (!best) break;
      buy(e, best.i, 1);
    }
    if (feathersFor(e)) return { e, s };
  }
  return { e, s: limit };
}

test('темп: первое перерождение за разумное время, второе быстрее', () => {
  const a = play();
  assert.ok(a.s > 8 * 60 && a.s < 90 * 60, `первое: ${(a.s / 60).toFixed(1)} мин`);
  a.e.gear.blade = 2;
  assert.equal(rebirth(a.e), true);
  assert.equal(income(a.e), 0);
  assert.equal(a.e.gear.blade, 2, 'снаряжение остаётся');
  assert.ok(a.e.feathers >= 5);
  const b = play(a.e);
  assert.ok(b.s < a.s, `второе: ${(b.s / 60).toFixed(1)} мин`);
  console.log(`# первое перерождение ${(a.s / 60).toFixed(0)} мин, второе ${(b.s / 60).toFixed(0)} мин`);
});

test('в долг не продаём, десяток стоит как десять штук', () => {
  const e = freshEconomy();
  assert.equal(buy(e, 1, 1), false);
  assert.equal(forge(e, 'blade'), false);
  assert.equal(rebirth(e), false);
  for (const bad of [-1, 99, 0.5, NaN]) assert.equal(buy(e, bad, 1), false);
  assert.equal(buy(e, 0, -5), false);
  let sum = 0; const f = freshEconomy(); f.coins = 1e6;
  const ten = price(f, 0, 10);
  for (let i = 0; i < 10; i++) { sum += price(f, 0); buy(f, 0, 1); }
  assert.ok(Math.abs(sum - ten) <= 10);
  assert.equal(income(f), 0.5 * 10 * 2, 'на десятом доход удваивается');
});

test('отсутствие оплачивается наполовину и не дольше 8 часов', () => {
  const e = freshEconomy(); e.owned[1] = 1;
  collectAway(e, 3_600_000);
  assert.equal(e.away, 9000);
  const f = freshEconomy(); f.owned[1] = 1;
  collectAway(f, 1e12);
  assert.equal(f.away, 5 * 8 * 3600 * 0.5);
  collectAway(f, -5);
  assert.equal(f.away, 0);
});

test('контракты платят и сменяются без повторов', () => {
  const e = freshEconomy();
  for (let i = 0; i < CONTRACTS[0].count; i++) deed(e, 'hit');
  assert.ok(e.coins > 15);
  assert.equal(new Set(e.contracts.map((c) => c.id)).size, 3);
});

test('битое сохранение безопасно, числа читаются', () => {
  for (const bad of [null, 7, { coins: NaN, owned: 'x', gear: 3, contracts: [{ id: 99 }] }, { coins: -5, owned: [1e9] }]) {
    const e = restoreEconomy(bad);
    assert.ok(e.coins >= 0 && Number.isFinite(income(e)) && e.contracts.length === 3);
  }
  assert.equal(money(1234), '1,23 тыс.');
  assert.equal(money(5_600_000), '5,6 млн');
  assert.equal(money(0.5), '0,5');
});
