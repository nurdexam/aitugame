"use client";

import { AnimatePresence, motion } from "motion/react";
import type { Engine } from "@/game/client/engine";
import { useRpg } from "@/game/client/rpgStore";
import { useHud } from "@/game/client/hudStore";
import Business, { useCoins } from "./Business";
import { income, money } from "@/game/rpg/tycoon";
import { useSocial } from "@/game/client/socialStore";
import { ARENA_GOAL } from "@/game/rpg/arena";
import { blocked, freePoints, progress } from "@/game/rpg/profile";
import { BRANCHES, SKILLS, type Branch } from "@/game/rpg/skills";

const panel = "rounded-lg bg-paper shadow-[0_4px_0_rgb(43_39_64/.28)]";

function Tree({ engine }: { engine: Engine }) {
  const { profile } = useRpg();
  const points = freePoints(profile);
  return (
    <motion.section
      aria-label="Улучшения" data-testid="tree"
      className={`pointer-events-auto absolute top-1/2 left-1/2 max-h-[88vh] w-[min(960px,95vw)] overflow-y-auto p-6 ${panel}`}
      initial={{ opacity: 0, x: "-50%", y: "-46%" }} animate={{ opacity: 1, x: "-50%", y: "-50%" }} exit={{ opacity: 0, x: "-50%", y: "-46%" }} transition={{ duration: 0.2 }}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold">Улучшения</h2>
        <p className="font-semibold">Свободных очков: {points}</p>
      </header>
      <div className="mt-4 grid gap-5 md:grid-cols-3">
        {(Object.keys(BRANCHES) as Branch[]).map((b) => (
          <div key={b}>
            <h3 className="font-bold text-coral">{BRANCHES[b].name}</h3>
            <p className="mb-2 text-xs">{BRANCHES[b].motto}</p>
            <ul className="space-y-2">
              {SKILLS.filter((s) => s.branch === b).map((s) => {
                const rank = profile.skills[s.id] ?? 0, why = blocked(profile, s.id);
                return (
                  <li key={s.id}>
                    <button
                      type="button" disabled={!!why} onClick={() => engine.sendSkill(s.id)}
                      className={`w-full rounded-md border-2 px-3 py-2 text-left text-sm ${rank ? "border-mint bg-mint/15" : "border-ink/15"} ${why ? "cursor-default" : "cursor-pointer hover:border-coral"} ${why && !rank ? "opacity-60" : ""}`}
                    >
                      <span className="flex justify-between gap-2 font-semibold"><span>{s.name}</span><span className="tabular-nums">{rank}/{s.ranks}</span></span>
                      <span className="block text-xs">{s.text}</span>
                      {why && rank < s.ranks && <span className="mt-0.5 block text-xs font-medium text-coral">{why}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-5 flex gap-3 text-sm">
        <button type="button" onClick={() => engine.togglePanel("tree")} className="cursor-pointer rounded-md bg-ink px-4 py-2 font-semibold text-paper hover:bg-[#443e63]">Закрыть (K)</button>
        <button type="button" onClick={() => engine.respec()} className="cursor-pointer rounded-md px-3 py-2 font-medium text-coral hover:bg-coral/10">Сбросить навыки</button>
      </div>
    </motion.section>
  );
}

export default function Rpg({ engine }: { engine: Engine }) {
  const r = useRpg(), h = useHud(), s = useSocial();
  const coins = useCoins(r.profile.eco, r.profileAt);
  const { level, into, need } = progress(r.profile.xp);
  const points = freePoints(r.profile), v = r.me, a = r.arena;
  const inArena = a.members.some((m) => m.id === h.me);
  const name = (id: number) => h.players.find((p) => p.id === id)?.name ?? "Игрок";
  const sec = Math.ceil(a.left / 1000);
  if (!v) return null;

  return (
    <div className="pointer-events-none absolute inset-0">
      <div key={r.hurt} className={r.hurt ? "hurt absolute inset-0" : ""} />

      {!s.talk && !r.tree && !r.biz && !s.journal && (
        <div className="absolute bottom-4 left-1/2 w-[min(400px,60vw)] -translate-x-1/2 rounded-lg bg-ink/80 px-3 py-2 text-paper" data-testid="vitals">
          <div className="flex justify-between text-xs font-semibold tabular-nums">
            <span>Уровень {level}{points > 0 && <b className="text-sun"> · K: очков {points}</b>}</span>
            <span>{Math.ceil(v.hp)} / {v.maxHp}</span>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-full bg-white/20"><i className="block h-full rounded-full bg-coral transition-[width] duration-150" style={{ width: `${(v.hp / v.maxHp) * 100}%` }} /></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/20"><i className="block h-full rounded-full bg-sun transition-[width]" style={{ width: `${need ? (into / need) * 100 : 100}%` }} /></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/20" data-testid="rage"><i className="block h-full rounded-full bg-mint transition-[width]" style={{ width: `${v.rage}%` }} /></div>
          {v.rage >= 100 && <p className="mt-1 text-center text-sm font-bold text-mint">X: Вихрь готов!</p>}
          <p className="mt-1 text-center text-xs font-semibold text-sun tabular-nums">T: {money(coins)} ветриков, +{money(income(r.profile.eco))}/с</p>
          <p className="mt-1 text-center text-xs">
            {inArena ? "Арена. B: выйти" : v.peace ? "Мирный режим. P: включить PvP" : v.safe ? "Площадь: здесь не дерутся. B: арена" : "PvP включено. P: мирный режим, B: арена"}
            {r.throwIn > 0 && `, бросок через ${r.throwIn}`}{r.dashIn > 0 && `, рывок через ${r.dashIn}`}
          </p>
        </div>
      )}

      <div className="absolute top-56 right-5 flex w-56 flex-col items-end gap-1.5 text-sm">
        {a.members.length > 0 && (
          <div className={`w-full p-3 ${panel}`} data-testid="arena">
            <p className="flex justify-between font-bold"><span>Арена</span><span className="tabular-nums">{a.phase === "fight" ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : a.phase === "lobby" ? "ждём" : sec}</span></p>
            <p className="text-xs">{a.phase === "lobby" ? "Нужен ещё один боец (B)" : a.phase === "countdown" ? "Скоро начнём" : a.phase === "fight" ? `Каждый за себя, до ${ARENA_GOAL} нокаутов` : a.winner ? `Победа: ${name(a.winner)}` : "Ничья"}</p>
            {a.members.length > 5 && <p className="mt-1 text-xs">Бойцов: {a.members.length}</p>}<ol className="mt-1">{a.members.filter((m, i) => i < 5 || m.id === h.me).map((m) => <li key={m.id} className={`flex justify-between ${m.id === h.me ? "font-bold" : ""}`}><span className="truncate">{name(m.id)}</span><span className="tabular-nums">{m.score}</span></li>)}</ol>
          </div>
        )}
        {r.feed.map((f) => <p key={f.id} className="rounded-md bg-ink/75 px-2.5 py-1 text-paper">{f.text}</p>)}
      </div>

      {inArena && (a.phase === "countdown" || a.phase === "over") && !v.down && (
        <p className="font-display absolute top-[24%] w-full text-center text-5xl font-extrabold text-paper [text-shadow:0_4px_0_rgb(43_39_64/.7)]">
          {a.phase === "countdown" ? sec : a.winner === h.me ? "Ты победил!" : a.winner ? `Победа: ${name(a.winner)}` : "Ничья"}
        </p>
      )}
      <AnimatePresence>
        {r.banner && !v.down && (
          <motion.p
            key={r.banner.id} data-testid="banner"
            className="font-display absolute top-[22%] w-full text-center text-5xl font-extrabold text-sun [text-shadow:0_5px_0_var(--color-ink)]"
            initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0, y: -30 }} transition={{ type: "spring", stiffness: 420, damping: 20 }}
          >{r.banner.text}</motion.p>
        )}
      </AnimatePresence>
      {v.down && (
        <div className="absolute inset-0 grid place-items-center bg-ink/45 text-center text-paper" data-testid="down">
          <p><b className="font-display block text-4xl font-extrabold">Нокаут</b><span className="mt-2 block text-lg">Тебя вынес {r.downBy}. Сейчас поднимешься.</span></p>
        </div>
      )}
      <AnimatePresence>{r.tree && <Tree engine={engine} />}</AnimatePresence>
      <AnimatePresence>{r.biz && <Business engine={engine} />}</AnimatePresence>
    </div>
  );
}
