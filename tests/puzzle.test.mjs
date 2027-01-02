// 한 턴 퍼즐: 모든 행동을 해 보고, 답이 있으며 아무렇게나 해서는 풀리지 않는지 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { PUZZLES } from '../js/battle/puzzle/list.js';
import { PuzzleMatch, build, find } from '../js/battle/puzzle/match.js';
import { Orders } from '../js/battle/orders.js';
import { solve, say } from './solve.mjs';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url), 'utf8')));
const SOLVED = {};

for (const P of PUZZLES) test(`퍼즐 ${P.name}: 답이 있고, 우연히 풀리지 않는다`, () => {
  const nums = P.map.join(' ').split(/\s+/).filter((t) => t !== '.').map((t) => t.split('^')[0]);
  assert.equal(new Set(nums).size, nums.length, '같은 수를 두 번 적지 않습니다');
  for (const u of [...P.mine, ...(P.foes || [])]) assert.ok(find(build(pool, P).F, u.on) >= 0);
  const { total, wins } = solve(pool, P);
  assert.ok(wins.length > 0, '답이 없습니다. 소수의 능력치나 공명이 바뀌었는지 보세요');
  assert.ok(wins.length / total <= 0.11, `너무 쉽습니다: ${wins.length} / ${total}`);
  SOLVED[P.id] = [...new Set(wins.map((w) => say(w.M, w.log)))];
});
test('풀이에 적은 답이 정말 답이다', () => {
  const has = (id, ...l) => assert.ok(l.some((t) => SOLVED[id].some((s) => s.startsWith(t))), `${id}: ${SOLVED[id].slice(0, 5)}`);
  has('order', '91→4001'); assert.equal(SOLVED.order.length, 1);
  has('chain', '62→699→809→5193');
  has('leap', '9133→4472 / ⤳5338');
  has('sieve', 'sieve(9221) 293→9221→73→9679');
  has('punch', '85→21→51 / '); assert.ok(SOLVED.punch.every((s) => s.startsWith('85→21→51')));
  has('shield', '35→642→57 / 17→4440→72');
  has('pair', 'sieve(9319) ');
});
test('화면에서 누르는 그대로 풀린다: 칸을 누르면 지름길로만 가고, 다시 하면 처음으로 돌아간다', async () => {
  const P = PUZZLES[0], m = new PuzzleMatch(pool, P), V = m.view();
  V.meet(m.resume); V.apply(m.resume);
  const O = new Orders(V); O.plain = true;
  const u = V.team[0], at = (v) => find(V.F, v);
  assert.equal(O.outlook(u, at(4001)).id, -1, '곧장 가면 얻지 못한다고 알려 줍니다');
  assert.equal(O.tap(u, at(4001)), 'move'); assert.deepEqual(O.of(u).path, [at(4001)], '얻는 길을 대신 골라 주지 않습니다');
  O.drop(u); O.tap(u, at(91)); O.tap(u, at(4001)); assert.deepEqual(O.of(u).path, [at(91), at(4001)]);
  V.apply(await m.send(O.send()));
  assert.deepEqual([V.result.win, V.result.why], [1, 'puzzle']);
  V.apply(m.reset());
  assert.equal(V.result, null); assert.equal(V.team[0].at, u.at); assert.ok(!V.own.some((x) => x));
  O.clear(); O.tap(V.team[0], at(4001)); O.tap(V.team[0], at(91));
  V.apply(await m.send(O.send()));
  assert.equal(V.result.win, 0); assert.equal([...V.own].filter((x) => x > 0).length, 1);
});
