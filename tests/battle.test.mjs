// 대전의 규칙(js/battle/rules). docs/BATTLE.md의 문장을 하나씩 확인합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { build } from '../tools/build-battle.mjs';
import { strength, lg, factor, draw, rng, LANDMARKS, LENGTHS } from '../js/battle/rules/num.js';
import { unit, base, bond, boost } from '../js/battle/rules/unit.js';
import { SIZES, createField, climb } from '../js/battle/rules/field.js';
import { SKILLS, skillsOf } from '../js/battle/rules/skills.js';
import { createMatch, place, resolve, check, might, resist, inZone, leapOf, canLeap, keyTest, team, score, resign } from '../js/battle/rules/match.js';
import { View, intro, report } from '../js/battle/rules/view.js';
import { deploy, plan } from '../js/battle/rules/ai.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const at = (n) => pool.index.get(String(n));
const C = (x, y, n = 31) => y * n + x;

/** 평평한 미니 필드에 유닛을 원하는 자리에 놓습니다. 모든 칸은 12(단단함 16)입니다. */
function arena(a, b, { str = 16 } = {}) {
  const M = createMatch({ pool, k: 0, seed: 1, decks: [a, b].map((l) => l.map(([n]) => [at(n), 1, 0])) });
  const { F } = M;
  F.h.fill(0); F.hole.fill(0); F.num.fill(12); F.str.fill(str); F.land.fill(0); F.weather = [];
  place(M, [{}, {}]);
  [...a, ...b].forEach(([, spot], id) => { M.units[id].at = spot; });
  for (const u of M.units) { u.bits = new Uint16Array(10000); u.skills = []; }
  refresh(M);
  return M;
}
const refresh = (M) => { M.turn--; const t = M.units.map((u) => [u, u.at]); const hold = M.units.map((u) => ({ u: u.id, hold: true })); const keep = { own: M.own.slice(), res: M.res.slice(), dur: M.dur.slice() }; resolve(M, [hold, hold]); M.own.set(keep.own); M.res.set(keep.res); M.dur.set(keep.dur); for (const [u, i] of t) { u.at = i; u.cells.clear(); u.sum = 0; } M.phase = 'play'; M.result = null; M.lead = [0, 0]; };
const own = (M, id, cells, res = 5) => { for (const i of cells) { M.own[i] = id + 1; M.res[i] = res; M.dur[i] = 10 + res; M.units[id].cells.add(i); } };
const go = (M, a = [], b = []) => resolve(M, [a, b]);
const hold = (id) => ({ u: id, hold: true });

test('칸의 단단함: 잘게 쪼개지는 수는 무르고 소수는 단단하다', () => {
  assert.equal(strength(360), 24); assert.equal(strength(359), 33); assert.equal(strength(1), 8);
  assert.ok(Math.abs(lg(10) - Math.log2(10)) < 1e-6);
  for (const n of [360, 997, 9999]) assert.equal(factor(n).reduce((t, [p, k]) => t * p ** k, 1), n);
  const cubes = (n, k) => [...String(n)].reduce((t, d) => t + (+d) ** k, 0) === n;
  for (const n of [153, 370, 371, 407]) assert.ok(cubes(n, 3));
  for (const n of [1634, 8208, 9474]) assert.ok(cubes(n, 4));
  const sigma = (n) => { let t = 0; for (let d = 1; d < n; d++) if (n % d === 0) t += d; return t; };
  for (const n of [6, 28, 496, 8128]) assert.equal(sigma(n), n);
  assert.deepEqual([sigma(220), sigma(284), sigma(1184), sigma(1210)], [284, 220, 1210, 1184]);
  assert.equal([2, 3, 5, 7, 11, 13, 17].reduce((t, p) => t + p * p, 0), 666);
  for (const n of Object.keys(LANDMARKS)) assert.ok(+n <= 9999);
  const r = rng(1), c = [0, 0, 0, 0];
  for (let i = 0; i < 20000; i++) c[String(draw(r)).length - 1]++;
  c.forEach((v, k) => assert.ok(Math.abs(v / 20000 - LENGTHS[k]) < 0.015));
});

test('큰 소수의 표가 지금의 소수 목록과 같다', () => assert.equal(readFileSync(new URL('../js/battle/rules/big.js', import.meta.url), 'utf8'), build()));

test('모든 소수가 쓸 수 있는 유닛이 되고, 등급이 높을수록 위력의 가운데 값이 높다', () => {
  const mids = pool.byGrade.map((l) => { const a = l.map((i) => base(pool, i).power).sort((x, y) => x - y); return a[a.length >> 1]; });
  mids.forEach((v, g) => assert.ok(!g || v > mids[g - 1], `${mids}`));
  for (let i = 0; i < pool.size; i++) {
    const u = unit(pool, i);
    for (const k of ['power', 'atk', 'hp', 'move', 'range', 'vision']) assert.ok(Number.isInteger(u[k]) && u[k] > 0, `${u.n} ${k} ${u[k]}`);
    assert.ok(u.ratio > 0.15 && u.ratio < 0.5 && u.move <= 5 && u.range <= 5 && u.vision <= 8);
    if (u.leap && +u.n < 1e5) assert.equal(u.leap[0] ** 2 + u.leap[1] ** 2, +u.n);
    assert.equal(!!u.leap, u.n !== '2' && +u.n.slice(-2) % 4 === 1);
  }
});

test('강화와 겹침은 능력치를 바꾸지 않고, 어떤 모습인지만 함께 전한다', () => {
  for (const n of [7, 613, 8191]) { const a = unit(pool, at(n)), b = unit(pool, at(n), 11, 5); assert.deepEqual({ ...b, lv: 1, st: 0 }, a); assert.deepEqual([b.lv, b.st], [11, 5]); }
  const M = createMatch({ pool, k: 0, seed: 1, decks: [[[at(7), 11, 5]], [[at(7), 1, 0]]] });
  assert.deepEqual([M.units[0].power, M.units[0].atk, M.units[0].full], [M.units[1].power, M.units[1].atk, M.units[1].full]);
  // 심판이 아직 옛 판(규칙 2)이면 판을 적어 보내지 않고, 화면은 그때의 비율로 셉니다.
  const now = new View(pool, intro(M, 0)), { v, ...old } = intro(M, 0), was = new View(pool, old);
  assert.ok(v && now.units[0].power === M.units[0].power);
  assert.ok(Math.abs(was.units[0].power / base(pool, at(7)).power - 1.44) < 0.03);
});

test('특수 능력은 성좌부터이고, 특이점부터는 단발과 지속을 하나씩 가진다', () => {
  const count = {};
  for (let i = 0; i < pool.size; i++) {
    const s = skillsOf(pool, i);
    assert.equal(s.length, Math.min(2, Math.max(0, pool.grade[i] - 3)));
    if (s.length === 2) assert.deepEqual(s.map((k) => SKILLS[k].kind), ['active', 'passive']);
    for (const k of s) count[k] = (count[k] || 0) + 1;
  }
  for (const k of Object.keys(SKILLS)) assert.ok(count[k] > 2, `${k} ${count[k]}`);
});

test('연관성: 드문 관계일수록 공명이 크다', () => {
  const b = bond(pool, at(7));
  assert.deepEqual(b.of(14).map((x) => x.id), ['multiple']);
  assert.deepEqual(b.of(6).map((x) => x.id), ['divisor']);          // 7 − 1
  assert.deepEqual(b.of(8).map((x) => x.id), ['divisor']);          // 7 + 1
  assert.ok(b.of(16).some((x) => x.id === 'sum'));
  assert.ok(bond(pool, at(97)).weight.multiple > b.weight.multiple);
  assert.ok(bond(pool, at(31337)).of(313).some((x) => x.id === 'digits'));
  assert.equal(b.bits[14], b.weight.multiple);
  const giant = bond(pool, pool.size - 1);
  assert.equal(giant.weight.multiple, 0);
  assert.deepEqual([0, 80, 240, 560].map(boost), [0, 4, 8, 12].map((v, k) => (k ? v - (boost(80 * (2 ** k - 1)) < v ? 1 : 0) : v)));
});

test('필드: 같은 씨앗이면 같고, 180도 돌려도 같으며, 가장 느린 유닛도 상대 진영까지 간다', () => {
  for (const [k, seeds] of [[0, 30], [1, 8], [2, 2], [5, 1]]) for (let s = 1; s <= seeds; s++) {
    const F = createField(k, s * 977), { n, N, h, hole, size } = F;
    if (s === 1) assert.deepEqual(createField(k, 977).num, F.num);
    for (let i = 0; i < N; i++) { assert.equal(h[i], h[N - 1 - i]); assert.equal(hole[i], hole[N - 1 - i]); assert.ok(F.num[i] >= 1 && F.num[i] <= 9999); }
    for (let i = 0; i < n * size.depth; i++) assert.ok(!hole[i] && !h[i]);
    const seen = new Uint8Array(N), q = [0]; seen[0] = 1;
    for (let p = 0; p < q.length; p++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = (q[p] % n) + dx, y = Math.floor(q[p] / n) + dy, j = y * n + x; if (x < 0 || y < 0 || x >= n || y >= n || seen[j] || hole[j] || h[j] - h[q[p]] > 1) continue; seen[j] = 1; q.push(j); }
    for (let i = 0; i < N; i++) assert.ok(hole[i] || seen[i], `갈 수 없는 칸 ${k} ${s} ${i}`);
  }
  assert.deepEqual([climb(0, 0), climb(0, 3), climb(3, 0), climb(1, 0)], [1, 4, 2, 1]);
});

test('배치: 정해진 깊이 안에만 놓이고, 비우거나 잘못 놓은 것은 무작위로 놓인다', () => {
  const M = createMatch({ pool, k: 0, seed: 3, decks: [[7, 11, 13, 17, 19], [2, 3, 5]].map((d) => d.map((n) => [at(n), 1, 0])) });
  assert.equal(M.units.length, 8);
  place(M, [{ 0: C(4, 2), 1: C(4, 2), 2: C(4, 20), 3: 'x' }, { 5: C(3, 28), 6: C(3, 1) }]);
  assert.equal(M.units[0].at, C(4, 2)); assert.equal(M.units[5].at, C(3, 28));
  for (const u of M.units) assert.ok(inZone(M.F, u.side, u.at));
  assert.equal(new Set(M.units.map((u) => u.at)).size, 8);
});

test('위력이 칸보다 높거나 같으면 얻고, 얻은 칸은 위력에 비례한 저항을 가진다. 못 얻어도 지나간다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(25, 25)]]);
  const u = M.units[0];
  M.F.str[C(6, 10)] = might(u); M.F.str[C(7, 10)] = might(u) + 1;
  const ev = go(M, [{ u: 0, path: [C(6, 10), C(7, 10), C(8, 10)] }], [hold(1)]);
  assert.equal(u.at, C(8, 10));
  assert.deepEqual([6, 7, 8].map((x) => M.own[C(x, 10)]), [1, 0, 1]);
  assert.equal(M.res[C(6, 10)], resist(u)); assert.equal(M.dur[C(6, 10)], 10 + resist(u));
  assert.equal(ev.ticks.filter((t) => t.moves.length).length, 3);
  assert.equal(M.own[C(25, 25)], 2);                          // 가만히 있어도 선 자리는 얻습니다.
});

test('빼앗으려면 저항까지 넘어야 한다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(25, 25)]]);
  const p = might(M.units[0]);
  own(M, 1, [C(6, 10)], p - 16 + 1); own(M, 1, [C(7, 10)], p - 16);
  go(M, [{ u: 0, path: [C(6, 10), C(7, 10)] }], [hold(1)]);
  assert.equal(M.own[C(6, 10)], 2); assert.equal(M.own[C(7, 10)], 1);
  assert.equal(M.units[1].cells.has(C(7, 10)), false);
});

test('공명: 이어진 수를 얻으면 강해지고, 잃으면 사라진다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(8, 10)]]);
  const u = M.units[0];
  u.bits[14] = 200; M.F.num[C(6, 10)] = 14;
  const was = might(u);
  go(M, [{ u: 0, path: [C(6, 10), C(5, 11)] }], [hold(1)]);
  assert.equal(might(u), was + boost(200));
  M.units[1].power = 99;
  go(M, [hold(0)], [{ u: 1, path: [C(7, 10), C(6, 10)] }]);
  assert.equal(M.own[C(6, 10)], 2); assert.equal(might(u), was);
});

test('이동: 걸음이 모자라거나 이어지지 않은 길은 거기서 끊긴다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(25, 25)]]);
  const mv = M.units[0].move;
  const line = Array.from({ length: 9 }, (_, k) => C(6 + k, 10));
  assert.equal(check(M, 0, [{ u: 0, path: line }]).get(0).path.length, mv);
  assert.deepEqual(check(M, 0, [{ u: 0, path: [C(7, 10)] }]).get(0).path, []);
  M.F.h[C(6, 10)] = mv; assert.deepEqual(check(M, 0, [{ u: 0, path: line }]).get(0).path, []);   // 오르는 값 1 + 이동
  M.F.h[C(6, 10)] = mv - 1; assert.equal(check(M, 0, [{ u: 0, path: line }]).get(0).path.length, 1);
  M.F.h.fill(0); M.F.hole[C(6, 10)] = 1;
  assert.deepEqual(check(M, 0, [{ u: 0, path: line }]).get(0).path, []);
  assert.deepEqual(check(M, 0, [{ u: 0, path: [C(6, 11)] }]).get(0).path, []);                    // 낭떠러지의 모서리
  assert.equal(check(M, 1, [{ u: 0, path: [C(5, 11)] }]).size, 0);                                // 남의 유닛
  for (const bad of [null, 'x', [null], [{ u: '0' }], [{ u: 99 }], [{ u: 0, path: ['a', {}, NaN] }], [{ u: 0, leap: 1e9, hit: -4, skill: 'burst', at: 3 }]]) { const c = check(M, 0, bad).get(0); assert.ok(!c || (!c.path.length && c.leap < 0 && c.hit < 0 && !c.skill)); }
});

test('동시 이동: 같은 칸은 위력이 높은 쪽, 비기면 둘 다 멈추고, 마주 보고 바꾸려 하면 부딪힌다', () => {
  const both = (pa, pb, to = [C(6, 10), C(6, 10)], spots = [C(5, 10), C(7, 10)]) => { const M = arena([[7, spots[0]]], [[11, spots[1]]]); M.units[0].power = pa; M.units[1].power = pb; go(M, [{ u: 0, path: [to[0]], hold: true }], [{ u: 1, path: [to[1]], hold: true }]); return M.units.map((u) => u.at); };
  assert.deepEqual(both(40, 30), [C(6, 10), C(7, 10)]);
  assert.deepEqual(both(30, 40), [C(5, 10), C(6, 10)]);
  assert.deepEqual(both(40, 40), [C(5, 10), C(7, 10)]);
  assert.deepEqual(both(40, 30, [C(6, 10), C(5, 10)], [C(5, 10), C(6, 10)]), [C(5, 10), C(6, 10)]);
  const M = arena([[7, C(5, 10)], [13, C(6, 10)]], [[11, C(25, 25)]]);
  go(M, [{ u: 0, path: [C(6, 10)] }, { u: 1, path: [C(7, 10)] }], [hold(2)]);                      // 앞이 비켜나면 따라 들어갑니다.
  assert.deepEqual(M.units.slice(0, 2).map((u) => u.at), [C(6, 10), C(7, 10)]);
  const Q = arena([[7, C(5, 10)], [13, C(6, 10)]], [[11, C(25, 25)]]);
  go(Q, [{ u: 0, path: [C(6, 10)] }, hold(1)], [hold(2)]);
  assert.equal(Q.units[0].at, C(5, 10));
});

test('도약: 제곱합만큼, 또는 알맞은 수로만, 보이는 칸으로만', () => {
  const M = arena([[5, C(10, 10)], [13, C(20, 10)]], [[11, C(25, 25)]]);
  const { F } = M;
  assert.deepEqual(leapOf(F, M.units[0]), [1, 2]);
  const can = (id, to) => canLeap(F, M.units[id], to, () => true, keyTest);
  assert.ok(can(0, C(11, 12)) && can(0, C(8, 9)) && !can(0, C(12, 12)));
  assert.ok(can(1, C(22, 13)) && !can(1, C(21, 11)));
  F.num[C(21, 12)] = 13; assert.ok(can(1, C(21, 12)));                                             // 피보나치 수
  F.num[C(21, 13)] = 14; assert.ok(!can(1, C(21, 13)));
  assert.ok(!canLeap(F, M.units[0], C(11, 12), () => false, keyTest));
  go(M, [{ u: 0, leap: C(11, 12) }, hold(1)], [hold(2)]);
  assert.equal(M.units[0].at, C(11, 12)); assert.equal(M.own[C(11, 12)], 1);
  for (let k = 0; k < SIZES.length; k++) { const v = leapOf({ size: SIZES[k] }, unit(pool, at(99989))); assert.ok(!v || v[1] <= SIZES[k].leap); }
});

test('직접 공격은 저항이 낮은 영역부터 내구도를 깎고, 다 깎인 칸은 파괴된다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(6, 10)]]);
  const v = M.units[1];
  own(M, 1, [C(20, 20), C(21, 20)], 3); own(M, 1, [C(22, 20)], 1); own(M, 1, [C(6, 10)], 9);
  M.units[0].atk = 11 + 13 + 4; M.units[1].range = 0;
  const ev = go(M, [{ u: 0, hit: 1 }], [hold(1)]);
  assert.equal(M.own[C(22, 20)], -1);                                                               // 저항 1
  assert.equal([C(20, 20), C(21, 20)].filter((i) => M.own[i] === -1).length, 1);
  assert.equal(M.dur[C(20, 20)] + M.dur[C(21, 20)], 9);
  assert.equal(v.hp, v.full); assert.equal(ev.hits[0].cells.length, 3);
  // 파괴된 칸으로는 지나갈 수도, 얻을 수도 없습니다.
  M.units[0].at = C(22, 21);
  go(M, [{ u: 0, path: [C(22, 20)] }], [hold(1)]);
  assert.equal(M.units[0].at, C(22, 21)); assert.equal(M.own[C(22, 20)], -1);
});

test('영역이 없으면 체력이 깎이고, 체력이 다하면 파괴되며, 모두 파괴하면 이긴다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(6, 10)]], { str: 200 });
  const v = M.units[1]; v.hp = M.units[0].atk + 1;
  go(M, [{ u: 0, hit: 1 }], [hold(1)]);
  assert.equal(v.hp, 1); assert.equal(M.phase, 'play');
  const ev = go(M, [{ u: 0, hit: 1 }], [hold(1)]);
  assert.equal(v.alive, false); assert.deepEqual(ev.dead, [1]);
  assert.deepEqual([M.phase, M.result.win, M.result.why], ['over', 0, 'wipe']);
});

test('멀리 쏘는 유닛은 사정거리 안에서만 공격하고, 서로 동시에 친다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(8, 10)]], { str: 200 });
  const [a, b] = M.units;
  a.range = 3; b.range = 1;
  go(M, [{ u: 0, hit: 1 }], [{ u: 1, hit: 0 }]);
  assert.equal(b.hp, b.full - a.atk); assert.equal(a.hp, a.full);
  a.range = 1; b.at = C(6, 11); a.hp = b.hp = 1;
  go(M, [], []);                                                                                    // 아무 말 없어도 닿는 적을 칩니다.
  assert.equal(M.result.win, -1);
});

test('끝: 마지막 턴에는 영역이 넓은 쪽, 명소는 다섯 칸으로 친다', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(25, 25)]], { str: 200 });
  own(M, 0, [C(1, 1)]); M.F.land[C(1, 1)] = 1; own(M, 1, [C(1, 20), C(2, 20), C(3, 20), C(4, 20)]);
  assert.deepEqual([score(M, 0), score(M, 1)], [5, 4]);
  M.turn = M.F.size.turns;
  go(M, [hold(0)], [hold(1)]);
  assert.deepEqual([M.phase, M.result.win, M.result.why], ['over', 0, 'time']);
  const Q = arena([[7, C(5, 10)]], [[11, C(25, 25)]]); resign(Q, 0); assert.equal(Q.result.win, 1);
});

test('능력: 투영, 봉인, 체질, 가림막, 분해, 복원', () => {
  const M = arena([[7, C(5, 10)]], [[11, C(12, 10)]]);
  const [a, b] = M.units;
  const use = (skill, spot, more = {}) => { a.skills = [skill]; a.cool = 0; return go(M, [{ u: 0, skill, at: spot, ...more }], [hold(1)]); };
  use('cast', C(9, 10));
  assert.equal(M.own[C(9, 10)], 1); assert.equal(M.own[C(9, 11)], 1); assert.equal(a.cool, SKILLS.cast.wait);
  go(M, [{ u: 0, skill: 'cast', at: C(8, 14) }], [hold(1)]); assert.equal(M.own[C(8, 14)], 0);        // 쉬는 동안에는 못 씁니다.
  const sum = (a.bits[12] = 50, a.sum = a.cells.size * 50);
  use('seal', C(9, 10));
  assert.ok(a.sum < sum && M.seals.has(C(9, 10)));
  b.power = 99; go(M, [hold(0)], [{ u: 1, path: [C(11, 10), C(10, 10)] }]);
  assert.equal(b.at, C(11, 10)); assert.equal(M.own[C(10, 10)], 1);                                  // 들어올 수도 빼앗을 수도 없습니다.
  for (let t = 0; t < 3; t++) go(M, [hold(0)], [hold(1)]);
  assert.equal(M.seals.size, 0); assert.equal(a.sum, a.cells.size * 50);
  M.F.num[C(6, 14)] = 15; M.F.num[C(7, 14)] = 9; M.F.num[C(8, 14)] = 10;
  use('sieve', C(6, 14)); assert.ok(M.soft.has(C(6, 14)) && M.soft.has(C(7, 14)) && !M.soft.has(C(8, 14)));
  assert.ok(M.known[1].vis[C(11, 14)]); use('veil', C(9, 12)); assert.ok(!M.known[1].vis[C(9, 14)]);
  M.own[C(6, 13)] = -1; use('mend', C(6, 13)); assert.equal(M.own[C(6, 13)], 0);
  for (const i of [...b.cells]) { M.own[i] = 0; } b.cells.clear(); M.F.str.fill(200); M.seals.clear();
  const hp = b.hp; use('burst', C(10, 10)); assert.equal(b.hp, hp - Math.round((a.atk + ((might(a) - a.power) >> 1)) * SKILLS.burst.rate));
});

const deck = (r, n) => Array.from({ length: n }, () => { const l = pool.byGrade[r.int(6)]; return [l[r.int(l.length)], 1 + r.int(11), r.int(6)]; });
function battle(k, seed, each) {
  const r = rng(seed), n = SIZES[k].deck;
  const decks = [deck(r, n), deck(r, n)];
  const M = createMatch({ pool, k, seed, decks });
  const V = [0, 1].map((s) => new View(pool, intro(M, s)));
  const spots = V.map((v) => deploy(v, seed));
  place(M, spots);
  V.forEach((v, s) => v.apply(report(M, s)));
  const log = [];
  while (M.phase !== 'over') { const o = V.map((v) => plan(v)); log.push(o); const ev = resolve(M, o); V.forEach((v, s) => v.apply(JSON.parse(JSON.stringify(report(M, s, ev))))); each?.(M, ev, V); }
  return { M, log, spots, decks };
}

test('자동 대전이 끝까지 가고, 셈이 어긋나지 않으며, 숨긴 것이 새어 나가지 않는다', () => {
  for (const [k, seed] of [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5]]) {
    const { M, log, spots, decks } = battle(k, seed, (M, ev, V) => {
      const spotsNow = team(M, 0).concat(team(M, 1)).map((u) => u.at);
      assert.equal(new Set(spotsNow).size, spotsNow.length);
      for (const u of M.units) {
        let sum = 0;
        for (const i of u.cells) { assert.equal(M.own[i], u.id + 1); if (!M.seals.has(i)) sum += u.bits[M.F.num[i]]; }
        assert.equal(u.sum, sum);
      }
      for (const s of [0, 1]) {
        assert.deepEqual(V[s].vis, M.known[s].vis);
        const d = report(M, s, ev), hid = M.units.filter((u) => u.side !== s && u.alive && !M.known[s].vis[u.at]);
        for (const u of hid) { const x = d.units.find((y) => y.s[0] === u.id); assert.ok(!x || (x.at === -1 && x.hp === -1 && !('up' in x))); }
        for (const t of d.events.ticks) for (const [id, a, b] of t.moves) assert.ok(M.units[id].side === s || ev.seen[s][a] || ev.seen[s][b]);
        for (const [id] of d.events.ticks.flatMap((t) => t.caps).filter(([i]) => !ev.seen[s][i]).map(([, u]) => [u])) assert.equal(M.units[id].side, s);
        if (!M.result) assert.equal(d.score[1], -1);
        for (let p = 0; p < d.cells.length; p += 4) { const i = d.cells[p]; assert.ok(ev.seen[s][i] || M.known[s].own[i] >= -1); }
      }
      assert.ok(!JSON.stringify(intro(M, 0)).includes('foes":['));
    });
    // 남겨 둔 기록으로 다시 돌리면 같은 결과가 나옵니다.
    const R = createMatch({ pool, k, seed, decks });
    place(R, spots); for (const o of log) resolve(R, o);
    assert.deepEqual(R.result, M.result); assert.deepEqual(R.own, M.own);
  }
});

test('손짓: 한 손가락은 이동, 두 손가락은 기울이기와 벌리기, 누르기는 그대로', async () => {
  const { Hands } = await import('../js/battle/hands.js');
  const play = (steps) => { const log = []; const H = new Hands({ tap: () => log.push('tap'), move: () => log.push('move'), orbit: (x, y) => log.push('orbit', x, y), pinch: (k) => log.push(k > 1 ? 'pinch 멀리' : 'pinch 가까이') }); for (const [f, ...a] of steps) H[f](...a); return log.filter((x) => typeof x === 'string').filter((x, i, l) => x !== l[i - 1]); };
  // 손이 조금 떨려도 누른 것입니다. 여러 번 떨려 온 길이 길어도 마찬가지입니다.
  assert.deepEqual(play([['down', 1, [100, 100]], ...Array.from({ length: 20 }, (_, i) => ['move', 1, [100 + (i % 2) * 5, 102]]), ['up', 1]]), ['tap']);
  assert.deepEqual(play([['down', 1, [100, 100]], ...[8, 20, 40, 60].map((d) => ['move', 1, [100 + d, 100]]), ['up', 1]]), ['move']);
  assert.deepEqual(play([['down', 1, [100, 100]], ['up', 1, false]]), []);                                   // 취소된 손가락
  const two = [['down', 1, [150, 300]], ['down', 2, [250, 300]]], lift = [['up', 1], ['up', 2]];
  const both = (f) => [3, 9, 20, 45, 80].flatMap((d) => [1, 2].map((id) => ['move', id, f(id, d)]));
  for (const f of [(id, d) => [(id > 1 ? 250 : 150) + d, 300], (id, d) => [id > 1 ? 250 : 150, 300 - d], (id, d) => [(id > 1 ? 250 : 150) - d, 300 + d]]) assert.deepEqual(play([...two, ...both(f), ...lift]), ['orbit']);
  assert.deepEqual(play([...two, ...both((id, d) => [id > 1 ? 250 + d : 150 - d, 300]), ...lift]), ['pinch 가까이']);
  assert.deepEqual(play([...two, ...[5, 15, 32, 60].map((d) => ['move', 2, [250 + d, 300]]), ...lift]), ['pinch 가까이']);   // 하나는 짚고 하나만 벌리기
  // 빠르게 밀어 한 번에 크게 움직여도 벌리기로 잘못 보지 않습니다.
  assert.deepEqual(play([...two, ...[28, 70, 120].flatMap((d) => [1, 2].map((id) => ['move', id, [(id > 1 ? 250 : 150) + d, 300]])), ...lift]), ['orbit']);
  // 한 손가락을 먼저 떼어도 누른 것이 되지 않고, 남은 손가락은 문턱을 넘어야 밉니다.
  assert.deepEqual(play([...two, ...both((id, d) => [(id > 1 ? 250 : 150) + d, 300]), ['up', 1], ['move', 2, [334, 302]], ['up', 2]]), ['orbit']);
  // 마우스는 왼쪽이 돌리기, 오른쪽이 이동
  for (const [right, want] of [[false, 'orbit'], [true, 'move']]) assert.deepEqual(play([['down', 1, [9, 9], { mouse: true, right }], ['move', 1, [40, 9]], ['move', 1, [60, 9]], ['up', 1]]), [want]);
});

test('결과에 적는 수는 어느 편이든 내 것이 앞이고, 이긴 쪽 표시와 맞습니다', async () => {
  const { tally } = await import('../js/battle/ui/parts.js');
  const M = arena([[5, C(5, 5)], [7, C(6, 6)]], [[11, C(20, 20)]]);
  resign(M, 0);
  const seen = [0, 1].map((side) => { const V = new View(pool, intro(M, side)); V.apply(report(M, side)); return V; });
  for (const V of seen) { const [area, left] = tally(V); assert.deepEqual(area, V.score); assert.deepEqual(left, V.side ? [1, 2] : [2, 1]); assert.equal(V.result.win, V.side); }
});

test('결과 화면은 승패를 가른 까닭을 말한다', async () => {
  const { reason } = await import('../js/battle/ui/parts.js');
  const of = (result, side = 0) => reason({ side, result });
  assert.match(of({ win: 1, why: 'time', score: [120, 80], left: [3, 3], hp: [50, 60] }), /40점 높았/);
  assert.match(of({ win: 1, why: 'time', score: [80, 80], left: [3, 3], hp: [50, 60] }, 1), /체력이 상대보다 많았/);
  assert.match(of({ win: 0, why: 'time', score: [80, 80], left: [3, 3], hp: [50, 60] }), /체력이 상대보다 적었/);
  assert.match(of({ win: -1, why: 'time', score: [80, 80], left: [3, 3], hp: [60, 60] }), /모두 같았/);
  for (const why of ['wipe', 'lead', 'resign', 'gone']) for (const win of [0, 1]) assert.ok(of({ win, why, score: [9, 3], left: [1, 1] }).endsWith('요.') || win === 0);
});

test('공격은 움직이기 전에: 붙은 적은 맞기 전에 달아나지 못하고, 쓰러지면 움직이지 못합니다', () => {
  const near = () => arena([[5, C(10, 10)]], [[7, C(11, 10)]]);
  const go = (M, a, b) => resolve(M, [a.map((o) => ({ u: 0, ...o })), b.map((o) => ({ u: 1, ...o }))]);
  const M = near(), hp = M.units[1].hp;
  const ev = go(M, [{ hit: 1 }], [{ path: [C(12, 10), C(13, 10)] }]);
  assert.equal(ev.hits.filter((h) => h.from === 0).length, 1);
  assert.ok(M.units[1].hp < hp, '달아나는 적도 체력이 줄어야 합니다');
  assert.equal(M.units[1].at, C(13, 10));
  // 이동을 마쳐야 닿는 적은 이번 턴에 치지 못합니다.
  const F = arena([[5, C(10, 10)]], [[7, C(13, 10)]]);
  assert.equal(go(F, [{ hit: 1, path: [C(11, 10), C(12, 10)] }], [{}]).hits.length, 0);
  const D = near(); D.units[1].hp = 1;
  const x = go(D, [{}], [{ path: [C(12, 10)] }]);
  assert.deepEqual(x.dead, [1]);
  assert.ok(!x.ticks.some((t) => t.moves.some(([id]) => id === 1)) && D.own[C(12, 10)] === 0);
  assert.equal(x.hits.length, 2, '같은 순간의 공격은 쓰러지면서도 들어갑니다');
});

test('보호막은 규칙이 실제로 깎는 내구도이고, 상대의 것은 본 영역만 더합니다', async () => {
  const { covers, layers, LAYER } = await import('../js/battle/cover.js');
  const M = arena([[5, C(3, 3)]], [[7, C(4, 3)]]);
  for (const i of [C(4, 4), C(5, 3), C(28, 28)]) { M.own[i] = 2; M.res[i] = 9; M.dur[i] = 19; M.units[1].cells.add(i); }
  M.res[C(28, 28)] = 90; M.dur[C(28, 28)] = 100;
  const ev = resolve(M, [[], []]);
  const V = [0, 1].map((s) => { const v = new View(pool, intro(M, s)); v.apply(report(M, s)); return v; });
  const real = [...M.units[1].cells].reduce((t, i) => t + M.dur[i], 0);
  assert.equal(covers(V[1]).get(1), real);
  assert.ok(covers(V[0]).get(1) < real, '못 본 땅은 보호막에 드러나지 않습니다');
  const hit = ev.hits.find((h) => h.to === 1);
  assert.equal(hit.hp, 0);
  for (const s of [0, 1, LAYER, LAYER + 1, 612]) { const l = layers(s); assert.ok(Math.abs(l.under * LAYER + l.fill * LAYER - s) < 1e-9 && l.fill <= 1); }
});
