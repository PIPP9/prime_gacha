import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { Orders } from '../js/battle/orders.js';
import { PuzzleMatch, find } from '../js/battle/puzzle/match.js';
import { today, recent, daily, PERIOD, record, shareText } from '../js/battle/puzzle/daily.js';
import { CHAIN, LEAP, SIEVE, PUNCH } from '../js/battle/puzzle/boards.js';
import { solve, say } from './solve.mjs';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const base = Date.UTC(2027, 0, 2), day = (n) => today(base + n * 86400000);

test('한국 자정에 문제가 바뀌고 지난 날짜의 링크는 자정 뒤에도 같은 판을 연다', () => {
  const t = Date.UTC(2027, 0, 1, 15);
  assert.equal(today(t - 1), '20270101');
  assert.equal(today(t), '20270102');
  assert.deepEqual(recent(t), ['20270102', '20270101', '20261231', '20261230', '20261229', '20261228', '20261227']);
  assert.deepEqual(daily(day(0), t), daily(day(0), base + 86400000));
  for (const bad of ['20270103', '20260229', '20261232', '00000000', 'x', null]) assert.equal(daily(bad, t), null);
  const text = shareText(day(0), 3, 'https://example.org/game/?code=secret#draw');
  assert.ok(text.endsWith('https://example.org/game/?puzzle=20270102#battle'));
  assert.match(text, /3번째/);
  assert.doesNotMatch(text, /secret|397|→/);
});

test('첫 해결 기록이 유지되고 최근 한 주기만 보관한다', () => {
  let h = record({}, day(0), false);
  assert.deepEqual(h[day(0)], { tries: 1, first: 0 });
  h = record(h, day(0), true);
  h = record(h, day(0), false);
  h = record(h, day(0), true);
  assert.deepEqual(h[day(0)], { tries: 4, first: 2 });
  for (let n = 1; n <= PERIOD; n++) h = record(h, day(n), true);
  assert.equal(Object.keys(h).length, PERIOD); assert.equal(h[day(0)], undefined);
});

test('매일 다른 판을 주고 한 주기 뒤에 돌아온다', () => {
  const now = base + PERIOD * 86400000;
  const boards = Array.from({ length: PERIOD }, (_, n) => daily(day(n), now).map.join('/'));
  assert.equal(new Set(boards).size, 56);
  assert.equal(daily(day(PERIOD), now).map.join('/'), boards[0]);
});

for (const [k, boards] of [CHAIN, LEAP, SIEVE, PUNCH].entries()) {
  test(`오늘의 퍼즐 · ${daily(day(k), base + 4 * 86400000).name}의 모든 풀이를 실제 입력으로 검증한다`, async () => {
    assert.equal(boards.length, PERIOD / 4);
    for (const [i, row] of boards.entries()) {
      const P = daily(day(i * 4 + k), base + PERIOD * 86400000), answer = row.at(-1);
      const numbers = P.map.join(' ').split(' ').filter((s) => s !== '.');
      assert.equal(new Set(numbers).size, numbers.length);
      const { wins, total } = solve(pool, P);
      assert.ok(wins.length / total <= 0.11, P.day);
      const win = wins.find((w) => say(w.M, w.log) === answer);
      assert.ok(win, P.day);
      const m = new PuzzleMatch(pool, P), v = m.view(), orders = new Orders(v, true);
      v.meet(m.resume); v.apply(m.resume);
      assert.ok(find(v.F, P.mine[0].on) >= 0);
      for (const [action] of win.log) {
        orders.clear();
        const u = v.team[0];
        if (action.skill) assert.ok(orders.cast(u, action.skill, action.at));
        for (const at of action.path || []) assert.equal(orders.tap(u, at), 'move', P.day);
        if (action.leap >= 0) assert.equal(orders.tap(u, action.leap), 'leap', P.day);
        v.apply(await m.send(orders.send()));
      }
      assert.equal(v.result.win, 1, P.day);
    }
  });
}
