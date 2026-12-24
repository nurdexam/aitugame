"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { PRESETS, type Quality } from "@/game/client/quality";
import { hero, useCloud } from "@/game/client/cloud";
import Account, { Leaders } from "./Account";
import { STARTERS } from "@/game/city/data";
import type { Sex } from "@/game/city/orgs";
import { btn } from "./ui";

export const CONTROLS = [
  ["W A S D", "идти, рулить"], ["Shift / Alt", "бежать / идти шагом"], ["Пробел", "прыжок, ручник"], ["Мышь", "камера"], ["ЛКМ / ПКМ", "удар и выстрел / прицел"], ["1–4, Q", "оружие"],
  ["F", "сесть в машину, выйти"], ["E", "магазины, работа, задания"], ["Tab", "телефон: гараж, бизнес, профиль"], ["M", "карта и маршрут"], ["T", "чат"], ["H / L", "сигнал / сирена"], ["G", "на службе: задержать или вылечить"], ["R", "поставить машину на колёса"], ["C / V", "помахать / танцевать"], ["N", "звук"],
];

export function Keys() {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs">
      {CONTROLS.map(([key, what]) => (
        <div key={key} className="contents">
          <dt className="justify-self-start rounded bg-paper/15 px-2 py-0.5 text-xs font-semibold">{key}</dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  );
}

interface Props { ready: boolean; error: string; quality: Quality; onQuality: (q: Quality) => void; onSkin: (i: number) => void; onStart: (name: string, skin: number, sex?: Sex) => Promise<void> }
interface Known { name: string; skin: number; made: boolean }
const NICK = "anon-skies:name";
/** Выбор новичка живёт здесь: смена графики пересоздаёт меню и не должна его стирать. */
const draft: { name: string; sex: Sex | null; skin: number } = { name: "", sex: null, skin: -1 };
/** Гость хранит персонажа в браузере. */
function guest(): Known | null {
  try { const p = JSON.parse(localStorage.getItem("anon-skies:city") ?? "null"); return p ? { name: localStorage.getItem(NICK) ?? "", skin: Number(p.skin) || 0, made: p.sex === "m" || p.sex === "f" } : null; } catch { return null; }
}

export default function Menu({ ready: built, error, quality, onQuality, onSkin, onStart }: Props) {
  const cloud = useCloud(), who = `${cloud.status}:${cloud.uid}`;
  const [found, setFound] = useState<{ who: string; hero: Known | null } | null>(null), [form, setForm] = useState({ ...draft }), [starting, setStarting] = useState(false);
  // Пока вход проверяется, играть рано: иначе игрок с аккаунтом зайдёт гостем.
  const checking = cloud.status === "loading" || found?.who !== who, ready = built && !checking;
  useEffect(() => {
    if (cloud.status === "loading") return;
    let live = true;
    // Не удалось узнать — спрашиваем как новичка: если персонаж есть, сервер всё равно возьмёт сохранённого.
    const ask = async () => { for (let i = 0; i < 3; i++) { const h = await hero().catch(() => undefined); if (h !== undefined) return h; await new Promise((r) => setTimeout(r, 900)); } return null; };
    (cloud.status === "user" ? ask() : Promise.resolve(guest())).then((h) => { if (live) setFound({ who, hero: h }); });
    return () => { live = false; };
  }, [cloud.status, who]);
  const known = checking ? null : found!.hero, made = !!known?.made, named = known?.name && known.name !== "Студент" ? known.name : "", skin = known?.skin ?? 0;
  useEffect(() => { if (made && built) onSkin(skin); }, [made, built, skin, onSkin]);
  const change = (c: Partial<typeof draft>) => { Object.assign(draft, c); setForm({ ...draft }); if (c.skin !== undefined) onSkin(c.skin); };
  const name = named || form.name.trim(), can = ready && !starting && !!name && (made || (!!form.sex && form.skin >= 0));
  const pick = "cursor-pointer rounded border py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-line", on = "border-line bg-line text-ink", off = "border-paper/25 hover:border-paper/60";
  return (
    <motion.div className="scroll absolute inset-y-0 left-0 w-full max-w-md overflow-y-auto bg-ink/92 p-7" exit={{ opacity: 0, x: -80 }} transition={{ duration: 0.35 }}>
      <form onSubmit={(e) => { e.preventDefault(); if (!can) return; setStarting(true); try { localStorage.setItem(NICK, name); } catch { /* приватный режим */ } void onStart(name, made ? skin : form.skin, made ? undefined : form.sex ?? undefined).finally(() => setStarting(false)); }}>
        {/* Логотип прозрачный: на тёмном фоне показываем его белым, иначе надпись не видно. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/aitu-logo.png" alt="Astana IT University" width={190} height={100} className="-ml-3 brightness-0 invert" />
        <h1 className="mt-4 font-display text-3xl leading-tight font-extrabold">Жизнь студента AITU</h1>
        <p className="mt-3 leading-snug text-paper/85">Открытый город вокруг кампуса. Машины, работа, госслужба, свой бизнес и друзья на одном сервере.</p>
        <Account />
        {!checking && made && named && <p className="mt-5 text-lg" data-testid="known">С возвращением, <b>{named}</b></p>}
        {!checking && !made && <>
          <h2 className="mt-6 font-display text-xl font-extrabold">Создай персонажа</h2>
          <fieldset className="mt-3"><legend className="text-sm font-semibold">Пол</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">{([["m", "Мужской"], ["f", "Женский"]] as const).map(([id, t]) => <button key={id} type="button" aria-pressed={form.sex === id} onClick={() => change({ sex: id, skin: STARTERS[id][1].skin })} className={`${pick} ${form.sex === id ? on : off}`}>{t}</button>)}</div>
            <p className="mt-1.5 text-xs text-paper/70">Выбирается один раз и навсегда.</p>
          </fieldset>
          {form.sex && <fieldset className="mt-4"><legend className="text-sm font-semibold">С чего начнёшь</legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">{STARTERS[form.sex].map((q) => <button key={q.skin} type="button" aria-pressed={form.skin === q.skin} onClick={() => change({ skin: q.skin })} className={`${pick} px-1 leading-tight ${form.skin === q.skin ? on : off}`}>{q.name}</button>)}</div>
            <p className="mt-1.5 text-xs text-paper/70">Одежду потом можно сменить в магазине «Стиль».</p>
          </fieldset>}
        </>}
        {!checking && !named && <><label className="mt-5 block text-sm font-semibold" htmlFor="nick">Имя в городе</label>
          <input id="nick" value={form.name} maxLength={16} autoComplete="off" placeholder="Например, Нурбол" onChange={(e) => change({ name: e.target.value })} className="mt-1 w-full rounded border border-paper/25 bg-panel px-3 py-2 outline-none select-text focus:border-line" />
          <p className="mt-1.5 text-xs text-paper/70">Спросим один раз: дальше имя {cloud.status === "user" ? "привязано к аккаунту" : "запомнит браузер"}.</p></>}
        <fieldset className="mt-4"><legend className="text-sm font-semibold">Графика</legend>
          <div className="mt-1.5 grid grid-cols-4 gap-2">{(Object.keys(PRESETS) as Quality[]).map((q) => <button key={q} type="button" aria-pressed={q === quality} onClick={() => onQuality(q)} className={`${pick} ${q === quality ? on : off}`}>{PRESETS[q].label}</button>)}</div>
        </fieldset>
        {error ? <p role="alert" className="mt-5 text-sm font-medium text-bad">{error}</p> : <button type="submit" disabled={!can} className={`${btn} mt-5 w-full py-3 text-base`}>{!built ? "Строим город…" : checking ? "Проверяем вход…" : cloud.status === "guest" ? "Играть гостем" : "Играть"}</button>}
        <Leaders />
        <div className="mt-6 border-t border-paper/15 pt-4"><Keys /></div>
      </form>
    </motion.div>
  );
}
