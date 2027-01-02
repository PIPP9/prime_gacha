import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool, comma, factor } from '../js/core/pool.js';
import { GRADES } from '../js/core/grades.js';
import { pull, PITY, MULTI } from '../js/core/gacha.js';
import { Store, fresh, repair, CHARGE } from '../js/core/store.js';
import { seeded } from '../js/stage/math.js';
import { score, pool as raw } from '../tools/build-data.mjs';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const mk = (d = fresh()) => new Store(pool, d, () => {});

test('사이트가 읽은 값이 계산 도구의 값과 같다', () => {
  assert.equal(pool.size, raw.length);
  assert.deepEqual([...pool.score], score);
  assert.ok(pool.nums.every((n, i) => n === String(raw[i])));
});
test('확률의 합은 100', () => assert.ok(Math.abs(GRADES.reduce((a, g) => a + g.rate, 0) - 100) < 1e-9));
test('긴 뽑기에서 확률과 천장을 지킨다', () => {
  const rnd = seeded(5);
  let pity = { 4: 0, 5: 0, 6: 0 };
  const c = GRADES.map(() => 0);
  const since = { 4: 0, 5: 0, 6: 0 };
  const N = 300000;
  for (let i = 0; i < N; i++) {
    const r = pull(pool, pity, 1, rnd); pity = r.pity;
    const g = pool.grade[r.primes[0]]; c[g]++;
    for (const k of [4, 5, 6]) { since[k] = g >= k ? 0 : since[k] + 1; assert.ok(since[k] < PITY[k]); }
  }
  const pct = c.map((v) => (100 * v) / N);
  console.log('천장 포함 실제 확률', pct.map((v) => v.toFixed(2)).join(' '));
  assert.ok(Math.abs(pct[0] - 47) < 1.5 && pct[5] > 0.3);
});
test('11연에는 프리즘 이상이 반드시 있다', () => {
  const rnd = seeded(9);
  for (let i = 0; i < 20000; i++) assert.ok(pull(pool, { 4: 0, 5: 0 }, MULTI, rnd).primes.some((p) => pool.grade[p] >= 2));
});
test('뽑기가 광자, 보유, 기록을 맞게 바꾼다', () => {
  const s = mk();
  const before = s.photons();
  const r = s.draw(11);
  assert.equal(r.items.length, 11);
  assert.equal(s.s.photon, before - 1000 + r.refund);
  assert.equal(s.s.log.length, 11);
  assert.equal(Object.values(s.s.own).reduce((a, v) => a + v[0], 0), 11);
  s.s.photon = 50; s.s.at = Date.now();
  assert.equal(s.draw(1), null);
});
test('광자는 시간이 지나면 한도까지만 찬다', () => {
  const s = mk(); s.s.photon = 0; const t = s.s.at;
  assert.equal(s.photons(t + 10_000), 10);
  assert.equal(s.photons(t + 1e9), CHARGE.cap);
  s.s.photon = 9000; assert.equal(s.photons(t + 1e9), 9000);
  assert.equal(s.photons(t - 5000), 9000);
});
test('출석은 하루 한 번', () => { const s = mk(); assert.ok(s.claimDaily() >= 3000); assert.equal(s.claimDaily(), 0); });
test('업적 보상은 한 번만', () => { const s = mk(); s.draw(1); assert.equal(s.claim('first'), 300); assert.equal(s.claim('first'), 0); assert.equal(s.claim('g5x7'), 0); });
test('망가진 저장도 견딘다', () => {
  assert.equal(repair(null), null); assert.equal(repair({ v: 9 }), null);
  const r = repair({ v: 1, photon: 'x', own: { 7: [2, 1], bad: [1], 11: 3 }, log: [['7', 1, 1], 5], tally: [1] });
  assert.deepEqual(r.own, { 7: [2, 1] }); assert.equal(r.photon, 0); assert.equal(r.log.length, 1);
  const s = mk(); s.draw(11); assert.deepEqual(repair(JSON.parse(JSON.stringify(s.s))).own, s.s.own);
});
test('숫자 표기', () => { assert.equal(comma('1234567891'), '1,234,567,891'); assert.deepEqual(factor(20270101).reduce((a, b) => a * b), 20270101); console.log('오늘', factor(20270101)); });
test('대표 소수는 획득한 소수만 설정할 수 있고, 다시 누르면 해제된다', () => {
  const s = mk(); const r = s.draw(1); const i = r.items[0].i;
  s.setFace((i + 1) % pool.size); assert.equal(s.face, -1);
  s.setFace(i); assert.equal(s.face, i); assert.equal(repair(s.s).face, pool.nums[i]);
  s.setFace(i); assert.equal(s.face, -1);
  assert.equal(repair({ ...fresh(), face: '7' }).face, '');
});

test('무한 등급이 없던 기록은 특이점까지 남은 횟수가 그대로이다', () => {
  const was = { ...fresh(), pity: { 4: 3, 5: 200 }, tally: [1, 1, 1, 1, 1, 1] };
  const s = repair(was);
  assert.equal(PITY[5] - s.pity[5], 211 - 200); assert.deepEqual([s.pity[4], s.pity[6]], [3, 200]);
  assert.deepEqual(s.tally, [1, 1, 1, 1, 1, 1, 0]);
  assert.deepEqual(repair(s).pity, s.pity);
});
