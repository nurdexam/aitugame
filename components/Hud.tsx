"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { AnimatePresence, motion } from "motion/react";
import { useHud } from "@/game/client/hudStore";
import { useRpg } from "@/game/client/rpgStore";
import { useSocial } from "@/game/client/socialStore";
import { FLOAT_MS } from "@/game/shared/balloonRide";
import { CAST, COATS } from "@/game/shared/protocol";
import { Keys } from "./Menu";

const chip = "rounded-md bg-ink/75 px-3 py-1.5 text-sm font-medium text-paper tabular-nums";
const RING = 2 * Math.PI * 34;

function Timer({ left, name }: { left: number; name: string }) {
  const number = useRef<HTMLSpanElement>(null);
  const sec = Math.ceil(left);

  useEffect(() => {
    const tween = gsap.fromTo(number.current, { scale: 1.35 }, { scale: 1, duration: 0.35, ease: "back.out(2)" });
    return () => { tween.kill(); };
  }, [sec]);

  return (
    <motion.div
      className="absolute bottom-36 left-1/2 flex items-center gap-3 rounded-full bg-paper py-1.5 pr-6 pl-1.5 shadow-[0_4px_0_rgb(43_39_64/.28)]"
      initial={{ y: 130, x: "-50%" }}
      animate={{ y: 0, x: "-50%" }}
      exit={{ y: 130, x: "-50%" }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      data-testid="timer"
    >
      <span className="relative grid h-20 w-20 place-items-center">
        <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90">
          <circle cx="40" cy="40" r="34" fill="none" strokeWidth="8" className="stroke-ink/12" />
          <circle
            cx="40" cy="40" r="34" fill="none" strokeWidth="8"
            className={sec <= 3 ? "stroke-coral" : "stroke-mint"}
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - left / (FLOAT_MS / 1000))}
          />
        </svg>
        <span ref={number} className="font-display text-2xl font-extrabold tabular-nums">{sec}</span>
      </span>
      <span className="leading-tight">
        <b className="block">{name} летит с тобой</b>
        <span className="text-sm opacity-75">E — отпустить раньше</span>
      </span>
    </motion.div>
  );
}

export default function Hud({ onResume }: { onResume: () => void }) {
  const h = useHud();
  const s = useSocial();
  const r = useRpg(), tree = r.tree || r.biz;
  const busy = !!s.talk || s.journal || tree;

  return (
    <div className="pointer-events-none absolute inset-0">
      {!busy && (
        <div className="absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 mix-blend-difference" aria-hidden>
          <i className="absolute top-[9px] left-0 h-0.5 w-5 bg-white" />
          <i className="absolute top-0 left-[9px] h-5 w-0.5 bg-white" />
        </div>
      )}

      <div className="absolute top-5 left-5 flex flex-col items-start gap-1.5">
        <span className={chip} data-testid="fps">{h.fps} FPS</span>
        <span className={chip} data-testid="distance">
          {h.distance === null ? "Все заняты" : `${h.nearName}: ${h.distance.toFixed(1)} бл.`}
        </span>
        <span className={chip}>Полетали: {h.met.length} из {CAST.length}</span>
        {h.ride === "inflating" && <span className={chip}>{h.passenger} надувает шар…</span>}
        {h.ride === "returning" && <span className={chip}>{h.passenger} спускается</span>}
        {h.cooldown > 0 && <span className={chip} data-testid="cooldown">E через {h.cooldown} с</span>}
        {h.muted && <span className={chip}>Звук выключен</span>}
      </div>

      <ul className="absolute top-5 right-5 flex flex-col items-end gap-1.5">
        {h.players.slice(0, 5).map((p) => (
          <li key={p.id} className={`${chip} flex items-center gap-2`}>
            <i className="h-3 w-3 rounded-sm" style={{ background: COATS[p.color] }} />
            {p.name}{p.id === h.me && " (ты)"}
          </li>
        ))}
        {h.players.length > 5 && <li className={chip}>Всего игроков: {h.players.length}</li>}
      </ul>

      <AnimatePresence>{h.timeLeft > 0 && <Timer left={h.timeLeft} name={h.passenger} />}</AnimatePresence>

      <AnimatePresence>
        {h.canInteract && (
          <motion.p
            className="absolute bottom-36 left-1/2 flex items-center gap-2.5 rounded-lg bg-paper px-4 py-2.5 font-medium whitespace-nowrap shadow-[0_4px_0_rgb(43_39_64/.28)]"
            initial={{ opacity: 0, y: 14, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 14, x: "-50%" }}
            transition={{ duration: 0.18 }}
            data-testid="hint"
          >
            Нажмите <kbd className="rounded bg-coral px-2.5 py-0.5 font-sans font-bold text-white">E</kbd> чтобы взаимодействовать
          </motion.p>
        )}
      </AnimatePresence>

      {(h.full || !h.online) && (
        <p role="status" className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-md bg-coral px-4 py-2 font-medium text-white">
          {h.full ? "Сервер заполнен. Обнови страницу позже." : "Нет связи с сервером, подключаемся…"}
        </p>
      )}

      {!h.locked && !busy && (
        <div className="absolute bottom-5 left-5 rounded-lg bg-paper p-4 shadow-[0_4px_0_rgb(43_39_64/.28)]">
          <Keys />
          <button
            type="button"
            onClick={(e) => { e.currentTarget.blur(); onResume(); }}
            className="pointer-events-auto mt-3 w-full cursor-pointer rounded-md bg-ink py-2 text-sm font-semibold text-paper hover:bg-[#443e63]"
          >
            Захватить мышь
          </button>
        </div>
      )}
    </div>
  );
}
