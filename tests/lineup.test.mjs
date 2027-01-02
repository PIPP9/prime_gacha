// 대전에 나갈 소수 채우기: 정원이 늘 차고, 내 것이 먼저이며, 겹치지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { unit } from '../js/battle/rules/unit.js';
import { SIZES } from '../js/battle/rules/field.js';
import { lineup, sample, LocalMatch } from '../js/battle/session.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const at = (n) => pool.index.get(String(n));
const power = (i) => unit(pool, i).power;
// 기본 소수와 겹치는 것(8191, 2)을 일부러 섞습니다.
const OWN = [8191, 11, 2, 13, 101, 103, 107, 109, 113, 131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 199, 223, 229].map(at);

test('보유 수가 몇이든 모든 크기에서 양쪽 인원이 같다', () => {
  for (const [k, S] of SIZES.entries()) for (const have of [1, 2, 3, 5, 7, 11, 23, 25]) for (const inDeck of [0, 1, have]) {
    const units = OWN.slice(0, have), deck = units.slice(0, inDeck);
    const L = lineup(pool, { deck, units, count: S.deck, power });
    assert.equal(L.list.length, S.deck); assert.equal(new Set(L.list).size, S.deck);
    assert.deepEqual(L.list.slice(0, Math.min(S.deck, inDeck)), deck.slice(0, S.deck));
    assert.equal(L.lent.length, Math.max(0, S.deck - have)); assert.ok(L.lent.every((i) => !units.includes(i)));
    if (!k) { const M = new LocalMatch(pool, { k, deck: L.list.map((i) => [i, 1, 0]), seed: 5 }).M; assert.deepEqual([0, 1].map((s) => M.units.filter((u) => u.side === s).length), [S.deck, S.deck]); }
  }
});
test('로그인하지 않았을 때는 기본 덱 그대로이고 빌리는 것이 없다', () => {
  const all = sample(pool);
  for (const S of SIZES) { const L = lineup(pool, { deck: all, units: all, count: S.deck, power }); assert.deepEqual(L.list, all.slice(0, S.deck)); assert.equal(L.lent.length, 0); }
});
