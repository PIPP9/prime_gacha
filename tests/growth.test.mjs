// 강화, 겹침, 합성, 덱과 온라인 대전의 데이터베이스 쪽. PGlite가 없으면 건너뜁니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Pool } from '../js/core/pool.js';
import { Store, fresh } from '../js/core/store.js';
import { Growth, fusion, growth, LEVEL_COST, LEVEL_MAX, STACK_MAX, DECK_MAX } from '../js/core/growth.js';
import { SUPABASE } from './supabase.mjs';

const { PGlite } = await import('@electric-sql/pglite').catch(() => ({}));
const it = (name, fn) => test(name, { skip: PGlite ? false : 'PGlite가 없습니다' }, fn);
const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const at = (n) => pool.index.get(String(n));

test('합성은 더한 값이 소수이고 재료의 희소성이 넉넉할 때만 된다', () => {
  assert.equal(fusion(pool, [at(3), at(5)]).why, 'few');
  assert.equal(fusion(pool, [at(3), at(5), at(7)]).why, 'sum');               // 15 = 3 × 5
  assert.equal(pool.nums[fusion(pool, [at(5), at(7), at(11)]).i], '23');
  const plain = pool.byGrade[0].map((i) => i).filter((i) => +pool.nums[i] > 1000).slice(0, 60);
  const r = plain.flatMap((a) => plain.map((b) => fusion(pool, [a, b, plain[7]]))).filter((x) => x.i !== undefined);
  assert.ok(r.some((x) => !x.why) && r.every((x) => !!x.why === x.worth < pool.score[x.i]));
  assert.ok(r.filter((x) => !x.why).every((x) => pool.grade[x.i] <= 1));       // 파편 셋으로는 결정까지
});
test('끝까지 키우면 1.44배', () => { assert.ok(Math.abs(growth(LEVEL_MAX, STACK_MAX) - 1.44) < 1e-9); assert.equal(growth(), 1); });

let db, me, foe, store, grow;
const q = async (s, p) => (await db.query(s, p)).rows;
const rpc = (id) => async (name, args = {}) => {
  if (id) await q('delete from game.pace where user_id = $1', [id]);
  const ks = Object.keys(args);
  return db.transaction(async (t) => {
    await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id || '']);
    await t.exec(`set local role ${id ? 'authenticated' : 'anon'}`);
    return (await t.query(`select public.${name}(${ks.map((k, i) => `${k} => $${i + 1}`).join(',')}) as r`, ks.map((k) => args[k]))).rows[0].r;
  }).catch((e) => { throw Object.assign(new Error(e.message), { status: 400 }); });
};
const api = async (op, p) => (await db.transaction(async (t) => { await t.exec('set local role service_role'); return (await t.query('select public.battle_api($1, $2) as r', [op, JSON.stringify(p)])).rows[0]; })).r;
const person = async (discord) => { const id = randomUUID(); await db.query('insert into auth.users values ($1, $2)', [id, {}]); await db.query(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, 'discord')`, [discord, id, { full_name: discord }]); await rpc(id)('game_state'); return id; };
const give = async (id, list) => { for (const [n, c] of Object.entries(list)) await db.query('insert into public.collection (user_id, n, copies) values ($1, $2, $3) on conflict (user_id, n) do update set copies = $3', [id, n, c]); };

it('계정의 기록에 유닛과 덱이 실려 온다', async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  const sql = readFileSync(new URL('../backend/schema.sql', import.meta.url), 'utf8');
  await db.exec(sql); await db.exec(sql);
  me = await person('가'); foe = await person('나');
  await give(me, { 2: 3, 3: 1, 5: 2, 7: 8, 11: 1, 13: 1, 10007: 1 });
  await give(foe, { 17: 1, 19: 1 });
  store = new Store(pool, fresh(), () => {});
  grow = new Growth(store);
  assert.equal(grow.on, false);
  await store.link(rpc(me));
  assert.equal(grow.on, true);
  assert.deepEqual(grow.decks, [[], [], []]);
  assert.equal(grow.free(at(7)), 8);
});

it('강화는 광자를 쓰고, 같은 요청이 두 번 와도 한 번만 오른다', async () => {
  const had = store.photons();
  assert.equal(await grow.enhance(at(3)), 2);
  assert.ok(Math.abs(store.photons() - (had - LEVEL_COST[0])) < 5);
  const again = await rpc(me)('game_enhance', { p_n: '3', p_lv: 1 });
  assert.deepEqual(again.units, { 3: [2, 0, 0] });
  await assert.rejects(rpc(me)('game_enhance', { p_n: '17', p_lv: 1 }), /가지고 있지 않은/);
  await db.query('update public.players set photon = 100 where user_id = $1', [me]);
  await assert.rejects(grow.enhance(at(3)), /광자가 모자라요/);
  await db.query('update public.players set photon = 90000 where user_id = $1', [me]);
  for (let lv = 2; lv < LEVEL_MAX; lv++) await grow.enhance(at(3));
  await assert.rejects(grow.enhance(at(3)), /더 올릴 수 없어요/);
});

it('겹침은 남는 중복만 쓰고 다섯 단계에서 멈춘다', async () => {
  for (let k = 1; k <= STACK_MAX; k++) assert.equal(await grow.pile(at(7)), k);
  assert.equal(grow.free(at(7)), 3);
  assert.equal(store.copies(at(7)), 8);
  await assert.rejects(grow.pile(at(7)), /더 겹칠 수 없어요/);
  await assert.rejects(grow.pile(at(11)), /하나 더 있어야/);
});

it('덱은 가진 소수만 하나씩 담는다', async () => {
  await grow.save(0, [at(2), at(13), at(7)]);
  assert.deepEqual(grow.deck(0), [at(2), at(13), at(7)]);
  const bad = (l) => assert.rejects(rpc(me)('game_deck', { p_k: 0, p_list: l }));
  await bad(['2', '2']); await bad(['17']); await bad(['4']); await bad(Array.from({ length: DECK_MAX + 1 }, (_, k) => pool.nums[k]));
  await assert.rejects(rpc(me)('game_deck', { p_k: 3, p_list: [] }));
  assert.deepEqual((await rpc(me)('game_state')).decks, [['2', '13', '7'], [], []]);
});

it('합성은 재료를 한 번만 쓰고, 키웠거나 덱에 든 마지막 하나는 지킨다', async () => {
  const r = await grow.fuse([at(5), at(7), at(11)]);
  assert.equal(pool.nums[r.i], '23'); assert.equal(r.isNew, true);
  assert.equal(grow.free(at(11)), 0); assert.equal(grow.free(at(5)), 1); assert.equal(store.has(at(11)), true);
  const key = randomUUID();
  const one = await rpc(me)('game_fuse', { p_from: ['2', '2', '7'], p_key: key });
  assert.equal(one.n, '11'); assert.equal(one.copies, 2);
  assert.deepEqual(await rpc(me)('game_fuse', { p_from: ['2', '2', '7'], p_key: key }), one);
  await store.refresh();
  assert.equal(grow.free(at(2)), 1); assert.equal(grow.free(at(11)), 1);
  const no = (l, why) => assert.rejects(rpc(me)('game_fuse', { p_from: l, p_key: randomUUID() }), why);
  await no(['2', '2', '7'], /모자라요/);
  await no(['5', '11', '13'], /덱에 있는/);             // 29
  await no(['3', '5', '11'], /키운 소수/);              // 19
  await no(['5', '5'], /셋을/); await no(['5', '5', '4'], /셋을/); await no(['5', '5', '5'], /도감에 있는/);
});

it('장부와 점검이 강화와 합성을 알아본다', async () => {
  await q('update public.players set pulls = (select sum(copies) from public.collection where user_id = $1) - fused where user_id = $1', [me]);
  const bad = async () => (await q('select game.check($1) c', [me]))[0].c.filter((t) => /소수/.test(t));
  assert.deepEqual(await bad(), []);
  assert.ok((await q("select count(*)::int c from game.ledger where user_id = $1 and why like 'enhance:%' and amount < 0", [me]))[0].c >= LEVEL_MAX - 1);
  await q(`update public.units set used = used + 3 where user_id = $1 and n = '7'`, [me]);
  assert.equal((await bad()).length, 2);
  await q(`update public.units set used = used - 3 where user_id = $1 and n = '7'`, [me]);
  let n = 0, stop; for (; n < 60 && !stop; n++) await rpc(me)('battle_peek').catch((e) => { stop = e; });
  assert.ok(n >= 12 && /너무 잦아요/.test(stop?.message), `${n}`);
  await q('delete from game.peeks where user_id = $1', [me]);
});

it('표와 판정 함수는 브라우저에서 만질 수 없다', async () => {
  for (const t of ['units', 'decks', 'battles', 'battle_queue', 'battle_scores']) await assert.rejects(db.transaction(async (x) => { await x.exec('set local role authenticated'); await x.query(`select * from public.${t}`); }), /permission denied/);
  await assert.rejects(rpc(me)('battle_api', { p_op: 'load' }), /permission denied/);
  await assert.rejects(rpc(null)('battle_peek'), /permission denied/);
});

it('둘이 만나 대전을 시작하고, 행동을 받고, 결과를 한 번만 적는다', async () => {
  const join = (user, extra) => api('join', { user, size: 31, deck: 0, count: 5, rules: 'r1', seed: 7, wait: 60, ...extra });
  await assert.rejects(join(foe), /덱이 비어/);
  await rpc(foe)('game_deck', { p_k: 0, p_list: ['17', '19'] });
  assert.deepEqual(await join(me), { waiting: 1 });
  assert.deepEqual(await join(me), { waiting: 1 });
  assert.equal((await rpc(me)('battle_peek')).queued, true);
  assert.ok('waiting' in await join(foe, { rules: 'r0' }));          // 규칙의 판이 다르면 만나지 않습니다.
  const { match } = await join(foe);
  assert.equal((await rpc(me)('battle_peek')).match, match);
  const m = await api('load', { user: me, match });
  assert.equal(m.side, 0); assert.deepEqual(m.decks, [[['2', 1, 0], ['13', 1, 0], ['7', 1, 5]], [['17', 1, 0], ['19', 1, 0]]]); assert.equal('log' in m, false);
  const sub = (user, orders, turn = 0, phase = 'place') => api('submit', { user, match, phase, turn, orders });
  assert.deepEqual(await sub(me, [1]), { taken: true });
  assert.deepEqual(await sub(me, [2]), { taken: false });             // 처음 낸 것을 지킵니다.
  assert.deepEqual(await sub(foe, [3], 1), { taken: false });
  await assert.rejects(api('load', { user: await person('다'), match }), /찾지 못했/);
  assert.deepEqual((await rpc(foe)('battle_peek', { p_match: match })).done, [true, false]);
  await sub(foe, [3]);
  assert.deepEqual((await api('load', { user: me, match })).orders, { a: [1], b: [3] });
  const save = (ver, phase = 'play', result = null) => api('save', { match, ver, phase, turn: 1, wait: 40, state: { s: 1 }, log: { o: 1 }, result });
  assert.deepEqual(await save(1), { saved: true });
  assert.deepEqual(await save(1), { saved: false });
  assert.deepEqual(await save(2, 'over', { win: 1 }), { saved: true });
  assert.deepEqual(await save(3, 'over', { win: 0 }), { saved: false });
  assert.deepEqual((await rpc(foe)('game_state')).battle, { win: 1, lose: 0, draw: 0 });
  assert.deepEqual((await rpc(me)('game_state')).battle, { win: 0, lose: 1, draw: 0 });
  await q('delete from auth.users where id = $1', [foe]);
  assert.equal((await q('select b from public.battles'))[0].b, null);
});
