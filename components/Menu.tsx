"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { COATS } from "@/game/shared/protocol";

export const CONTROLS = [
  ["W A S D", "ходить"],
  ["Shift", "бежать"],
  ["Пробел", "прыгать"],
  ["Мышь", "крутить камеру"],
  ["E или R", "вручить шар, ещё раз — отпустить"],
  ["F", "поговорить"],
  ["Q", "жест: привет, дай пять, подколка"],
  ["H / Z", "обнять / поцеловать в щёку"],
  ["J", "журнал отношений и квестов"],
  ["ЛКМ / V", "удар клинком, три подряд — комбо"],
  ["X", "ульта «Вихрь»"],
  ["ПКМ / G", "бросить посылку"],
  ["B", "арена с друзьями"],
  ["K", "улучшения"],
  ["T", "дело: доход, кузница, перерождение"],
  ["P", "мирный режим"],
  ["M", "звук"],
];

export function Keys() {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs">
      {CONTROLS.map(([key, what]) => (
        <div key={key} className="contents">
          <dt className="justify-self-start rounded bg-ink px-2 py-0.5 text-xs font-semibold text-paper">{key}</dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Menu({ ready, error, onStart }: { ready: boolean; error: string; onStart: (name: string, color: number) => void }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(0);

  return (
    <motion.div
      className="absolute inset-0 flex items-center overflow-y-auto p-5 sm:p-12"
      exit={{ opacity: 0, x: -60 }}
      transition={{ duration: 0.4 }}
    >
      <motion.form
        className="my-auto w-full max-w-sm rounded-xl bg-paper p-6 shadow-[0_6px_0_rgb(43_39_64/.28)]"
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onStart(name.trim(), color);
        }}
      >
        <h1 className="font-display text-4xl leading-none font-extrabold text-coral">ANON SKIES</h1>
        <p className="mt-3 text-[15px] leading-snug">
          Летающий остров, шесть девушек с характером, влюблённая по уши Амир и моток верёвки. Подойди, вручи шар и слушай, что о тебе думают сверху.
        </p>

        <label className="mt-5 block text-sm font-semibold" htmlFor="nick">Ник</label>
        <input
          id="nick"
          value={name}
          maxLength={16}
          autoComplete="off"
          placeholder="Анон"
          onChange={(e) => setName(e.target.value)}
          className="mt-1 w-full rounded-md border-2 border-ink/20 bg-white px-3 py-2 outline-none select-text focus:border-coral"
        />

        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">Цвет плаща</legend>
          <div className="mt-1.5 flex gap-2">
            {COATS.map((c, i) => (
              <button
                key={c}
                type="button"
                aria-label={`Плащ ${i + 1}`}
                aria-pressed={i === color}
                onClick={() => setColor(i)}
                style={{ background: c }}
                className={`h-9 w-9 cursor-pointer rounded-md outline-offset-2 transition-transform ${i === color ? "outline-3 outline-ink" : "hover:-translate-y-0.5"}`}
              />
            ))}
          </div>
        </fieldset>

        {error ? (
          <p role="alert" className="mt-5 text-sm font-medium text-coral">{error}</p>
        ) : (
          <button
            type="submit"
            disabled={!ready}
            className="mt-5 w-full cursor-pointer rounded-md bg-ink py-3 font-semibold text-paper transition-colors hover:bg-[#443e63] focus-visible:outline-3 focus-visible:outline-coral disabled:cursor-wait disabled:opacity-60"
          >
            {ready ? "Играть" : "Собираем остров…"}
          </button>
        )}
        <div className="mt-5 border-t-2 border-ink/10 pt-4"><Keys /></div>
      </motion.form>
    </motion.div>
  );
}
