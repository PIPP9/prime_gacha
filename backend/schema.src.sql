-- prime_gacha 서버. 보통은 짧은 backend/setup.sql이 이 파일을 받아 실행합니다. SQL Editor에 이 파일을 전부 붙여 넣고 Run을 눌러도 결과는 같습니다.
-- 여러 번 실행해도 괜찮고, 사람들의 기록은 지워지지 않습니다.
-- 이 파일은 backend/schema.src.sql과 게임 규칙으로 만들어집니다. 고칠 때는 node tools/build-backend.mjs를 쓰세요.
--
-- 로그인한 사람의 뽑기, 광자, 출석, 업적은 모두 여기에서 계산합니다. 브라우저는 결과를 받아 보여 주기만 하므로
-- 기록을 손으로 고칠 수 없고, 나중에 만들 디스코드 봇도 이 기록을 그대로 믿고 쓸 수 있습니다.

-- 아래의 begin과 맨 끝의 commit은 setup.sql이 실행할 곳을 찾는 표시이기도 하니 그대로 둡니다.
begin;

-- 예전 판에서 쓰던 것을 정리합니다. 비어 있지 않은 표는 지우지 않습니다.
-- auth.users의 트리거는 직접 지울 권한이 없을 수 있어, 그 트리거가 부르는 함수와 함께 지웁니다.
drop function if exists public.sync_profile() cascade;
drop function if exists public.push_save(jsonb, bigint);
do $$
declare n bigint;
begin
  if to_regclass('public.saves') is not null then
    execute 'revoke all on public.saves from anon, authenticated';
    execute 'select count(*) from public.saves' into n;
    if n = 0 then execute 'drop table public.saves'; end if;
  end if;
end $$;

-- ───────────── 1. 표 ─────────────

-- 프로필. discord_id는 Discord가 알려 준 값만 적으므로 남의 것을 흉내 낼 수 없습니다.
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  discord_id text unique,
  name       text not null default '',
  avatar_url text not null default '',
  created_at timestamptz not null default now()
);

-- 한 사람의 상태. photon은 at 시각의 광자이고, 그 뒤로 1초에 1씩 차오릅니다.
create table if not exists public.players (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  photon      bigint not null default 5000 check (photon >= 0),
  at          timestamptz not null default now(),
  pity4       integer not null default 0,
  pity5       integer not null default 0,
  pulls       integer not null default 0,
  tally       integer[] not null default '{0,0,0,0,0,0}',
  day         text not null default '',
  streak      integer not null default 0,
  days        integer not null default 0,
  face        text not null default '',
  done        jsonb not null default '{}',
  rev         bigint not null default 1,
  last_key    uuid,
  last_result jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 모은 소수. 소수는 번호가 아니라 수 자체로 적습니다.
create table if not exists public.collection (
  user_id  uuid not null references public.players (user_id) on delete cascade,
  n        text not null,
  copies   integer not null default 1,
  first_at timestamptz not null default now(),
  primary key (user_id, n)
);
create index if not exists collection_n on public.collection (n);

-- 최근 뽑기 기록. 한 사람에 300개까지 둡니다.
create table if not exists public.draws (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.players (user_id) on delete cascade,
  n       text not null,
  is_new  boolean not null,
  at      timestamptz not null default now()
);
create index if not exists draws_user on public.draws (user_id, id);

-- 브라우저는 표를 직접 읽거나 쓰지 못합니다. 아래의 함수만 부를 수 있습니다.
alter table public.profiles enable row level security;
alter table public.players enable row level security;
alter table public.collection enable row level security;
alter table public.draws enable row level security;
revoke all on public.profiles, public.players, public.collection, public.draws from anon, authenticated;
drop policy if exists "자기 프로필 읽기" on public.profiles;

-- ───────────── 2. 게임 규칙과 소수 목록 ─────────────

-- game은 API로 열리지 않는 안쪽 공간입니다.
create schema if not exists game;
revoke all on schema game from public;
create table if not exists game.grades (g smallint primary key, min_score integer not null, rate numeric not null, refund integer not null);
create table if not exists game.features (k smallint primary key, id text not null unique, w integer not null);
create table if not exists game.primes (n text primary key, ord integer not null unique, score integer not null, grade smallint not null, spot integer not null, tags smallint[] not null, unique (grade, spot));
create table if not exists game.achievements (id text primary key, goal integer not null, reward integer not null);

create or replace function game.load(p_limit integer, p_big text, p_features text, p_grades text, p_achievements text)
returns integer language plpgsql set search_path = '' as $$
declare
  total integer;
begin
  lock table game.primes in access exclusive mode;
  delete from game.grades; delete from game.features; delete from game.primes; delete from game.achievements;
  insert into game.grades
    select split_part(x, ' ', 1)::smallint, split_part(x, ' ', 2)::integer, split_part(x, ' ', 3)::numeric, split_part(x, ' ', 4)::integer from regexp_split_to_table(p_grades, '\|') x;
  insert into game.achievements
    select split_part(x, ' ', 1), split_part(x, ' ', 2)::integer, split_part(x, ' ', 3)::integer from regexp_split_to_table(p_achievements, '\|') x;

  -- 에라토스테네스의 체로 작은 소수를 만들고, 큰 소수를 뒤에 붙입니다.
  create temp table tmp_n (ord integer primary key, n text not null) on commit drop;
  with recursive base as (
    select i from generate_series(2, floor(sqrt(p_limit))::integer) i where not exists (select 1 from generate_series(2, floor(sqrt(i))::integer) d where i % d = 0)
  ), dead as (select distinct m from base, generate_series(i * i, p_limit - 1, i) m)
  insert into tmp_n select (row_number() over (order by i))::integer - 1, i::text from generate_series(2, p_limit - 1) i where not exists (select 1 from dead where m = i);
  select count(*) into total from tmp_n;
  insert into tmp_n select total + o::integer - 1, x from regexp_split_to_table(p_big, ' ') with ordinality t (x, o);
  select count(*) into total from tmp_n;

  -- 특징마다 "이름 가중치 방식 목록": d는 번호 사이의 간격, b는 한 소수에 1비트인 지도입니다.
  create temp table tmp_f (k smallint, id text, w integer, kind text, body text) on commit drop;
  insert into tmp_f select o::smallint - 1, split_part(x, ' ', 1), split_part(x, ' ', 2)::integer, split_part(x, ' ', 3), split_part(x, ' ', 4) from regexp_split_to_table(p_features, '\|') with ordinality t (x, o);
  insert into game.features select k, id, w from tmp_f;
  create temp table tmp_m (ord integer, k smallint) on commit drop;
  insert into tmp_m
    select sum(d::integer) over (partition by k order by o)::integer, k from tmp_f, regexp_split_to_table(body, ',') with ordinality t (d, o) where kind = 'd';
  insert into tmp_m
    select i, k from (select k, decode(body, 'base64') as bits from tmp_f where kind = 'b') f, generate_series(0, total - 1) i where i / 8 < length(bits) and get_bit(bits, i) = 1;

  insert into game.primes
    select n, ord, score, grade, (row_number() over (partition by grade order by ord))::integer - 1, tags
    from (select m.ord, sum(f.w)::integer as score, array_agg(k order by k) as tags from tmp_m m join game.features f using (k) group by m.ord) x
      join tmp_n using (ord) cross join lateral (select max(g) as grade from game.grades where min_score <= score) y;
  if (select count(*) from game.primes) <> total then raise exception '소수 목록이 맞지 않아요.'; end if;
  drop table tmp_n, tmp_f, tmp_m;
  return total;
end $$;

/*@CATALOG@*/

-- ───────────── 3. 계산 ─────────────

-- 0 이상 1 미만의 난수. 예측할 수 없는 uuid의 48비트를 씁니다.
create or replace function game.rnd() returns double precision language sql volatile set search_path = '' as $$
  select ('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48)::bigint / 281474976710656.0::double precision
$$;

create or replace function game.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $$ select floor(extract(epoch from t) * 1000)::bigint $$;

-- 지난 시간만큼 차오른 광자. 한도를 넘게 가지고 있으면 그대로 두고 더 차지 않습니다.
create or replace function game.settle(p public.players) returns public.players language plpgsql volatile set search_path = '' as $$
declare
  t      timestamptz := clock_timestamp();
  gained bigint := greatest(0, floor(extract(epoch from t - p.at) * @PER_SECOND@))::bigint;
begin
  if p.photon >= @CAP@ then p.at := t;
  elsif p.photon + gained >= @CAP@ then p.photon := @CAP@; p.at := t;
  else p.photon := p.photon + gained; p.at := p.at + gained * interval '1 second' / @PER_SECOND@;
  end if;
  return p;
end $$;

-- 누구인지 확인하고 그 사람의 줄을 잠급니다. 같은 사람의 요청은 한 번에 하나씩 처리됩니다.
create or replace function game.lock_player(p_user uuid) returns public.players language plpgsql volatile set search_path = '' as $$
declare
  p public.players;
begin
  if p_user is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  select * into p from public.players where user_id = p_user for update;
  if not found then raise exception '아직 시작하지 않은 계정이에요.' using errcode = 'P0002'; end if;
  return game.settle(p);
end $$;

create or replace function game.head(p public.players) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('rev', p.rev, 'now', game.ms(clock_timestamp()), 'photon', p.photon, 'at', game.ms(p.at))
$$;

-- p_floor 등급 이상에서 하나를 고릅니다.
create or replace function game.roll(p_floor integer) returns smallint language plpgsql volatile set search_path = '' as $$
declare
  r double precision := game.rnd() * (select sum(rate) from game.grades where g >= p_floor)::double precision;
  x record;
begin
  for x in select g, rate from game.grades where g >= p_floor order by g loop
    r := r - x.rate::double precision;
    if r < 0 then return x.g; end if;
  end loop;
  return p_floor;
end $$;

create or replace function game.draw(p_user uuid, p_count integer, p_key uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p      public.players;
  cost   integer := case p_count when 1 then @COST@ when @MULTI@ then @MULTI_COST@ end;
  lo     integer;
  hit    boolean := false;
  lv     smallint;
  grades smallint[] := '{}';
  nums   text[] := '{}';
  items  jsonb := '[]';
  back   integer := 0;
  c      integer;
  f      integer;
  pick   text;
  i      integer;
  t      timestamptz;
begin
  if cost is null then raise exception '1회나 @MULTI@연만 뽑을 수 있어요.' using errcode = '22023'; end if;
  p := game.lock_player(p_user);
  -- 연결이 끊겨 같은 요청이 다시 오면, 또 뽑지 않고 처음 결과를 돌려줍니다.
  if p.last_key is not null and p.last_key = p_key then return p.last_result; end if;
  if p.photon < cost then raise exception '광자가 모자라요.' using errcode = 'P0001', detail = 'photon'; end if;
  p.photon := p.photon - cost;
  t := clock_timestamp();

  for i in 1..p_count loop
    lo := case when p.pity5 + 1 >= @PITY5@ then 5 when p.pity4 + 1 >= @PITY4@ then 4 when p_count = @MULTI@ and i = p_count and not hit then @MULTI_FLOOR@ else 0 end;
    lv := game.roll(lo);
    hit := hit or lv >= @MULTI_FLOOR@;
    p.pity4 := case when lv >= 4 then 0 else p.pity4 + 1 end;
    p.pity5 := case when lv >= 5 then 0 else p.pity5 + 1 end;
    f := floor(game.rnd() * (select count(*) from game.primes x where x.grade = lv))::integer;
    select x.n into strict pick from game.primes x where x.grade = lv and x.spot = f;
    grades := grades || lv; nums := nums || pick;
  end loop;

  -- 보장 칸이 늘 마지막에 오지 않도록 섞어서 내보냅니다.
  for pick, lv in select x.n, x.g from unnest(nums, grades) as x (n, g) order by game.rnd() loop
    insert into public.collection as k (user_id, n, first_at) values (p_user, pick, t)
      on conflict (user_id, n) do update set copies = k.copies + 1 returning k.copies into c;
    f := case when c > 1 then (select refund from game.grades x where x.g = lv) else 0 end;
    back := back + f;
    p.tally[lv + 1] := p.tally[lv + 1] + 1;
    insert into public.draws (user_id, n, is_new, at) values (p_user, pick, c = 1, t);
    items := items || jsonb_build_object('n', pick, 'g', lv, 'isNew', c = 1, 'copies', c, 'refund', f);
  end loop;
  delete from public.draws d where d.user_id = p_user and d.id <= (select e.id from public.draws e where e.user_id = p_user order by e.id desc offset @LOG_MAX@ limit 1);

  p.photon := p.photon + back; p.pulls := p.pulls + p_count; p.rev := p.rev + 1;
  p.last_key := p_key;
  p.last_result := game.head(p) || jsonb_build_object('pity', jsonb_build_object('4', p.pity4, '5', p.pity5), 'pulls', p.pulls, 'refund', back, 'items', items, 'time', game.ms(t));
  update public.players set photon = p.photon, at = p.at, pity4 = p.pity4, pity5 = p.pity5, pulls = p.pulls, tally = p.tally, rev = p.rev, last_key = p.last_key, last_result = p.last_result, updated_at = t where user_id = p_user;
  return p.last_result;
end $$;

-- 여덟 자리 날짜가 소수인지
create or replace function game.is_prime(x integer) returns boolean language sql immutable set search_path = '' as $$
  select x > 1 and not exists (select 1 from generate_series(2, floor(sqrt(x))::integer) d where x % d = 0)
$$;

-- 출석. 하루는 한국 시각으로 바뀝니다.
create or replace function game.daily(p_user uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p     public.players := game.lock_player(p_user);
  t     timestamp := clock_timestamp() at time zone 'Asia/Seoul';
  today text := to_char(t, 'YYYYMMDD');
  n     integer := 0;
begin
  if p.day <> today then
    n := @DAILY@ * case when game.is_prime(today::integer) then 2 else 1 end;
    p.streak := case when p.day = to_char(t - interval '1 day', 'YYYYMMDD') then p.streak + 1 else 1 end;
    p.day := today; p.days := p.days + 1; p.photon := p.photon + n; p.rev := p.rev + 1;
    update public.players set photon = p.photon, at = p.at, day = p.day, streak = p.streak, days = p.days, rev = p.rev, updated_at = now() where user_id = p_user;
  end if;
  return game.head(p) || jsonb_build_object('amount', n, 'daily', jsonb_build_object('day', p.day, 'streak', p.streak, 'total', p.days));
end $$;

-- 업적의 지금 값. js/core/achievements.js와 같은 규칙이고, tests/backend.test.mjs가 둘을 견줍니다.
create or replace function game.progress(p_user uuid, p_id text) returns bigint language sql stable set search_path = '' as $$
  select case
    when p_id in ('first', 'pull101', 'pull1009') then (select pulls from public.players where user_id = p_user)
    when p_id in ('day7', 'day31') then (select days from public.players where user_id = p_user)
    when p_id = 'copy5' then (select coalesce(max(copies), 0) from public.collection where user_id = p_user)
    when p_id = 'tiny' then (select count(*) from public.collection where user_id = p_user and n in ('2', '3', '5', '7'))
    when p_id ~ '^own\d+$' then (select count(*) from public.collection c join game.primes x using (n) where c.user_id = p_user)
    when p_id in ('g3', 'g4', 'g5', 'g5x7') then (select count(*) from public.collection c join game.primes x using (n) where c.user_id = p_user and x.grade = substr(p_id, 2, 1)::integer)
    when p_id in ('twin', 'palin', 'emirp', 'date') then (select count(*) from public.collection c join game.primes x using (n) where c.user_id = p_user and (select k from game.features where id = p_id) = any (x.tags))
    when p_id in ('story7', 'story31', 'seen53', 'seen101') then (
      select count(distinct f.k) from public.collection c join game.primes x using (n) cross join lateral unnest(x.tags) u (k) join game.features f on f.k = u.k
      where c.user_id = p_user and (p_id like 'seen%' or f.id like 's:%'))
  end
$$;

create or replace function game.claim(p_user uuid, p_id text) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p public.players := game.lock_player(p_user);
  a game.achievements;
  n integer := 0;
begin
  select * into a from game.achievements where id = p_id;
  if found and not p.done ? p_id and coalesce(game.progress(p_user, p_id), 0) >= a.goal then
    n := a.reward;
    p.done := p.done || jsonb_build_object(p_id, game.ms(clock_timestamp())); p.photon := p.photon + n; p.rev := p.rev + 1;
    update public.players set photon = p.photon, at = p.at, done = p.done, rev = p.rev, updated_at = now() where user_id = p_user;
  end if;
  return game.head(p) || jsonb_build_object('amount', n, 'done', p.done);
end $$;

-- 대표 소수. 만난 소수만 세울 수 있고, 빈 글자를 주면 내립니다.
create or replace function game.set_face(p_user uuid, p_n text) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p public.players := game.lock_player(p_user);
begin
  if p_n = '' or exists (select 1 from public.collection where user_id = p_user and n = p_n) then
    p.face := p_n; p.rev := p.rev + 1;
    update public.players set photon = p.photon, at = p.at, face = p.face, rev = p.rev, updated_at = now() where user_id = p_user;
  end if;
  return game.head(p) || jsonb_build_object('face', p.face);
end $$;

-- 처음이면 계정을 만들고, 지금까지의 기록을 모두 돌려줍니다. 모양은 js/core/store.js의 저장 데이터와 같습니다.
create or replace function game.state(p_user uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p public.players;
  d record;
begin
  if p_user is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  -- Discord가 확인해 준 신원만 받습니다. 사람이 스스로 고칠 수 있는 raw_user_meta_data는 쓰지 않습니다.
  select provider_id as id, coalesce(identity_data -> 'custom_claims' ->> 'global_name', identity_data ->> 'full_name', identity_data ->> 'name', '') as name, coalesce(identity_data ->> 'avatar_url', '') as avatar
    into d from auth.identities where user_id = p_user and provider = 'discord' limit 1;
  if not found then raise exception 'Discord로 로그인해 주세요.' using errcode = '42501'; end if;
  insert into public.profiles as x (user_id, discord_id, name, avatar_url) values (p_user, d.id, left(d.name, 80), left(d.avatar, 300))
    on conflict (user_id) do update set discord_id = excluded.discord_id, name = excluded.name, avatar_url = excluded.avatar_url
    where (x.discord_id, x.name, x.avatar_url) is distinct from (excluded.discord_id, excluded.name, excluded.avatar_url);
  insert into public.players (user_id, photon) values (p_user, @START@) on conflict (user_id) do nothing;
  p := game.lock_player(p_user);
  return game.head(p) || jsonb_build_object(
    'v', 1, 'created', game.ms(p.created_at), 'updated', game.ms(p.updated_at), 'pity', jsonb_build_object('4', p.pity4, '5', p.pity5), 'pulls', p.pulls, 'tally', to_jsonb(p.tally),
    'daily', jsonb_build_object('day', p.day, 'streak', p.streak, 'total', p.days), 'done', p.done, 'face', p.face,
    'own', (select coalesce(jsonb_object_agg(n, jsonb_build_array(copies, game.ms(first_at))), '{}') from public.collection where user_id = p_user),
    'log', (select coalesce(jsonb_agg(jsonb_build_array(n, game.ms(at), is_new::integer) order by id), '[]') from public.draws where user_id = p_user));
end $$;

-- ───────────── 4. 브라우저가 부르는 함수 ─────────────

-- 로그인한 본인의 것만 다룹니다. 봇은 나중에 game 안의 함수를 사람을 지정해 부르면 됩니다.
create or replace function public.game_state() returns jsonb language sql volatile security definer set search_path = '' as $$ select game.state((select auth.uid())) $$;
create or replace function public.game_draw(p_count integer, p_key uuid) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.draw((select auth.uid()), p_count, p_key) $$;
create or replace function public.game_daily() returns jsonb language sql volatile security definer set search_path = '' as $$ select game.daily((select auth.uid())) $$;
create or replace function public.game_claim(p_id text) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.claim((select auth.uid()), p_id) $$;
create or replace function public.game_face(p_n text) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.set_face((select auth.uid()), p_n) $$;

revoke execute on all functions in schema game from public, anon, authenticated;
revoke execute on function public.game_state(), public.game_draw(integer, uuid), public.game_daily(), public.game_claim(text), public.game_face(text) from public, anon;
grant execute on function public.game_state(), public.game_draw(integer, uuid), public.game_daily(), public.game_claim(text), public.game_face(text) to authenticated;

commit;

-- 아래 한 줄이 나오면 다 된 것입니다.
select '준비가 끝났어요' as "결과", (select count(*) from game.primes) as "소수", (select count(*) from game.features) as "특징";
