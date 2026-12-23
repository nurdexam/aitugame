"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LEVEL_NAMES, MOOD_NAMES, type SocialBridge } from "@/game/client/socialBridge";
import { useRpg } from "@/game/client/rpgStore";
import { useSocial, type CompanionCard } from "@/game/client/socialStore";

const panel = "rounded-lg bg-paper shadow-[0_4px_0_rgb(43_39_64/.28)]";

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="grid grid-cols-[76px_1fr_28px] items-center gap-2 text-xs">
      <span>{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-ink/12" role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
        <i className={`block h-full rounded-full transition-[width] duration-500 ${color}`} style={{ width: `${value}%` }} />
      </span>
      <span className="text-right tabular-nums">{Math.round(value)}</span>
    </div>
  );
}

function Bars({ c }: { c: CompanionCard }) {
  return (
    <div className="space-y-1">
      <Bar label="Доверие" value={c.trust} color="bg-mint" />
      <Bar label="Симпатия" value={c.affection} color="bg-coral" />
    </div>
  );
}

function Key({ children }: { children: string }) {
  return <kbd className="rounded bg-ink px-1.5 py-0.5 font-sans text-xs font-bold text-paper">{children}</kbd>;
}

function Journal({ bridge }: { bridge: SocialBridge }) {
  const s = useSocial();
  const [sure, setSure] = useState(false);
  const order = { ready: 0, active: 1, available: 2, done: 3, locked: 4 };
  const status = { ready: "можно сдавать", active: "в процессе", available: "поговори с ней", done: "завершён", locked: "" };

  return (
    <motion.section
      aria-label="Журнал"
      className={`pointer-events-auto absolute top-1/2 left-1/2 grid max-h-[86vh] w-[min(860px,94vw)] gap-6 overflow-y-auto p-6 md:grid-cols-2 ${panel}`}
      initial={{ opacity: 0, x: "-50%", y: "-46%" }}
      animate={{ opacity: 1, x: "-50%", y: "-50%" }}
      exit={{ opacity: 0, x: "-50%", y: "-46%" }}
      transition={{ duration: 0.2 }}
    >
      <div>
        <h2 className="font-display text-xl font-extrabold">Отношения</h2>
        <ul className="mt-3 space-y-3.5">
          {s.companions.map((c) => (
            <li key={c.id}>
              <p className="mb-1 text-sm"><b>{c.name}</b>, {c.trait}. {LEVEL_NAMES[c.level]}</p>
              <Bars c={c} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="font-display text-xl font-extrabold">Квесты</h2>
        {s.quests.length === 0 && <p className="mt-3 text-sm">Пока пусто. Личные просьбы появятся, когда вы подружитесь.</p>}
        <ul className="mt-3 space-y-3.5">
          {[...s.quests].sort((a, b) => order[a.status] - order[b.status]).map((q) => (
            <li key={q.id} className={`text-sm ${q.status === "done" ? "opacity-55" : ""}`}>
              <p><b>{q.title}</b> ({q.who}): {status[q.status]}</p>
              <p className="mt-0.5">{q.summary}</p>
              {q.status === "active" && q.objectives.map((o) => <p key={o.text} className="mt-0.5 font-medium">{o.text}: {o.done} из {o.count}</p>)}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
          <button type="button" className="cursor-pointer rounded-md bg-ink px-4 py-2 font-semibold text-paper hover:bg-[#443e63]" onClick={() => bridge.toggleJournal()}>Закрыть (J)</button>
          <button
            type="button"
            className="cursor-pointer rounded-md px-3 py-2 font-medium text-coral hover:bg-coral/10"
            onClick={() => { if (sure) bridge.reset(); setSure(!sure); }}
          >
            {sure ? "Точно стереть всё?" : "Начать отношения заново"}
          </button>
        </div>
      </div>
    </motion.section>
  );
}

export default function Social({ bridge }: { bridge: SocialBridge }) {
  const s = useSocial();
  const r = useRpg(), panelOpen = r.tree || r.biz;
  const talk = s.talk;
  const active = s.quests.filter((q) => q.status === "active" || q.status === "ready").slice(0, 2);

  return (
    <div className="pointer-events-none absolute inset-0">
      {!talk && !s.journal && !panelOpen && active.length > 0 && (
        <div className={`absolute right-5 bottom-5 max-w-64 space-y-2 px-3.5 py-2.5 text-sm ${panel}`} data-testid="tracker">
          {active.map((q) => (
            <div key={q.id}>
              <b className="block">{q.title}</b>
              {q.status === "ready" ? `Вернись, ждёт ${q.who}` : q.objectives.filter((o) => o.done < o.count).map((o) => <span key={o.text} className="block">{o.text}: {o.done} из {o.count}</span>)}
            </div>
          ))}
        </div>
      )}

      <ul className="absolute top-48 left-5 flex max-w-72 flex-col items-start gap-1.5" aria-live="polite">
        <AnimatePresence>
          {s.toasts.map((t) => (
            <motion.li
              key={t.id}
              layout
              initial={{ opacity: 0, x: -14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${t.tone === "bad" ? "bg-coral text-white" : t.tone === "good" ? "bg-mint text-ink" : "bg-paper text-ink"}`}
            >
              {t.text}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {!talk && !s.journal && !panelOpen && s.near && (
        <div className={`absolute bottom-28 right-5 w-60 p-3.5 ${panel}`} data-testid="near">
          <p className="text-sm"><b>{s.near.name}</b>, {MOOD_NAMES[s.near.mood]}</p>
          <p className="mb-2 text-xs">{LEVEL_NAMES[s.near.level]}</p>
          <Bars c={s.near} />
          <p className="mt-2.5 flex items-center gap-1.5 text-xs"><Key>F</Key> поговорить <Key>Q</Key> жест</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs"><Key>H</Key> обнять <Key>Z</Key> поцеловать</p>
        </div>
      )}

      <AnimatePresence>
        {talk && (
          <motion.section
            aria-label={`Разговор: ${talk.card.name}`}
            data-testid="dialogue"
            className={`pointer-events-auto absolute bottom-6 left-1/2 w-[min(720px,94vw)] p-5 ${panel}`}
            initial={{ opacity: 0, y: 40, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 40, x: "-50%" }}
            transition={{ duration: 0.22 }}
          >
            <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div>
                <h2 className="font-display text-lg leading-tight font-extrabold text-coral">{talk.card.name}</h2>
                <p className="text-xs">{LEVEL_NAMES[talk.card.level]}, {MOOD_NAMES[talk.card.mood]}</p>
              </div>
              <div className="w-56"><Bars c={talk.card} /></div>
            </header>
            <motion.p key={talk.line} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-lg leading-snug" aria-live="polite">{talk.line}</motion.p>
            <ol className="mt-3 space-y-1.5">
              {talk.options.map((o, i) => (
                <li key={o.text}>
                  <button type="button" onClick={() => bridge.choose(i)} className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-2 border-ink/12 px-3 py-1.5 text-left font-medium hover:border-coral">
                    <Key>{String(i + 1)}</Key>{o.text}
                  </button>
                </li>
              ))}
            </ol>
          </motion.section>
        )}
      </AnimatePresence>

      <AnimatePresence>{s.journal && <Journal bridge={bridge} />}</AnimatePresence>
    </div>
  );
}
