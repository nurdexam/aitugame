-- Жизнь студента AITU: аккаунты, облачный прогресс и таблица лидеров.
-- Выполни целиком в Supabase: SQL Editor -> New query -> Run. Повторный запуск безопасен.
-- Другие таблицы проекта (например, profiles) не затрагиваются.

-- Деньги, машины, бизнес, опыт: читает владелец, пишет только игровой сервер.
create table if not exists public.player_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  schema_version smallint not null default 1,
  profile jsonb not null check (jsonb_typeof(profile) = 'object' and pg_column_size(profile) < 16384),
  kills integer not null default 0 check (kills >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.leaderboard (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  level smallint not null check (level between 1 and 100),
  kills integer not null check (kills >= 0),
  -- число бизнесов игрока
  rebirths integer not null check (rebirths >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists leaderboard_rank on public.leaderboard (level desc, kills desc, updated_at);

alter table public.player_progress enable row level security;
alter table public.leaderboard enable row level security;

-- Права выдаём явно: по умолчанию нельзя ничего.
revoke all on public.player_progress, public.leaderboard from anon, authenticated;
grant select on public.player_progress to authenticated;
grant select on public.leaderboard to anon, authenticated;
grant select, insert, update, delete on public.player_progress, public.leaderboard to service_role;

drop policy if exists "own progress read" on public.player_progress;
create policy "own progress read" on public.player_progress for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "leaderboard is public" on public.leaderboard;
create policy "leaderboard is public" on public.leaderboard for select to anon, authenticated using (true);

-- Прогресс и строка рейтинга меняются вместе, одной транзакцией.
create or replace function public.save_progress(
  p_user uuid, p_profile jsonb, p_name text, p_level integer, p_kills integer, p_deaths integer, p_rebirths integer
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.player_progress as t (user_id, profile, kills, deaths, updated_at)
  values (p_user, p_profile, p_kills, p_deaths, now())
  on conflict (user_id) do update set profile = excluded.profile, kills = greatest(t.kills, excluded.kills),
    deaths = greatest(t.deaths, excluded.deaths), updated_at = now();
  insert into public.leaderboard as l (user_id, display_name, level, kills, rebirths, updated_at)
  values (p_user, left(p_name, 16), p_level, p_kills, p_rebirths, now())
  on conflict (user_id) do update set display_name = excluded.display_name, level = greatest(l.level, excluded.level),
    kills = greatest(l.kills, excluded.kills), rebirths = greatest(l.rebirths, excluded.rebirths), updated_at = now();
end $$;
revoke all on function public.save_progress(uuid, jsonb, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.save_progress(uuid, jsonb, text, integer, integer, integer, integer) to service_role;

-- API Supabase сразу увидит новые таблицы.
notify pgrst, 'reload schema';
