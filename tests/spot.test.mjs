// 11연에서 눈여겨볼 소수를 고르는 차례
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { spot, best } from '../js/core/spot.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const I = (n) => pool.index.get(n);
const item = (n, isNew = true, copies = 1) => ({ i: I(n), g: pool.grade[I(n)], isNew, copies });
const all = (v) => new Map(pool.features.map((f) => [f.id, v]));
const count = (...n) => { const m = new Map(); for (const x of n) for (const k of pool.tags[I(x)]) { const { id } = pool.features[k]; m.set(id, (m.get(id) || 0) + 1); } return m; };

test('이야기, 처음 발견한 특징, 드문 특징 순으로 고른다', () => {
  assert.deepEqual((({ i, kind }) => [pool.nums[i], kind])(spot(pool, all(50), [item('32467'), item('1031'), item('47869')])), ['1031', 'story']);
  const seen = all(50); seen.set('balanced', 1);
  const s = spot(pool, seen, [item('32467'), item('47869')]);
  assert.deepEqual([pool.nums[s.i], s.kind, s.title, s.line], ['47869', 'first', '균형 소수', '47857 + 12 = 47869, 47869 + 12 = 47881']);
  assert.equal(spot(pool, all(50), [item('32467'), item('65101')]).kind, 'rare');
});
test('첫 11연에서도, 모두 이미 가진 소수여도 하나를 고른다', () => {
  const n = ['32467', '31721', '47869'];
  assert.equal(spot(pool, count(...n), n.map((x) => item(x))).kind, 'first');
  const s = spot(pool, all(50), [item('32467', false, 2), item('31721', false, 4), item('47869', false, 3)]);
  assert.deepEqual([pool.nums[s.i], s.line], ['31721', '4번째 획득이에요.']);
});
test('모든 소수에 그 소수를 말해 주는 특징과 한 줄이 있다', () => {
  for (let i = 0; i < pool.size; i++) { assert.ok(best(pool, i).name); const s = spot(pool, all(99), [{ i, g: 0, isNew: true, copies: 1 }]); assert.ok(s.title && s.line && s.label, pool.nums[i]); }
});
