"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { Engine } from "@/game/client/engine";
import { useRpg } from "@/game/client/rpgStore";
import { BUSINESSES, businessIncome, CONTRACTS, contractPay, FEATHER_BONUS, feathersFor, GEAR, GEAR_MAX, gearPrice, income, MILESTONES, money, price, REBIRTH_AT, type Economy, type Gear } from "@/game/rpg/tycoon";

/** Сервер присылает баланс раз в пару секунд, между посылками досчитываем сами. */
export function useCoins(e: Economy, at: number) {
  const [now, setNow] = useState(at);
  useEffect(() => { const t = setInterval(() => setNow(performance.now()), 200); return () => clearInterval(t); }, []);
  return e.coins + income(e) * Math.min(4, Math.max(0, now - at) / 1000);
}

const buyBtn = "cursor-pointer rounded-md bg-ink px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-paper enabled:hover:bg-[#443e63] disabled:cursor-default disabled:opacity-35";

export default function Business({ engine }: { engine: Engine }) {
  const r = useRpg(), e = r.profile.eco;
  const coins = useCoins(e, r.profileAt);
  const [qty, setQty] = useState<1 | 10>(1);
  const [sure, setSure] = useState(false);
  const feathers = feathersFor(e);

  return (
    <motion.section
      aria-label="Дело" data-testid="biz"
      className="pointer-events-auto absolute top-1/2 left-1/2 max-h-[90vh] w-[min(980px,96vw)] overflow-y-auto rounded-lg bg-paper p-6 shadow-[0_4px_0_rgb(43_39_64/.28)]"
      initial={{ opacity: 0, x: "-50%", y: "-46%" }} animate={{ opacity: 1, x: "-50%", y: "-50%" }} exit={{ opacity: 0, x: "-50%", y: "-46%" }} transition={{ duration: 0.2 }}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold">Дело</h2>
          <p className="text-lg font-bold tabular-nums" data-testid="coins">{money(coins)} ветриков</p>
          <p className="text-sm tabular-nums">+{money(income(e))} в секунду{e.feathers > 0 && `, перья дают +${Math.round(e.feathers * FEATHER_BONUS * 100)}%`}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={buyBtn} onClick={() => setQty(qty === 1 ? 10 : 1)}>Покупать по {qty}</button>
          <button type="button" className={buyBtn} onClick={() => engine.togglePanel("biz")}>Закрыть (T)</button>
        </div>
      </header>
      <div className="mt-4 grid gap-6 md:grid-cols-[3fr_2fr]">
        <ul className="space-y-2">
          {BUSINESSES.map((b, i) => {
            const cost = price(e, i, qty), n = e.owned[i], next = MILESTONES.find((m) => m > n);
            const hidden = i > 1 && !n && !e.owned[i - 1];
            return (
              <li key={b.name} className={`flex items-center justify-between gap-3 rounded-md border-2 px-3 py-2 ${n ? "border-mint bg-mint/10" : "border-ink/15"} ${hidden ? "opacity-50" : ""}`}>
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{hidden ? "Новое предприятие" : b.name}{n > 0 && <span className="tabular-nums"> × {n}</span>}</p>
                  <p className="text-xs">{hidden ? "Сначала открой предыдущее" : n ? `+${money(businessIncome(e, i))}/с${next ? `, удвоение на ${next}` : ""}` : b.text}</p>
                </div>
                <button type="button" className={buyBtn} disabled={hidden || coins < cost} onClick={() => engine.buy(i, qty)}>{money(cost)}</button>
              </li>
            );
          })}
        </ul>
        <div className="space-y-5 text-sm">
          <section>
            <h3 className="font-bold text-coral">Контракты</h3>
            <p className="text-xs">За каждый: {money(contractPay(e))} ветриков и 40 опыта</p>
            <ul className="mt-1.5 space-y-1">{e.contracts.map((c) => <li key={c.id} className="flex justify-between gap-2"><span>{CONTRACTS[c.id].text}</span><b className="tabular-nums">{c.done}/{CONTRACTS[c.id].count}</b></li>)}</ul>
          </section>
          <section>
            <h3 className="font-bold text-coral">Кузница</h3>
            {(Object.keys(GEAR) as Gear[]).map((g) => (
              <div key={g} className="mt-1.5 flex items-center justify-between gap-2">
                <div><p className="font-semibold">{GEAR[g].name}, ур. {e.gear[g]}</p><p className="text-xs">{GEAR[g].text}</p></div>
                {e.gear[g] < GEAR_MAX ? <button type="button" className={buyBtn} disabled={coins < gearPrice(e, g)} onClick={() => engine.forge(g)}>{money(gearPrice(e, g))}</button> : <b>Максимум</b>}
              </div>
            ))}
          </section>
          <section>
            <h3 className="font-bold text-coral">Перерождение{e.rebirths > 0 && `: ${e.rebirths}`}</h3>
            <p className="text-xs">Деньги и предприятия начнутся заново. Перья, снаряжение, уровень, навыки и отношения останутся. Перо: +10% дохода навсегда. Каждое перерождение: +5% опыта.</p>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/12"><i className="block h-full bg-sun" style={{ width: `${Math.min(100, (e.earned / REBIRTH_AT) * 100)}%` }} /></div>
            <button type="button" className={`${buyBtn} mt-2 w-full`} disabled={!feathers} onClick={() => { if (sure) engine.rebirth(); setSure(!sure); }}>
              {!feathers ? `Заработай ${money(REBIRTH_AT)} (сейчас ${money(e.earned)})` : sure ? "Точно начать заново?" : `Переродиться: +${feathers} перьев`}
            </button>
          </section>
        </div>
      </div>
    </motion.section>
  );
}
