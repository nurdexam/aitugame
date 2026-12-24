-- Жизнь студента AITU: игроки, роли, настройки игры и журнал администраторов.
-- Выполни целиком: SQL Editor -> New query -> Run. Повторный запуск безопасен.
-- Чужие таблицы проекта и старая player_progress не изменяются, прогресс из неё копируется.

do $$ begin
  create type public.player_role as enum ('player', 'vip', 'moderator', 'admin');
exception when duplicate_object then null; end $$;

-- Уровень L начинается с такого опыта. Та же формула в game/city/profile.ts.
create or replace function public.xp_for_level(l integer) returns integer language sql immutable set search_path = '' as
$$ select 100 * (l - 1) + 30 * (l - 1) * (l - 2) $$;
create or replace function public.level_for_xp(x integer) returns integer language sql immutable set search_path = '' as
$$ select coalesce(max(l), 1) from generate_series(1, 50) as l where 100 * (l - 1) + 30 * (l - 1) * (l - 2) <= x $$;

create table if not exists public.players (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Студент' check (char_length(name) between 1 and 16),
  email text,
  role public.player_role not null default 'player',
  cash bigint not null default 50000 check (cash between 0 and 1000000000000),
  level integer not null default 1 check (level between 1 and 50),
  xp integer not null default 0 check (xp between 0 and 1000000),
  banned boolean not null default false,
  ban_reason text,
  missions integer not null default 0 check (missions >= 0),
  skin integer not null default 0,
  skins jsonb not null default '[0, 1, 2, 3]' check (jsonb_typeof(skins) = 'array'),
  cars jsonb not null default '[]' check (jsonb_typeof(cars) = 'array'),
  homes jsonb not null default '["home-dorm"]' check (jsonb_typeof(homes) = 'array'),
  businesses jsonb not null default '{}' check (jsonb_typeof(businesses) = 'object'),
  weapons jsonb not null default '{}' check (jsonb_typeof(weapons) = 'object'),
  knockouts integer not null default 0 check (knockouts >= 0),
  faints integer not null default 0 check (faints >= 0),
  arrests integer not null default 0 check (arrests >= 0),
  jobs_done integer not null default 0 check (jobs_done >= 0),
  km integer not null default 0 check (km >= 0),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  revision integer not null default 1
);
comment on column public.players.role is 'player, vip (+25% к зарплате), moderator, admin';
comment on column public.players.cash is 'Деньги. Можно менять: игра подхватит за несколько секунд';
comment on column public.players.level is 'Уровень 1-50. Меняешь уровень — опыт подстроится сам';
comment on column public.players.banned is 'true — игрока отключит, и он не сможет войти';
comment on column public.players.cars is 'Пример: [{"kind": "sport", "color": 3}]. Модели: classic, hatch, van, sedan, suv, sport';
comment on column public.players.businesses is 'Пример: {"biz-cafe": true}. Число — когда забрали кассу';
comment on column public.players.weapons is 'Пример: {"bat": 1, "pistol": 100, "smg": 200}, числа — патроны';
comment on column public.players.revision is 'Служебное: растёт при ручной правке, не трогай';

create table if not exists public.leaderboard (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  level smallint not null,
  kills integer not null default 0,
  rebirths integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.leaderboard add column if not exists cash bigint not null default 0;
create index if not exists leaderboard_rank2 on public.leaderboard (level desc, cash desc);

-- Настройки игры: одна строка, меняй прямо в Table Editor.
create table if not exists public.game_settings (
  id integer primary key default 1 check (id = 1),
  start_cash integer not null default 50000 check (start_cash between 0 and 100000000),
  salary_multiplier numeric(6, 2) not null default 1 check (salary_multiplier between 0 and 100),
  business_multiplier numeric(6, 2) not null default 1 check (business_multiplier between 0 and 100),
  xp_multiplier numeric(6, 2) not null default 1 check (xp_multiplier between 0 and 100),
  police_enabled boolean not null default true,
  guns_enabled boolean not null default true,
  pvp_enabled boolean not null default true,
  announcement text check (char_length(announcement) <= 200)
);
insert into public.game_settings (id) values (1) on conflict do nothing;
comment on column public.game_settings.guns_enabled is 'false — пистолет и автомат отключены';
comment on column public.game_settings.announcement is 'Объявление вверху экрана у всех. Пусто — нет объявления';

create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  admin_id uuid references auth.users (id) on delete set null,
  admin_name text not null,
  command text not null
);

-- Ручная правка: повышаем revision, чтобы игра заметила, и согласуем уровень с опытом.
create or replace function public.players_before() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.game_save', true), '') = '1' then return new; end if;
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    if new.level is distinct from old.level and new.xp is not distinct from old.xp then new.xp := public.xp_for_level(new.level);
    elsif new.xp is distinct from old.xp then new.level := public.level_for_xp(new.xp); end if;
  elsif new.level > 1 and new.xp = 0 then new.xp := public.xp_for_level(new.level);
  end if;
  return new;
end $$;
drop trigger if exists players_before on public.players;
create trigger players_before before insert or update on public.players for each row execute function public.players_before();

create or replace function public.players_after() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.banned then delete from public.leaderboard where user_id = new.user_id; return null; end if;
  insert into public.leaderboard as l (user_id, display_name, level, kills, rebirths, cash, updated_at)
  values (new.user_id, new.name, new.level, new.knockouts, (select count(*) from jsonb_object_keys(new.businesses)), new.cash, now())
  on conflict (user_id) do update set display_name = excluded.display_name, level = excluded.level, kills = excluded.kills,
    rebirths = excluded.rebirths, cash = excluded.cash, updated_at = now();
  return null;
end $$;
drop trigger if exists players_after on public.players;
create trigger players_after after insert or update on public.players for each row execute function public.players_after();

-- Сохранение из игры. Если строку успели поправить руками, ничего не пишет и возвращает её: игра применит правки и сохранит снова.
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
    arrests = (p ->> 'arrests')::integer, jobs_done = (p ->> 'jobs_done')::integer, km = (p ->> 'km')::integer, last_seen = now()
  where user_id = p_user;
  return null;
end $$;

alter table public.players enable row level security;
alter table public.leaderboard enable row level security;
alter table public.game_settings enable row level security;
alter table public.admin_log enable row level security;

-- Игрок видит только свою строку и ничего не может изменить. Пишет сервер игры и ты сам в панели Supabase.
revoke all on public.players, public.leaderboard, public.game_settings, public.admin_log from anon, authenticated;
grant select on public.players to authenticated;
grant select on public.leaderboard to anon, authenticated;
grant select, insert, update, delete on public.players, public.leaderboard, public.game_settings, public.admin_log to service_role;
drop policy if exists "own player read" on public.players;
create policy "own player read" on public.players for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "leaderboard is public" on public.leaderboard;
create policy "leaderboard is public" on public.leaderboard for select to anon, authenticated using (true);
revoke all on function public.save_player(uuid, integer, jsonb), public.players_before(), public.players_after() from public, anon, authenticated;
grant execute on function public.save_player(uuid, integer, jsonb) to service_role;
grant execute on function public.xp_for_level(integer), public.level_for_xp(integer) to service_role;

-- Перенос прогресса из прошлой версии.
do $$ begin
  if to_regclass('public.player_progress') is not null then
    insert into public.players (user_id, name, email, cash, xp, level, missions, skin, skins, cars, homes, businesses, weapons, knockouts, faints, arrests, jobs_done, km)
    select g.user_id, coalesce(nullif(left(l.display_name, 16), ''), 'Студент'), u.email, least(greatest((g.profile ->> 'cash')::numeric, 0), 1000000000000)::bigint, x.xp, public.level_for_xp(x.xp),
      coalesce((g.profile ->> 'missions')::integer, 0), coalesce((g.profile ->> 'skin')::integer, 0), coalesce(g.profile -> 'skins', '[0,1,2,3]'), coalesce(g.profile -> 'cars', '[]'),
      coalesce(g.profile -> 'homes', '["home-dorm"]'), coalesce(g.profile -> 'biz', '{}'), coalesce(g.profile -> 'guns', '{}'),
      coalesce((g.profile #>> '{stats,ko}')::integer, 0), coalesce((g.profile #>> '{stats,down}')::integer, 0), coalesce((g.profile #>> '{stats,jail}')::integer, 0),
      coalesce((g.profile #>> '{stats,jobs}')::integer, 0), coalesce((g.profile #>> '{stats,km}')::integer, 0)
    from public.player_progress g join auth.users u on u.id = g.user_id left join public.leaderboard l on l.user_id = g.user_id
    cross join lateral (select least(greatest(coalesce((g.profile ->> 'xp')::integer, 0), 0), 1000000) as xp) x
    where (g.profile ->> 'v') = '2'
    on conflict (user_id) do nothing;
  end if;
end $$;

notify pgrst, 'reload schema';
