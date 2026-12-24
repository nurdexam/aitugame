import { SKINS } from '../game/city/data';
import { level, restore, type Profile } from '../game/city/profile';
import type { Role, Rules } from '../game/city/protocol';
import { DEFAULT_RULES } from '../game/city/protocol';

/**
 * Тонкая связь с Supabase без SDK. Без ключей сервер работает как раньше: все играют гостями.
 * Таблицу players пишет только сервер и администратор в панели, поэтому подделать прогресс из браузера нельзя.
 */
export interface Row {
  user_id: string; name: string; role: Role; cash: number; level: number; xp: number; banned: boolean; ban_reason: string | null; revision: number;
  missions: number; skin: number; skins: unknown; cars: unknown; homes: unknown; businesses: Record<string, unknown>; weapons: unknown;
  gender?: string | null; org?: string; org_xp?: number; knockouts: number; faints: number; arrests: number; jobs_done: number; km: number;
}
/** Поля, которыми игра обменивается с таблицей. */
const FIELDS = ['name', 'cash', 'xp', 'missions', 'skin', 'skins', 'cars', 'homes', 'businesses', 'weapons', 'gender', 'org', 'org_xp', 'knockouts', 'faints', 'arrests', 'jobs_done', 'km'] as const;
export type Data = Pick<Row, (typeof FIELDS)[number]> & { level: number };

const TIMEOUT_MS = 6_000;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, ''), secret = process.env.SUPABASE_SECRET_KEY, pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && secret && pub ? { url, secret, pub } : null;
}
export const cloudReady = () => !!config();

async function call(path: string, headers: Record<string, string>, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(config()!.url + path, { ...init, headers: { 'Content-Type': 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) { const text = (await res.text()).slice(0, 200); throw new Error(`Supabase ${res.status}: ${text}`); }
  return res;
}
/** Новые секретные ключи — не JWT: их передают только в apikey. Старому service_role нужен ещё и Authorization. */
function admin(): Record<string, string> {
  const { secret } = config()!;
  return secret.startsWith('eyJ') ? { apikey: secret, Authorization: `Bearer ${secret}` } : { apikey: secret };
}
const complain = (what: string, e: unknown) => console.error(`${what}: ${explain(e)}`);

/** Проверка при запуске: null — всё готово, иначе понятная причина. */
export async function probe(): Promise<string | null> {
  try { for (const t of ['players?select=user_id', 'leaderboard?select=cash', 'game_settings?select=id', 'admin_log?select=id']) await call(`/rest/v1/${t}&limit=1`, admin());
    await call('/rest/v1/players?select=gender,org&limit=1', admin()).catch(() => console.log('  Пол и служба пока не сохраняются в облаке: выполни supabase/migrations/20261224230000_state.sql в SQL Editor')); return null; } catch (e) { return explain(e); }
}
export function explain(e: unknown): string {
  const m = (e as Error).message;
  if (/PGRST20[25]|42703/.test(m)) return 'в Supabase нет новых таблиц игры. Выполни supabase/migrations/20261224120000_players.sql в SQL Editor';
  if (/Supabase 40[13]/.test(m)) return 'Supabase не принял SUPABASE_SECRET_KEY. Нужен ключ sb_secret_…';
  return `Supabase не отвечает (${m.slice(0, 160)})`;
}

/** Проверяет токен игрока на стороне Supabase и возвращает аккаунт. */
export async function verify(token: unknown): Promise<{ id: string; email?: string } | null> {
  const c = config();
  if (!c || typeof token !== 'string' || token.length < 20 || token.length > 3500) return null;
  try {
    const u = await (await call('/auth/v1/user', { apikey: c.pub, Authorization: `Bearer ${token}` })).json() as { id?: string; email?: string };
    return u.id && UUID.test(u.id) ? { id: u.id, email: u.email } : null;
  } catch { return null; }
}

// ---------- игрок ----------
export const toData = (name: string, p: Profile): Data => ({
  name, cash: p.cash, xp: p.xp, level: level(p.xp).level, missions: p.missions, skin: p.skin, skins: [...p.skins], cars: p.cars.map((c) => ({ ...c })), homes: [...p.homes], businesses: { ...p.biz }, weapons: { ...p.guns }, gender: p.sex, org: p.org, org_xp: p.orgXp,
  knockouts: p.stats.ko, faints: p.stats.down, arrests: p.stats.jail, jobs_done: p.stats.jobs, km: p.stats.km,
});
/** Строка таблицы → профиль игры. Ошибки ручного ввода отбрасывает restore. */
export function toProfile(d: Pick<Data, Exclude<keyof Data, 'level' | 'name'>>, now: number): Profile {
  // Администратору достаточно написать true, а время кассы проставим сами.
  const biz = Object.fromEntries(Object.entries(d.businesses ?? {}).map(([k, v]) => [k, v === true ? now : v]));
  return restore({ v: 2, xp: d.xp, cash: d.cash, skin: d.skin, skins: d.skins, cars: d.cars, homes: d.homes, biz, guns: d.weapons, sex: d.gender, org: d.org, orgXp: d.org_xp, missions: d.missions, stats: { ko: d.knockouts, down: d.faints, jail: d.arrests, jobs: d.jobs_done, km: d.km } }, now);
}
/** Порядок ключей в jsonb свой, поэтому сравниваем отсортированный вид. */
const canon = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canon)}]` : v && typeof v === 'object' ? `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${canon(x)}`)}}` : JSON.stringify(v ?? null));
/** Берёт из таблицы только то, что там поменяли с прошлой синхронизации; остальное остаётся как в игре. */
export function merge(live: Data, base: Data | null, row: Row): Data {
  const out: Record<string, unknown> = { ...live };
  for (const f of FIELDS) if (f in row && !(f === 'gender' && !row[f]) && (!base || canon(base[f]) !== canon(row[f]))) out[f] = row[f];
  return out as unknown as Data;
}

/** undefined — сеть подвела, null — у игрока ещё нет записи. Путать нельзя: иначе затрём прогресс пустым. */
export async function load(uid: string): Promise<Row | null | undefined> {
  try { const row = (await (await call(`/rest/v1/players?user_id=eq.${uid}&select=*`, admin())).json() as Row[])[0] ?? null;
    // Без новой колонки пол определяем по образу, чтобы не спрашивать каждый раз.
    if (row && !('gender' in row)) (row as Row).gender = SKINS[(row as Row).skin]?.female ? 'f' : 'm';
    return row; } catch (e) { complain('Загрузка прогресса', e); return undefined; }
}
/** true — сохранено, строка — в таблице есть ручная правка, undefined — ошибка. */
export async function save(uid: string, revision: number, data: Data, email?: string): Promise<true | Row | undefined> {
  try { return (await (await call('/rest/v1/rpc/save_player', admin(), { method: 'POST', body: JSON.stringify({ p_user: uid, p_revision: revision, p: { ...data, email } }) })).json() as Row | null) ?? true; } catch (e) { complain('Сохранение прогресса', e); return undefined; }
}
/** Номера правок всех, кто сейчас в игре: одним лёгким запросом. */
export async function revisions(uids: string[]): Promise<Map<string, number>> {
  try { const l = await (await call(`/rest/v1/players?user_id=in.(${uids.join()})&select=user_id,revision`, admin())).json() as { user_id: string; revision: number }[]; return new Map(l.map((r) => [r.user_id, r.revision])); } catch { return new Map(); }
}
export async function patch(uid: string, change: Partial<Pick<Row, 'role' | 'banned' | 'ban_reason'>>): Promise<boolean> {
  try { await call(`/rest/v1/players?user_id=eq.${uid}`, admin(), { method: 'PATCH', body: JSON.stringify(change) }); return true; } catch (e) { complain('Изменение игрока', e); return false; }
}
export async function log(uid: string, name: string, command: string) {
  try { await call('/rest/v1/admin_log', admin(), { method: 'POST', body: JSON.stringify({ admin_id: uid, admin_name: name, command }) }); } catch (e) { complain('Журнал администраторов', e); }
}

// ---------- донат ----------
export interface Donation { id: number; created_at: string; user_id: string; name: string; email: string | null; item: string; price: number; payer: string; receipt: string | null; shot: string | null }
export async function donor(uid: string): Promise<{ name: string; role: Role } | null> { try { return (await (await call(`/rest/v1/players?user_id=eq.${uid}&select=name,role`, admin())).json() as { name: string; role: Role }[])[0] ?? null; } catch (e) { complain('Донат', e); return null; } }
export async function pending(uid: string): Promise<number> { try { return (await (await call(`/rest/v1/donations?user_id=eq.${uid}&status=eq.new&select=id&limit=3`, admin())).json() as unknown[]).length; } catch { return 0; } }
export async function order(d: Omit<Donation, 'id' | 'created_at'>): Promise<number | 'twice' | null> {
  try { return (await (await call('/rest/v1/donations?select=id', { ...admin(), Prefer: 'return=representation' }, { method: 'POST', body: JSON.stringify(d) })).json() as { id: number }[])[0].id; } catch (e) { if (/23505/.test((e as Error).message)) return 'twice'; complain('Заявка на донат', e); return null; }
}
/** Непроверенные заявки, старые первыми. */
export async function donations(): Promise<Donation[] | null> { try { return await (await call('/rest/v1/donations?status=eq.new&select=id,created_at,user_id,name,email,item,price,payer,receipt,shot&order=created_at&limit=20', admin())).json() as Donation[]; } catch (e) { complain('Заявки на донат', e); return null; } }
export async function decide(id: number, by: string, ok: boolean, cash: number, vip: boolean): Promise<string | null> { try { return await (await call('/rest/v1/rpc/decide_donation', admin(), { method: 'POST', body: JSON.stringify({ p_id: id, p_admin: by, p_ok: ok, p_cash: cash, p_vip: vip }) })).json() as string | null; } catch (e) { complain('Решение по донату', e); return null; } }

// ---------- настройки ----------
export async function settings(): Promise<Rules | null> {
  try {
    const r = (await (await call('/rest/v1/game_settings?id=eq.1&select=*', admin())).json() as Record<string, unknown>[])[0];
    if (!r) return DEFAULT_RULES;
    const n = (k: string, d: number) => (Number.isFinite(Number(r[k])) ? Number(r[k]) : d), b = (k: string) => r[k] !== false;
    return { startCash: n('start_cash', DEFAULT_RULES.startCash), salary: n('salary_multiplier', 1), business: n('business_multiplier', 1), xp: n('xp_multiplier', 1), police: b('police_enabled'), guns: b('guns_enabled'), pvp: b('pvp_enabled'), news: typeof r.announcement === 'string' ? r.announcement.trim().slice(0, 200) : '' };
  } catch { return null; }
}
