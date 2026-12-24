import type { SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';

/** Вход в аккаунт и таблица лидеров. Прогресс хранит игровой сервер, см. server/cloud.ts. */
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const cloudEnabled = !!(URL_ && KEY);
export interface Leader { display_name: string; level: number; kills: number; rebirths: number; cash: number }
export interface CloudState { status: 'off' | 'loading' | 'guest' | 'user'; uid: string; email: string; recovery: boolean }

const initial: CloudState = { status: cloudEnabled ? 'loading' : 'off', uid: '', email: '', recovery: false };
let state = initial;
const listeners = new Set<() => void>();
const set = (p: Partial<CloudState>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };
export const useCloud = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => initial);

let ready: Promise<SupabaseClient> | undefined;
/** SDK грузится отдельным куском и только если облако настроено. Токен он обновляет сам, без перезагрузки страницы. */
function client(): Promise<SupabaseClient> {
  return (ready ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(URL_!, KEY!, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    c.auth.onAuthStateChange((event, session) => {
      const user = session?.user;
      set({ status: user ? 'user' : 'guest', uid: user?.id ?? '', email: user?.email ?? '', ...(event === 'PASSWORD_RECOVERY' ? { recovery: true } : {}) });
    });
    return c;
  }));
}
export function initCloud() {
  if (!cloudEnabled) return;
  client().catch(() => set({ status: 'guest' }));
  // Если сервис аккаунтов молчит, не держим игрока в меню вечно.
  setTimeout(() => { if (state.status === 'loading') set({ status: 'guest' }); }, 8000);
}

const RU: [RegExp, string][] = [
  [/invalid login credentials/i, 'Неверная почта или пароль'], [/already registered/i, 'Такая почта уже зарегистрирована'], [/not confirmed/i, 'Сначала подтверди почту: письмо уже отправлено'],
  [/password should|weak/i, 'Пароль слишком простой: нужно от 8 символов'], [/rate limit|too many|seconds/i, 'Слишком много попыток, подожди минуту'], [/provider is not enabled/i, 'Вход через Google не включён в Supabase'],
  [/fetch|network/i, 'Нет связи с сервером аккаунтов'], [/valid email|invalid format/i, 'Проверь адрес почты'],
];
const say = (e: { message: string } | null) => (e ? RU.find(([r]) => r.test(e.message))?.[1] ?? `Не получилось: ${e.message}` : null);

/** Все методы возвращают текст ошибки или null. */
export const auth = {
  signIn: async (email: string, password: string) => say((await (await client()).auth.signInWithPassword({ email, password })).error),
  signUp: async (email: string, password: string, name: string): Promise<{ error: string | null; confirm: boolean }> => {
    const { data, error } = await (await client()).auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin } });
    return { error: say(error), confirm: !error && !data.session };
  },
  google: async () => say((await (await client()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })).error),
  forgot: async (email: string) => say((await (await client()).auth.resetPasswordForEmail(email, { redirectTo: location.origin })).error),
  newPassword: async (password: string) => { const e = say((await (await client()).auth.updateUser({ password })).error); if (!e) set({ recovery: false }); return e; },
  signOut: async () => { await (await client()).auth.signOut({ scope: 'local' }); },
  token: async (): Promise<string | undefined> => (cloudEnabled && state.status === 'user' ? (await (await client()).auth.getSession()).data.session?.access_token : undefined),
};

export async function leaders(): Promise<Leader[]> {
  if (!cloudEnabled) return [];
  const { data } = await (await client()).from('leaderboard').select('display_name, level, kills, rebirths, cash').order('level', { ascending: false }).order('cash', { ascending: false }).limit(10);
  return data ?? [];
}

/** Свой персонаж из облака. null — его ещё нет, undefined — не удалось узнать. gender пустой — пол ещё не выбран. */
export async function hero(): Promise<{ name: string; skin: number; made: boolean } | null | undefined> {
  if (!cloudEnabled || state.status !== 'user') return null;
  const { data, error } = await (await client()).from('players').select('*').eq('user_id', state.uid).maybeSingle();
  if (error) return undefined;
  return data ? { name: String(data.name), skin: Number(data.skin) || 0, made: !('gender' in data) || data.gender !== null } : null;
}
