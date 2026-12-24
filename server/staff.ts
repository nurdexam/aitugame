import { CARS, money } from '../game/city/data';
import { ROLES, type Role } from '../game/city/protocol';
import type { Player, Sim } from '../game/city/sim';

/** Что умеет сервер, кроме самой игры. */
export interface Hands { uidOf: (id: number) => string | undefined; patch: (uid: string, c: { role?: Role; banned?: boolean; ban_reason?: string | null }) => Promise<boolean>; refresh: (uid: string) => Promise<unknown>; kick: (id: number, why: string) => void; log: (p: Player, text: string) => void }

const MOD = ['kick', 'mute', 'unmute', 'tp', 'bring'], ADMIN = ['ban', 'give', 'role', 'car', 'heal', 'clear'];
export const HELP: Record<string, string> = { kick: '/kick имя', mute: '/mute имя минуты', unmute: '/unmute имя', tp: '/tp имя', bring: '/bring имя', ban: '/ban имя причина', give: '/give имя сумма', role: '/role имя player|vip|moderator|admin', car: '/car модель', heal: '/heal имя', clear: '/clear имя — снять розыск' };

/** Команды из чата. Имя с пробелами берут в кавычки. Возвращает ответ, который увидит только автор. */
export async function command(sim: Sim, me: Player, text: string, h: Hands): Promise<string> {
  const [name = '', ...args] = (text.slice(1).match(/"[^"]*"|\S+/g) ?? []).map((a) => a.replace(/^"|"$/g, '')), cmd = name.toLowerCase();
  const can = [...(me.role === 'moderator' || me.role === 'admin' ? MOD : []), ...(me.role === 'admin' ? ADMIN : [])];
  if (cmd === 'help' || !cmd) return can.length ? can.map((c) => HELP[c]).join(', ') : 'Команды доступны модераторам и администраторам';
  if (!can.includes(cmd)) return can.length ? 'Нет такой команды. Список: /help' : 'Недостаточно прав';
  if (cmd === 'car') {
    if (!args[0] || !Object.hasOwn(CARS, args[0])) return `Модели: ${Object.keys(CARS).join(', ')}`;
    sim.gift(me, args[0]); h.log(me, text);
    return `${CARS[args[0]].name} на дороге рядом`;
  }
  const same = [...sim.players.values()].filter((p) => p.name.toLowerCase() === (args[0] ?? '').toLowerCase());
  if (!same.length) return `Игрока «${args[0] ?? ''}» нет в сети. Формат: ${HELP[cmd]}`;
  // Имена могут повторяться: наугад никого не наказываем.
  if (same.length > 1) return 'Игроков с таким именем несколько. Измени нужного в таблице players';
  const p = same[0], uid = h.uidOf(p.id), rank = (r: Role) => ROLES.indexOf(r);
  if (p !== me && ['kick', 'mute', 'ban', 'role', 'bring'].includes(cmd) && rank(p.role) >= rank(me.role)) return 'У этого игрока такая же или более высокая роль. Менять её можно только в Supabase';
  let done = 'Готово';
  switch (cmd) {
    case 'kick': if (p === me) return 'Себя отключить нельзя'; h.kick(p.id, 'Тебя отключил модератор'); break;
    case 'mute': { const min = Math.min(1440, Math.max(1, Math.floor(Number(args[1]) || 10))); p.mute = sim.now + min * 60_000; sim.tell(p, `Тебе запретили писать в чат на ${min} мин.`); done = `${p.name} молчит ${min} мин.`; break; }
    case 'unmute': p.mute = 0; break;
    case 'tp': sim.warp(me, p.x + 1.5, p.z); break;
    case 'bring': sim.warp(p, me.x + 1.5, me.z); break;
    case 'heal': p.hp = 100; p.dirty = true; break;
    case 'clear': p.heat = 0; p.dirty = true; break;
    case 'give': {
      const n = Math.floor(Number(args[1]));
      if (!Number.isFinite(n) || !n || Math.abs(n) > 1e9) return `Формат: ${HELP.give}`;
      sim.grant(p, n); done = `${p.name}: ${n > 0 ? '+' : '−'}${money(Math.abs(n))}`; break;
    }
    case 'role': {
      const r = args[1] as Role;
      if (!ROLES.includes(r)) return `Формат: ${HELP.role}`;
      if (p === me) return 'Свою роль меняют в Supabase';
      if (!uid) return 'Это гость. Роль можно дать только игроку с аккаунтом';
      if (!await h.patch(uid, { role: r })) return 'Облако не ответило, попробуй ещё раз';
      await h.refresh(uid); break;
    }
    case 'ban': {
      if (p === me) return 'Себя забанить нельзя';
      if (!uid) { h.kick(p.id, 'Тебя отключил администратор'); done = 'Это гость, его можно только отключить'; break; }
      const why = args.slice(1).join(' ').slice(0, 120) || null;
      if (!await h.patch(uid, { banned: true, ban_reason: why })) return 'Облако не ответило, попробуй ещё раз';
      await h.refresh(uid); break;
    }
  }
  h.log(me, text);
  return done;
}
