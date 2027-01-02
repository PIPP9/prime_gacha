// 대전 화면의 안내(획득 가능, N 부족)가 실제로 펼쳐진 턴과 같은지 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { rng } from '../js/battle/rules/num.js';
import { SIZES } from '../js/battle/rules/field.js';
import { createMatch, place, resolve, might } from '../js/battle/rules/match.js';
import { View, intro, report } from '../js/battle/rules/view.js';
import { deploy, plan } from '../js/battle/rules/ai.js';
import { SKILLS } from '../js/battle/rules/skills.js';
import { Orders } from '../js/battle/orders.js';
import { mightAt } from '../js/battle/forecast.js';
import { SKILLS as WORDS, RELATIONS, kindName, landmark } from '../js/battle/words.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const C = (x, y, n = 31) => y * n + x;
const clean = (o) => ({ path: [], leap: -1, hit: -1, skill: '', at: -1, ...o });

/** 평평한 필드에 내 소수 하나. 칸은 모두 12이고, 길 위의 수만 바꿔 봅니다. */
function one(num, { skills = [], str = 16, foe = C(28, 2), spot = C(5, 20) } = {}) {
  const M = createMatch({ pool, k: 0, seed: 1, decks: [[[pool.index.get('11'), 1, 0]], [[pool.index.get(num), 1, 0]]] });
  const { F } = M;
  F.h.fill(0); F.hole.fill(0); F.num.fill(12); F.str.fill(str); F.land.fill(0); F.weather = [];
  place(M, [{}, {}]);
  M.units[0].at = foe; M.units[1].at = spot; M.units[1].skills = skills;
  const V = new View(pool, intro(M, 1));
  Object.assign(V.F, { h: F.h, hole: F.hole, num: F.num, str: F.str, land: F.land, weather: [] });
  const sync = (ev) => { V.apply(report(M, 1, ev)); V.units[1].skills = skills; };
  sync();
  return { M, V, u: V.units[1], sync };
}
const turn = (t, list) => { const ev = resolve(t.M, [[{ u: 0, hold: true }], list]); t.sync(ev); return ev; };

test('지나는 길에 얻은 칸이 위력을 올려 주면, 마지막 칸도 얻는다고 말한다', () => {
  const t = one('613'), { V, u, M } = t, a = u.at;
  for (const d of [1, 2, 3]) M.F.num[a + d] = 613;
  M.F.str.fill(200); for (const d of [1, 2, 3]) M.F.str[a + d] = 5;
  const end = a + 4;
  M.F.str[end] = V.power(u) + 1;
  const o = new Orders(V);
  const before = o.outlook(u, end);
  assert.ok(V.worth(end) > V.power(u), '턴이 시작될 때의 위력으로는 모자란다');
  assert.equal(before.id, u.id, '그래도 가는 길에 오르므로 얻을 수 있다');
  assert.equal(o.tap(u, end), 'move');
  const r = o.outlook(u, end);
  assert.ok(r.sure && r.id === u.id && r.have >= r.need && r.have > V.power(u));
  assert.ok(o.marks(u).some(([i]) => i === end));
  turn(t, o.send());
  assert.equal(M.own[end], u.id + 1);
});

test('도약은 도중에 얻는 칸이 없으므로 지금 위력으로 견준다', () => {
  const t = one('613'), { V, u, M } = t;
  const o = new Orders(V), jump = V.jumps(u)[0];
  assert.ok(jump >= 0);
  M.F.str[jump] = V.power(u) + 1;
  assert.equal(o.tap(u, jump), V.walk(u).has(jump) ? 'move' : 'leap');
  const r = o.outlook(u, jump);
  if (!V.walk(u).has(jump)) { assert.equal(r.id, -1); assert.equal(r.need - r.have, 1); turn(t, o.send()); assert.equal(M.own[jump], 0); }
});

test('거르기는 그 턴부터, 투영은 멀수록 약하게, 저항은 얹어서 견준다', () => {
  const sieve = one('7919', { skills: ['sieve', 'echo'], str: 60 }), A = sieve.u.at;
  const o = new Orders(sieve.V);
  assert.equal(o.outlook(sieve.u, A + 2).id, -1);
  assert.ok(o.cast(sieve.u, 'sieve', A + 1));
  assert.equal(o.outlook(sieve.u, A + 2).need, 30);
  assert.equal(o.outlook(sieve.u, A + 2).id, sieve.u.id);

  const far = one('7919', { skills: ['cast'] }), P = far.V.power(far.u), spot = far.u.at + 6;
  far.M.F.str[spot] = P; far.M.F.str[spot + 1] = P - 1;
  const q = new Orders(far.V);
  q.cast(far.u, 'cast', spot);
  const r = q.outlook(far.u, spot);
  assert.ok(r.far && r.id === -1 && r.have === Math.floor(P * 0.7));
  turn(far, q.send());
  assert.equal(far.M.own[spot], 0);

  const foe = one('7919'), i = foe.u.at + 1;
  foe.M.own[i] = 1; foe.M.res[i] = 9; foe.M.dur[i] = 19; foe.M.units[0].cells.add(i); Object.assign(foe.M.known[1].own, { [i]: 1 }); foe.M.known[1].res[i] = 9; foe.sync();
  assert.equal(new Orders(foe.V).outlook(foe.u, i).need, 25);
});

test('공명체는 공명을 1.6배로 받은 위력으로 말한다', () => {
  const { u } = one('7919', { skills: ['choir'] });
  assert.equal(mightAt(u, 400), might({ ...u, sum: 400 }));
  assert.ok(mightAt(u, 400) > mightAt({ ...u, skills: [] }, 400));
});

const deck = (r, n) => Array.from({ length: n }, () => { const l = pool.byGrade[2 + r.int(4)]; return [l[r.int(l.length)], 1 + r.int(11), r.int(6)]; });
/** 상대가 가만히 있는 대전을 이어 가며, 내 행동의 예상과 결과를 모두 견줍니다. */
function compare(k, seed, turns) {
  const r = rng(seed), n = SIZES[k].deck;
  const M = createMatch({ pool, k, seed, decks: [deck(r, n), deck(r, n)] });
  const V = [0, 1].map((s) => new View(pool, intro(M, s)));
  place(M, V.map((v) => deploy(v, seed)));
  V.forEach((v, s) => v.apply(report(M, s)));
  let caps = 0, near = 0;
  for (let t = 0; t < turns && M.phase !== 'over'; t++) {
    const v = V[1], o = new Orders(v);
    o.fill(plan(v, 2));
    // 자동 상대가 잘 쓰지 않는 능력도 섞습니다.
    for (const u of v.team) for (const s of u.skills) if (SKILLS[s].kind === 'active' && !u.cool && r.real() < 0.6) { const R = v.skillReach(s), i = u.at + r.int(2 * R + 1) - R + (r.int(2 * R + 1) - R) * v.F.n; if (i >= 0 && i < v.F.N) o.cast(u, s, i); }
    for (const u of v.team) { const q = o.of(u); if (q) { q.hold = true; q.hit = -1; } else o.all.set(u.id, clean({ u: u.id, hold: true })); }
    for (const q of o.all.values()) if (q.skill === 'burst') { q.skill = ''; q.at = -1; }
    const f = o.forecast, stay = new Set(v.enemies.map((e) => e.at));
    // 걸어가는 안내도 견줍니다: 행동을 정하지 않은 셈 치고 본 길의 위력은, 그 길을 정했을 때와 같아야 합니다.
    const free = new Orders(v), u0 = v.team[r.int(v.team.length)];
    const walk = [...free.reach(u0)].filter(([i]) => !stay.has(i));
    for (const [i, w] of walk.slice(0, 12)) { free.clear(); assert.equal(free.tap(u0, i), 'move'); const x = free.outlook(u0, i); assert.ok(x.sure || v.mine(i) || v.gone(i) || v.seals.has(i)); if (x.sure && v.F.num[i]) { assert.equal(x.id === u0.id, w.take, `걷기 ${seed}/${t}/${i}`); near++; } }
    const ev = resolve(M, [M.units.filter((u) => !u.side).map((u) => ({ u: u.id, hold: true })), o.send()]);
    const real = new Map(ev.ticks.flatMap((x) => x.caps).filter(([, id]) => M.units[id].side).map(([i, id]) => [i, id]));
    // 보이지 않던 상대의 영역이나 유닛 때문에 달라진 칸은 뺍니다. 그것은 미리 알 수 없습니다.
    const blind = ev.ticks.some((x) => x.stops.length);
    const hidden = [...new Set([...real.keys(), ...f.got.keys()])].filter((i) => !v.vis[i]);
    if (!blind && !hidden.length) { assert.deepEqual(new Map([...f.got].sort((a, b) => a[0] - b[0])), new Map([...real].sort((a, b) => a[0] - b[0])), `필드 ${k} 씨앗 ${seed} 턴 ${t}`); caps += real.size; for (const u of M.units) if (u.side && u.alive && !v.seals.size && !M.seals.size && !ev.prep.length) assert.equal(f.end(v.units[u.id]), might(u)); }
    V.forEach((w, s) => w.apply(report(M, s, ev)));
  }
  return [caps, near];
}
test('자동으로 둔 대전에서 예상한 칸과 실제로 얻은 칸이 모두 같다', () => {
  let caps = 0, near = 0;
  for (let seed = 1; seed <= 12; seed++) { const [a, b] = compare(0, seed, 16); caps += a; near += b; }
  for (const seed of [21, 22]) { const [a, b] = compare(1, seed, 8); caps += a; near += b; }
  assert.ok(caps > 400 && near > 400, `견준 칸이 너무 적음: ${caps}, ${near}`);
});

test('다른 소수가 가기로 한 칸을 비켜 가며, 길은 늘 이어져 있다', () => {
  const M = createMatch({ pool, k: 1, seed: 3, decks: [deck(rng(3), 7), deck(rng(4), 7)] });
  const V = new View(pool, intro(M, 1));
  place(M, [{}, deploy(V, 3)]);
  V.apply(report(M, 1));
  const o = new Orders(V), [a, b] = V.team, r = rng(5);
  for (let t = 0; t < 120; t++) {
    o.clear();
    const A = [...o.options(a).walk.keys()]; o.tap(a, A[r.int(A.length)]);
    b.at = a.at + 1;
    const B = [...o.options(b).walk.keys()], to = B[r.int(B.length)];
    if (to === undefined || o.tap(b, to) !== 'move') continue;
    const { path } = o.of(b);
    assert.equal(path.at(-1), to);
    const more = [...o.options(b).more.keys()], next = more[r.int(more.length || 1)];
    if (next !== undefined) { o.tap(b, next); assert.equal(path.at(-1), next); }
    let from = b.at; for (const i of path) { assert.ok(V.cost(b, from, i), '끊긴 길'); from = i; }
    assert.ok(!path.includes(o.end(a)) && o.left(b) >= 0);
  }
});

test('화면의 글: 능력, 연관성, 도약, 명소에 빠진 이름이 없다', () => {
  for (const [id, s] of Object.entries(WORDS)) { assert.ok(s.name && s.desc.endsWith('요.'), id); assert.equal(s.kind, SKILLS[id].kind); }
  assert.ok(WORDS.cast.desc.includes(`${SKILLS.cast.fade * 100}%`) && WORDS.burst.desc.includes(`${SKILLS.burst.rate * 100}%`) && WORDS.echo.desc.includes(`${SKILLS.echo.rate * 100}%`) && WORDS.mirror.desc.includes(`${SKILLS.mirror.rate * 100}%`));
  assert.ok(WORDS.root.desc.includes(`${SKILLS.root.rate}배`) && WORDS.choir.desc.includes(`${SKILLS.choir.rate}배`) && WORDS.seal.desc.includes(`${SKILLS.seal.turns}턴`) && WORDS.sieve.desc.includes(`${SKILLS.sieve.turns}턴`) && WORDS.veil.desc.includes(`${SKILLS.veil.turns}턴`) && WORDS.eye.desc.includes(`${SKILLS.eye.plus}칸`));
  const B = one('613').u.bond;
  for (let n = 1; n < 10000; n++) for (const t of B.of(n)) assert.ok(RELATIONS[t.id]);
  assert.equal(landmark(220), '284의 친화수'); assert.equal(landmark(12), undefined); assert.ok(kindName('fib') && kindName('rep'));
});
