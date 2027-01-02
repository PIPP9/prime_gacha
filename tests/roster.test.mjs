import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { Lobby } from '../js/battle/lobby.js';
import { lineup } from '../js/battle/session.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const at = (n) => pool.index.get(String(n));

test('기본 덱을 검색해도 출전 명단은 그대로다', () => {
  const l = new Lobby({ pool, store: { pool } }), before = l.squad();
  l.query = '2';
  const found = l.list();
  assert.ok(found.length > 1);
  assert.equal(found[0], at(2));
  assert.ok(found.every((i) => pool.nums[i].includes('2')));
  l.query = '233'; l.role = l.unit(at(233)).role; l.grade = pool.grade[at(233)]; l.skill = 'sieve';
  assert.deepEqual(l.list(), [at(233)]);
  l.role = (l.role + 1) % 3;
  assert.deepEqual(l.list(), []);
  assert.deepEqual(l.squad(), before);
  l.clearFilters(); l.skill = 'leap';
  assert.deepEqual(l.list(), l.list().filter((i) => l.unit(i).leap || l.unit(i).key));
  assert.ok(l.list().includes(at(8191)));
  l.clearFilters();
  assert.equal(l.list().length, l.units.length);
});

test('소수를 모두 가지고 있어도 조건 검색 한 번에 보유 목록은 한 번만 읽는다', () => {
  let reads = 0;
  const all = pool.nums.map((_, i) => i);
  const store = { pool, server: true, s: { units: { 233: [1, 0, 1] } }, copies: () => 1,
    get owned() { reads++; return all; } };
  const l = new Lobby({ pool, store });
  const result = l.list();
  assert.equal(reads, 1);
  assert.equal(result.length, pool.size - 1);
  assert.ok(!result.includes(at(233)));
  l.query = pool.nums.at(-1);
  assert.deepEqual(l.list(), [all.at(-1)]);
});

test('정원이 차면 위력을 다시 계산하지 않고 빈 자리가 있으면 후보당 한 번만 계산한다', () => {
  let calls = 0;
  const options = { deck: [1, 2, 3], units: [0, 1, 2, 3, 4, 5], power: (i) => { calls++; return i; } };
  assert.deepEqual(lineup(pool, { ...options, count: 3 }).list, [1, 2, 3]);
  assert.equal(calls, 0);
  assert.deepEqual(lineup(pool, { ...options, count: 5 }).list, [1, 2, 3, 5, 4]);
  assert.equal(calls, 3);
});
