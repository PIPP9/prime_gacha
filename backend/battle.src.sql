-- ───────────── 소수 유닛과 대전 ─────────────
-- 강화, 겹침, 합성, 덱, 온라인 대전. 규칙의 숫자는 js/core/growth.js와 js/battle/rules에서 가져옵니다.
-- tools/build-backend.mjs가 이 파일을 schema.sql에 넣습니다.

-- 유닛으로 키운 소수. used는 겹치거나 합성 재료로 쓴 개수이고, 만난 횟수(collection.copies)는 줄지 않습니다.
create table if not exists public.units (
  user_id uuid not null, n text not null, lv smallint not null default 1 check (lv between 1 and @LEVEL_MAX@), st smallint not null default 0 check (st between 0 and @STACK_MAX@), used integer not null default 0 check (used >= 0),
  primary key (user_id, n), foreign key (user_id, n) references public.collection (user_id, n) on delete cascade
);
create table if not exists public.decks (
  user_id uuid not null references public.players (user_id) on delete cascade, k smallint not null check (k between 0 and @DECKS@ - 1), list text[] not null default '{}', primary key (user_id, k)
);
create table if not exists public.battle_scores (
  user_id uuid primary key references public.players (user_id) on delete cascade, win integer not null default 0, lose integer not null default 0, draw integer not null default 0
);

-- 대전. state는 지금 상태, log는 처음부터 다시 돌려 볼 수 있는 기록입니다. 둘 다 판정하는 서버 함수만 읽고 씁니다.
create table if not exists public.battles (
  id uuid primary key default gen_random_uuid(), size smallint not null, seed integer not null, rules text not null, a uuid references public.players (user_id) on delete set null, b uuid references public.players (user_id) on delete set null,
  decks jsonb not null, phase text not null default 'place' check (phase in ('place', 'play', 'over')), turn integer not null default 0, until timestamptz not null, ver integer not null default 1,
  done_a boolean not null default false, done_b boolean not null default false, orders jsonb not null default '{}', state jsonb, log jsonb not null default '[]', result jsonb, at timestamptz not null default now(), ended timestamptz
);
create index if not exists battles_a on public.battles (a, at);
create index if not exists battles_b on public.battles (b, at);
create index if not exists battles_open on public.battles (until) where phase <> 'over';
create table if not exists public.battle_queue (
  user_id uuid primary key references public.players (user_id) on delete cascade, size smallint not null, deck jsonb not null, rules text not null, at timestamptz not null default now(), seen timestamptz not null default now()
);
-- 기존 2인전의 참가자와 진행 상태는 그대로 둡니다.
alter table public.battles
  add column if not exists c uuid references public.players (user_id) on delete set null,
  add column if not exists d uuid references public.players (user_id) on delete set null,
  add column if not exists done_c boolean not null default false,
  add column if not exists done_d boolean not null default false;
create index if not exists battles_c on public.battles (c, at) where c is not null;
create index if not exists battles_d on public.battles (d, at) where d is not null;
alter table public.battle_queue add column if not exists players smallint not null default 2 check (players between 2 and 4);

alter table public.units enable row level security;
alter table public.decks enable row level security;
alter table public.battle_scores enable row level security;
alter table public.battles enable row level security;
alter table public.battle_queue enable row level security;
revoke all on public.units, public.decks, public.battle_scores, public.battles, public.battle_queue from anon, authenticated;

-- fused는 합성한 횟수. 모은 소수의 합은 늘 뽑은 횟수 + 합성한 횟수입니다. (game.check)
alter table public.players add column if not exists fused integer not null default 0;
-- 상대를 기다리며 자주 부르는 battle_peek의 빠르기. 다른 일의 한도(game.pace)와 따로 셉니다.
create table if not exists game.peeks (user_id uuid primary key references public.players (user_id) on delete cascade, level double precision not null, at timestamptz not null);

--@@ 여기까지는 표이고, 아래는 함수입니다.
-- 그 소수를 지금 유닛이나 재료로 몇 개 쓸 수 있는지
create or replace function game.free(p_user uuid, p_n text) returns integer language sql stable set search_path = '' as $$
  select coalesce((select c.copies - coalesce(u.used, 0) from public.collection c left join public.units u using (user_id, n) where c.user_id = p_user and c.n = p_n), 0)
$$;
create or replace function game.unit_json(p_user uuid, p_n text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(p_n, coalesce((select jsonb_build_array(lv, st, used) from public.units where user_id = p_user and n = p_n), '[1, 0, 0]'))
$$;
-- 계정 기록에 함께 실어 보내는 유닛과 덱
create or replace function game.grown(p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'units', (select coalesce(jsonb_object_agg(n, jsonb_build_array(lv, st, used)), '{}') from public.units where user_id = p_user),
    'decks', (select jsonb_agg(coalesce(to_jsonb(d.list), '[]') order by i) from generate_series(0, @DECKS@ - 1) i left join public.decks d on d.user_id = p_user and d.k = i),
    'battle', coalesce((select jsonb_build_object('win', win, 'lose', lose, 'draw', draw) from public.battle_scores where user_id = p_user), '{"win": 0, "lose": 0, "draw": 0}'))
$$;

-- 강화. p_lv는 지금 레벨로, 같은 요청이 두 번 와도 한 번만 오릅니다.
create or replace function game.enhance(p_user uuid, p_n text, p_lv integer) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p    public.players := game.lock_player(p_user);
  now_lv integer := coalesce((select lv from public.units where user_id = p_user and n = p_n), 1);
  cost integer := (array[@LEVEL_COST@])[p_lv];
begin
  perform game.allow(p);
  if p_lv = now_lv then
    if game.free(p_user, p_n) < 1 then raise exception '보유하지 않은 소수예요.' using errcode = 'P0001'; end if;
    if cost is null then raise exception '이미 최고 레벨이에요.' using errcode = 'P0001'; end if;
    if p.photon < cost then raise exception '광자가 부족해요.' using errcode = 'P0001', detail = 'photon'; end if;
    perform game.why('enhance:' || p_lv || ':' || p_n);
    insert into public.units as u (user_id, n, lv) values (p_user, p_n, p_lv + 1) on conflict (user_id, n) do update set lv = p_lv + 1;
    p.photon := p.photon - cost; p.rev := p.rev + 1;
    update public.players set photon = p.photon, at = p.at, rev = p.rev, updated_at = now() where user_id = p_user;
  end if;
  return game.head(p) || jsonb_build_object('units', game.unit_json(p_user, p_n));
end $$;

-- 겹침. 같은 소수 하나를 더 써서 단계를 올립니다.
create or replace function game.stack(p_user uuid, p_n text, p_st integer) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p      public.players := game.lock_player(p_user);
  now_st integer := coalesce((select st from public.units where user_id = p_user and n = p_n), 0);
begin
  perform game.allow(p);
  if p_st = now_st then
    if now_st >= @STACK_MAX@ then raise exception '이미 최대 단계까지 겹쳤어요.' using errcode = 'P0001'; end if;
    if game.free(p_user, p_n) < 2 then raise exception '겹치려면 같은 소수가 1개 더 필요해요.' using errcode = 'P0001'; end if;
    insert into public.units as u (user_id, n, st, used) values (p_user, p_n, 1, 1) on conflict (user_id, n) do update set st = u.st + 1, used = u.used + 1;
    p.rev := p.rev + 1;
    update public.players set photon = p.photon, at = p.at, rev = p.rev, updated_at = now() where user_id = p_user;
  end if;
  return game.head(p) || jsonb_build_object('units', game.unit_json(p_user, p_n));
end $$;

-- 합성. 소수 셋을 더한 값이 소수이고, 재료의 희소성 값 합의 절반이 그 소수의 희소성 값보다 작지 않아야 합니다.
create or replace function game.fuse(p_user uuid, p_from text[], p_key uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p     public.players := game.lock_player(p_user);
  goal  game.primes;
  total numeric;
  worth integer;
  x     record;
  c     integer;
  t     timestamptz := clock_timestamp();
  r     jsonb;
begin
  select k.result into r from game.draw_keys k where k.user_id = p_user and k.key = p_key;
  if found then return r; end if;
  perform game.allow(p);
  if p_key is null or coalesce(array_length(p_from, 1), 0) <> 3 or (select count(*) from unnest(p_from) f (n) join game.primes g using (n)) <> 3 then raise exception '재료로 쓸 소수 3개를 골라 주세요.' using errcode = '22023'; end if;
  select sum(f.n::numeric), sum(g.score) into total, worth from unnest(p_from) f (n) join game.primes g using (n);
  select * into goal from game.primes where n = total::text;
  if not found then raise exception '재료의 합이 도감에 있는 소수가 아니에요.' using errcode = 'P0001'; end if;
  if worth < goal.score * 2 then raise exception '재료의 희소성 값이 부족해요.' using errcode = 'P0001'; end if;
  for x in select n, count(*)::integer as need from unnest(p_from) f (n) group by n loop
    c := game.free(p_user, x.n) - x.need;
    if c < 0 then raise exception '재료가 부족해요 (%).', left(x.n, 12) using errcode = 'P0001'; end if;
    -- 키운 유닛과 덱에 든 소수는 마지막 하나까지 쓰지 않습니다.
    if c < 1 and exists (select 1 from public.units where user_id = p_user and n = x.n and (lv > 1 or st > 0)) then raise exception '강화하거나 겹친 소수는 재료로 쓸 수 없어요.' using errcode = 'P0001'; end if;
    if c < 1 and exists (select 1 from public.decks where user_id = p_user and x.n = any (list)) then raise exception '덱에 편성한 소수는 재료로 쓸 수 없어요.' using errcode = 'P0001'; end if;
    insert into public.units as u (user_id, n, used) values (p_user, x.n, x.need) on conflict (user_id, n) do update set used = u.used + x.need;
  end loop;
  insert into public.collection as k (user_id, n, first_at) values (p_user, goal.n, t) on conflict (user_id, n) do update set copies = k.copies + 1 returning k.copies into c;
  p.rev := p.rev + 1;
  update public.players set photon = p.photon, at = p.at, rev = p.rev, fused = fused + 1, updated_at = t where user_id = p_user;
  r := game.head(p) || jsonb_build_object('n', goal.n, 'g', goal.grade, 'isNew', c = 1, 'copies', c, 'time', game.ms(t), 'units', (select jsonb_object_agg(u.n, jsonb_build_array(u.lv, u.st, u.used)) from public.units u where u.user_id = p_user and u.n = any (p_from)));
  insert into game.draw_keys values (p_user, p_key, r, t);
  delete from game.draw_keys k where k.user_id = p_user and k.key not in (select e.key from game.draw_keys e where e.user_id = p_user order by e.at desc limit 5);
  if c = 1 and game.heard(p_user) then insert into game.outbox (kind, user_id) values ('role', p_user); end if;
  return r;
end $$;

-- 덱 한 벌을 통째로 바꿉니다.
create or replace function game.set_deck(p_user uuid, p_k integer, p_list text[]) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  p public.players := game.lock_player(p_user);
  l text[] := coalesce(p_list, '{}');
begin
  if p_k is null or exists (select 1 from unnest(l) x (n) where n is null) or p_k not between 0 and @DECKS@ - 1 or cardinality(l) > @DECK_MAX@ then raise exception '덱을 저장하지 못했어요.' using errcode = '22023'; end if;
  if (select count(distinct n) from unnest(l) x (n)) <> cardinality(l) then raise exception '같은 소수는 한 덱에 하나만 편성할 수 있어요.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(l) x (n) where game.free(p_user, n) < 1 or not exists (select 1 from game.primes g where g.n = x.n)) then raise exception '보유하지 않은 소수가 덱에 들어 있어요.' using errcode = 'P0001'; end if;
  insert into public.decks values (p_user, p_k, l) on conflict (user_id, k) do update set list = l;
  p.rev := p.rev + 1;
  update public.players set photon = p.photon, at = p.at, rev = p.rev, updated_at = now() where user_id = p_user;
  return game.head(p) || jsonb_build_object('k', p_k, 'deck', to_jsonb(l));
end $$;

-- ── 온라인 대전: 판정하는 Edge Function만 battle_api를 부릅니다. ──

-- 오래된 대기와 기록을 치웁니다.
create or replace function game.battle_sweep() returns void language plpgsql volatile set search_path = '' as $$
begin
  delete from public.battle_queue where seen < now() - interval '25 seconds';
  update public.battles set phase = 'over', ended = now(), state = null, result = '{"why": "gone"}' where phase <> 'over' and until < now() - interval '10 minutes';
  delete from public.battles where phase = 'over' and ended < now() - interval '30 days';
  delete from public.battles where id in (select id from public.battles where phase = 'over' order by ended desc offset 500);
end $$;

-- 대전에 나갈 덱: 앞에서부터 p_count개, 강화와 겹침을 함께 적습니다.
create or replace function game.battle_deck(p_user uuid, p_k integer, p_count integer) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(y.n, coalesce(u.lv, 1), coalesce(u.st, 0)) order by y.o), '[]')
  from (select x.n, x.o from public.decks d, unnest(d.list) with ordinality x (n, o) where d.user_id = p_user and d.k = p_k and game.free(p_user, x.n) > 0 order by x.o limit p_count) y
    left join public.units u on u.user_id = p_user and u.n = y.n
$$;

create or replace function public.battle_api(p_op text, p jsonb default '{}') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me   uuid := (p ->> 'user')::uuid;
  x    public.battles;
  q    public.battle_queue;
  deck jsonb;
  amount integer := coalesce((p ->> 'players')::integer, 2);
  roster uuid[] := '{}';
  packs jsonb := '[]';
  gone jsonb := coalesce(p -> 'state' -> 'out', '[]');
begin
  if p_op in ('join', 'load', 'submit', 'withdraw', 'leave') then perform game.knock(me, 1); end if;
  if p_op = 'join' then
    perform game.member(me);   -- 온라인은 Discord로 로그인한 사람만
    perform game.allow(game.lock_player(me));
    perform pg_advisory_xact_lock(20270103);
    perform game.battle_sweep();
    select * into x from public.battles where phase <> 'over' and me in (a, b, c, d)
      and not coalesce((state -> 'out') @> jsonb_build_array(array_position(array[a,b,c,d], me) - 1), false)
      and coalesce(orders ->> (case me when a then 'a' when b then 'b' when c then 'c' else 'd' end), '') <> 'give'
      order by at desc limit 1;
    if found then return jsonb_build_object('match', x.id); end if;
    deck := game.battle_deck(me, (p ->> 'deck')::integer, (p ->> 'count')::integer);
    if jsonb_array_length(deck) < (p ->> 'count')::integer then raise exception '출전할 소수가 %개 부족해요. 덱을 채워 주세요.', (p ->> 'count')::integer - jsonb_array_length(deck) using errcode = 'P0001'; end if;
    if amount not between 2 and 4 then raise exception '잘못된 대전 인원이에요.' using errcode = '22023'; end if;
    for q in select * from public.battle_queue where size = (p ->> 'size')::integer and rules = p ->> 'rules'
        and players = amount and user_id <> me order by at, user_id limit (amount - 1) for update skip locked loop
      roster := array_append(roster, q.user_id);
      packs := packs || jsonb_build_array(q.deck);
    end loop;
    if cardinality(roster) < amount - 1 then
      insert into public.battle_queue (user_id, size, deck, rules, players) values (me, (p ->> 'size')::integer, deck, p ->> 'rules', amount)
        on conflict (user_id) do update set size = excluded.size, deck = excluded.deck, rules = excluded.rules, players = excluded.players, seen = now();
      return jsonb_build_object('waiting', cardinality(roster) + 1);
    end if;
    roster := array_append(roster, me);
    delete from public.battle_queue where user_id = any(roster);
    insert into public.battles (size, seed, rules, a, b, c, d, decks, until)
      values ((p ->> 'size')::integer, (p ->> 'seed')::integer, p ->> 'rules', roster[1], roster[2], roster[3], roster[4],
        packs || jsonb_build_array(deck), now() + (p ->> 'wait')::integer * interval '1 second') returning * into x;
    return jsonb_build_object('match', x.id);
  elsif p_op = 'leave' then
    delete from public.battle_queue where user_id = me;
    return '{}';
  elsif p_op = 'load' then
    select * into x from public.battles where id = (p ->> 'match')::uuid and me in (a, b, c, d);
    if not found then raise exception '대전을 찾지 못했어요.' using errcode = 'P0002'; end if;
    -- 달라진 것도, 풀 것도 없으면 큰 상태는 싣지 않습니다.
    amount := jsonb_array_length(x.decks);
    roster := (array[x.a,x.b,x.c,x.d])[1:amount];
    return to_jsonb(x) - 'log' - case when (p ->> 'ver')::integer = x.ver
        and not (x.done_a and x.done_b and (amount < 3 or x.done_c) and (amount < 4 or x.done_d))
        and x.until + interval '2 seconds' > now() then 'state' else '' end
      || jsonb_build_object('side', array_position(roster, me) - 1, 'late', x.until + interval '2 seconds' <= now(),
        'left', greatest(0, extract(epoch from x.until - now())),
        'names', (select jsonb_agg(pr.name order by r.i) from unnest(roster) with ordinality r (id,i) left join public.profiles pr on pr.user_id = r.id));
  elsif p_op in ('submit', 'withdraw') then
    -- 기권은 이미 낸 행동도 취소합니다. 탈락한 쪽은 다시 행동하지 않습니다.
    update public.battles set orders = orders || jsonb_build_object(case me when a then 'a' when b then 'b' when c then 'c' else 'd' end,
        case when p_op = 'withdraw' then '"give"'::jsonb else p -> 'orders' end),
      done_a = done_a or a is not distinct from me, done_b = done_b or b is not distinct from me,
      done_c = done_c or c is not distinct from me, done_d = done_d or d is not distinct from me
      where id = (p ->> 'match')::uuid and me in (a, b, c, d) and phase <> 'over'
        and ((p_op = 'withdraw' and jsonb_array_length(decks) > 2 and not coalesce((state -> 'out') @> jsonb_build_array(array_position(array[a,b,c,d], me) - 1), false))
          or (p_op = 'submit' and phase = p ->> 'phase' and turn = (p ->> 'turn')::integer and until + interval '2 seconds' > now()
            and not case me when a then done_a when b then done_b when c then done_c else done_d end));
    return jsonb_build_object('taken', found);
  elsif p_op = 'save' then
    -- 판정 결과를 적습니다. 그사이 다른 요청이 먼저 적었으면(ver가 다르면) 아무것도 하지 않습니다.
    update public.battles set phase = p ->> 'phase', turn = (p ->> 'turn')::integer, until = now() + (p ->> 'wait')::numeric * interval '1 second', ver = ver + 1, orders = '{}',
        done_a = gone @> '[0]', done_b = gone @> '[1]', done_c = gone @> '[2]', done_d = gone @> '[3]',
        state = p -> 'state', log = log || jsonb_build_array(p -> 'log'), result = p -> 'result', ended = case when p ->> 'phase' = 'over' then now() end
      where id = (p ->> 'match')::uuid and ver = (p ->> 'ver')::integer and phase <> 'over'
        and (jsonb_array_length(decks) = 2 or orders = p -> 'expected') returning * into x;
    if not found then return '{"saved": false}'; end if;
    if x.phase = 'over' then
      insert into public.battle_scores as s (user_id, win, lose, draw)
        select u, (w = k)::integer, (w <> k and not tied)::integer, tied::integer from (
          select u, k, w, w < 0 and coalesce((x.result -> 'tied') @> jsonb_build_array(k), true) as tied
          from (values (x.a, 0), (x.b, 1), (x.c, 2), (x.d, 3)) v (u, k),
            (select coalesce((x.result ->> 'win')::integer, -1) as w) r where u is not null
        ) ranks order by u
        on conflict (user_id) do update set win = s.win + excluded.win, lose = s.lose + excluded.lose, draw = s.draw + excluded.draw;
    end if;
    return '{"saved": true}';
  end if;
  raise exception '지원하지 않는 요청이에요.' using errcode = '22023';
end $$;

-- 상대가 마쳤는지 살펴보는 가벼운 함수. 숨겨야 할 것은 아무것도 담지 않습니다.
create or replace function game.peek(p_user uuid, p_match uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  r jsonb;
  t timestamptz := clock_timestamp();
  v double precision;
begin
  if p_user is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  -- 한꺼번에 12, 그 뒤로 1초에 1.5까지
  insert into game.peeks as o values (p_user, 11, t) on conflict (user_id) do update set level = least(12, o.level + greatest(0, extract(epoch from t - o.at)) * 1.5) - 1, at = t returning level into v;
  if v < 0 then raise exception '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.' using errcode = 'PT429'; end if;
  if p_match is null then
    update public.battle_queue set seen = now() where user_id = p_user;
    select jsonb_build_object('match', id) into r from public.battles where phase <> 'over' and p_user in (a, b, c, d)
      and not coalesce((state -> 'out') @> jsonb_build_array(array_position(array[a,b,c,d], p_user) - 1), false)
      and coalesce(orders ->> (case p_user when a then 'a' when b then 'b' when c then 'c' else 'd' end), '') <> 'give'
      order by at desc limit 1;
    return coalesce(r, jsonb_build_object('waiting', (select count(*) from public.battle_queue o join public.battle_queue m on m.user_id = p_user and o.size = m.size and o.rules = m.rules and o.players = m.players where o.seen > now() - interval '25 seconds'), 'queued', exists (select 1 from public.battle_queue where user_id = p_user)));
  end if;
  select jsonb_build_object('ver', ver, 'phase', phase, 'turn', turn, 'left', greatest(0, extract(epoch from until - now())), 'done', to_jsonb((array[done_a,done_b,done_c,done_d])[1:jsonb_array_length(decks)])) into r from public.battles where id = p_match and p_user in (a, b, c, d);
  return r;
end $$;

create or replace function public.game_enhance(p_n text, p_lv integer) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.enhance((select auth.uid()), p_n, p_lv) $$;
create or replace function public.game_stack(p_n text, p_st integer) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.stack((select auth.uid()), p_n, p_st) $$;
create or replace function public.game_fuse(p_from text[], p_key uuid) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.fuse((select auth.uid()), p_from, p_key) $$;
create or replace function public.game_deck(p_k integer, p_list text[]) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.knock((select auth.uid()), 1); select game.set_deck((select auth.uid()), p_k, p_list) $$;
create or replace function public.battle_peek(p_match uuid default null) returns jsonb language sql volatile security definer set search_path = '' as $$ select game.peek((select auth.uid()), p_match) $$;
revoke execute on function public.battle_api(text, jsonb) from public, anon, authenticated;
grant execute on function public.battle_api(text, jsonb) to service_role;
revoke execute on function public.game_enhance(text, integer), public.game_stack(text, integer), public.game_fuse(text[], uuid), public.game_deck(integer, text[]), public.battle_peek(uuid) from public, anon;
grant execute on function public.game_enhance(text, integer), public.game_stack(text, integer), public.game_fuse(text[], uuid), public.game_deck(integer, text[]), public.battle_peek(uuid) to authenticated;
