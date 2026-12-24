"use client";

import { useEffect, useState } from "react";
import type { Engine } from "@/game/client/engine";
import { useGame } from "@/game/client/store";
import { AMMO_MAX, ARMOR_PRICE, BASIC_PRICE, BIZ, CARS, DEALER, fits, GARAGE_MAX, HOMES, isJob, JOBS, MISSIONS, money, PAINTS, SKINS, WEAPON_IDS, WEAPONS } from "@/game/city/data";
import { level, till } from "@/game/city/profile";
import Service from "./Service";
import { ORG_IDS, ORGS } from "@/game/city/orgs";
import { INSIDE, SNACKS } from "@/game/city/rooms";
import type { Poi } from "@/game/city/map";
import { btn, ghost, Row, Window } from "./ui";

function Colors({ value, onPick }: { value: number; onPick: (i: number) => void }) {
  return <div className="flex flex-wrap gap-2">{PAINTS.map((c, i) => <button key={c} type="button" aria-label={`Цвет ${i + 1}`} aria-pressed={i === value} onClick={() => onPick(i)} style={{ background: c }} className={`h-8 w-8 cursor-pointer rounded border border-paper/30 ${i === value ? "outline-2 outline-offset-2 outline-line" : ""}`} />)}</div>;
}

export default function Shop({ engine, poi }: { engine: Engine; poi: Poi }) {
  const s = useGame(), p = s.me.profile, [color, setColor] = useState(1), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const close = () => engine.open(""), k = poi.kind, id = poi.id.replace(INSIDE, "");
  const cash = <>У тебя {money(p.cash)}</>;

  if (k === "guns") return (
    <Window title={poi.name} sub={cash} onClose={close}>
      <ul>
        {WEAPON_IDS.slice(1).filter((id) => s.rules.guns || !WEAPONS[id].ammo).map((id) => { const w = WEAPONS[id], own = p.guns[id]; return (
          <Row key={id} title={w.name} text={own !== undefined && w.ammo ? `Патронов: ${own} из ${AMMO_MAX}` : `Урон ${w.damage}`}>
            {own === undefined ? <button type="button" className={btn} disabled={p.cash < w.price} onClick={() => engine.buy({ what: "gun", id })}>{money(w.price)}</button>
              : w.ammo ? <button type="button" className={btn} disabled={p.cash < w.ammoPrice! || own >= AMMO_MAX} onClick={() => engine.buy({ what: "ammo", id })}>+{w.ammo} за {money(w.ammoPrice!)}</button> : <span className="text-sm">Куплено</span>}
          </Row>); })}
        <Row title="Бронежилет" text="Гасит 70% урона, пока не износится"><button type="button" className={btn} disabled={p.cash < ARMOR_PRICE || s.me.armor >= 100} onClick={() => engine.buy({ what: "armor" })}>{money(ARMOR_PRICE)}</button></Row>
      </ul>
    </Window>
  );
  if (k === "clothes" || k === "home") {
    const home = HOMES.find((h) => h.id === id), mine = !home || p.homes.includes(home.id);
    return (
      <Window title={poi.name} sub={cash} onClose={close}>
        {home && <div className="mb-3">{mine ? <button type="button" className={btn} onClick={() => engine.buy({ what: "home", id })}>Отдохнуть и восстановить здоровье</button> : <button type="button" className={btn} disabled={p.cash < home.price} onClick={() => engine.buy({ what: "home", id })}>Купить за {money(home.price)}</button>}</div>}
        {mine && <ul>{SKINS.map((x, i) => (x.price < 0 || !fits(i, p.sex) || (!home && !p.skins.includes(i) && x.price <= BASIC_PRICE !== (id === "clothes2")) || (home && !p.skins.includes(i)) ? null : (
          <Row key={x.file} title={x.name} text={x.female ? "Женский образ" : "Мужской образ"}>
            {p.skin === i ? <span className="text-sm text-line">Надето</span> : <button type="button" className={p.skins.includes(i) ? ghost : btn} disabled={!p.skins.includes(i) && p.cash < x.price} onClick={() => engine.buy({ what: "skin", id: i })}>{p.skins.includes(i) ? "Надеть" : money(x.price)}</button>}
          </Row>)))}</ul>}
      </Window>
    );
  }
  if (k === "shop") return (
    <Window title={poi.name} sub={<>{cash}. Здоровье {s.me.hp}</>} onClose={close}><ul>{SNACKS.filter((q) => q.shop === (id === "pharmacy" ? "pharmacy" : "market")).map((q) => <Row key={q.id} title={q.name} text={`+${q.heal} к здоровью`}><button type="button" className={btn} disabled={p.cash < q.price || s.me.hp >= 100} onClick={() => engine.buy({ what: "snack", id: q.id })}>{money(q.price)}</button></Row>)}</ul></Window>
  );
  if (k === "uni") return <Window title="Astana IT University" onClose={close}><p>Добро пожаловать в университет. Задания даёт деканат: значок «!» на площади перед входом.</p></Window>;
  if (k === "org") { const id = ORG_IDS.find((o) => ORGS[o].poi === poi.id)!, o = ORGS[id], lv = level(p.xp).level; return (
    <Window title={o.name} sub={o.about} onClose={close}>
      {p.org === id ? <Service engine={engine} close={close} /> : <>
        <ul className="mb-4 space-y-1 text-sm"><li>Зарплата: от {money(o.pay * s.rules.salary)} каждые 5 минут смены</li><li>За вызов: от {money(o.call * s.rules.salary)}</li><li>Машина: {CARS[o.car].name}</li><li>Звания: {o.ranks.join(", ")}</li></ul>
        {p.org ? <p>Ты служишь в «{ORGS[p.org].name}». Сначала уволься: телефон, вкладка «Служба».</p> : <button type="button" className={btn} disabled={lv < o.level} onClick={() => engine.send({ t: "org", do: "join", id })}>{lv < o.level ? `Берут с ${o.level} уровня` : "Поступить на службу"}</button>}
      </>}
    </Window>); }
  if (k === "dealer") return (
    <Window title={poi.name} sub={<>{cash}. В гараже {p.cars.length} из {GARAGE_MAX}</>} onClose={close}>
      <Colors value={color} onPick={setColor} />
      <ul className="mt-3">{DEALER.map((id) => { const c = CARS[id]; return (
        <Row key={id} title={c.name} text={`До ${Math.round(c.top * 3.6)} км/ч, разгон ${c.acc.toFixed(1)} м/с², прочность ${c.hp}`}>
          <button type="button" className={btn} disabled={p.cash < c.price || p.cars.length >= GARAGE_MAX} onClick={() => engine.buy({ what: "car", id, color })}>{money(c.price)}</button>
        </Row>); })}</ul>
    </Window>
  );
  if (k === "repair") return (
    <Window title={poi.name} sub={cash} onClose={close}>
      {!s.car ? <p>Заедь сюда на машине: починим и перекрасим. Новый цвет сбивает полицию со следа.</p> : <>
        <Row title="Полный ремонт" text={s.car.hp >= 4 ? "Машина почти целая" : "Кузов и двигатель"}><button type="button" className={btn} disabled={p.cash < 12_000} onClick={() => engine.buy({ what: "repair" })}>{money(12_000)}</button></Row>
        <p className="mt-3 mb-2 font-semibold">Покраска за {money(20_000)}</p>
        <Colors value={-1} onPick={(i) => engine.buy({ what: "paint", color: i })} />
      </>}
    </Window>
  );
  if (k === "cafe" || k === "hospital") { const food = k === "cafe", price = food ? 2500 : 8000; return (
    <Window title={poi.name} sub={cash} onClose={close}>
      <Row title={food ? "Обед" : "Приём у врача"} text={`${food ? "+40 к здоровью" : "Здоровье до 100"}. Сейчас ${s.me.hp}`}><button type="button" className={btn} disabled={p.cash < price || s.me.hp >= 100} onClick={() => engine.buy(food ? { what: "food" } : { what: "heal" })}>{money(price)}</button></Row>
    </Window>); }
  if (k === "biz") {
    const b = BIZ.find((x) => x.id === id)!, own = p.biz[b.id] !== undefined, k2 = s.rules.business, sum = till(p, b.id, now) * k2;
    return (
      <Window title={b.name} sub={`Доход ${money(b.income * k2)} в минуту`} onClose={close}>
        {own ? <Row title={<span className="tabular-nums">В кассе {money(sum)}</span>} text="Копится до 8 часов, даже когда ты не в игре"><button type="button" className={btn} disabled={sum < 1} onClick={() => engine.buy({ what: "till", id: b.id })}>Забрать</button></Row>
          : <Row title="Купить бизнес" text={`Окупится за ${Math.round(b.price / Math.max(1, b.income * k2))} мин.`}><button type="button" className={btn} disabled={p.cash < b.price} onClick={() => engine.buy({ what: "biz", id: b.id })}>{money(b.price)}</button></Row>}
      </Window>
    );
  }
  if (isJob(k)) { const j = JOBS[k]; return (
    <Window title={j.name} sub={j.text} onClose={close}>
      {j.car && <p className="mb-4 text-sm">{CARS[j.car].name}: машины стоят на парковке рядом, за рабочую полиция не тронет.</p>}
      <button type="button" className={btn} onClick={() => { engine.send({ t: "job", id: k }); close(); }}>Начать</button>
    </Window>); }
  if (k === "story") { const m = MISSIONS[p.missions]; return (
    <Window title={m ? m.name : "Сюжет пройден"} sub={m ? `Задание ${p.missions + 1} из ${MISSIONS.length}. ${m.who}` : undefined} onClose={close}>
      {m ? <><div className="space-y-2">{m.talk.map((t) => <p key={t}>{t}</p>)}</div><p className="mt-4 text-sm text-paper/75">Награда: {money(m.cash)} и {m.xp} опыта</p><button type="button" className={`${btn} mt-4`} onClick={() => { engine.send({ t: "mission" }); close(); }}>Взяться</button></> : <p>Город твой. Развивай бизнес, гоняй и помогай друзьям.</p>}
    </Window>); }
  return <Window title={poi.name} onClose={close}><p>Здесь можно попасть только по делу.</p></Window>;
}
