import type { IncomingMessage, ServerResponse } from 'node:http';
import { DONATE } from '../game/city/donate';
import { cloudReady, decide, donations, donor, order, pending, verify } from './cloud';

const MAX = 620_000, WAIT = 30_000;
const last = new Map<string, number>();
const clean = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, ' ').trim().slice(0, n);

async function body(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  let size = 0; const parts: Buffer[] = [];
  for await (const c of req) { size += c.length; if (size > MAX) return null; parts.push(c); }
  try { const o = JSON.parse(Buffer.concat(parts).toString()); return o && typeof o === 'object' ? o : null; } catch { return null; }
}

/**
 * /api/donate. POST — заявка игрока, GET — список для администратора, PUT — его решение.
 * sync сохраняет игрока, если он сейчас в игре: до выдачи — чтобы не потерять заработанное, после — чтобы покупка появилась сразу.
 */
export async function donate(req: IncomingMessage, res: ServerResponse, sync: (uid: string) => Promise<unknown>) {
  const end = (code: number, o: unknown) => { if (code === 413) res.setHeader('Connection', 'close'); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); }, no = (code: number, error: string) => end(code, { error });
  if (!cloudReady() || !DONATE.kaspi) return no(503, 'Приём заявок выключен');
  const who = await verify(req.headers.authorization?.replace(/^Bearer /, ''));
  if (!who) return no(401, 'Сначала войди в аккаунт');
  if (req.method === 'POST') {
    const b = await body(req); if (!b) return no(413, 'Скриншот слишком большой');
    const item = DONATE.items.find((d) => d.id === b.item), payer = clean(b.payer, 60), receipt = clean(b.receipt, 40), shot = String(b.shot ?? '');
    if (!item) return no(400, 'Выбери, что покупаешь');
    if (payer.length < 2) return no(400, 'Напиши имя отправителя, как в Kaspi');
    if (!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(shot)) return no(400, 'Приложи скриншот чека');
    if (Date.now() - (last.get(who.id) ?? 0) < WAIT) return no(429, 'Подожди полминуты перед новой заявкой');
    last.set(who.id, Date.now());
    if (await pending(who.id) >= 3) return no(429, 'У тебя уже три заявки на проверке, дождись ответа');
    const p = await donor(who.id); if (!p) return no(409, 'Зайди в игру с этим аккаунтом и отправь ещё раз');
    const id = await order({ user_id: who.id, name: p.name, email: who.email ?? null, item: item.id, price: item.price, payer, receipt: receipt || null, shot });
    if (id === 'twice') return no(409, 'Чек с таким номером уже отправляли');
    return id ? end(200, { id }) : no(502, 'Не получилось сохранить заявку. Скажи администратору, чтобы проверил таблицу donations');
  }
  if ((await donor(who.id))?.role !== 'admin') return no(403, 'Это может только администратор');
  if (req.method === 'GET') { const list = await donations(); return list ? end(200, { list }) : no(502, 'Таблица donations не отвечает'); }
  if (req.method === 'PUT') {
    const b = await body(req), id = Number(b?.id), item = DONATE.items.find((d) => d.id === b?.item), to = String(b?.user ?? '');
    if (!Number.isSafeInteger(id) || typeof b?.ok !== 'boolean' || (b.ok && !item)) return no(400, 'Неверный запрос');
    const row = (await donations())?.find((d) => d.id === id); if (!row || row.user_id !== to || (b.ok && row.item !== item!.id)) return no(409, 'Эту заявку уже разобрали');
    await sync(to);
    const u = await decide(id, who.id, b.ok, item?.cash ?? 0, !!item?.vip); if (!u) return no(409, 'Эту заявку уже разобрали');
    void sync(u); return end(200, { ok: true });
  }
  return no(405, 'Метод не поддерживается');
}
