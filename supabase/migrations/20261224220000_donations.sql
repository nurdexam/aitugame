-- Донат: заявки с чеками. Выполни целиком: SQL Editor -> New query -> Run. Повторный запуск безопасен.
create table if not exists public.donations (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null references public.players (user_id) on delete cascade,
  name text not null,
  email text,
  item text not null,
  price integer not null check (price > 0),
  payer text not null check (char_length(payer) between 2 and 60),
  receipt text check (char_length(receipt) <= 40),
  shot text check (char_length(shot) <= 600000),
  status text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);
comment on table public.donations is 'Заявки на донат. Одобряй в игре: телефон -> Донат. Правка status здесь покупку не выдаёт';
comment on column public.donations.shot is 'Скриншот чека. Удаляется сразу после решения';
create index if not exists donations_new on public.donations (created_at) where status = 'new';
create unique index if not exists donations_receipt on public.donations (receipt) where receipt is not null and status <> 'rejected';

-- Решение по заявке и выдача покупки одним действием: второй раз та же заявка ничего не выдаст.
create or replace function public.decide_donation(p_id bigint, p_admin uuid, p_ok boolean, p_cash bigint, p_vip boolean) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare u uuid;
begin
  update public.donations set status = case when p_ok then 'approved' else 'rejected' end, decided_at = now(), decided_by = p_admin, shot = null
  where id = p_id and status = 'new' returning user_id into u;
  if u is not null and p_ok then
    update public.players set cash = least(cash + greatest(p_cash, 0), 1000000000000), role = case when p_vip and role = 'player' then 'vip'::public.player_role else role end where user_id = u;
  end if;
  return u;
end $$;

-- Чеки видит только сервер игры и ты в панели Supabase.
alter table public.donations enable row level security;
revoke all on public.donations from anon, authenticated;
grant select, insert, update, delete on public.donations to service_role;
revoke all on function public.decide_donation(bigint, uuid, boolean, bigint, boolean) from public, anon, authenticated;
grant execute on function public.decide_donation(bigint, uuid, boolean, bigint, boolean) to service_role;
notify pgrst, 'reload schema';
