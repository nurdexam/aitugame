"use client";

import { useCallback, useEffect, useState } from "react";
import { DONATE } from "@/game/city/donate";
import { money } from "@/game/city/data";
import { level } from "@/game/city/profile";
import { auth, useCloud } from "@/game/client/cloud";
import { game as store, useGame } from "@/game/client/store";
import { btn, ghost } from "./ui";

interface Request { id: number; created_at: string; user_id: string; name: string; email: string | null; item: string; price: number; payer: string; receipt: string | null; shot: string | null }
const field = "mt-1 w-full rounded border border-paper/25 bg-ink/60 px-3 py-2 outline-none select-text focus:border-line";

async function api<X>(method: string, body?: unknown): Promise<X> {
  const r = await fetch("/api/donate", { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth.token() ?? ""}` }, body: body ? JSON.stringify(body) : undefined }), o = await r.json().catch(() => ({ error: "Сервер не ответил" }));
  if (!r.ok) throw new Error(o.error);
  return o;
}
/** Сжимает скриншот: чек остаётся читаемым, а весит до 400 КБ. */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file), c = document.createElement("canvas");
  for (const [side, q] of [[1400, 0.8], [1100, 0.7], [900, 0.6], [700, 0.5]]) {
    const k = Math.min(1, side / Math.max(img.width, img.height)); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", q); if (url.length < 540_000) return url;
  }
  throw new Error("Скриншот слишком большой");
}

/** Заявки игроков: видит только администратор. */
function Inbox() {
  const [list, setList] = useState<Request[] | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(0);
  const load = useCallback(() => api<{ list: Request[] }>("GET").then((r) => { setList(r.list); setError(""); }, (e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);
  const decide = (d: Request, ok: boolean) => { setBusy(d.id); api("PUT", { id: d.id, item: d.item, user: d.user_id, ok }).then(() => store.toast(ok ? `${d.name}: покупка выдана` : `${d.name}: заявка отклонена`, ok), (e: Error) => store.toast(e.message)).finally(() => { setBusy(0); void load(); }); };
  return (
    <section className="mb-5 rounded bg-paper/8 p-4" data-testid="inbox">
      <h3 className="mb-1 flex items-center justify-between font-semibold">Заявки{list && `: ${list.length}`}<button type="button" className={ghost} onClick={() => void load()}>Обновить</button></h3>
      {error && <p className="text-sm text-bad">{error}</p>}
      {list?.length === 0 && <p className="text-sm text-paper/75">Новых заявок нет.</p>}
      <ul>{list?.map((d) => { const item = DONATE.items.find((i) => i.id === d.item); return (
        <li key={d.id} className="border-t border-paper/12 py-3 select-text first:border-0">
          <p className="font-semibold">{d.name}: {item?.name ?? d.item} за {money(d.price)}</p>
          <p className="text-sm text-paper/75">Отправитель: {d.payer}. {d.receipt && `Чек ${d.receipt}. `}{d.email}, {new Date(d.created_at).toLocaleString("ru-RU")}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {d.shot && <img src={d.shot} alt={`Чек от ${d.name}`} className="my-2 max-h-96 rounded" />}
          <p className="flex gap-2"><button type="button" className={btn} disabled={!!busy || !item} onClick={() => decide(d, true)}>Деньги пришли, выдать</button><button type="button" className={ghost} disabled={!!busy} onClick={() => decide(d, false)}>Отклонить</button></p>
        </li>); })}</ul>
      <p className="mt-1 text-xs text-paper/60">Скриншот легко подделать. Перед выдачей проверь, что перевод виден в твоём Kaspi.</p>
    </section>
  );
}

export default function Donate() {
  const s = useGame(), guest = s.cloud === "", [item, setItem] = useState(DONATE.items[0].id), [payer, setPayer] = useState(""), [receipt, setReceipt] = useState(""), [shot, setShot] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState(0);
  const pick = DONATE.items.find((d) => d.id === item)!, name = s.online_.find((q) => q.id === s.myId)?.name ?? "";
  const copy = () => { const no = () => store.toast("Не вышло скопировать, перепиши номер вручную"); if (!navigator.clipboard) return no(); navigator.clipboard.writeText(DONATE.kaspi.replace(/\s/g, "")).then(() => store.toast("Номер скопирован", true), no); };
  const email = useCloud().email, text = [`Донат: ${pick.name}, ${money(pick.price)}`, `Ник: ${name}`, `Аккаунт: ${email}`, `Уровень: ${level(s.me.profile.xp).level}`, `Отправитель в Kaspi: ${payer.trim()}`, receipt.trim() && `Номер чека: ${receipt.trim()}`, "Чек прикрепляю ниже."].filter(Boolean).join("\n"), chat = `https://wa.me/${DONATE.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
  const send = () => { setBusy(true); setError(""); if (DONATE.whatsapp) window.open(chat, "_blank", "noopener"); api<{ id: number }>("POST", { item, payer, receipt, shot }).then((r) => { setDone(r.id); setShot(""); }, (e: Error) => { if (DONATE.whatsapp) setDone(-1); else setError(e.message); }).finally(() => setBusy(false)); };
  if (!DONATE.kaspi) return <p>Оплата скоро. Пока купить ничего нельзя, и деньги никому переводить не нужно.</p>;
  return (
    <>
      {s.me.role === "admin" && <Inbox />}
      <p className="text-sm text-paper/75">На арене магии донат ничего не меняет: меч и заклинания у всех одинаковые.</p>
      <div role="radiogroup" aria-label="Что купить" className="mt-3 grid gap-2">{DONATE.items.map((d) => <button key={d.id} type="button" role="radio" aria-checked={d.id === item} onClick={() => { setItem(d.id); setDone(0); }} className={`flex cursor-pointer items-center justify-between gap-4 rounded border px-4 py-2.5 text-left ${d.id === item ? "border-line bg-line/10" : "border-paper/20 hover:border-paper/50"}`}><span><b className="block">{d.name}</b><span className="text-sm text-paper/70">{d.text}</span></span><b className="whitespace-nowrap text-line tabular-nums">{money(d.price)}</b></button>)}</div>
      {guest ? <p className="mt-4 rounded bg-paper/8 p-4">Ты играешь гостем. Выйди в меню и войди в аккаунт: покупка привязывается к нему.</p>
        : done ? <p className="mt-4 rounded bg-paper/8 p-4" data-testid="sent">{done > 0 && `Заявка № ${done} сохранена. `}{DONATE.whatsapp && <>Открылся WhatsApp с твоими данными: прикрепи скриншот чека и нажми отправить. Если чат не открылся, <a className="text-line underline" href={chat} target="_blank" rel="noreferrer">открой его здесь</a>. </>}Администратор проверит перевод и выдаст покупку.</p>
        : <form className="mt-4 rounded bg-paper/8 p-4" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <p>1. Переведи <b className="text-line">{money(pick.price)}</b> в Kaspi по номеру:</p>
          <p className="my-2 flex flex-wrap items-center gap-3"><b className="font-display text-xl select-text">{DONATE.kaspi}</b><button type="button" className={ghost} onClick={copy}>Скопировать</button></p>
          <p className="mt-3">2. Отправь чек. Ник <b>{name}</b> и почта аккаунта добавятся сами.</p>
          <label className="mt-2 block text-sm">Имя отправителя, как в Kaspi<input required minLength={2} maxLength={60} value={payer} onChange={(e) => setPayer(e.target.value)} className={field} placeholder="Нурбол Ж." /></label>
          <label className="mt-2 block text-sm">Номер чека, если есть<input maxLength={40} value={receipt} onChange={(e) => setReceipt(e.target.value)} className={field} /></label>
          <label className="mt-2 block text-sm">Скриншот чека<input required={!shot} type="file" accept="image/*" className={`${field} cursor-pointer`} onChange={(e) => { const f = e.target.files?.[0]; setShot(""); setError(""); if (f) shrink(f).then(setShot, () => setError("Не получилось открыть картинку. Сделай скриншот чека")); }} /></label>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {shot && <img src={shot} alt="Твой чек" className="mt-2 max-h-40 rounded" />}
          {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
          <button type="submit" className={`${btn} mt-3`} disabled={busy || !shot || payer.trim().length < 2}>{busy ? "Отправляем…" : DONATE.whatsapp ? "Отправить в WhatsApp" : "Отправить на проверку"}</button>
          <p className="mt-2 text-xs text-paper/60">Чек увидит только администратор. После проверки скриншот удаляется.{DONATE.contact && ` Вопросы: ${DONATE.contact}`}</p>
        </form>}
    </>
  );
}
