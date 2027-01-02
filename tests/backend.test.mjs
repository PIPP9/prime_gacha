// 서버의 규칙(backend/schema.sql)을 진짜 PostgreSQL에서 돌려, 브라우저의 규칙과 같은지 견줍니다.
// PGlite가 없으면 건너뜁니다. 돌리려면: npm install --no-save @electric-sql/pglite
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { build } from '../tools/build-backend.mjs';
import { Pool } from '../js/core/pool.js';
import { GRADES } from '../js/core/grades.js';
import { PITY } from '../js/core/gacha.js';
import { ACHIEVEMENTS } from '../js/core/achievements.js';
import { Store, fresh } from '../js/core/store.js';
import { SUPABASE } from './supabase.mjs';

const { PGlite } = await import('@electric-sql/pglite').catch(() => ({}));
const it = (name, fn) => test(name, { skip: PGlite ? false : 'PGlite가 없습니다' }, fn);
const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const sql = readFileSync(new URL('../backend/schema.sql', import.meta.url), 'utf8');

test('schema.sql이 지금의 규칙과 데이터로 만들어져 있다', () => assert.ok(sql === build(), 'node tools/build-backend.mjs를 돌려 주세요'));

/** where가 없는 update와 delete를 찾습니다. 따옴표 안에 적어 나중에 실행하는 SQL도 봅니다. */
const bare = (text) => text.replace(/--.*$/gm, '').split(';').flatMap((st) => [...st.matchAll(/(\bfor |\bdo |\bor )?\b(update|delete from)\s+(?:only\s+)?[\w."]+[^]*/gi)].filter((m) => !m[1] && !/\bwhere\b/i.test(m[0])).map((m) => m[0].trim().slice(0, 60)));
test('모든 update와 delete에 where가 있다 (Supabase는 API로 온 요청에서 where가 없는 것을 거절한다)', () => {
  assert.deepEqual(bare(sql), []);
  assert.equal(bare('update game.bot set data = 1; delete from a.b; execute \'delete from c\'; update x set y = 1 where id; select 1 for update; insert into a values (1) on conflict do update set b = 1').length, 3);
});

const setup = readFileSync(new URL('../backend/setup.sql', import.meta.url), 'utf8');

test('setup.sql이 기대는 begin과 commit이 한 줄씩만 있고, 긴 줄이 없다', () => {
  for (const w of ['begin;', 'commit;']) assert.equal(sql.split('\n').filter((l) => l === w).length, 1, w);
  assert.equal(sql.split('\ncommit;').length, 2);
  assert.ok(sql.indexOf('\nbegin;\n') < sql.indexOf('\ncommit;\n'));
  assert.ok(sql.split('\ncommit;')[1].trimStart().startsWith('--'));
  const long = Math.max(...sql.split('\n').map((l) => l.length));
  assert.ok(long < 500, `가장 긴 줄이 ${long}자`);
});

test('안내에 적힌 짧은 SQL이 setup.sql과 같다', () => {
  const doc = readFileSync(new URL('../docs/DISCORD_LOGIN.md', import.meta.url), 'utf8');
  assert.equal(doc.match(/```sql\n([^]*?)```/)[1], setup);
  assert.equal(readFileSync(new URL('../docs/GUEST.md', import.meta.url), 'utf8').match(/```sql\n([^]*?)```/)[1], setup);
});

let db;
const q = async (s, p) => (await db.query(s, p)).rows;
const as = (id, s, p) => db.transaction(async (t) => { await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id || '']); await t.exec(`set local role ${id ? 'authenticated' : 'anon'}`); return (await t.query(s, p)).rows[0]; });
const call = async (id, f, ...a) => (await as(id, `select public.${f}(${a.map((_, i) => `$${i + 1}`).join(',')}) as r`, a)).r;
const person = async (discord, name = '사람') => {
  const id = randomUUID();
  await db.query('insert into auth.users values ($1, $2)', [id, { provider_id: '가짜', name: '가짜' }]);
  if (discord) await db.query(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, 'discord')`, [discord, id, { full_name: name, custom_claims: { global_name: name }, avatar_url: 'https://cdn.discordapp.com/a.png' }]);
  return id;
};

it('두 번 실행해도 되고, 소수와 등급이 사이트와 같다', async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  await db.exec(sql);
  await db.exec(sql);
  const rows = await q('select n, score, grade, tags from game.primes order by ord');
  assert.equal(rows.length, pool.size);
  rows.forEach((r, i) => { assert.equal(r.n, pool.nums[i]); assert.equal(r.score, pool.score[i]); assert.equal(r.grade, pool.grade[i]); assert.deepEqual(r.tags, [...pool.tags[i]].sort((a, b) => a - b)); });
});

it('예전 판을 실행한 곳에도, auth.users의 주인이 아닌 계정으로 올릴 수 있다', async () => {
  const old = new PGlite();
  await old.exec(SUPABASE);
  await old.exec(`create role runner nologin; grant anon, authenticated, service_role to runner; grant create on database ${(await old.query('select current_database() d')).rows[0].d} to runner; grant create, usage on schema public to runner with grant option;
    grant usage on schema auth to runner with grant option; grant select, references, trigger on all tables in schema auth to runner; set role runner;`);
  await old.exec(`create table public.profiles (user_id uuid primary key references auth.users (id) on delete cascade, discord_id text unique, name text not null default '', avatar_url text not null default '', created_at timestamptz not null default now());
    create table public.saves (user_id uuid primary key references auth.users (id) on delete cascade, data jsonb not null, rev bigint not null default 1);
    create policy "자기 프로필 읽기" on public.profiles for select to authenticated using (auth.uid() = user_id);
    create function public.push_save(p_data jsonb, p_base bigint) returns jsonb language sql as $$ select p_data $$;
    create function public.sync_profile() returns trigger language plpgsql as $$ begin return new; end $$;
    create trigger on_auth_user_changed after insert on auth.users for each row execute function public.sync_profile();`);
  await assert.rejects(old.exec('drop trigger on_auth_user_changed on auth.users'), /must be owner/);
  await old.exec(sql);
  await old.exec(sql);
  const r = (await old.query(`select to_regclass('public.saves') saves, (select count(*)::int from pg_trigger where tgname = 'on_auth_user_changed') trg, (select count(*)::int from game.primes) n`)).rows[0];
  assert.deepEqual(r, { saves: null, trg: 0, n: pool.size });
  await old.close();
});

it('setup.sql로 받아 실행해도 파일을 통째로 실행한 것과 같고, 못 받으면 아무것도 바꾸지 않는다', async () => {
  const two = new PGlite();
  await two.exec(SUPABASE);
  await two.exec(`create schema extensions; create table extensions.file (status integer, content text);
    create function extensions.http_set_curlopt(text, text) returns boolean language sql as 'select true';
    create function extensions.http_get(u text) returns extensions.file language sql as 'select * from extensions.file limit 1';`);
  const run = setup.replace(/^create extension .*$/m, '');
  const put = (status, content) => two.query('with d as (delete from extensions.file) insert into extensions.file values ($1, $2)', [status, content]);
  for (const [status, body] of [[404, sql], [200, sql.slice(0, 40000)], [200, '404: Not Found']]) {
    await put(status, body);
    await assert.rejects(two.exec(run), /파일을 받지 못했어요/);
    assert.equal((await two.query(`select to_regclass('public.players') r`)).rows[0].r, null);
  }
  await put(200, sql);
  await two.exec(run);
  const last = (await two.exec(run)).at(-1).rows[0];
  assert.deepEqual(last, { 결과: '준비가 끝났어요', 소수: pool.size, 특징: pool.features.length });
  const shape = `select md5(string_agg(x, '|' order by x)) h from (
    select n || ord || score || grade || spot || tags::text x from game.primes union all select 'f' || k || id || w from game.features
    union all select pg_get_functiondef(p.oid) || coalesce(p.proacl::text, '') from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public', 'game')
    union all select c.relname || a.attname || a.atttypid::regtype || a.attnotnull || c.relrowsecurity || coalesce(c.relacl::text, '') from pg_class c join pg_namespace s on s.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid where s.nspname in ('public', 'game') and a.attnum > 0 and c.relkind in ('r', 'i')) t`;
  assert.equal((await two.query(shape)).rows[0].h, (await q(shape))[0].h);
  await two.close();
});

it('로그인하지 않았거나 Discord가 아니면 아무것도 못 한다', async () => {
  await assert.rejects(call(null, 'game_state'), /permission denied/);
  await assert.rejects(call(await person(null), 'game_state'), /Discord/);
  await assert.rejects(call(await person('막힘'), 'game_draw', 1, randomUUID()), /시작하지 않은/);
});

it('표와 안쪽 함수는 브라우저에서 만질 수 없다', async () => {
  const a = await person('1000', '가');
  await call(a, 'game_state');
  for (const s of ['select * from public.players', 'update public.players set photon = 999999', "insert into public.collection (user_id, n) values ('" + a + "', '2')", 'select * from public.profiles', 'select * from public.draws', "select game.claim('" + a + "', 'first')", 'select * from game.primes', 'select game.rnd()']) await assert.rejects(as(a, s), /permission denied/, s);
});

it('처음 만든 계정은 사이트의 새 기록과 모양이 같고, 이름은 Discord가 준 것이다', async () => {
  const a = await person('2000', '나');
  const s = await call(a, 'game_state');
  const f = fresh();
  for (const k of Object.keys(f)) assert.equal(typeof s[k], typeof f[k], k);
  assert.deepEqual([s.photon, s.pulls, s.tally, s.own, s.log, s.pity, s.daily], [f.photon, 0, f.tally, {}, [], f.pity, f.daily]);
  assert.deepEqual((await q('select discord_id, name from public.profiles where user_id = $1', [a]))[0], { discord_id: '2000', name: '나' });
});

it('뽑으면 광자가 줄고 기록이 쌓이며, 같은 열쇠로 다시 부르면 또 뽑지 않는다', async () => {
  const a = await person('3000');
  await call(a, 'game_state');
  const key = randomUUID();
  const r = await call(a, 'game_draw', 11, key);
  assert.equal(r.items.length, 11);
  assert.equal(r.photon, 4000 + r.refund);
  assert.ok(r.items.some((x) => x.g >= 2));
  for (const x of r.items) assert.equal(pool.grade[pool.index.get(x.n)], x.g);
  assert.deepEqual(await call(a, 'game_draw', 11, key), r);
  const s = await call(a, 'game_state');
  assert.equal(s.pulls, 11);
  assert.equal(Object.values(s.own).reduce((t, v) => t + v[0], 0), 11);
  assert.deepEqual(s.log.map((l) => l[0]), r.items.map((x) => x.n));
  assert.equal(s.rev, r.rev);
  await assert.rejects(call(a, 'game_draw', 5, randomUUID()), /1회 뽑기와 11연/);
  await assert.rejects(call(a, 'game_draw', -11, randomUUID()), /1회 뽑기와 11연/);
  await q('update public.players set photon = 99, at = now() where user_id = $1', [a]);
  await assert.rejects(call(a, 'game_draw', 1, randomUUID()), /부족해요/);
  assert.equal((await call(a, 'game_state')).pulls, 11);
});

it('무한 등급이 없던 데이터베이스에서 올라와도 남은 횟수와 기록이 그대로이고, 두 번 돌려도 한 번만 옮긴다', async () => {
  const two = new PGlite();
  await two.exec(SUPABASE); await two.exec(sql);
  const ids = Array.from({ length: 3 }, () => randomUUID());
  for (const [i, id] of ids.entries()) {
    await two.query('insert into auth.users (id) values ($1)', [id]);
    await two.query('insert into public.players (user_id) values ($1)', [id]);
    await two.query('insert into public.profiles (user_id, discord_id) values ($1, $2)', [id, `9${i}`]);
  }
  await two.exec(`update game.bot set data = '{"guild_id": "1"}' where id; delete from game.outbox where true;
    alter table public.players drop column pity6; alter table public.players alter column tally set default '{0,0,0,0,0,0}'; update public.players set tally = '{5,4,3,2,1,2}', pulls = 17, pity4 = 9, pity5 = 180 where true;`);
  await two.query(`insert into public.collection (user_id, n, copies) values ($1, '7', 1), ($1, '997', 1), ($2, '997', 2), ($3, '2', 5)`, ids);          // 셋째는 합성으로도 얻어 뽑은 횟수보다 많습니다.
  for (let k = 0; k < 250; k++) await two.query(`insert into public.draws (user_id, n, is_new) values ($1, $2, false)`, [ids[0], k === 20 ? '7' : '4']);
  await two.exec(sql); await two.exec(sql);
  const r = (await two.query(`select tally, pity4, pity5, pity6 from public.players p join unnest($1::uuid[]) with ordinality x (id, o) on x.id = p.user_id order by o`, [ids])).rows;
  const d = PITY[5] - 211;
  assert.deepEqual(r, [
    { tally: [5, 4, 3, 2, 1, 1, 1], pity4: 9, pity5: 180 + d, pity6: 229 },
    { tally: [5, 4, 3, 2, 1, 2, 0], pity4: 9, pity5: 180 + d, pity6: 180 },
    { tally: [5, 4, 3, 2, 1, 0, 2], pity4: 9, pity5: 180 + d, pity6: 180 }]);
  assert.deepEqual((await two.query('select kind, user_id from game.outbox order by user_id')).rows.map((x) => x.user_id).sort(), [ids[0], ids[2]].sort());
  await two.close();
});

it('긴 뽑기에서 천장과 확률을 지키고 기록은 300개까지만 남는다', async () => {
  const a = await person('4000');
  await call(a, 'game_state');
  const since = { 4: 0, 5: 0, 6: 0 };
  const c = GRADES.map(() => 0);
  const N = 4000;
  await q('update public.players set photon = 100000000 where user_id = $1', [a]);
  await q('update public.players set pity4 = 0, pity5 = 0, pity6 = 0 where user_id = $1', [a]);
  for (let i = 0; i < N; i++) {
    const { r } = (await q('select game.draw($1, 1, gen_random_uuid()) as r', [a]))[0];
    const g = r.items[0].g; c[g]++;
    for (const k of [4, 5, 6]) { since[k] = g >= k ? 0 : since[k] + 1; assert.ok(since[k] < PITY[k]); assert.equal(r.pity[k], since[k]); }
  }
  GRADES.slice(0, 4).forEach((G, g) => assert.ok(Math.abs((100 * c[g]) / N - G.rate) < 4, `${G.name} ${c[g]}`));
  const s = await call(a, 'game_state');
  assert.equal(s.log.length, 300);
  assert.deepEqual(s.tally, c);
});

it('광자는 1초에 1씩 한도까지만 차고, 넘치게 가진 것은 줄지 않는다', async () => {
  const a = await person('5000');
  await call(a, 'game_state');
  const after = async (photon, gap) => { await q(`update public.players set photon = $2, at = now() - $3::interval where user_id = $1`, [a, photon, gap]); return (await call(a, 'game_state')).photon; };
  assert.equal(await after(10, '100.5 seconds'), 110);
  assert.equal(await after(10, '3 days'), 6000);
  assert.equal(await after(9000, '3 days'), 9000);
  assert.equal(await after(10, '-1 hour'), 10);
});

it('출석은 하루 한 번이고, 어제도 왔으면 이어진다', async () => {
  const a = await person('6000');
  await call(a, 'game_state');
  const r = await call(a, 'game_daily');
  assert.ok([3000, 6000].includes(r.amount));
  assert.equal((await call(a, 'game_daily')).amount, 0);
  await q(`update public.players set day = to_char((now() at time zone 'Asia/Seoul') - interval '1 day', 'YYYYMMDD') where user_id = $1`, [a]);
  assert.equal((await call(a, 'game_daily')).daily.streak, 2);
  assert.deepEqual((await q('select game.is_prime(20270101) a, game.is_prime(20150513) b, game.is_prime(1) c, game.is_prime(2) d'))[0], { a: false, b: true, c: false, d: true });
});

it('업적 값이 사이트의 계산과 같고, 보상은 한 번만 준다', async () => {
  const a = await person('7000');
  await call(a, 'game_state');
  await q('update public.players set photon = 100000000 where user_id = $1', [a]);
  for (let i = 0; i < 60; i++) await q('select game.draw($1, 11, gen_random_uuid())', [a]);
  await q(`insert into public.collection (user_id, n, copies) select $1, n, 2 from game.primes where ord < 300 on conflict do nothing`, [a]);
  const s = await call(a, 'game_state');
  const store = new Store(pool, s, () => {});
  for (const x of store.achievements()) {
    const v = Number((await q('select game.progress($1, $2) v', [a, x.id]))[0].v);
    assert.equal(Math.min(v, x.goal), x.now, x.id);
    const r = await call(a, 'game_claim', x.id);
    assert.equal(r.amount, x.ready ? x.reward : 0, x.id);
    assert.equal((await call(a, 'game_claim', x.id)).amount, 0, x.id);
    await q('delete from game.pace where user_id = $1', [a]);
  }
  assert.equal((await call(a, 'game_claim', '없는 업적')).amount, 0);
  assert.equal((await q('select count(*)::int c from game.achievements'))[0].c, ACHIEVEMENTS.length);
});

it('대표 소수는 만난 것만 세울 수 있다', async () => {
  const a = await person('8000');
  await call(a, 'game_state');
  assert.equal((await call(a, 'game_face', '2')).face, '');
  const n = (await call(a, 'game_draw', 1, randomUUID())).items[0].n;
  assert.equal((await call(a, 'game_face', n)).face, n);
  assert.equal((await call(a, 'game_face', '')).face, '');
});

it('사이트의 Store가 서버와 끝까지 맞물린다', async () => {
  const a = await person('8500');
  let cut = 0;
  const rpc = async (f, args = {}) => {
    const k = Object.keys(args);
    const { r } = await as(a, `select public.${f}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, Object.values(args));
    if (cut > 0) { cut--; throw new Error('답을 못 받음'); }
    return r;
  };
  const guest = { ...fresh(), pulls: 3 };
  let saved = 0;
  const st = new Store(pool, guest, () => { saved++; });
  await st.link(rpc);
  assert.equal(st.s.pulls, 0);
  const one = await st.draw(11);
  assert.equal(one.items.length, 11);
  await st.draw(1); await st.claimDaily(); assert.equal(await st.claimDaily(), 0); await st.claim('first');
  st.setFace(one.items[0].i); await st.line;
  const same = async () => { const s = await rpc('game_state'); for (const k of ['own', 'log', 'pity', 'pulls', 'tally', 'daily', 'done', 'face', 'rev', 'photon']) assert.deepEqual(st.s[k], s[k], k); };
  await same();

  // 답을 못 받고 끊긴 뽑기는 다음에 이어서 보고, 광자는 한 번만 준다.
  const before = (await rpc('game_state')).pulls;
  cut = 1; await assert.rejects(st.draw(1));
  const again = await st.draw(1);
  assert.equal(again.items.length, 1);
  assert.equal(st.s.pulls, before + 1);
  await same();

  // 다른 기기에서 뽑은 것도 따라잡는다.
  await rpc('game_draw', { p_count: 11, p_key: randomUUID() });
  await st.draw(1); await same();

  assert.equal(saved, 0);
  st.unlink();
  assert.equal(st.s, guest);
  assert.equal(st.draw(1).items.length, 1);
  assert.equal(saved, 1);
});

it('다시 실행해도 기록이 남고, 계정을 지우면 기록도 지워진다', async () => {
  const a = await person('9000');
  await call(a, 'game_state'); await call(a, 'game_draw', 11, randomUUID());
  await db.exec(sql);
  assert.equal((await call(a, 'game_state')).pulls, 11);
  await q('delete from auth.users where id = $1', [a]);
  assert.equal((await q('select count(*)::int c from public.collection where user_id = $1', [a]))[0].c, 0);
});
