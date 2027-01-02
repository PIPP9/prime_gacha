// 특징을 숫자로 풀어 보인 줄이 정말 맞는지, 모든 소수에 대해 글자를 다시 읽어 계산합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { proof } from '../js/core/proof.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const prime = (n) => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
const UP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const worth = (t) => Function(`return ${t.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (x) => `**${[...x].map((c) => UP.indexOf(c)).join('')}`).replaceAll('×', '*').replaceAll('−', '-')}`)();

test('풀어 보인 식과 이웃은 모두 맞고, 그 소수가 들어 있다', () => {
  const seen = new Map();
  for (const f of pool.features) for (const i of f.members) {
    const t = proof(pool, f, i);
    if (!t) continue;
    const s = pool.nums[i], at = `${f.id} ${s}: ${t}`;
    seen.set(f.id, (seen.get(f.id) || 0) + 1);
    assert.ok(t.length <= 46, at);
    if (f.id === 'binpal') { assert.equal(parseInt(t, 2), +s, at); assert.equal(t, [...t].reverse().join(''), at); continue; }
    assert.ok(t.includes(s) || f.id === 'dsum', at);
    if (t.includes('=')) for (const e of t.split(', ')) { const v = e.split(' = ').map(worth); assert.ok(v.every((x) => x === v[0]), at); }
    const l = t.split(/ → | ↔ |, /);
    if (['ltrunc', 'rtrunc', 'circular', 'emirp', 'twin', 'cousin', 'sexy', 'triplet', 'quad', 'lonely'].includes(f.id)) { assert.ok(l.every((x) => prime(+x)) && l.length > 1, at); assert.equal(new Set(l).size, l.length, at); }
    const far = +l.at(-1) - +l[0];
    if (f.id === 'quad') assert.deepEqual([l.length, far], [4, 8], at);
    if (f.id === 'triplet') assert.deepEqual([l.length, far], [3, 6], at);
    if (f.id === 'happy') { assert.equal(l.at(-1), '1', at); l.slice(1).forEach((x, k) => assert.equal(+x, [...l[k]].reduce((a, d) => a + d * d, 0), at)); }
    if (f.id === 'balanced') { const [a, , b] = t.match(/\d+(?= \+)|\d+$/g); assert.ok(2 * s === +a + +t.split(' = ').at(-1), at); void b; }
    if (['sophie', 'chen', 'dsum'].includes(f.id)) assert.ok(f.id === 'chen' ? true : prime(+t.split(' = ').at(-1)), at);
    if (f.id === 'chen') assert.ok(t.split(' = ')[1].split(' × ').every((x) => prime(+x)), at);
  }
  assert.ok(seen.size >= 24, [...seen.keys()].join());
  for (const id of ['ltrunc', 'quad', 'balanced', 'pyth']) assert.ok(seen.get(id) > pool.featureById.get(id).n * 0.8, `${id} ${seen.get(id)}`);
});

test('눈여겨볼 만한 몇 가지', () => {
  const at = (id, n) => proof(pool, pool.featureById.get(id), pool.index.get(n));
  assert.equal(at('ltrunc', '32467'), '32467 → 2467 → 467 → 67 → 7');
  assert.equal(at('quad', '31721'), '31721, 31723, 31727, 31729');
  assert.equal(at('balanced', '47869'), '47857 + 12 = 47869, 47869 + 12 = 47881');
  assert.equal(at('twin', '5'), '3, 5, 7');
});
