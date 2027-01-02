// 게스트: 서버에 바로 생기는 계정이고, Discord로 로그인하면 같은 기록이 그대로 이어집니다.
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
const call = (id, f, a = [], head) => db.transaction(async (t) => {
  await t.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.headers', $2, true)`, [id || '', head ? JSON.stringify(head) : '']);
  await t.exec(`set local role ${id ? 'authenticated' : 'anon'}`);
  return (await t.query(`select public.${f}(${a.map((_, i) => `$${i + 1}`).join(',')}) as r`, a)).rows[0].r;
});
const user = async (anon = true) => { const id = randomUUID(); await q('insert into auth.users (id, raw_user_meta_data, is_anonymous) values ($1, $2, $3)', [id, { full_name: '가짜' }, anon]); return id; };
/** Supabase의 linkIdentity가 하는 일: 신원을 더하고 게스트 표시를 끕니다. */
const join = async (id, discord) => { await q(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, 'discord')`, [discord, id, { full_name: `이름${discord}` }]); await q('update auth.users set is_anonymous = false where id = $1', [id]); };
const check = async (id) => (await q('select game.check($1) c', [id]))[0].c;

it('준비', async () => { db = new PGlite(); await db.exec(SUPABASE); await db.exec(sql); assert.equal((await call(null, 'site_info')).guest, true); });

it('게스트도 같은 규칙으로 뽑고, Discord로 로그인하면 기록이 그대로 이어진다', async () => {
  const a = await user();
  const s = await call(a, 'game_state');
  assert.deepEqual([s.guest, s.photon, s.pulls], [true, 5000, 0]);
  assert.deepEqual((await q('select discord_id, name from public.profiles where user_id = $1', [a]))[0], { discord_id: null, name: '게스트' });
  await call(a, 'game_draw', [11, randomUUID()]); await call(a, 'game_daily'); await call(a, 'game_claim', ['first']);
  const was = await call(a, 'game_state');
  await join(a, '500');
  const now = await call(a, 'game_state');
  for (const k of ['own', 'log', 'pulls', 'pity', 'tally', 'daily', 'done', 'created', 'units', 'decks']) assert.deepEqual(now[k], was[k], k);
  assert.ok(now.photon >= was.photon && now.photon < was.photon + 30);
  assert.equal(now.guest, false);
  // 디스코드 봇도 곧바로 같은 사람으로 압니다.
  assert.equal((await q(`select public.bot_api('card', '{"user": "500"}') r`))[0].r.pulls, 11);
  assert.deepEqual(await check(a), []);
});

it('이미 기록이 있는 Discord 계정은 건드리지 못하고, 두 기록은 합쳐지지 않는다', async () => {
  const old = await user(false); await join(old, '501'); await call(old, 'game_state'); await call(old, 'game_draw', [1, randomUUID()]);
  const g = await user(); await call(g, 'game_state'); await call(g, 'game_draw', [11, randomUUID()]);
  await assert.rejects(join(g, '501'), /unique/);        // Supabase는 여기에서 identity_already_exists로 거절합니다.
  assert.equal((await call(g, 'game_state')).pulls, 11);
  assert.equal((await call(old, 'game_state')).pulls, 1);
});

it('Discord 계정을 떼거나 바꿔 기록을 넘기거나 새로 시작할 수 없다', async () => {
  const a = await user(); await call(a, 'game_state'); await join(a, '510'); await call(a, 'game_state');
  await join(a, '509');                                    // 두 번째 Discord를 더해도 처음 것이 주인입니다.
  await call(a, 'game_state');
  assert.equal((await q('select discord_id from public.profiles where user_id = $1', [a]))[0].discord_id, '510');
  await q(`delete from auth.identities where provider_id = '510'`);
  await assert.rejects(call(a, 'game_state'), /연결된 데이터가 아니에요/);
  const b = await user(false); await join(b, '510');       // 떼어 낸 Discord로 새 기록을 만들 수도 없습니다.
  await assert.rejects(call(b, 'game_state'), /연결된 데이터가 아니에요/);
  await q(`delete from auth.identities where provider_id = '509'`);
  await q('update auth.users set is_anonymous = true where id = $1', [a]);
  await assert.rejects(call(a, 'game_state'), /Discord로 로그인/);
});

it('메일로 만든 계정은 게스트가 아니고, 제한된 게스트는 로그인해도 제한된 채다', async () => {
  await assert.rejects(call(await user(false), 'game_state'), /Discord로 로그인/);
  const a = await user(); await call(a, 'game_state');
  await q(`update public.players set blocked = '시험' where user_id = $1`, [a]);
  await join(a, '520'); await call(a, 'game_state');
  await assert.rejects(call(a, 'game_draw', [1, randomUUID()]), /이용이 제한/);
});

it('온라인 대전은 게스트가 들어갈 수 없다', async () => {
  const a = await user(); await call(a, 'game_state');
  const n = (await call(a, 'game_draw', [1, randomUUID()])).items[0].n;
  await call(a, 'game_deck', [0, [n]]); await call(a, 'game_enhance', [n, 1]);      // 덱과 강화는 게스트도 합니다.
  const go = (id) => q(`select public.battle_api('join', $1) r`, [{ user: id, size: 31, deck: 0, count: 7, rules: 'x', seed: 1, wait: 30 }]);
  await assert.rejects(go(a), /온라인 대전을 하려면/);
  await join(a, '530'); await call(a, 'game_state');
  assert.equal((await go(a))[0].r.waiting, 1);
});

it('한 주소에서 하루 10명까지만 새로 생기고, 이미 있는 게스트와 로그인은 막지 않는다', async () => {
  await q('delete from game.doors where true');
  const from = (ip) => ({ 'cf-connecting-ip': ip, 'x-forwarded-for': '9.9.9.9' });
  const made = [];
  for (let i = 0; i < 10; i++) { const g = await user(); await call(g, 'game_state', [], from('1.2.3.4')); made.push(g); }
  const late = await user();
  await assert.rejects(call(late, 'game_state', [], from('1.2.3.4')), (e) => e.code === 'PT429' && /게스트를 더 만들 수 없어요/.test(e.message));
  assert.equal((await q('select count(*)::int c from public.players where user_id = $1', [late]))[0].c, 0);
  await call(made[0], 'game_state', [], from('1.2.3.4'));
  const d = await user(false); await join(d, '540'); await call(d, 'game_state', [], from('1.2.3.4'));
  await call(late, 'game_state', [], from('1.2.3.5'));
  // 집 하나가 쓰는 IPv6 주소들은 하나로 봅니다.
  for (let i = 0; i < 10; i++) await call(await user(), 'game_state', [], from(`2001:db8:1:2::${i + 1}`));
  await assert.rejects(call(await user(), 'game_state', [], from('2001:db8:1:2:ffff::1')), /게스트를 더 만들 수 없어요/);
  await call(await user(), 'game_state', [], from('이상한 값'));
  // 주소는 알아볼 수 없게 적고, 다음 날 지웁니다.
  assert.ok((await q('select who from game.doors')).every((x) => x.who === 'all' || /^[0-9a-f]{32}$/.test(x.who)));
  await q('update game.doors set day = day - 1 where true');
  await call(await user(), 'game_state', [], from('1.2.3.4'));
  assert.equal((await q('select count(*)::int c from game.doors'))[0].c, 2);
  await q(`update game.doors set n = 1000 where who = 'all'`);
  await assert.rejects(call(await user(), 'game_state'), /게스트를 더 만들 수 없어요/);
});

it('게스트의 소식은 디스코드에 쌓이지 않고, 로그인하면 역할을 한 번 챙긴다', async () => {
  await q('delete from game.doors where true');
  await q(`update game.bot set data = '{"guild_id": "1"}' where id`);
  await q('delete from game.outbox where true');
  const a = await user(); await call(a, 'game_state');
  await q('update public.players set photon = 1000000, pity5 = 306 where user_id = $1', [a]);
  await call(a, 'game_draw', [1, randomUUID()]);
  assert.deepEqual(await q('select kind from game.outbox'), []);
  await join(a, '550'); await call(a, 'game_state'); await call(a, 'game_state');
  assert.deepEqual(await q('select kind from game.outbox'), [{ kind: 'role' }]);
  assert.ok((await q(`select public.bot_api('stats') r`))[0].r.guests > 0);
  assert.ok((await q(`select public.bot_api('suspects') r`))[0].r.every((x) => x.discord));
});
