// 온라인 대전의 심판(battle/)을 진짜 데이터베이스 함수와 이어 돌려 봅니다. PGlite가 없으면 데이터베이스 부분은 건너뜁니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Pool } from '../js/core/pool.js';
import { createMatch, place, resolve, RULES } from '../js/battle/rules/match.js';
import { View, intro, report } from '../js/battle/rules/view.js';
import { deploy, plan } from '../js/battle/rules/ai.js';
import { SIZES } from '../js/battle/rules/field.js';
import { freeze, thaw } from '../battle/state.js';
import { createJudge, tidy } from '../battle/app.js';
import { SUPABASE } from './supabase.mjs';

const { PGlite } = await import('@electric-sql/pglite').catch(() => ({}));
const it = (name, fn) => test(name, { skip: PGlite ? false : 'PGlite가 없습니다' }, fn);
const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const at = (n) => pool.index.get(String(n));
const deck = (l) => l.map((n) => [at(n), 3, 1]);

test('적었다가 되살린 대전은 그대로 이어진다', () => {
  for (const k of [0, 1]) {
    const decks = [deck([8191, 65537, 2, 97, 1009, 127, 257]), deck([31337, 233, 1597, 17, 919, 104729, 37])].map((d) => d.slice(0, SIZES[k].deck));
    const A = createMatch({ pool, k, seed: 777, decks });
    let B = createMatch({ pool, k, seed: 777, decks });
    const V = [0, 1].map((s) => new View(pool, intro(A, s)));
    const spots = V.map((v) => deploy(v, 5));
    place(A, spots); place(B, spots);
    V.forEach((v, s) => v.apply(report(A, s)));
    for (let t = 0; t < 14 && !A.result; t++) {
      const orders = V.map((v) => plan(v));
      B = thaw(pool, { size: k, seed: 777, turn: B.turn, phase: B.phase, state: JSON.parse(JSON.stringify(freeze(B))) }, decks);
      const a = resolve(A, orders), b = resolve(B, orders);
      for (const s of [0, 1]) assert.deepEqual(JSON.parse(JSON.stringify(report(B, s, b))), JSON.parse(JSON.stringify(report(A, s, a))));
      V.forEach((v, s) => v.apply(report(A, s, a)));
    }
    const size = JSON.stringify(freeze(A)).length;
    assert.ok(size < 60000, `상태 ${size}바이트`);
  }
});

test('모르는 모양의 행동은 지운다', () => {
  const S = SIZES[0];
  assert.deepEqual(tidy('play', [{ u: 1, path: [1, 2, 'x', -4, 9999999, 3.5], dmg: 999, power: 999 }, { u: 'a' }, null, { u: 2, skill: 'drop table', at: 3 }, { u: 3, hold: 'yes', hit: 2 }], S), [{ u: 1, path: [1, 2] }, { u: 2 }, { u: 3, hit: 2 }]);
  assert.equal(tidy('play', Array.from({ length: 99 }, (_, u) => ({ u: u % 60 })), S).length, S.deck);
  assert.deepEqual(tidy('place', { 0: 3, 1: -1, x: 4, 2: 1e9, __proto__: 1 }, S), { 0: 3 });
  assert.deepEqual(tidy('place', null, S), {});
  assert.deepEqual(tidy('play', 'x', S), []);
});

test('안내가 가리키는 심판은 지금의 심판과 같다', () => {
  const sha = readFileSync(new URL('../docs/ONLINE_BATTLE.md', import.meta.url), 'utf8').match(/prime_gacha\/([0-9a-f]{40})\/battle\/main\.js/)[1];
  const git = (...a) => execFileSync('git', a, { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try { git('cat-file', '-e', `${sha}^{commit}`); } catch { return; }      // 기록을 다 받지 않은 곳에서는 견줄 수 없습니다.
  assert.equal(git('diff', '--stat', sha, '--', 'battle', 'js/battle/rules', 'js/core/pool.js', 'js/core/grades.js'), '', '심판이 쓰는 파일을 고쳤으면 먼저 올리고, 안내의 주소를 그 커밋으로 바꿔 주세요');
});

// ── 데이터베이스와 함께 ──
let db, judge, clock = 0;
const people = {};
const q = async (s, p) => (await db.query(s, p)).rows;
const api = async (op, p) => (await db.transaction(async (t) => { await t.exec('set local role service_role'); return (await t.query('select public.battle_api($1, $2) as r', [op, JSON.stringify(p)])).rows[0]; })).r;
const person = async (name, nums) => {
  const id = randomUUID();
  await q('insert into auth.users values ($1, $2)', [id, {}]);
  await q('insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, $4)', [name, id, { full_name: name }, 'discord']);
  await db.transaction(async (t) => { await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id]); await t.exec('set local role authenticated'); await t.query('select public.game_state()'); });
  for (const n of nums) await q('insert into public.collection (user_id, n, copies) values ($1, $2, 1) on conflict do nothing', [id, String(n)]);
  await db.transaction(async (t) => { await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id]); await t.exec('set local role authenticated'); await t.query('select public.game_deck(0, $1)', [nums.map(String)]); });
  people[`token-${id}`] = { id, app_metadata: { providers: ['discord'] }, identities: [{ provider: 'discord' }], is_anonymous: false };
  return { id, token: `token-${id}` };
};
const net = async (url, { headers = {}, body } = {}) => {
  const say = (d, status = 200) => new Response(JSON.stringify(d), { status });
  if (url.endsWith('/auth/v1/user')) { const u = people[(headers.Authorization || '').slice(7)]; return u ? say(u) : say({ message: 'bad jwt' }, 401); }
  if (url.endsWith('/rpc/battle_api')) { const { p_op, p } = JSON.parse(body); await q('delete from game.pace'); try { return say(await api(p_op, p)); } catch (e) { return say({ message: e.message, code: e.code || 'P0001' }, 400); } }
  throw new Error(url);
};
const ask = async (who, p, more = {}) => { const r = await judge(new Request('https://x.test/battle', { method: 'POST', headers: { authorization: `Bearer ${who?.token || ''}`, origin: 'https://pipp9.github.io', ...more }, body: typeof p === 'string' ? p : JSON.stringify(p) })); return { status: r.status, ...(await r.json()) }; };
let a, b, c, match;

it('둘이 찾으면 대전이 열리고, 서로의 덱은 알려 주지 않는다', async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  await db.exec(readFileSync(new URL('../backend/schema.sql', import.meta.url), 'utf8'));
  judge = createJudge({ supabaseUrl: 'https://db.test', supabaseKey: 'sb_secret_x', fetch: net, pool, now: () => (clock += 1000), dice: () => 4242 });
  a = await person('가', [8191, 65537, 2, 97, 1009]); b = await person('나', [31337, 233, 1597, 17, 919]); c = { token: 'token-of-a-guest-0123456789' };
  people[c.token] = { id: randomUUID(), is_anonymous: true, app_metadata: { providers: [] }, identities: [] };
  assert.equal((await ask(a, { op: 'find', size: 0, deck: 0, rules: '옛 판' })).status, 409);
  const first = await ask(a, { op: 'find', size: 0, deck: 0, rules: RULES });
  assert.equal(first.waiting, 1);
  match = (await ask(b, { op: 'find', size: 0, deck: 0, rules: RULES })).match;
  assert.ok(match);
  const x = await ask(a, { op: 'open', match }), y = await ask(b, { op: 'open', match });
  assert.equal(x.phase, 'place'); assert.equal(x.name, '나'); assert.equal(y.name, '가');
  assert.deepEqual(x.intro.mine.map((u) => pool.nums[u[2]]), ['8191', '65537', '2', '97', '1009']);
  assert.equal(x.intro.foes, 5);
  for (const n of [31337, 233, 1597, 919]) assert.ok(!JSON.stringify(x).includes(`,${at(n)},`), '상대 덱이 새어 나갔습니다');
});

it('로그인하지 않았거나 Discord 계정이 아니거나 남의 대전이면 거절한다', async () => {
  assert.equal((await ask(null, { op: 'find', size: 0, deck: 0, rules: RULES })).status, 401);
  assert.equal((await ask({ token: 'forged-token-forged-token' }, { op: 'open', match })).status, 401);
  assert.equal((await ask(c, { op: 'find', size: 0, deck: 0, rules: RULES })).status, 401);
  const d = await person('다', [11, 13]);
  for (const op of ['open', 'pull', 'send', 'give']) { const r = await ask(d, { op, match, phase: 'place', turn: 0, orders: {} }); assert.ok(r.status >= 400, op); assert.ok(!r.intro && !r.report); }
  for (const bad of ['{', '{"op":"constructor"}', '{"op":"save"}', JSON.stringify({ op: 'open', match: "' or 1=1" }), JSON.stringify({ op: 'find', size: 9, deck: 0, rules: RULES })]) assert.ok((await ask(a, bad)).status >= 400, bad);
  assert.equal((await ask(a, 'x'.repeat(70000))).status, 413);
});

it('배치와 턴은 둘 다 내야 나아가고, 다시 보내거나 늦게 보낸 것은 결과를 바꾸지 못한다', async () => {
  const V = {}, ver = {};
  for (const [k, p] of [['a', a], ['b', b]]) { const o = await ask(p, { op: 'open', match }); V[k] = new View(pool, o.intro); ver[k] = o.ver; }
  const sp = { a: deploy(V.a, 2), b: deploy(V.b, 2) };
  const one = await ask(a, { op: 'send', match, ver: ver.a, phase: 'place', turn: 0, orders: sp.a });
  assert.equal(one.phase, 'place'); assert.equal(one.done, true); assert.ok(!one.report);
  await ask(a, { op: 'send', match, ver: ver.a, phase: 'place', turn: 0, orders: {} });          // 다시 보내도 처음 것이 남습니다.
  const two = await ask(b, { op: 'send', match, ver: ver.b, phase: 'place', turn: 0, orders: sp.b });
  assert.equal(two.phase, 'play'); assert.equal(two.turn, 1);
  const got = { a: await ask(a, { op: 'pull', match, ver: ver.a }), b: two };
  for (const k of 'ab') { V[k].apply(got[k].report); ver[k] = got[k].ver; }
  assert.deepEqual(Object.fromEntries(V.a.team.map((u) => [u.id, u.at])), sp.a);

  let turns = 0;
  while (!V.a.result && turns < 40) {
    const t = V.a.turn;
    const late = await ask(a, { op: 'send', match, ver: ver.a, phase: 'play', turn: t - 1, orders: plan(V.a) });
    assert.equal(late.ver, ver.a);                                                                  // 지난 턴의 행동은 버립니다.
    const x = await ask(a, { op: 'send', match, ver: ver.a, phase: 'play', turn: t, orders: plan(V.a) });
    assert.equal(x.ver, ver.a);
    const y = await ask(b, { op: 'send', match, ver: ver.b, phase: 'play', turn: t, orders: plan(V.b) });
    assert.equal(y.ver, ver.b + 1);
    const z = await ask(a, { op: 'pull', match, ver: ver.a });
    // 시야 밖의 적은 자리도 체력도 오지 않습니다.
    for (const u of z.report.units) if (u.s[1] !== V.a.side && u.at < 0) assert.equal(u.hp, -1);
    V.a.meet(z.report); V.a.apply(z.report); V.b.meet(y.report); V.b.apply(y.report);
    ver.a = z.ver; ver.b = y.ver; turns++;
    if (turns === 3) { const full = await ask(a, { op: 'open', match }); const W = new View(pool, full.intro); W.apply(full.report); assert.deepEqual([...W.own], [...V.a.own]); assert.deepEqual(W.score, V.a.score); }   // 새로 고침해도 이어집니다.
  }
  assert.ok(V.a.result && V.b.result);
  assert.equal(V.a.result.win + V.b.result.win, V.a.result.win < 0 ? -2 : 1);
  const s = await q('select user_id, win, lose, draw from public.battle_scores');
  assert.equal(s.length, 2); assert.equal(s.reduce((t, r) => t + r.win + r.lose + r.draw, 0), 2);

  // 남긴 기록만으로 처음부터 다시 돌리면 같은 결과가 나옵니다.
  const [row] = await q('select size, seed, decks, log, result from public.battles where id = $1', [match]);
  const M = createMatch({ pool, k: row.size, seed: row.seed, decks: row.decks.map((d) => d.map(([n, lv, st]) => [at(n), lv, st])) });
  for (const l of row.log) if (l.t === 0) place(M, [l.a, l.b]); else resolve(M, [l.a, l.b]);
  assert.deepEqual(JSON.parse(JSON.stringify(M.result)), row.result);
  assert.ok(JSON.stringify(row.log).length < 40000);
});

it('자리를 비우면 세 턴 뒤에 지고, 그만두면 바로 진다', async () => {
  const start = async () => { await ask(a, { op: 'find', size: 0, deck: 0, rules: RULES }); return (await ask(b, { op: 'find', size: 0, deck: 0, rules: RULES })).match; };
  let m = await start();
  let v = (await ask(a, { op: 'open', match: m })).ver, x;
  for (let k = 0; k < 6; k++) {
    await ask(a, { op: 'send', match: m, ver: v, phase: k ? 'play' : 'place', turn: k, orders: k ? [] : {} });
    await q(`update public.battles set until = now() - interval '5 seconds' where id = $1`, [m]);
    x = await ask(a, { op: 'pull', match: m, ver: v });
    v = x.ver;
    if (x.phase === 'over') break;
  }
  assert.equal(x.phase, 'over'); assert.equal(x.report.result.win, 1); assert.equal(x.report.result.why, 'gone');
  m = await start();
  const g = await ask(b, { op: 'give', match: m, ver: 1 });
  assert.equal(g.report.result.win, 0);
  assert.equal((await ask(a, { op: 'pull', match: m, ver: 1 })).report.result.win, 1);
  assert.equal((await ask(a, { op: 'find', size: 0, deck: 0, rules: RULES })).waiting, 1);          // 끝난 대전에 묶이지 않습니다.
  await ask(a, { op: 'leave' });
  assert.equal((await q('select count(*)::int as n from public.battle_queue'))[0].n, 0);
});

it('3·4인전은 인원별로 매칭하고 기권자와 탈락자를 기다리지 않으며 전적을 한 번만 센다', async () => {
  const users = await Promise.all(['봄봄', '여름', '가을', '겨울'].map((name) => person(name, [8191, 65537, 2, 97, 1009])));
  const join = (i, players) => ask(users[i], { op: 'find', players, size: 0, deck: 0, rules: RULES });
  for (const n of [1, 5, '3']) assert.equal((await join(0, n)).status, 400);
  assert.equal((await join(3, 4)).waiting, 1);
  assert.equal((await join(0, 3)).waiting, 1);
  assert.equal((await join(1, 3)).waiting, 2);
  const peek = async (s, m = null) => (await q('select game.peek($1, $2) as p', [users[s].id, m]))[0].p;
  assert.equal((await peek(3)).waiting, 1);
  const { match: m } = await join(2, 3);
  assert.equal((await peek(1)).match, m);
  assert.equal(await peek(3, m), null);
  assert.equal((await ask(users[3], { op: 'open', match: m })).status, 400);
  const open = (i, match) => ask(users[i], { op: 'open', match });
  const send = (s, match, turn, orders) => ask(users[s], { op: 'send', match, ver: 1 + turn, phase: turn ? 'play' : 'place', turn, orders });
  const give = (i, match) => ask(users[i], { op: 'give', match, ver: 1 });
  const pull = (i, match, ver) => ask(users[i], { op: 'pull', match, ver });
  const views = [];
  for (let i = 0; i < 3; i++) {
    const d = await open(i, m);
    assert.equal(d.intro.side, i);
    assert.equal(d.intro.players, 3);
    assert.equal(d.intro.foes, 10);
    assert.equal(d.names.length, 3);
    const v = new View(pool, d.intro);
    views.push(v);
    const result = await send(i, m, 0, deploy(v));
    assert.equal(result.turn, i === 2 ? 1 : 0);
  }
  for (let i = 0; i < 3; i++) {
    const r = (await pull(i, m, 1)).report;
    views[i].apply(r);
    assert.ok(views[i].team.every((u) => views[i].zone(u.at)));
    assert.deepEqual(r.score.slice(1), [-1]);
    assert.ok(views[i].enemies.every((u) => views[i].vis[u.at]));
  }
  await send(2, m, 1, plan(views[2]));
  await give(2, m);
  await send(1, m, 1, plan(views[1]));
  assert.deepEqual((await peek(0, m)).done, [false, true, true]);
  const next = await send(0, m, 1, plan(views[0]));
  assert.equal(next.turn, 2);
  assert.deepEqual(next.report.out, [2]);
  assert.equal((await open(1, m)).report.full, true);
  assert.deepEqual((await peek(1, m)).done, [false, false, true]);
  assert.equal((await join(2, 4)).waiting, 2);
  await send(1, m, 2, []);
  assert.equal((await send(0, m, 2, [])).turn, 3);
  await give(1, m);
  await give(1, m);
  assert.equal((await pull(0, m, 3)).report.result.win, 1);
  assert.equal((await pull(2, m, 1)).report.result.win, 0);
  assert.equal((await join(0, 4)).waiting, 3);
  const { match: f } = await join(1, 4);
  assert.ok(f && f !== m);
  assert.equal((await open(1, f)).intro.side, 3);
  await give(3, f);
  await send(2, f, 0, {});
  await send(0, f, 0, {});
  assert.deepEqual((await send(1, f, 0, {})).report.out, [0]);
  for (let t = 1; t <= 3; t++) {
    await send(1, f, t, []);
    await send(0, f, t, []);
    await q("update public.battles set until = now() - interval '5 seconds' where id = $1", [f]);
    const result = await pull(0, f, t + 1);
    if (t === 3) assert.deepEqual(result.report.out, [0, 1]);
  }
  assert.deepEqual((await peek(1, f)).done, [true, true, false, false]);
  const final = await give(0, f);
  assert.equal(final.phase, 'over');
  assert.equal((await pull(1, f, 1)).report.result.winner, 3);
  for (const [i, win, lose] of [[0, 1, 1], [1, 1, 1], [2, 0, 2], [3, 0, 1]]) {
    const [stats] = await q('select win, lose, draw from public.battle_scores where user_id = $1', [users[i].id]);
    assert.deepEqual(stats, { win, lose, draw: 0 });
  }
});
