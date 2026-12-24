-- Пол и служба в госорганизации. Выполни целиком: SQL Editor -> New query -> Run. Повторный запуск безопасен.
alter table public.players add column if not exists gender text check (gender in ('m', 'f'));
alter table public.players add column if not exists org text not null default '' check (org in ('', 'police', 'med', 'fire', 'akimat', 'army'));
alter table public.players add column if not exists org_xp integer not null default 0 check (org_xp between 0 and 1000000);
comment on column public.players.gender is 'm или f. Игрок выбирает один раз. Пусто — игра спросит при входе';
comment on column public.players.org is 'Госорганизация: police, med, fire, akimat, army. Пусто — не служит';
comment on column public.players.org_xp is 'Очки службы. Звания с 0, 60, 180, 420, 840';

create or replace function public.save_player(p_user uuid, p_revision integer, p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare r public.players;
begin
  perform set_config('app.game_save', '1', true);
  insert into public.players (user_id, name, email) values (p_user, p ->> 'name', p ->> 'email') on conflict (user_id) do nothing;
  if found then p_revision := 1; end if;
  select * into r from public.players where user_id = p_user for update;
  if r.revision <> p_revision then return to_jsonb(r); end if;
  update public.players set
    name = p ->> 'name', email = coalesce(p ->> 'email', email), cash = (p ->> 'cash')::bigint, level = (p ->> 'level')::integer, xp = (p ->> 'xp')::integer,
    missions = (p ->> 'missions')::integer, skin = (p ->> 'skin')::integer, skins = p -> 'skins', cars = p -> 'cars', homes = p -> 'homes',
    businesses = p -> 'businesses', weapons = p -> 'weapons', knockouts = (p ->> 'knockouts')::integer, faints = (p ->> 'faints')::integer,
    arrests = (p ->> 'arrests')::integer, jobs_done = (p ->> 'jobs_done')::integer, km = (p ->> 'km')::integer,
    gender = coalesce(p ->> 'gender', gender), org = coalesce(p ->> 'org', org), org_xp = coalesce((p ->> 'org_xp')::integer, org_xp), last_seen = now()
  where user_id = p_user;
  return null;
end $$;
revoke all on function public.save_player(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.save_player(uuid, integer, jsonb) to service_role;
notify pgrst, 'reload schema';
