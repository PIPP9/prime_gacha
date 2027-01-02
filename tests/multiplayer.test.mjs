import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { LocalMatch, sample } from '../js/battle/session.js';
import { createField, SIZES } from '../js/battle/rules/field.js';
import { check, createMatch, inZone, place, resolve, stepCost, withdraw } from '../js/battle/rules/match.js';
import { intro, View, report } from '../js/battle/rules/view.js';
import { deploy, plan, planAsync } from '../js/battle/rules/ai.js';
import { Orders } from '../js/battle/orders.js';
import { freeze, thaw } from '../battle/state.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const deck = sample(pool).map((i) => [i, 3, 1]);
const seed = 3011;

test('4인전은 동일한 사각 필드의 네 모서리, 3인전은 모든 규모에서 연결된 삼각형', () => {
  const square = createField(0, seed), four = createField(0, seed, 4);
  for (const key of ['h', 'hole', 'num', 'str', 'land', 'weather']) assert.deepEqual(four[key], square[key]);
  for (const F of [four, ...SIZES.map((_, k) => createField(k, seed, 3))]) {
    const { n, N, zones, size, hole } = F;
    assert.equal(new Set(zones.flat()).size, F.players * size.depth ** 2);
    zones.forEach((l, s) => assert.ok(l.every((i) => inZone(F, s, i) && !hole[i] && !F.h[i])));
    if (F.players === 4) continue;
    const play = N - hole.reduce((a, v) => a + v, 0);
    assert.ok(play / N > 0.39 && play / N < 0.47);
    const seen = new Set([zones[0][0]]);
    for (const i of seen) for (const j of [i - 1, i + 1, i + n, i - n]) {
      const w = stepCost(F, i, j, () => false, false);
      if (w && w <= 2) seen.add(j);
    }
    assert.equal(seen.size, play);
    assert.equal(zones[0][0] % n, (n - 1) / 2);
    assert.equal(zones[1][0] % n, 0);
    assert.equal(zones[2][0] % n, n - 1);
  }
});

for (const players of [3, 4]) test(`${players}인전 자동 배치부터 종료까지 모든 진영이 자기 보고로만 진행한다`, async () => {
  const m = new LocalMatch(pool, { players, deck, seed, level: 2 });
  const v = m.view(), all = v.units.filter(Boolean);
  all[0].at = v.F.zones[v.side][0];
  const spots = deploy(v, seed, true);
  assert.equal(spots[all[0].id], all[0].at);
  assert.equal(new Set(Object.values(spots)).size, v.F.size.deck);
  v.apply(await m.ready(spots));
  const { M } = m;
  assert.ok(M.units.every((u) => inZone(M.F, u.side, u.at)));
  assert.ok(m.bots.every((bot) => !bot || (v.F === bot.F && bot.vis !== v.vis)));
  assert.equal(v.enemies.length, 0);
  for (let t = 1; !v.result; t++) {
    assert.ok(t <= v.F.size.turns);
    const moves = await planAsync(v);
    const valid = check(M, v.side, moves);
    assert.equal(valid.size, v.team.length);
    for (const o of moves) {
      const c = valid.get(o.u);
      assert.deepEqual(c.path, o.path || []);
      assert.equal(c.leap, o.leap ?? -1);
      assert.equal(c.hit, o.hit ?? -1);
      assert.equal(c.skill, o.skill || '');
    }
    const d = await m.send(moves);
    v.apply(d);
    for (const [s, bot] of m.bots.entries()) {
      const w = bot || v;
      assert.deepEqual(w.own, M.known[s].own);
      assert.ok(w.enemies.every((u) => w.vis[u.at]));
    }
    if (t === 2) {
      const decks = M.known.map((_, s) => M.units.filter((u) => u.side === s).map((u) => [u.i, u.lv, u.st]));
      const saved = thaw(pool, { seed, size: 0, turn: M.turn, phase: M.phase, state: freeze(M) }, decks);
      assert.deepEqual(report(saved, v.side), report(M, v.side));
    }
  }
  assert.equal(v.result.score.length, players);
  assert.equal(v.result.winner, M.result.win);
  assert.equal(v.score[0], v.result.score[v.side]);
});

test('나머지 자동은 지정한 경로와 명령을 유지하며 취소된 계산은 제출하지 않는다', async () => {
  const m = new LocalMatch(pool, { players: 4, deck, seed });
  const v = m.view();
  v.apply(await m.ready(deploy(v)));
  const orders = new Orders(v);
  const [u] = v.team;
  const fixed = [{ u: u.id, path: [v.walk(u).keys().next().value], hold: true }];
  const extra = plan(v, 2, fixed);
  assert.deepEqual(extra, await planAsync(v, 2, fixed));
  assert.equal(await planAsync(v, 2, fixed, () => false), null);
  for (const o of extra) {
    assert.notEqual(o.u, u.id);
    assert.ok(!o.path?.includes(fixed[0].path[0]) && o.leap !== fixed[0].path[0]);
  }
  orders.hold(u);
  orders.fill(plan(v));
  assert.deepEqual(orders.send().find((o) => o.u === u.id), { u: u.id, hold: true });
});

test('최종 판정은 탈락자를 제외하고 선두끼리만 무승부 처리한다', () => {
  const M = createMatch({ pool, k: 0, seed, decks: Array(4).fill(deck.slice(0, 1)) });
  place(M, [{}, {}, {}, {}]);
  withdraw(M, [1]);
  assert.equal(M.result, null);
  M.F.str.fill(250);
  M.units[2].hp--;
  M.turn = M.F.size.turns;
  resolve(M, [[], [], [], []]);
  assert.deepEqual(M.result.tied, [0, 3]);
  assert.deepEqual(M.known.map((_, s) => report(M, s).result.win), [-1, 0, 0, -1]);
  const v = new View(pool, intro(M, 2));
  v.own[0] = 4;
  assert.equal(v.sideAt(0), 3);
});
