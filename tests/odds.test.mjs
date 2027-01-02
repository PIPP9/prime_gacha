// 확률 안내에 적은 '확정 포함' 비율이 실제 뽑기 규칙과 맞는지 씨앗을 정해 뽑아 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GRADES } from '../js/core/grades.js';
import { pull, MULTI } from '../js/core/gacha.js';
import { REAL } from '../js/core/odds.js';

test('11연을 계속 뽑은 비율이 안내한 값과 같다', () => {
  let a = 7919, b = 362436069, c = 521288629, d = 88675123;
  const rnd = () => { const t = a ^ (a << 11); a = b; b = c; c = d; d = (d ^ (d >>> 19) ^ t ^ (t >>> 8)) >>> 0; return d / 4294967296; };
  const pool = { byGrade: GRADES.map((_, g) => [g]), grade: GRADES.map((_, g) => g) };
  const hit = GRADES.map(() => 0);
  let pity = {};
  for (let k = 0; k < 150000; k++) { const r = pull(pool, pity, MULTI, rnd); pity = r.pity; for (const g of r.primes) hit[g]++; }
  const all = hit.reduce((x, y) => x + y);
  GRADES.forEach((G, g) => { const now = (100 * hit[g]) / all, room = 4 * Math.sqrt(REAL[g] * (100 - REAL[g]) / all) + 0.006; assert.ok(Math.abs(now - REAL[g]) < room, `${G.name} ${now.toFixed(3)} ≠ ${REAL[g]} (±${room.toFixed(3)})`); });
  assert.ok(Math.abs(REAL.reduce((x, y) => x + y) - 100) < 0.05);
  for (let g = 4; g < GRADES.length; g++) assert.ok(REAL[g] > GRADES[g].rate);
});
