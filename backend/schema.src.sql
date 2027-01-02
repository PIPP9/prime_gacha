-- prime_gacha 서버. 보통은 짧은 backend/setup.sql이 이 파일을 받아 실행합니다. SQL Editor에 이 파일을 전부 붙여 넣고 Run을 눌러도 결과는 같습니다.
-- 여러 번 실행해도 괜찮고, 사람들의 기록은 지워지지 않습니다.
-- 이 파일은 backend/schema.src.sql과 게임 규칙으로 만들어집니다. 고칠 때는 node tools/build-backend.mjs를 쓰세요.
--
-- 로그인한 사람의 뽑기, 광자, 출석, 업적은 모두 여기에서 계산합니다. 브라우저는 결과를 받아 보여 주기만 하므로
-- 기록을 손으로 고칠 수 없고, 디스코드 봇(bot/)도 같은 함수를 불러 같은 기록을 씁니다.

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

-- 프로필. discord_id는 Discord가 알려 준 값만 적으므로 남의 것을 흉내 낼 수 없습니다. 비어 있으면 게스트입니다.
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
  tally       integer[] not null default '{0,0,0,0,0,0,0}',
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

-- quiet: 디스코드 서버에 내 소식과 기록을 보이지 않기. blocked: 운영자가 이용을 제한한 까닭(비어 있으면 제한 없음).
alter table public.players add column if not exists quiet boolean not null default false;
alter table public.players add column if not exists blocked text not null default '';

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

-- 최근 뽑기의 열쇠와 결과. 사이트와 디스코드에서 번갈아 뽑아도, 끊겼던 요청이 다시 오면 처음 결과를 돌려줍니다.
create table if not exists game.draw_keys (user_id uuid not null references public.players (user_id) on delete cascade, key uuid not null, result jsonb not null, at timestamptz not null, primary key (user_id, key));

-- 디스코드 봇의 상태. 줄은 하나뿐이고, 봇 토큰 같은 비밀 값은 적지 않습니다. key는 예약 작업이 봇을 부를 때 쓰는 암호입니다.
create table if not exists game.bot (id boolean primary key default true check (id), key uuid not null default gen_random_uuid(), data jsonb not null default '{}');
insert into game.bot default values on conflict (id) do nothing;
-- 봇이 디스코드에 전할 일. 전하고 나면 지웁니다.
create table if not exists game.outbox (id bigint generated always as identity primary key, kind text not null, user_id uuid references public.players (user_id) on delete cascade, data jsonb not null default '{}', at timestamptz not null default now(), taken timestamptz, tries integer not null default 0, error text not null default '');
-- 운영자가 한 일. 지우거나 고치는 함수는 없습니다.
create table if not exists game.audit (id bigint generated always as identity primary key, at timestamptz not null default now(), actor text not null, actor_name text not null, op text not null, target uuid references public.players (user_id) on delete set null, target_name text not null default '', amount bigint not null default 0, reason text not null default '', key text not null unique, result jsonb not null);
create index if not exists audit_target on game.audit (target, id);
-- 공지. site가 켜진 것은 until까지 사이트에도 보입니다.
create table if not exists game.notices (id bigint generated always as identity primary key, title text not null, body text not null, site boolean not null, at timestamptz not null default now(), until timestamptz not null);

-- 광자 장부. 광자가 바뀔 때마다 까닭과 앞뒤 값이 저절로 적히고(아래의 game.watch), 한 사람에 @LEDGER_MAX@줄까지 둡니다.
-- at은 그 광자를 잰 시각입니다. 앞줄의 after에 지난 시간만큼 차오른 것이 다음 줄의 before라서, 누가 몰래 고치면 어긋납니다.
create table if not exists game.ledger (id bigint generated always as identity primary key, user_id uuid not null references public.players (user_id) on delete cascade, at timestamptz not null, why text not null, amount bigint not null, before bigint not null, after bigint not null, pulls integer not null);
create index if not exists ledger_user on game.ledger (user_id, id);
-- 브라우저에서 온 요청의 빠르기. level은 지금 쓸 수 있는 만큼이고, used는 오늘 쓴 만큼입니다.
create table if not exists game.pace (user_id uuid primary key references auth.users (id) on delete cascade, level real not null, at timestamptz not null, day date not null, used integer not null);

-- 하루에 새로 생긴 게스트의 수. who는 'all'이거나, 접속한 주소를 비밀 값과 섞어 알아볼 수 없게 만든 것입니다. 날이 바뀌면 지웁니다.
create table if not exists game.doors (day date not null, who text not null, n integer not null, primary key (day, who));

create or replace function game.load(p_limit integer, p_big text, p_features text, p_grades text, p_achievements text)
returns integer language plpgsql set search_path = '' as $$
declare
  total integer;
begin
  lock table game.primes in access exclusive mode;
  delete from game.grades where true; delete from game.features where true; delete from game.primes where true; delete from game.achievements where true;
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

-- 무한 등급이 생기면서 바뀐 것을 한 번만 옮깁니다. pity6 칸이 있으면 이미 옮긴 것입니다.
--  천장: 특이점은 남은 횟수가 그대로이도록 옮기고, 무한은 남아 있는 뽑기 기록에서 마지막 무한 뒤의 횟수를 셉니다.
--  등급별 횟수: 특이점으로 셌던 것 가운데 지금 무한인 소수의 몫을 옮기고, 디스코드 역할도 새로 맞춥니다.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'players' and column_name = 'pity6') then return; end if;
  alter table public.players add column pity6 integer not null default 0;
  alter table public.players alter column tally set default '{0,0,0,0,0,0,0}';
  update public.players p set
    pity6 = least(@PITY6@ - 1, greatest(p.pity5, (select count(*) from public.draws d where d.user_id = p.user_id and d.id > coalesce((select max(e.id) from public.draws e join game.primes x using (n) where e.user_id = p.user_id and x.grade = 6), 0)))),
    pity5 = p.pity5 + @PITY_MOVED@,
    tally = p.tally[1:5] || array[p.tally[6] - m.c, m.c]
  from (select q.user_id, least(q.tally[6], coalesce((select sum(k.copies) from public.collection k join game.primes x using (n) where k.user_id = q.user_id and x.grade = 6), 0))::integer as c from public.players q) m
  where m.user_id = p.user_id;
  insert into game.outbox (kind, user_id)
    select 'role', p.user_id from public.players p join public.profiles f using (user_id) where p.tally[7] > 0 and f.discord_id is not null and exists (select 1 from game.bot where data ? 'guild_id');
end $$;

/*@BATTLE_TABLES@*/

-- ───────────── 3. 계산 ─────────────

-- 0 이상 1 미만의 난수. 예측할 수 없는 uuid의 48비트를 씁니다.
create or replace function game.rnd() returns double precision language sql volatile set search_path = '' as $$
  select ('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48)::bigint / 281474976710656.0::double precision
$$;

create or replace function game.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $$ select floor(extract(epoch from t) * 1000)::bigint $$;

-- 지난 시간만큼 차오른 광자. 한도를 넘게 가지고 있으면 그대로 두고 더 차지 않습니다.
create or replace function game.settle_at(p public.players, t timestamptz) returns public.players language plpgsql immutable set search_path = '' as $$
declare
  gained bigint := greatest(0, floor(extract(epoch from t - p.at) * @PER_SECOND@))::bigint;
begin
  if p.photon >= @CAP@ then p.at := t;
  elsif p.photon + gained >= @CAP@ then p.photon := @CAP@; p.at := t;
  else p.photon := p.photon + gained; p.at := p.at + gained * interval '1 second' / @PER_SECOND@;
  end if;
  return p;
end $$;
create or replace function game.settle(p public.players) returns public.players language sql volatile set search_path = '' as $$ select game.settle_at(p, clock_timestamp()) $$;

-- 광자가 바뀌면 어떤 함수가 바꿨든 장부에 적습니다. 까닭은 바꾸는 쪽이 game.why로 알려 주고, 알려 주지 않았으면 '?'로 남아 눈에 띕니다.
create or replace function game.why(p_why text) returns void language sql volatile set search_path = '' as $$ select set_config('game.why', p_why, true) $$;
create or replace function game.watch() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  reason text := coalesce(nullif(current_setting('game.why', true), ''), '?');
  had    bigint := 0;
begin
  if tg_op = 'INSERT' then reason := 'start';
  else
    had := (game.settle_at(old, new.at)).photon;
    if new.photon = had and new.pulls = old.pulls then return null; end if;   -- 시간이 지나 차오른 것뿐이면 적지 않습니다.
  end if;
  insert into game.ledger (user_id, at, why, amount, before, after, pulls) values (new.user_id, new.at, left(reason, 80), new.photon - had, had, new.photon, new.pulls);
  delete from game.ledger l where l.user_id = new.user_id and l.id <= (select e.id from game.ledger e where e.user_id = new.user_id order by e.id desc offset @LEDGER_MAX@ limit 1);
  return null;
end $$;
create or replace trigger players_watch after insert or update on public.players for each row execute function game.watch();
-- 장부가 생기기 전부터 있던 사람은 지금의 광자에서 시작합니다.
insert into game.ledger (user_id, at, why, amount, before, after, pulls) select user_id, at, 'open', 0, photon, photon, pulls from public.players p where not exists (select 1 from game.ledger l where l.user_id = p.user_id);

-- 한 사람이 너무 자주 부르지 못하게 합니다. 한꺼번에 40, 그 뒤로 1초에 2, 하루에 3000까지. 기록 전체를 받는 일은 4로 칩니다.
-- 거절된 요청은 아무것도 바꾸지 않습니다. PT429는 API에서 429(요청이 너무 많음)로 나갑니다.
create or replace function game.knock(p_user uuid, p_cost integer) returns void language plpgsql volatile set search_path = '' as $$
declare
  t     timestamptz := clock_timestamp();
  today date := (t at time zone 'Asia/Seoul')::date;
  x     game.pace;
begin
  if p_user is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  insert into game.pace as o values (p_user, 40 - p_cost, t, today, p_cost)
    on conflict (user_id) do update set level = least(40, o.level + greatest(0, extract(epoch from t - o.at)) * 2) - p_cost, at = t, day = today, used = case when o.day = today then o.used else 0 end + p_cost
    returning * into x;
  if x.level < 0 then raise exception '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.' using errcode = 'PT429'; end if;
  if x.used > 3000 then raise exception '오늘 할 수 있는 요청을 모두 사용했어요. 내일 다시 시도해 주세요.' using errcode = 'PT429'; end if;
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

-- 운영자가 이용을 제한한 사람은 기록을 볼 수만 있습니다.
create or replace function game.allow(p public.players) returns void language plpgsql stable set search_path = '' as $$
begin
  if p.blocked <> '' then raise exception '이용이 제한된 계정이에요. (%)', p.blocked using errcode = '42501', detail = 'blocked'; end if;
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

-- 디스코드 서버에 전할 사람인지: 서버가 이어져 있고, 게스트가 아닐 때
create or replace function game.heard(p_user uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from game.bot where data ? 'guild_id') and exists (select 1 from public.profiles where user_id = p_user and discord_id is not null)
$$;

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
  best   integer;
  had    integer;
  got    integer;
begin
  if cost is null then raise exception '1회 뽑기와 @MULTI@연 뽑기만 할 수 있어요.' using errcode = '22023'; end if;
  if p_key is null then raise exception '올바르지 않은 요청이에요. 새로고침한 뒤 다시 시도해 주세요.' using errcode = '22023'; end if;
  p := game.lock_player(p_user);
  -- 연결이 끊겨 같은 요청이 다시 오면, 또 뽑지 않고 처음 결과를 돌려줍니다.
  if p.last_key is not null and p.last_key = p_key then return p.last_result; end if;
  select k.result into items from game.draw_keys k where k.user_id = p_user and k.key = p_key;
  if found then return items; end if;
  items := '[]';
  perform game.allow(p);
  if p.photon < cost then raise exception '광자가 부족해요.' using errcode = 'P0001', detail = 'photon'; end if;
  p.photon := p.photon - cost;
  t := clock_timestamp();
  select coalesce(max(o), 0) into best from unnest(p.tally) with ordinality x (v, o) where v > 0;

  for i in 1..p_count loop
    lo := case when p.pity6 + 1 >= @PITY6@ then 6 when p.pity5 + 1 >= @PITY5@ then 5 when p.pity4 + 1 >= @PITY4@ then 4 when p_count = @MULTI@ and i = p_count and not hit then @MULTI_FLOOR@ else 0 end;
    lv := game.roll(lo);
    hit := hit or lv >= @MULTI_FLOOR@;
    p.pity4 := case when lv >= 4 then 0 else p.pity4 + 1 end;
    p.pity5 := case when lv >= 5 then 0 else p.pity5 + 1 end;
    p.pity6 := case when lv >= 6 then 0 else p.pity6 + 1 end;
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
  p.last_result := game.head(p) || jsonb_build_object('pity', jsonb_build_object('4', p.pity4, '5', p.pity5, '6', p.pity6), 'pulls', p.pulls, 'refund', back, 'items', items, 'time', game.ms(t));
  perform game.why('draw:' || p_count || ':' || back);   -- 뽑은 수와 돌려받은 광자
  update public.players set photon = p.photon, at = p.at, pity4 = p.pity4, pity5 = p.pity5, pity6 = p.pity6, pulls = p.pulls, tally = p.tally, rev = p.rev, last_key = p.last_key, last_result = p.last_result, updated_at = t where user_id = p_user;
  insert into game.draw_keys values (p_user, p_key, p.last_result, t);
  delete from game.draw_keys k where k.user_id = p_user and k.key not in (select e.key from game.draw_keys e where e.user_id = p_user order by e.at desc limit 5);

  -- 디스코드 서버가 이어져 있으면 소개할 결과와 바뀐 역할을 전할 일로 적어 둡니다.
  if game.heard(p_user) then
    insert into game.outbox (kind, user_id, data) select 'rare', p_user, jsonb_build_object('n', x -> 'n', 'g', x -> 'g', 'new', x -> 'isNew') from jsonb_array_elements(items) x where (x ->> 'g')::integer >= @RARE@ and not p.quiet;
    select count(*) into got from public.collection where user_id = p_user;
    had := got - (select count(*) from jsonb_array_elements(items) x where (x ->> 'isNew')::boolean);
    if (select max(o) from unnest(p.tally) with ordinality x (v, o) where v > 0) > best or exists (select 1 from unnest(array[@COLLECT@]) x (v) where had < v and got >= v) then
      insert into game.outbox (kind, user_id) values ('role', p_user);
    end if;
  end if;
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
    perform game.allow(p);
    n := @DAILY@ * case when game.is_prime(today::integer) then 2 else 1 end;
    p.streak := case when p.day = to_char(t - interval '1 day', 'YYYYMMDD') then p.streak + 1 else 1 end;
    p.day := today; p.days := p.days + 1; p.photon := p.photon + n; p.rev := p.rev + 1;
    perform game.why('daily:' || today);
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
    when p_id in ('g3', 'g4', 'g5', 'g5x7', 'g6') then (select count(*) from public.collection c join game.primes x using (n) where c.user_id = p_user and x.grade >= substr(p_id, 2, 1)::integer)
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
    perform game.allow(p);
    n := a.reward;
    p.done := p.done || jsonb_build_object(p_id, game.ms(clock_timestamp())); p.photon := p.photon + n; p.rev := p.rev + 1;
    perform game.why('claim:' || p_id);
    update public.players set photon = p.photon, at = p.at, done = p.done, rev = p.rev, updated_at = now() where user_id = p_user;
  end if;
  return game.head(p) || jsonb_build_object('amount', n, 'done', p.done);
end $$;

-- 대표 소수. 획득한 소수만 설정할 수 있고, 빈 글자를 주면 해제합니다.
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

-- 새 게스트가 마구 생기지 않게 합니다. 한 주소에서 하루 10명, 모두 합쳐 하루 1000명까지.
create or replace function game.door() returns void language plpgsql volatile set search_path = '' as $$
declare
  today date := (clock_timestamp() at time zone 'Asia/Seoul')::date;
  h     jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  ip    text := trim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), ''));
  c     integer;
begin
  delete from game.doors where day < today;
  insert into game.doors as d values (today, 'all', 1) on conflict (day, who) do update set n = d.n + 1 returning n into c;
  if c <= 1000 and ip <> '' then
    begin ip := host(network(set_masklen(ip::inet, case family(ip::inet) when 6 then 64 else 32 end))); exception when others then null; end;   -- IPv6는 한 집이 주소를 아주 많이 쓰므로 앞부분만 봅니다.
    insert into game.doors as d values (today, md5((select key::text from game.bot) || today || ip), 1) on conflict (day, who) do update set n = d.n + 1 returning n into c;
    if c <= 10 then return; end if;
  elsif c <= 1000 then return;
  end if;
  raise exception '오늘은 게스트를 더 만들 수 없어요. Discord로 로그인하면 바로 시작할 수 있어요.' using errcode = 'PT429', detail = 'guest';
end $$;

-- Discord로 로그인한 사람만 할 수 있는 일(온라인 대전)의 문
create or replace function game.member(p_user uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where user_id = p_user and discord_id is not null) then raise exception '온라인 대전을 하려면 Discord로 로그인해 주세요.' using errcode = '42501', detail = 'discord'; end if;
end $$;

-- 처음이면 계정을 만들고, 지금까지의 기록을 모두 돌려줍니다. 모양은 js/core/store.js의 저장 데이터와 같습니다.
create or replace function game.state(p_user uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p   public.players;
  d   record;
  had text;
begin
  if p_user is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  -- Discord가 확인해 준 신원만 받습니다. 사람이 스스로 고칠 수 있는 raw_user_meta_data는 쓰지 않습니다.
  -- 기록 하나에는 Discord 계정 하나가 끝까지 붙어 있고, 게스트가 Discord로 로그인하면 user_id가 그대로라 기록도 그대로입니다.
  select discord_id into had from public.profiles where user_id = p_user;
  select provider_id as id, coalesce(identity_data -> 'custom_claims' ->> 'global_name', identity_data ->> 'full_name', identity_data ->> 'name', '') as name, coalesce(identity_data ->> 'avatar_url', '') as avatar
    into d from auth.identities where user_id = p_user and provider = 'discord' order by (provider_id = had) desc nulls last, provider_id limit 1;
  if found then
    if had <> d.id or exists (select 1 from public.profiles where discord_id = d.id and user_id <> p_user) then raise exception '이 Discord 계정에 연결된 데이터가 아니에요. 운영자에게 문의해 주세요.' using errcode = '42501', detail = 'discord'; end if;
    insert into public.profiles as x (user_id, discord_id, name, avatar_url) values (p_user, d.id, left(d.name, 80), left(d.avatar, 300))
      on conflict (user_id) do update set discord_id = excluded.discord_id, name = excluded.name, avatar_url = excluded.avatar_url
      where (x.discord_id, x.name, x.avatar_url) is distinct from (excluded.discord_id, excluded.name, excluded.avatar_url);
    -- 게스트로 모은 기록에 맞는 역할을 디스코드 서버에서도 줍니다.
    if had is null and game.heard(p_user) and exists (select 1 from public.players where user_id = p_user and pulls > 0) then insert into game.outbox (kind, user_id) values ('role', p_user); end if;
  elsif had is null and (select is_anonymous from auth.users where id = p_user) then
    if not exists (select 1 from public.players where user_id = p_user) then perform game.door(); end if;
    insert into public.profiles (user_id, name) values (p_user, '게스트') on conflict (user_id) do nothing;
  else raise exception 'Discord로 로그인해 주세요.' using errcode = '42501';
  end if;
  insert into public.players (user_id, photon) values (p_user, @START@) on conflict (user_id) do nothing;
  p := game.lock_player(p_user);
  return game.head(p) || jsonb_build_object(
    'v', 1, 'created', game.ms(p.created_at), 'updated', game.ms(p.updated_at), 'pity', jsonb_build_object('4', p.pity4, '5', p.pity5, '6', p.pity6), 'pulls', p.pulls, 'tally', to_jsonb(p.tally),
    'daily', jsonb_build_object('day', p.day, 'streak', p.streak, 'total', p.days), 'done', p.done, 'face', p.face, 'guest', d.id is null,
    'own', (select coalesce(jsonb_object_agg(n, jsonb_build_array(copies, game.ms(first_at))), '{}') from public.collection where user_id = p_user),
    'log', (select coalesce(jsonb_agg(jsonb_build_array(n, game.ms(at), is_new::integer) order by id), '[]') from public.draws where user_id = p_user)) || game.grown(p_user);
end $$;

-- ───────────── 4. 디스코드 봇 ─────────────

-- 봇(Supabase Edge Function)은 아래의 bot_api 하나만 부릅니다. 서버의 비밀 키를 가진 쪽만 부를 수 있습니다.
-- Supabase는 API로 온 요청에서 where가 없는 update와 delete를 거절합니다(pg-safeupdate). 줄이 하나뿐인 표에도 where를 적습니다.
-- 누가 보낸 명령인지와 운영자인지는 봇이 디스코드의 서명과 역할로 확인합니다.

create or replace function game.who(p_discord text) returns uuid language plpgsql stable set search_path = '' as $$
declare
  r uuid;
begin
  select user_id into r from public.profiles join public.players using (user_id) where discord_id = p_discord;
  if r is null then raise exception '아직 사이트에서 Discord로 로그인하지 않은 유저예요.' using errcode = 'P0001', detail = 'account'; end if;
  return r;
end $$;

-- 한 사람의 요약
create or replace function game.card(p_user uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p public.players;
begin
  select * into p from public.players where user_id = p_user;
  p := game.settle(p);
  return (select jsonb_build_object('discord', x.discord_id, 'name', x.name) from public.profiles x where x.user_id = p_user) || jsonb_build_object(
    'photon', p.photon, 'pity4', p.pity4, 'pity5', p.pity5, 'pity6', p.pity6, 'pulls', p.pulls, 'day', p.day, 'streak', p.streak, 'days', p.days,
    'quiet', p.quiet, 'blocked', p.blocked, 'created', game.ms(p.created_at), 'updated', game.ms(p.updated_at),
    'best', (select coalesce(max(o), 0) - 1 from unnest(p.tally) with ordinality x (v, o) where v > 0), 'face', p.face,
    'own', (select count(*) from public.collection where user_id = p_user), 'total', (select count(*) from game.primes),
    'grades', (select jsonb_agg(c order by g) from (select g.g, count(k.n) as c from game.grades g left join (game.primes x join public.collection k on k.n = x.n and k.user_id = p_user) on x.grade = g.g group by g.g) y));
end $$;

-- 기록이 앞뒤가 맞는지 살펴 어긋난 점을 글로 돌려줍니다. 비어 있으면 이상이 없습니다.
-- 서버의 함수로만 바뀌었다면 늘 비어 있으니, 하나라도 나오면 누가 데이터베이스를 직접 고쳤거나 함수에 잘못이 있는 것입니다.
create or replace function game.check(p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  with p as (select * from public.players where user_id = p_user),
    l as (select * from game.ledger where user_id = p_user),
    pair as (select id, before as x, at, lag(after) over (order by id) as y, lag(at) over (order by id) as since from l
      union all select null, p.photon, p.at, e.after, e.at from p, (select * from l order by id desc limit 1) e),
    bad as (select * from pair where y is not null and not x between y and y + greatest(0, floor(extract(epoch from at - since) * @PER_SECOND@)))
  select coalesce(jsonb_agg(t), '[]') from (
    select '등급별 뽑기 횟수의 합이 전체 횟수와 달라요' as t from p where (select sum(v) from unnest(p.tally) v) <> p.pulls
    union all select '획득한 소수의 합이 뽑기와 합성 횟수의 합과 달라요' from p where (select coalesce(sum(copies), 0) from public.collection where user_id = p_user) <> p.pulls + p.fused
    union all select '겹치기와 합성에 사용한 소수의 개수가 맞지 않아요' from p where (select coalesce(sum(used - st), 0) from public.units where user_id = p_user) <> p.fused * 3
    union all select '보유한 것보다 많이 사용한 소수가 있어요' where exists (select 1 from public.units u join public.collection c using (user_id, n) where u.user_id = p_user and u.used >= c.copies + (u.lv = 1 and u.st = 0)::integer)
    union all select '내역에 없는 광자 변화가 있어요 (' || count(*) || '번)' from bad having count(*) > 0
    union all select '이유 없이 바뀐 광자가 있어요 (' || count(*) || '번, 합계 ' || to_char(sum(amount), 'FM999,999,999,999,999,990') || '개)' from l where why = '?' having count(*) > 0
    union all select '광자 내역이 비어 있어요' where not exists (select 1 from l)
    union all select '오늘 요청이 아주 많아요 (' || used || '번)' from game.pace where user_id = p_user and used > 1500 and day = (now() at time zone 'Asia/Seoul')::date) z
$$;
create or replace function game.trace(p_user uuid, p_size integer) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', game.ms(at), 'why', why, 'amount', amount, 'before', before, 'after', after, 'pulls', pulls) order by id desc), '[]')
    from (select * from game.ledger where user_id = p_user order by id desc limit least(100, greatest(1, p_size))) y
$$;

-- 운영자가 한 일을 적습니다. 같은 열쇠로 다시 오면 아무것도 하지 않도록, 부르는 쪽이 먼저 game.again을 확인합니다.
create or replace function game.again(p jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(20270102);   -- 운영자의 일은 한 번에 하나씩 합니다.
  if coalesce(p ->> 'actor', '') = '' or coalesce(p ->> 'key', '') = '' then raise exception '어떤 운영자가 쓴 명령어인지 확인할 수 없어요.' using errcode = '22023'; end if;
  return (select result || '{"again": true}' from game.audit where key = p ->> 'key');
end $$;
create or replace function game.note(p jsonb, p_op text, p_target uuid, p_amount bigint, p_result jsonb) returns jsonb language sql volatile set search_path = '' as $$
  insert into game.audit (actor, actor_name, op, target, target_name, amount, reason, key, result)
    values (p ->> 'actor', left(coalesce(p ->> 'name', ''), 80), p_op, p_target, coalesce((select name from public.profiles where user_id = p_target), ''), p_amount, left(coalesce(p ->> 'reason', ''), 300), p ->> 'key', p_result)
  returning result
$$;

create or replace function game.grant_photon(p jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  u    uuid := game.who(p ->> 'target');
  n    bigint := (p ->> 'amount')::bigint;
  r    jsonb := game.again(p);
  x    public.players;
  was  bigint;
begin
  if r is not null then return r; end if;
  if n = 0 or abs(n) > 1000000 then raise exception '광자는 한 번에 1개부터 1,000,000개까지 지급하거나 회수할 수 있어요.' using errcode = '22023'; end if;
  x := game.lock_player(u);
  was := x.photon;
  x.photon := greatest(0, was + n);
  perform game.why('grant:' || (p ->> 'key'));   -- 열쇠로 운영자가 한 일(game.audit)을 찾습니다.
  update public.players set photon = x.photon, at = x.at, rev = rev + 1 where user_id = u;
  return game.note(p, 'photon', u, x.photon - was, jsonb_build_object('was', was, 'photon', x.photon, 'amount', x.photon - was));
end $$;

create or replace function game.grant_all(p jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  n bigint := (p ->> 'amount')::bigint;
  r jsonb := game.again(p);
  x public.players;
  c integer := 0;
begin
  if r is not null then return r; end if;
  if n < 1 or n > 100000 then raise exception '전체 선물은 한 명당 광자 1개부터 100,000개까지 지급할 수 있어요.' using errcode = '22023'; end if;
  perform game.why('gift:' || (p ->> 'key'));
  for x in select * from public.players order by user_id for update loop
    x := game.settle(x);
    update public.players set photon = x.photon + n, at = x.at, rev = rev + 1 where user_id = x.user_id;
    c := c + 1;
  end loop;
  return game.note(p, 'gift', null, n, jsonb_build_object('people', c, 'amount', n));
end $$;

create or replace function game.restrict(p jsonb, p_on boolean) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  u uuid := game.who(p ->> 'target');
  r jsonb := game.again(p);
begin
  if r is not null then return r; end if;
  update public.players set blocked = case when p_on then left(coalesce(nullif(p ->> 'reason', ''), '운영자에게 문의해 주세요'), 200) else '' end, rev = rev + 1 where user_id = u;
  return game.note(p, case when p_on then 'block' else 'unblock' end, u, 0, jsonb_build_object('blocked', p_on));
end $$;

create or replace function game.notice(p jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  r jsonb := game.again(p);
  i bigint;
begin
  if r is not null then return r; end if;
  if coalesce(p ->> 'title', '') = '' or coalesce(p ->> 'body', '') = '' then raise exception '제목과 내용을 입력해 주세요.' using errcode = '22023'; end if;
  insert into game.notices (title, body, site, until) values (left(p ->> 'title', 80), left(p ->> 'body', 1500), (p ->> 'site')::boolean, now() + least(365, greatest(1, (p ->> 'days')::integer)) * interval '1 day') returning id into i;
  return game.note(p || jsonb_build_object('reason', p ->> 'title'), 'notice', null, i, jsonb_build_object('id', i));
end $$;

create or replace function game.notice_off(p jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  r jsonb := game.again(p);
  x game.notices;
begin
  if r is not null then return r; end if;
  update game.notices set until = now() where id = (p ->> 'id')::bigint and site and until > now() returning * into x;
  if not found then raise exception '이미 내린 공지예요.' using errcode = 'P0001'; end if;
  return game.note(p || jsonb_build_object('reason', x.title), 'notice_off', null, x.id, jsonb_build_object('id', x.id, 'title', x.title));
end $$;

-- 봇이 한 번에 한 번만 해야 하는 일을 시작해도 되는지. 마지막으로 시작한 지 p_gap초가 지났을 때만 참입니다.
create or replace function game.gate(p_name text, p_gap integer) returns boolean language plpgsql volatile set search_path = '' as $$
begin
  update game.bot set data = data || jsonb_build_object(p_name, floor(extract(epoch from clock_timestamp()))::bigint)
    where coalesce((data ->> p_name)::bigint, 0) < extract(epoch from clock_timestamp()) - p_gap;
  return found;
end $$;

-- 서버 하나에만 이어집니다. move를 켜면 다른 서버로 옮기고, 예전 서버의 것은 그대로 둡니다.
create or replace function game.bind(p jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  d jsonb;
begin
  select data into d from game.bot for update;
  if d ? 'guild_id' and d ->> 'guild_id' <> p ->> 'guild' and not coalesce((p ->> 'move')::boolean, false) then raise exception '이미 다른 서버에 연결된 봇이에요. 이 서버로 옮기려면 옮기기를 켜고 다시 시도해 주세요.' using errcode = 'P0001', detail = 'guild'; end if;
  if not game.gate('setup_at', 120) then raise exception '이미 설치하고 있어요. 2분 후 다시 시도해 주세요.' using errcode = 'P0001', detail = 'busy'; end if;
  if d ->> 'guild_id' is distinct from p ->> 'guild' then
    update game.bot set data = data - 'channels' - 'roles' - 'rules' - 'panel' - 'invite' || jsonb_build_object('guild_id', p ->> 'guild') where id;
  end if;
  return (select data from game.bot);
end $$;

create or replace function game.stats() returns jsonb language plpgsql stable set search_path = '' as $$
declare
  today timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  cron  boolean := false;
  job   jsonb;
  reply jsonb;
begin
  begin execute 'select exists (select 1 from cron.job where jobname = ''prime-gacha-bot'' and active)' into cron; exception when others then cron := false; end;
  -- 예약 작업이 켜져 있어도 도중에 막힐 수 있으니, 마지막으로 돈 결과와 봇이 돌려준 답을 함께 봅니다.
  begin execute 'select jsonb_build_object(''status'', d.status, ''at'', game.ms(d.start_time), ''error'', left(d.return_message, 200)) from cron.job_run_details d join cron.job j using (jobid) where j.jobname = ''prime-gacha-bot'' and d.status in (''succeeded'', ''failed'') order by d.runid desc limit 1' into job; exception when others then job := null; end;
  begin execute 'select jsonb_build_object(''status'', status_code, ''at'', game.ms(created), ''late'', coalesce(timed_out, false), ''error'', left(coalesce(error_msg, ''''), 200)) from net._http_response order by id desc limit 1' into reply; exception when others then reply := null; end;
  return jsonb_build_object(
    'people', (select count(*) from public.players), 'guests', (select count(*) from public.profiles where discord_id is null), 'fresh', (select count(*) from public.players where created_at >= today),
    'today', (select count(*) from public.players where updated_at >= today and pulls + days > 0), 'week', (select count(*) from public.players where updated_at >= now() - interval '7 days' and pulls + days > 0),
    'pulls', (select coalesce(sum(pulls), 0) from public.players), 'drawn', (select count(*) from public.draws where at >= today),
    'rare', (select count(*) from public.draws d join game.primes x using (n) where d.at >= today and x.grade >= @RARE@), 'blocked', (select count(*) from public.players where blocked <> ''),
    'notices', (select count(*) from game.notices where site and until > now()), 'waiting', (select count(*) from game.outbox where tries < 4), 'failed', (select count(*) from game.outbox where tries >= 4),
    'error', coalesce((select error from game.outbox where error <> '' order by id desc limit 1), ''),
    'bytes', pg_database_size(current_database()), 'cron', cron, 'job', job, 'reply', reply, 'tick', (select (data ->> 'tick_at')::bigint from game.bot));
end $$;

create or replace function public.bot_api(p_op text, p jsonb default '{}') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid;
  r jsonb;
begin
  case p_op
    -- 봇의 상태
    when 'boot' then return (select data || jsonb_build_object('key', key) from game.bot);
    when 'configure' then update game.bot set data = data || p where id; return null;
    when 'gate' then return to_jsonb(game.gate(p ->> 'name', (p ->> 'gap')::integer));
    when 'bind' then return game.bind(p);
    when 'keep' then update game.bot set data = jsonb_set(data, array[p ->> 'kind'], coalesce(data -> (p ->> 'kind'), '{}') || jsonb_build_object(p ->> 'name', p ->> 'id')) where id; return null;

    -- 유저
    when 'card' then return game.card(game.who(p ->> 'user'));
    when 'draw' then u := game.who(p ->> 'user'); return game.draw(u, (p ->> 'count')::integer, (p ->> 'key')::uuid);
    when 'daily' then u := game.who(p ->> 'user'); return game.daily(u);
    when 'face' then u := game.who(p ->> 'user'); return game.set_face(u, p ->> 'n');
    when 'quiet' then u := game.who(p ->> 'user'); update public.players set quiet = (p ->> 'on')::boolean where user_id = u; return game.card(u);
    when 'own' then
      select user_id into u from public.profiles where discord_id = p ->> 'user';
      return (select jsonb_build_object('copies', copies, 'first', game.ms(first_at)) from public.collection where user_id = u and n = p ->> 'n');
    when 'codex' then
      u := game.who(p ->> 'user');
      return (select jsonb_build_object('total', count(*), 'items', coalesce(jsonb_agg(jsonb_build_object('n', n, 'g', grade, 's', score, 'c', copies) order by i) filter (where i > (p ->> 'skip')::integer and i <= (p ->> 'skip')::integer + (p ->> 'size')::integer), '[]'))
        from (select c.n, c.copies, x.grade, x.score, row_number() over (order by x.score desc, x.ord) as i from public.collection c join game.primes x using (n) where c.user_id = u and (p ->> 'grade' is null or x.grade = (p ->> 'grade')::smallint)) y);
    when 'achievements' then
      u := game.who(p ->> 'user');
      return (select jsonb_agg(jsonb_build_object('id', a.id, 'now', least(a.goal, coalesce(game.progress(u, a.id), 0)), 'done', s.done ? a.id)) from game.achievements a, public.players s where s.user_id = u);
    when 'claim' then
      u := game.who(p ->> 'user');
      for r in select jsonb_build_object('id', a.id, 'amount', (game.claim(u, a.id) ->> 'amount')::integer) from game.achievements a, public.players s where s.user_id = u and not s.done ? a.id loop
        if (r ->> 'amount')::integer > 0 then p := p || jsonb_build_object('got', coalesce(p -> 'got', '[]') || r); end if;
      end loop;
      return game.card(u) || jsonb_build_object('got', coalesce(p -> 'got', '[]'));

    -- 운영자
    when 'find' then
      u := game.who(p ->> 'target');
      return game.card(u) || jsonb_build_object('last', (select coalesce(jsonb_agg(jsonb_build_object('n', n, 'at', game.ms(at)) order by id desc), '[]') from (select * from public.draws where user_id = u order by id desc limit 5) y),
        'audit', (select coalesce(jsonb_agg(to_jsonb(y) - 'result' - 'key' order by id desc), '[]') from (select * from game.audit where target = u order by id desc limit 5) y),
        'check', game.check(u), 'ledger', game.trace(u, 10));
    when 'ledger' then u := game.who(p ->> 'target'); return jsonb_build_object('name', (select name from public.profiles where user_id = u), 'check', game.check(u), 'ledger', game.trace(u, coalesce((p ->> 'size')::integer, 30)));
    when 'suspects' then
      return (select coalesce(jsonb_agg(jsonb_build_object('discord', f.discord_id, 'name', f.name, 'check', y.c) order by y.updated_at desc), '[]')
        from (select * from (select s.user_id, s.updated_at, game.check(s.user_id) as c from (select user_id, updated_at from public.players join public.profiles using (user_id) where discord_id is not null order by updated_at desc limit 1000) s) z where c <> '[]' order by updated_at desc limit 20) y join public.profiles f using (user_id));
    when 'grant' then return game.grant_photon(p);
    when 'gift' then return game.grant_all(p);
    when 'block' then return game.restrict(p, true);
    when 'unblock' then return game.restrict(p, false);
    when 'notice' then return game.notice(p);
    when 'notice_off' then return game.notice_off(p);
    when 'notices' then return public.site_info() -> 'notices';
    when 'audit' then return (select coalesce(jsonb_agg(to_jsonb(y) - 'result' - 'key' order by id desc), '[]') from (select * from game.audit order by id desc limit 15) y);
    when 'stats' then return game.stats();

    -- 디스코드에 전할 일
    when 'take' then
      update game.bot set data = data || jsonb_build_object('tick_at', game.ms(clock_timestamp())) where id;
      with x as (select id from game.outbox where tries < 4 and (taken is null or taken < now() - interval '3 minutes') order by id limit 10 for update skip locked),
        y as (update game.outbox o set taken = now(), tries = tries + 1 from x where o.id = x.id returning o.*)
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'data', data, 'who', case when user_id is not null then game.card(user_id) end) order by id), '[]') into r from y;
      return r;
    when 'done' then delete from game.outbox where id = (p ->> 'id')::bigint; return null;
    when 'fail' then update game.outbox set error = left(p ->> 'error', 300) where id = (p ->> 'id')::bigint; return null;
    else raise exception '알 수 없는 요청이에요: %', p_op using errcode = '22023';
  end case;
end $$;

-- 1분마다 돌면서, 전할 일이 있을 때만 봇을 깨웁니다.
create or replace function game.tick() returns void language plpgsql volatile set search_path = '' as $$
declare
  b game.bot;
  t timestamp := clock_timestamp() at time zone 'Asia/Seoul';
begin
  select * into b from game.bot;
  if not b.data ? 'guild_id' or not b.data ? 'url' then return; end if;
  -- 채널을 만드는 도중이면 올릴 곳이 없으니 기다립니다.
  if b.data -> 'channels' ? 'today' and extract(hour from t) >= @TODAY_HOUR@ and b.data ->> 'today' is distinct from to_char(t, 'YYYYMMDD') then
    update game.bot set data = data || jsonb_build_object('today', to_char(t, 'YYYYMMDD')) where id;
    insert into game.outbox (kind, data) values ('today', jsonb_build_object('day', to_char(t, 'YYYYMMDD')));
    begin execute 'delete from cron.job_run_details where end_time < now() - interval ''2 days'''; exception when others then null; end;
  end if;
  delete from game.outbox where at < now() - interval '1 day';
  if exists (select 1 from game.outbox where tries < 4 and (taken is null or taken < now() - interval '3 minutes')) then
    perform net.http_post(url := b.data ->> 'url', body := '{"tick": true}'::jsonb, headers := jsonb_build_object('Content-Type', 'application/json', 'x-bot-key', b.key), timeout_milliseconds := 10000);   -- 쉬던 봇이 깨어나는 데 2초(기본값)가 넘을 수 있습니다.
  end if;
end $$;

-- 예약 작업을 켭니다. 켤 수 없는 곳에서도 나머지는 그대로 쓸 수 있습니다. (봇의 /운영 현황에 켜졌는지 나옵니다.)
do $$
begin
  execute 'create extension if not exists pg_cron with schema pg_catalog';
  execute 'create extension if not exists pg_net with schema extensions';
  execute 'select cron.schedule(''prime-gacha-bot'', ''* * * * *'', ''select game.tick()'')';
exception when others then raise notice '예약 작업을 켜지 못했어요: %', sqlerrm;
end $$;

/*@BATTLE@*/

-- ───────────── 5. 브라우저가 부르는 함수 ─────────────

-- 로그인한 본인의 것만 다룹니다.
create or replace function public.game_state() returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 4); select game.state((select auth.uid())) $$;
create or replace function public.game_draw(p_count integer, p_key uuid) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.draw((select auth.uid()), p_count, p_key) $$;
create or replace function public.game_daily() returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.daily((select auth.uid())) $$;
create or replace function public.game_claim(p_id text) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.claim((select auth.uid()), p_id) $$;
create or replace function public.game_face(p_n text) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.set_face((select auth.uid()), p_n) $$;

-- 로그인하지 않아도 볼 수 있는 것: 지금 걸려 있는 공지와 디스코드 서버의 초대 주소
create or replace function public.site_info() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('guest', true, 'invite', coalesce((select data ->> 'invite' from game.bot), ''),
    'notices', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'at', game.ms(at)) order by id desc), '[]') from (select * from game.notices where site and until > now() order by id desc limit 5) x))
$$;

revoke execute on all functions in schema game from public, anon, authenticated;
revoke execute on function public.bot_api(text, jsonb) from public, anon, authenticated;
grant execute on function public.bot_api(text, jsonb) to service_role;
revoke execute on function public.site_info() from public;
grant execute on function public.site_info() to anon, authenticated;
revoke execute on function public.game_state(), public.game_draw(integer, uuid), public.game_daily(), public.game_claim(text), public.game_face(text) from public, anon;
grant execute on function public.game_state(), public.game_draw(integer, uuid), public.game_daily(), public.game_claim(text), public.game_face(text) to authenticated;

commit;

-- 아래 한 줄이 나오면 다 된 것입니다.
select '준비가 끝났어요' as "결과", (select count(*) from game.primes) as "소수", (select count(*) from game.features) as "특징";
