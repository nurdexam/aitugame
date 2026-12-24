"use client";

import { useState } from "react";
import type { Engine } from "@/game/client/engine";
import { game as store, useGame } from "@/game/client/store";
import { CARS, money } from "@/game/city/data";
import { ORGS, RANK_AT, rankOf, ORG_IDS } from "@/game/city/orgs";
import { btn, ghost, Row } from "./ui";

/** Служба игрока: звание, смена, вызовы. Одна и та же панель в здании и в телефоне. */
export default function Service({ engine, close }: { engine: Engine; close: () => void }) {
  const s = useGame(), p = s.me.profile, [sure, setSure] = useState(false);
  const way = (poi: string) => { const q = engine.city.poiById(poi); store.set({ way: { x: q.x, z: q.z } }); close(); };
  if (!p.org) return <><p className="mb-3">Поступить можно в здании организации, значок «С» на карте.</p><ul>{ORG_IDS.map((id) => <Row key={id} title={ORGS[id].name} text={`${ORGS[id].about} С ${ORGS[id].level} уровня.`}><button type="button" className={ghost} onClick={() => way(ORGS[id].poi)}>Маршрут</button></Row>)}</ul></>;
  const o = ORGS[p.org], r = rankOf(p.orgXp), next = RANK_AT[r + 1], say = (d: "duty" | "call" | "leave", shut = false) => { engine.send({ t: "org", do: d }); if (shut) close(); };
  return (
    <div data-testid="service">
      <p className="text-lg font-semibold">{o.ranks[r]}</p>
      <p className="text-sm text-paper/75">{next ? `До звания «${o.ranks[r + 1]}»: ${next - p.orgXp} очков службы` : "Высшее звание"}</p>
      <ul className="mt-3 space-y-1 text-sm"><li>Зарплата на смене: {money(o.pay * (1 + r * 0.5) * s.rules.salary)} каждые 5 минут</li><li>За вызов: {money(o.call * (1 + r * 0.35) * s.rules.salary)}</li><li>Служебная машина: {CARS[o.car].name}, стоит у здания</li>{o.help && <li>Клавиша G: {o.help}</li>}<li>Рация: напиши в чат /r и сообщение</li></ul>
      <div className="mt-4 flex flex-wrap gap-2">
        {s.me.duty && <button type="button" className={btn} disabled={!!s.task} onClick={() => say("call", true)}>Взять вызов</button>}
        <button type="button" className={s.me.duty ? ghost : btn} onClick={() => say("duty")}>{s.me.duty ? "Закончить смену" : "Начать смену"}</button>
        {!s.me.duty && <button type="button" className={ghost} onClick={() => way(o.poi)}>Маршрут к зданию</button>}
        <button type="button" className={ghost} onClick={() => (sure ? say("leave") : setSure(true))}>{sure ? "Точно уволиться? Звание сгорит" : "Уволиться"}</button>
      </div>
    </div>
  );
}
