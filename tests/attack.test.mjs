// 속이려는 사람의 눈으로 서버 함수를 두드려 봅니다. 로그인한 사람은 아래의 call처럼 아무 값이나 넣어 함수를 부를 수 있습니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { SUPABASE } from './supabase.mjs';

const { PGlite } = await import('@electric-sql/pglite').catch(() => ({}));
const it = (name, fn) => test(name, { skip: PGlite ? false : 'PGlite가 없습니다' }, fn);
const sql = readFileSync(new URL('../backend/schema.sql', import.meta.url), 'utf8');

let db;
const q = async (s, p) => (await db.query(s, p)).rows;
const as = (id, s, p, role = id ? 'authenticated' : 'anon') => db.transaction(async (t) => { await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id || '']); await t.exec(`set local role ${role}`); return (await t.query(s, p)).rows; });
const call = async (id, f, ...a) => { await q('delete from game.pace where user_id = $1', [id]); return raw(id, f, ...a); };
const raw = async (id, f, ...a) => (await as(id, `select public.${f}(${a.map((_, i) => `$${i + 1}`).join(',')}) as r`, a))[0].r;
const person = async (discord) => {
  const id = randomUUID();
  await q('insert into auth.users values ($1, $2)', [id, {}]);
  await q(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, 'discord')`, [discord, id, { full_name: `이름${discord}` }]);
  await raw(id, 'game_state');
  return id;
};
const row = async (id) => (await q('select photon::int, pulls, days, streak, done, face, rev::int from public.players where user_id = $1', [id]))[0];
const check = async (id) => (await q('select game.check($1) c', [id]))[0].c;
const ledger = (id) => q('select why, amount::int, before::int, after::int from game.ledger where user_id = $1 order by id', [id]);

it('준비', async () => { db = new PGlite(); await db.exec(SUPABASE); await db.exec(sql); });

it('이상한 값을 넣어도 아무것도 얻지 못한다', async () => {
  const a = await person('1');
  const was = await row(a);
  for (const n of [0, 2, 10, 12, -1, -11, 2147483647, null]) await assert.rejects(call(a, 'game_draw', n, randomUUID()), /1회 뽑기와 11연/, String(n));
  await assert.rejects(call(a, 'game_draw', 1, null), /올바르지 않은 요청/);
  await assert.rejects(call(a, 'game_draw', 1, "' or 1=1"), /uuid/);
  for (const id of ['g5', 'first', 'own7', '', null, "' or true --", 'x'.repeat(100000), 'seen53', 'own99999']) assert.equal((await call(a, 'game_claim', id)).amount, 0, String(id).slice(0, 20));
  for (const n of [null, '2', '2 ', '-7', "7' or '1'='1", '9'.repeat(100000)]) assert.equal((await call(a, 'game_face', n)).face, '', String(n).slice(0, 20));
  const now = await row(a);
  assert.deepEqual({ ...now, photon: 0 }, { ...was, photon: 0 });
  assert.ok(now.photon - was.photon < 60);
});

it('광자가 모자라면 줄지도, 기록이 남지도 않는다', async () => {
  const a = await person('2');
  await q('update public.players set photon = 999, at = now() where user_id = $1', [a]);
  await q('delete from game.ledger where user_id = $1', [a]);
  const key = randomUUID();
  await assert.rejects(call(a, 'game_draw', 11, key), /부족해요/);
  assert.equal((await row(a)).pulls, 0);
  assert.equal((await q('select count(*)::int c from public.collection where user_id = $1', [a]))[0].c, 0);
  assert.deepEqual(await ledger(a), []);
});

it('같은 열쇠를 다른 횟수로 다시 써도 처음 결과만 나오고, 남의 열쇠는 쓸모가 없다', async () => {
  const a = await person('3'), b = await person('4');
  const key = randomUUID();
  const one = await call(a, 'game_draw', 1, key);
  for (const n of [1, 11, 11]) assert.deepEqual(await call(a, 'game_draw', n, key), one);
  await call(a, 'game_draw', 1, randomUUID());
  assert.deepEqual(await call(a, 'game_draw', 11, key), one);       // 사이에 다른 뽑기가 있어도 같습니다.
  assert.equal((await row(a)).pulls, 2);
  const other = await call(b, 'game_draw', 1, key);
  assert.equal(other.pulls, 1);
  assert.equal((await row(b)).photon, 4900 + other.refund);
  for (let i = 0; i < 6; i++) { await q('update public.players set photon = 5000 where user_id = $1', [a]); await call(a, 'game_draw', 1, randomUUID()); }
  await q('update public.players set photon = 50, at = now() where user_id = $1', [a]);
  await assert.rejects(call(a, 'game_draw', 1, key), /부족해요/);    // 오래된 열쇠는 새 뽑기이므로 값을 냅니다.
});

it('출석과 업적은 미리, 또는 두 번 받을 수 없다', async () => {
  const a = await person('5');
  const first = await call(a, 'game_daily');
  for (let i = 0; i < 5; i++) assert.equal((await call(a, 'game_daily')).amount, 0);
  assert.equal((await row(a)).days, 1);
  assert.ok([3000, 6000].includes(first.amount));
  assert.equal((await call(a, 'game_claim', 'first')).amount, 0);
  await call(a, 'game_draw', 1, randomUUID());
  assert.equal((await call(a, 'game_claim', 'first')).amount, 300);
  for (let i = 0; i < 5; i++) assert.equal((await call(a, 'game_claim', 'first')).amount, 0);
  // 기기의 시계나 시간대는 서버가 쓰지 않습니다.
  await assert.rejects(as(a, `select public.game_daily('20991231')`), /does not exist/);
  await db.exec(`set timezone = 'Pacific/Kiritimati'`);
  assert.equal((await call(a, 'game_daily')).amount, 0);
  await db.exec(`set timezone = 'UTC'`);
  assert.deepEqual(await check(a), []);
});

it('남의 계정으로 부르는 길이 없고, 프로필의 이름을 고쳐도 서버의 이름은 그대로다', async () => {
  const a = await person('6'), b = await person('7');
  for (const s of [`select public.game_state('${b}')`, `select public.game_draw(1, gen_random_uuid(), '${b}')`]) await assert.rejects(as(a, s), /does not exist/);
  for (const s of [`select game.draw('${b}', 1, gen_random_uuid())`, `select game.why('x')`, `select game.trace('${b}', 5)`, 'select * from game.ledger', 'select * from game.pace', 'delete from game.pace where true', `select public.bot_api('grant', '{}')`, 'select * from auth.identities', 'select * from auth.users']) await assert.rejects(as(a, s), /permission denied/, s);
  // 로그인한 사람은 raw_user_meta_data를 마음대로 바꿀 수 있습니다.
  await q('update auth.users set raw_user_meta_data = $2 where id = $1', [a, { provider_id: '7', full_name: '운영자', custom_claims: { global_name: '운영자' } }]);
  await call(a, 'game_state');
  assert.deepEqual((await q('select discord_id, name from public.profiles where user_id = $1', [a]))[0], { discord_id: '6', name: '이름6' });
});

it('공개 키만으로는 공지를 읽는 것 말고 할 수 있는 일이 없다', async () => {
  const open = (await q(`select p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public', 'game') and has_function_privilege('anon', p.oid, 'execute') order by 1`)).map((x) => x.n);
  assert.deepEqual(open, ['site_info']);
  const mine = (await q(`select p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public', 'game') and has_function_privilege('authenticated', p.oid, 'execute') order by 1`)).map((x) => x.n);
  assert.deepEqual(mine, ['battle_peek', 'game_claim', 'game_daily', 'game_deck', 'game_draw', 'game_enhance', 'game_face', 'game_fuse', 'game_stack', 'game_state', 'site_info']);
  for (const role of ['anon', 'authenticated']) {
    const t = await q(`select s.nspname || '.' || c.relname t from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname in ('public', 'game') and c.relkind in ('r', 'v', 'm', 'p') and (has_table_privilege($1, c.oid, 'select') or has_table_privilege($1, c.oid, 'insert') or has_table_privilege($1, c.oid, 'update') or has_table_privilege($1, c.oid, 'delete') or has_table_privilege($1, c.oid, 'truncate')) and has_schema_privilege($1, s.oid, 'usage')`, [role]);
    assert.deepEqual(t, [], role);
  }
});

it('쉬지 않고 부르면 막히고, 막힌 요청은 아무것도 바꾸지 않는다', async () => {
  const a = await person('8');
  await q('delete from game.pace where user_id = $1', [a]);
  let n = 0, stop;
  for (; n < 200 && !stop; n++) await raw(a, 'game_claim', '').catch((e) => { stop = e; });
  assert.equal(stop.code, 'PT429');
  assert.ok(n > 40 && n < 100, `${n}번`);
  await q(`update game.pace set level = 0, at = now() where user_id = $1`, [a]);
  await assert.rejects(raw(a, 'game_state'), (e) => e.code === 'PT429');
  await q(`update game.pace set at = now() - interval '3 seconds' where user_id = $1`, [a]);
  await raw(a, 'game_state');
  await q(`update game.pace set level = 40, used = 3000 where user_id = $1`, [a]);
  await assert.rejects(raw(a, 'game_daily'), /오늘 할 수 있는 요청/);
  assert.equal((await row(a)).days, 0);
  await q(`update game.pace set day = day - 1 where user_id = $1`, [a]);
  assert.ok((await raw(a, 'game_daily')).amount > 0);
});

it('광자가 바뀔 때마다 까닭이 장부에 남고, 장부의 합이 지금의 광자와 맞는다', async () => {
  const a = await person('9');
  const d = await call(a, 'game_draw', 11, randomUUID());
  const day = await call(a, 'game_daily');
  await call(a, 'game_claim', 'first');
  await call(a, 'game_face', d.items[0].n);
  await q(`select public.bot_api('grant', $1)`, [{ actor: '1', name: '운영자', key: 'k-9', target: '9', amount: 777, reason: '시험' }]);
  await q(`select public.bot_api('gift', $1)`, [{ actor: '1', name: '운영자', key: 'k-10', amount: 10, reason: '시험' }]);
  const l = await ledger(a);
  assert.deepEqual(l.map((x) => x.why.replace(/\d{8}/, '날')), ['start', `draw:11:${d.refund}`, 'daily:날', 'claim:first', 'grant:k-9', 'gift:k-10']);
  assert.deepEqual(l.map((x) => x.amount), [5000, d.refund - 1000, day.amount, 300, 777, 10]);
  for (const x of l) assert.equal(x.before + x.amount, x.after);
  assert.equal(l.at(-1).after, (await row(a)).photon);
  assert.deepEqual(await check(a), []);
  const f = (await q(`select public.bot_api('find', '{"target": "9"}') r`))[0].r;
  assert.equal(f.ledger.length, 6); assert.deepEqual(f.check, []);
});

it('데이터베이스를 직접 고치면 장부와 점검에 드러난다', async () => {
  const a = await person('10'), b = await person('11'), c = await person('12');
  await q('update public.players set photon = 65000000000000 where user_id = $1', [a]);
  assert.match((await check(a)).join(), /이유 없이 바뀐 광자/);
  await q(`insert into public.collection (user_id, n) select $1, n from game.primes`, [b]);
  assert.match((await check(b)).join(), /획득한 소수의 합/);
  await db.exec('alter table public.players disable trigger players_watch');
  await q('update public.players set photon = 1000000 where user_id = $1', [c]);
  await db.exec('alter table public.players enable trigger players_watch');
  assert.match((await check(c)).join(), /내역에 없는 광자/);
  const s = (await q(`select public.bot_api('suspects') r`))[0].r;
  assert.deepEqual(s.map((x) => x.discord).sort(), ['10', '11', '12', '3']);   // 3은 위의 시험이 직접 고친 계정입니다.
});

it('시간이 흘러 차오른 광자는 어긋난 것으로 보지 않고, 장부는 500줄까지만 둔다', async () => {
  const a = await person('13');
  for (const gap of ['10.7 seconds', '3 hours', '40 days', '0.4 seconds']) {
    await db.exec('alter table public.players disable trigger players_watch');
    await q(`update public.players set at = at - $2::interval where user_id = $1`, [a, gap]);
    await q(`update game.ledger set at = at - $2::interval where user_id = $1`, [a, gap]);
    await db.exec('alter table public.players enable trigger players_watch');
    await call(a, 'game_face', ''); await call(a, 'game_draw', 1, randomUUID());
    assert.deepEqual(await check(a), [], gap);
  }
  await q(`insert into game.ledger (user_id, at, why, amount, before, after, pulls) select $1, l.at, 'x', 0, l.after, l.after, l.pulls from (select * from game.ledger where user_id = $1 order by id desc limit 1) l, generate_series(1, 700)`, [a]);
  await call(a, 'game_daily');
  assert.equal((await ledger(a)).length, 500);
  assert.deepEqual(await check(a), []);
  const t = (await q(`select public.bot_api('ledger', '{"target": "13", "size": 9999}') r`))[0].r;
  assert.equal(t.ledger.length, 100);
});

it('예전부터 있던 계정에도 다시 실행하면 장부가 열린다', async () => {
  const a = await person('14');
  await q('delete from game.ledger where user_id = $1', [a]);
  assert.match((await check(a)).join(), /내역이 비어/);
  await db.exec(sql);
  const l = await ledger(a);
  assert.deepEqual(l.map((x) => [x.why, x.amount]), [['open', 0]]);
  await call(a, 'game_draw', 1, randomUUID());
  assert.deepEqual(await check(a), []);
});
