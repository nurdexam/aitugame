"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Engine } from "@/game/client/engine";
import { useGame } from "@/game/client/store";
import { CARS, money, WEAPONS } from "@/game/city/data";
import { ROLE_NAME } from "@/game/city/protocol";
import { SPELL_IDS, SPELLS, WIN } from "@/game/city/realm";
import { level } from "@/game/city/profile";
import { CityMap, Phone } from "./Phone";
import Shop from "./Shop";

function Bar({ value, color, label }: { value: number; color: string; label: string }) {
  return <div role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-2 flex-1 overflow-hidden bg-ink/70"><i className="block h-full transition-[width] duration-200" style={{ width: `${value}%`, background: color }} /></div>;
}
function Left({ until, offset }: { until: number; offset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.ceil((until - now - offset) / 1000));
  return <b className={`tabular-nums ${s < 15 ? "text-bad" : "text-line"}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</b>;
}
function Chat({ engine }: { engine: Engine }) {
  const s = useGame(), [text, setText] = useState(""), open = s.panel === "chat";
  if (!open && !s.chat.length) return null;
  return (
    <div className="absolute top-5 left-5 w-80 text-sm">
      <ul className="hud-text space-y-0.5">{s.chat.slice(open ? -12 : -5).map((c) => <li key={c.id} className="break-words">{c.from && <b className={c.role === "admin" ? "text-bad" : c.role === "moderator" ? "text-good" : "text-line"}>{c.role && c.role !== "player" && `${ROLE_NAME[c.role]} `}{c.from}: </b>}{c.text}</li>)}</ul>
      {open && <form className="pointer-events-auto mt-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) engine.send({ t: "chat", text }); setText(""); engine.open(""); }}><input autoFocus value={text} maxLength={120} aria-label="Сообщение" placeholder="Сообщение всем, Enter отправит" onChange={(e) => setText(e.target.value)} className="w-full rounded border border-paper/30 bg-ink/85 px-3 py-2 outline-none select-text focus:border-line" /></form>}
    </div>
  );
}

/** Панель бойца: мана, заклинания с перезарядкой, счёт. */
function Magic() {
  const s = useGame(), r = s.me.realm, [now, setNow] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow(performance.now()), 60); return () => clearInterval(t); }, []);
  if (!r) return null;
  return (
    <>
      <div className="absolute bottom-5 left-1/2 w-[27rem] -translate-x-1/2" data-testid="magic">
        <div className="mb-1 flex h-2.5 overflow-hidden rounded bg-ink/70" role="meter" aria-label="Мана" aria-valuenow={r.mana} aria-valuemin={0} aria-valuemax={100}><i className="block h-full bg-[#6fa8ff] transition-[width] duration-200" style={{ width: `${r.mana}%` }} /></div>
        <ul className="grid grid-cols-6 gap-1.5">{SPELL_IDS.map((id) => { const q = SPELLS[id], left = Math.max(0, (s.waits[id] ?? 0) - now), poor = r.mana < q.mana; return (
          <li key={id} className={`relative overflow-hidden rounded bg-ink/80 px-1 pt-1.5 pb-1 text-center ${left || poor ? "opacity-60" : ""}`} style={{ boxShadow: `inset 0 -3px 0 ${q.color}` }}>
            <i className="absolute inset-x-0 bottom-0 bg-paper/25" style={{ height: `${(left / q.wait) * 100}%` }} />
            <b className="relative block font-display text-lg leading-none">{left > 950 ? Math.ceil(left / 1000) : q.key}</b><span className="relative mt-1 block text-[11px] leading-tight">{q.name}</span><span className="relative text-[11px] text-[#9cc4ff] tabular-nums">{q.mana}</span>
          </li>); })}</ul>
        <p className="hud-text mt-1.5 text-center text-xs">ЛКМ — меч, ПКМ — блок</p>
      </div>
      <div className="absolute top-5 left-1/2 min-w-56 -translate-x-1/2 rounded bg-ink/80 px-4 py-2" data-testid="score"><p className="text-center text-sm text-paper/75">До {WIN} очков</p><ol>{r.top.map((p, i) => <li key={i} className="flex justify-between gap-6 font-semibold"><span>{p.name}</span><span className="tabular-nums text-line">{p.score}</span></li>)}</ol></div>
    </>
  );
}

export default function Hud({ engine }: { engine: Engine }) {
  const s = useGame(), me = s.me, w = WEAPONS[s.weapon as keyof typeof WEAPONS], mini = useRef<HTMLCanvasElement>(null), ammo = me.profile.guns[s.weapon as keyof typeof WEAPONS];
  useEffect(() => { engine.setMini(mini.current); return () => engine.setMini(null); }, [engine]);
  const poi = s.panel === "shop" ? engine.city.poiById(s.poi) : null, offline = s.full || s.moved || !!s.out || !s.online;
  return (
    <div className="pointer-events-none absolute inset-0">
      {s.hurt > 0 && <div key={s.hurt} className="hurt absolute inset-0" />}
      {!s.panel && !s.car && !me.down && <div aria-hidden className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${s.aim ? "h-5 w-5 border-2 border-white/90" : "h-1.5 w-1.5 bg-white/80"}`} />}

      <div className="hud-text absolute top-5 right-5 text-right">
        <p className="text-xl font-semibold tabular-nums">{s.clock}</p>
        <p className="font-display text-2xl font-extrabold tabular-nums" data-testid="cash">{money(me.profile.cash)}</p>
        <p aria-label={`Розыск: ${me.stars}`} className="text-2xl leading-tight tracking-wide" data-testid="stars">{me.stars > 0 && [1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= me.stars ? "text-line" : "text-white/25"}>★</span>)}</p>
        <p className="mt-1 font-semibold">{w.name}{w.ammo && <span className="tabular-nums">: {ammo ?? 0}</span>}</p>
        <p className="text-sm">{me.role !== "player" && `${ROLE_NAME[me.role]}, `}уровень {level(me.profile.xp).level}</p>
        {s.online_.length > 1 && <ul className="mt-3 text-sm">{s.online_.slice(0, 8).map((p) => <li key={p.id} className={p.id === s.myId ? "text-line" : ""}>{p.role !== "player" && `${ROLE_NAME[p.role]} `}{p.name}, ур. {p.level}{p.stars > 0 && ` ${"★".repeat(p.stars)}`}</li>)}</ul>}
      </div>

      <div className="absolute bottom-5 left-5 w-60">
        {s.street && <p className="hud-text mb-1.5 font-semibold">{s.street}</p>}
        <canvas ref={mini} width={300} height={210} className="block w-full rounded-t border-2 border-b-0 border-ink/70" aria-label="Мини-карта" />
        <div className="flex gap-1 border-2 border-t-0 border-ink/70 bg-ink/70 pt-1"><Bar label="Здоровье" value={me.hp} color={me.hp < 30 ? "var(--color-bad)" : "var(--color-good)"} /><Bar label="Броня" value={me.armor} color="var(--color-aitu)" /></div>
      </div>

      <Magic />
      {s.car && <div className="hud-text absolute right-5 bottom-5 text-right"><p className="font-semibold">{s.car.name}</p><p className="font-display text-5xl leading-none font-extrabold tabular-nums" data-testid="speed">{s.car.speed}<span className="ml-1.5 text-base">км/ч</span></p>{s.car.hp < 3 && <p className={`mt-1 font-semibold ${s.car.hp < 2 ? "text-bad" : "text-line"}`}>{s.car.hp === 0 ? "Горит, выходи!" : s.car.hp < 2 ? "Двигатель дымит" : "Машина помята"}</p>}</div>}

      {s.task && <div className="absolute top-5 left-1/2 max-w-md -translate-x-1/2 rounded bg-ink/80 px-4 py-2 text-center" data-testid="task"><p className="text-sm text-paper/75">{s.task.title}{s.task.of > 0 && `, ${s.task.step + 1} из ${s.task.of}`} {s.task.until && <Left until={s.task.until} offset={engine.clockOffset} />}</p><p className="font-semibold">{s.task.text}{s.task.car && !s.car && <span className="text-line"> ({CARS[s.task.car].name})</span>}</p></div>}

      {s.rules.news && <p className={`absolute left-1/2 max-w-lg -translate-x-1/2 rounded bg-aitu px-4 py-1.5 text-center text-sm font-medium text-white ${s.task ? "top-24" : "top-5"}`} data-testid="news">{s.rules.news}</p>}
      <Chat engine={engine} />
      <ul className="absolute right-5 bottom-36 flex flex-col items-end gap-1.5" aria-live="polite"><AnimatePresence>{s.toasts.map((t) => <motion.li key={t.id} layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className={`rounded bg-ink/85 px-3 py-1.5 text-sm font-medium ${t.good ? "text-good" : ""}`}>{t.text}</motion.li>)}</AnimatePresence></ul>
      <AnimatePresence>{s.big && !me.down && <motion.div key={s.big.id} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="hud-text absolute top-[26%] w-full text-center"><p className={`font-display text-4xl font-extrabold ${s.big.good ? "text-line" : "text-bad"}`}>{s.big.title}</p><p className="mt-2 text-lg font-medium">{s.big.text}</p></motion.div>}</AnimatePresence>
      {me.down > 0 && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} className="absolute inset-0 grid place-items-center bg-ink/55" data-testid="down"><p className={`hud-text font-display text-5xl font-extrabold ${me.busted ? "text-aitu" : "text-bad"}`}>{me.busted ? "Задержан" : "Нокаут"}</p></motion.div>}
      {s.prompt && !s.panel && !me.down && <p className={`absolute left-1/2 flex ${me.realm ? "bottom-44" : "bottom-8"} -translate-x-1/2 items-center gap-2.5 rounded bg-ink/85 px-4 py-2 font-medium whitespace-nowrap`} data-testid="hint"><kbd className="rounded bg-line px-2 py-0.5 font-sans font-bold text-ink">{s.prompt.key}</kbd>{s.prompt.text}</p>}
      {offline && <p role="status" className="absolute top-36 left-1/2 -translate-x-1/2 rounded bg-bad px-4 py-2 font-medium text-white">{s.out ? s.out : s.moved ? "Этот аккаунт открыт в другом месте. Обнови страницу, чтобы вернуться." : s.full ? "Сервер заполнен. Обнови страницу позже." : "Нет связи с сервером, подключаемся…"}</p>}
      {!s.locked && !s.panel && !me.down && <button type="button" onClick={() => engine.lock()} className="pointer-events-auto absolute top-1/2 left-1/2 mt-16 -translate-x-1/2 cursor-pointer rounded bg-ink/85 px-5 py-3 font-semibold hover:bg-ink">Нажми, чтобы продолжить. Tab откроет телефон</button>}
      <p className="hud-text absolute right-5 bottom-28 hidden text-xs" data-testid="fps">{s.fps}</p>

      {poi && <Shop key={poi.id} engine={engine} poi={poi} />}
      {s.panel === "phone" && <Phone engine={engine} />}
      {s.panel === "map" && <CityMap engine={engine} />}
    </div>
  );
}
