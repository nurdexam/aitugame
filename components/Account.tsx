"use client";

import { useEffect, useState } from "react";
import { money } from "@/game/city/data";
import { auth, initCloud, leaders, useCloud, type Leader } from "@/game/client/cloud";

const field = "mt-1 w-full rounded-md border border-paper/25 bg-panel px-3 py-2 outline-none select-text focus:border-line";
const main = "w-full cursor-pointer rounded-md bg-paper py-2.5 text-sm font-semibold text-ink hover:bg-white disabled:opacity-50";
const link = "cursor-pointer text-sm font-medium text-line underline-offset-2 hover:underline";

/** Вход и регистрация. Без ключей Supabase блок не показывается. */
export default function Account() {
  const c = useCloud();
  const [mode, setMode] = useState<"in" | "up" | "forgot">("in");
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => initCloud(), []);
  if (c.status === "off") return null;

  const run = async (job: () => Promise<string | null>, done?: string) => {
    setBusy(true);
    setNote(null);
    const error = await job().catch(() => "Нет связи с сервером аккаунтов");
    setBusy(false);
    setPassword("");
    setNote(error ? { text: error, bad: true } : done ? { text: done, bad: false } : null);
  };
  const submit = () => {
    if (c.recovery) return run(() => auth.newPassword(password), "Пароль изменён");
    if (mode === "in") return run(() => auth.signIn(email, password));
    if (mode === "forgot") return run(() => auth.forgot(email), "Если такой аккаунт есть, письмо уже в пути");
    return run(async () => {
      const r = await auth.signUp(email, password, "");
      if (r.confirm) { setMode("in"); setTimeout(() => setNote({ text: "Проверь почту и подтверди адрес", bad: false })); }
      return r.error;
    });
  };
  const message = note && <p role="status" className={`text-sm font-medium ${note.bad ? "text-bad" : "text-good"}`}>{note.text}</p>;

  if (c.status === "loading") return <p className="mt-5 text-sm">Проверяем вход…</p>;
  if (c.status === "user" && !c.recovery) {
    return (
      <div className="mt-5 flex items-center justify-between gap-3 rounded-md bg-good/15 px-3 py-2 text-sm">
        <span className="min-w-0 truncate">Прогресс в облаке: <b>{c.email}</b></span>
        <button type="button" className={link} onClick={() => run(async () => { await auth.signOut(); return null; })}>Выйти</button>
      </div>
    );
  }
  if (!open && !c.recovery) {
    return (
      <div className="mt-5 rounded-md bg-paper/8 px-3 py-2.5 text-sm">
        <button type="button" className={link} onClick={() => setOpen(true)}>Войти или создать аккаунт</button>
        <p className="mt-0.5">Прогресс сохранится на любом устройстве. Можно играть и гостем.</p>
      </div>
    );
  }
  return (
    <div className="mt-5 space-y-3 rounded-md bg-paper/8 p-3" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submit(); } }}>
      {!c.recovery && <label className="block text-sm font-semibold">Почта<input className={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
      {(mode !== "forgot" || c.recovery) && <label className="block text-sm font-semibold">{c.recovery ? "Новый пароль" : "Пароль"}<input className={field} type="password" minLength={8} autoComplete={mode === "in" && !c.recovery ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
      {message}
      <button type="button" className={main} disabled={busy || (!c.recovery && !email) || ((mode !== "forgot" || c.recovery) && password.length < (mode === "in" && !c.recovery ? 1 : 8))} onClick={submit}>
        {c.recovery ? "Сменить пароль" : mode === "in" ? "Войти" : mode === "up" ? "Создать аккаунт" : "Прислать письмо"}
      </button>
      {!c.recovery && (
        <>
          <button type="button" className="w-full cursor-pointer rounded-md border border-paper/25 py-2 text-sm font-semibold hover:border-paper/60" disabled={busy} onClick={() => run(auth.google)}>Войти через Google</button>
          <div className="flex justify-between">
            <button type="button" className={link} onClick={() => { setMode(mode === "in" ? "up" : "in"); setNote(null); }}>{mode === "in" ? "Регистрация" : "У меня есть аккаунт"}</button>
            {mode === "in" && <button type="button" className={link} onClick={() => { setMode("forgot"); setNote(null); }}>Забыл пароль</button>}
          </div>
        </>
      )}
    </div>
  );
}

export function Leaders() {
  const c = useCloud();
  const [list, setList] = useState<Leader[]>([]);
  useEffect(() => { if (c.status !== "off" && c.status !== "loading") leaders().then(setList).catch(() => {}); }, [c.status]);
  if (!list.length) return null;
  return (
    <div className="mt-5 border-t border-paper/15 pt-4">
      <h2 className="text-sm font-semibold">Лучшие игроки</h2>
      <ol className="mt-1.5 space-y-0.5 text-sm">
        {list.map((l, i) => <li key={i} className="flex justify-between gap-3 tabular-nums"><span className="truncate">{i + 1}. {l.display_name}</span><span>ур. {l.level}, {money(l.cash)}</span></li>)}
      </ol>
    </div>
  );
}
