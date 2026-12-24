"use client";

import { useEffect, useRef, useState } from "react";
import type { Engine } from "@/game/client/engine";
import { game as store, useGame } from "@/game/client/store";
import { ADMIN_SKIN, BIZ, CARS, MISSIONS, money, PAINTS, SKINS } from "@/game/city/data";
import { level, till } from "@/game/city/profile";
import { EMOTES, ROLE_NAME } from "@/game/city/protocol";
import { EDGE, ICON, route, SCALE } from "@/game/client/minimap";
import Donate from "./Donate";
import Service from "./Service";
import { Keys } from "./Menu";
import { btn, ghost, Row, Window } from "./ui";

export function Phone({ engine }: { engine: Engine }) {
  const s = useGame(), p = s.me.profile, [tab, setTab] = useState<"garage" | "biz" | "me" | "org" | "donate" | "keys">("garage"), l = level(p.xp), [now] = useState(() => Date.now());
  const close = () => engine.open("");
  return (
    <Window title="Телефон" sub={<span className="tabular-nums">{money(p.cash)}, уровень {l.level}</span>} onClose={close}>
      <nav className="mb-3 flex flex-wrap gap-2">{([["garage", "Гараж"], ["biz", "Бизнес"], ["me", "Профиль"], ["org", "Служба"], ["donate", "Донат"], ["keys", "Управление"]] as const).map(([id, t]) => <button key={id} type="button" aria-pressed={tab === id} className={tab === id ? btn : ghost} onClick={() => setTab(id)}>{t}</button>)}</nav>
      {tab === "garage" && (p.cars.length ? <ul>{p.cars.map((c, i) => <Row key={i} title={<span className="flex items-center gap-2"><i className="h-4 w-4 rounded-sm border border-paper/30" style={{ background: PAINTS[c.color] }} />{CARS[c.kind].name}</span>} text={`До ${Math.round(CARS[c.kind].top * 3.6)} км/ч`}><button type="button" className={btn} disabled={!!s.car} onClick={() => { engine.send({ t: "garage", i }); close(); }}>Подать сюда</button></Row>)}</ul> : <p>Пока пусто. Купи машину в автосалоне, значок «М» на карте. Она будет приезжать по звонку.</p>)}
      {tab === "biz" && <ul>{BIZ.map((b) => <Row key={b.id} title={b.name} text={p.biz[b.id] !== undefined ? `В кассе около ${money(till(p, b.id, now) * s.rules.business)}` : `${money(b.price)}, приносит ${money(b.income * s.rules.business)} в минуту`}><button type="button" className={ghost} onClick={() => { const q = engine.city.poiById(b.id); store.set({ way: { x: q.x, z: q.z } }); close(); }}>Маршрут</button></Row>)}</ul>}
      {tab === "me" && <>
        <p className="text-sm">Опыт: {l.into} из {l.need}</p><div className="mt-1 mb-4 h-2 rounded bg-paper/15"><i className="block h-full rounded bg-line" style={{ width: `${(l.into / l.need) * 100}%` }} /></div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 tabular-nums">{[["Роль", ROLE_NAME[s.me.role]], ["Сюжет", `${p.missions} из ${MISSIONS.length}`], ["Смен отработано", p.stats.jobs], ["Нокаутов", p.stats.ko], ["Нокаутировали тебя", p.stats.down], ["Арестов", p.stats.jail ?? 0], ["За рулём", `${p.stats.km} км`], ["Одежды", p.skins.length]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-paper/10 py-1"><dt>{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
        {s.me.role === "admin" && <p className="mt-4 flex items-center justify-between gap-3"><span>Образ администратора «{SKINS[ADMIN_SKIN[p.sex ?? "m"]].name}»</span><button type="button" className={btn} onClick={() => engine.send({ t: "regal" })}>{SKINS[s.me.look].role === "admin" ? "Снять" : "Надеть"}</button></p>}
        <p className="mt-4 mb-2 font-semibold">Жесты</p><div className="flex flex-wrap gap-2">{Object.entries(EMOTES).map(([id, t]) => <button key={id} type="button" className={ghost} onClick={() => { engine.playEmote(id); close(); }}>{t}</button>)}</div>
        <p className={`mt-4 text-sm ${s.cloud === "bad" ? "text-bad" : "text-paper/75"}`}>{s.cloud === "" ? "Ты играешь гостем, прогресс хранится только в этом браузере. Чтобы сохранять в облако, выйди в меню и войди в аккаунт." : s.cloud === "bad" ? "Облако не отвечает, прогресс пока только в этом браузере. Сервер повторит попытку сам." : `Сохранено в облаке в ${s.cloud}`}</p>
        {s.cloud === "" && <button type="button" className={`${btn} mt-2`} onClick={() => location.reload()}>Выйти в меню</button>}
        {s.task && <button type="button" className={`${ghost} mt-4`} onClick={() => { engine.send({ t: "quit" }); close(); }}>Бросить текущее задание</button>}
      </>}
      {tab === "org" && <Service engine={engine} close={close} />}
      {tab === "donate" && <Donate />}
      {tab === "keys" && <Keys />}
    </Window>
  );
}

export function CityMap({ engine }: { engine: Engine }) {
  const s = useGame(), cv = useRef<HTMLCanvasElement>(null), gx = s.task?.x ?? s.way?.x, gz = s.task?.x !== undefined ? s.task.z : s.way?.z;
  useEffect(() => {
    const g = cv.current!.getContext("2d")!, me = engine.here, px = (v: number) => (v + EDGE) * SCALE;
    g.drawImage(engine.map, 0, 0);
    const goal = gx !== undefined && gz !== undefined ? { x: gx, z: gz } : null;
    if (goal) { g.strokeStyle = "#ffcf3d"; g.lineWidth = 6; g.lineJoin = "round"; g.beginPath(); route(me, goal).forEach((p, i) => (i ? g.lineTo(px(p.x), px(p.z)) : g.moveTo(px(p.x), px(p.z)))); g.stroke(); g.fillStyle = "#ffc928"; g.beginPath(); g.arc(px(goal.x), px(goal.z), 9, 0, 7); g.fill(); }
    g.font = '700 14px "Rubik Variable", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle";
    for (const p of engine.city.pois) { if (p.id === "depot" || p.id === "portal-back" || p.id.includes(":")) continue; const [t, c] = ICON[p.kind]; g.fillStyle = c; g.beginPath(); g.arc(px(p.x), px(p.z), 11, 0, 7); g.fill(); g.fillStyle = "#fff"; g.fillText(t, px(p.x), px(p.z) + 1); }
    g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 2; g.translate(px(me.x), px(me.z)); g.rotate(Math.PI - me.yaw); g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.setTransform(1, 0, 0, 1, 0, 0);
  }, [engine, gx, gz]);
  const kinds = [...new Map(engine.city.pois.filter((p) => p.kind !== "exit").map((p) => [p.kind, p])).values()];
  const NAMES: Record<string, string> = { spawn: "Точка появления", hospital: "Больница", police: "Полиция", guns: "Оружие", clothes: "Одежда", cafe: "Еда", dealer: "Автосалон", repair: "Ремонт", taxi: "Такси", courier: "Доставка", bus: "Автобус", race: "Гонка", story: "Сюжет", home: "Жильё", biz: "Бизнес", portal: "Арена магии", org: "Госслужба", shop: "Магазин и аптека", uni: "Университет" };
  return (
    <section aria-label="Карта" className="pointer-events-auto absolute inset-0 grid place-items-center bg-ink/95 p-4">
      <div className="flex max-h-full items-start gap-5">
        <canvas ref={cv} width={EDGE * 2 * SCALE} height={EDGE * 2 * SCALE} className="max-h-[88vh] max-w-[70vw] cursor-crosshair rounded-lg" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); store.set({ way: { x: ((e.clientX - r.left) / r.width) * EDGE * 2 - EDGE, z: ((e.clientY - r.top) / r.height) * EDGE * 2 - EDGE } }); }} />
        <div className="w-44 text-sm">
          <p className="mb-3">Нажми на карту, чтобы проложить маршрут.</p>
          <ul className="space-y-1.5">{kinds.map((p) => <li key={p.kind} className="flex items-center gap-2"><i className="grid h-5 w-5 place-items-center rounded-full text-xs font-bold text-white not-italic" style={{ background: ICON[p.kind][1] }}>{ICON[p.kind][0]}</i>{NAMES[p.kind]}</li>)}</ul>
          <button type="button" className={`${btn} mt-4`} onClick={() => engine.open("")}>Закрыть</button>
        </div>
      </div>
    </section>
  );
}
