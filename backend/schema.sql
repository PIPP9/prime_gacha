-- prime_gacha 계정 저장소. Supabase의 SQL Editor에 전부 붙여 넣고 Run을 한 번 누르면 됩니다.
-- 여러 번 실행해도 괜찮습니다.

-- 1. 프로필: Discord로 로그인하면 자동으로 만들어집니다. 나중에 봇이 discord_id로 사람을 찾습니다.
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  discord_id text unique,
  name       text not null default '',
  avatar_url text not null default '',
  created_at timestamptz not null default now()
);

-- 2. 저장 데이터: 한 사람에 한 줄. rev는 여러 기기가 서로 덮어쓰지 않게 하는 판 번호입니다.
create table if not exists public.saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  rev        bigint not null default 1,
  pulls      integer generated always as (case when jsonb_typeof(data -> 'pulls') = 'number' then floor((data ->> 'pulls')::numeric)::integer else 0 end) stored,
  updated_at timestamptz not null default now(),
  constraint saves_size check (pg_column_size(data) < 1000000)
);

-- 3. 잠금: 자기 줄만 읽고 쓸 수 있습니다.
alter table public.profiles enable row level security;
alter table public.saves enable row level security;

revoke all on public.profiles, public.saves from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.saves to authenticated;

drop policy if exists "자기 프로필 읽기" on public.profiles;
create policy "자기 프로필 읽기" on public.profiles for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "자기 저장 읽기" on public.saves;
create policy "자기 저장 읽기" on public.saves for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "자기 저장 만들기" on public.saves;
create policy "자기 저장 만들기" on public.saves for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "자기 저장 고치기" on public.saves;
create policy "자기 저장 고치기" on public.saves for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 4. 저장하기: 서버의 판 번호가 내가 알던 번호와 같을 때만 저장합니다.
create or replace function public.push_save(p_data jsonb, p_base bigint)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me  uuid := auth.uid();
  cur public.saves%rowtype;
begin
  if me is null then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  insert into public.saves (user_id, data, rev) values (me, p_data, 1) on conflict (user_id) do nothing;
  if found then return jsonb_build_object('ok', true, 'rev', 1); end if;
  update public.saves set data = p_data, rev = rev + 1, updated_at = now()
    where user_id = me and rev = p_base returning * into cur;
  if found then return jsonb_build_object('ok', true, 'rev', cur.rev); end if;
  select * into cur from public.saves where user_id = me;
  return jsonb_build_object('ok', false, 'rev', cur.rev, 'data', cur.data);
end;
$$;
revoke execute on function public.push_save(jsonb, bigint) from public, anon;
grant execute on function public.push_save(jsonb, bigint) to authenticated;

-- 5. Discord로 처음 로그인하면 프로필을 만들고, 이름이나 사진이 바뀌면 따라 바꿉니다.
create or replace function public.sync_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, discord_id, name, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data ->> 'provider_id',
    left(coalesce(new.raw_user_meta_data -> 'custom_claims' ->> 'global_name', new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 80),
    left(coalesce(new.raw_user_meta_data ->> 'avatar_url', ''), 300)
  )
  on conflict (user_id) do update set discord_id = excluded.discord_id, name = excluded.name, avatar_url = excluded.avatar_url;
  return new;
end;
$$;
revoke execute on function public.sync_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_changed on auth.users;
create trigger on_auth_user_changed after insert or update of raw_user_meta_data on auth.users
  for each row execute function public.sync_profile();
