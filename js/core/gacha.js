import { GRADES } from './grades.js';

export const COST = 100;
export const MULTI = 11;            // 11연: 11번 뽑고 10번 값만 냅니다.
export const MULTI_COST = 1000;
export const PITY = { 4: 61, 5: 307, 6: 997 }; // 등급 번호 → 이 횟수 안에 그 등급 이상이 반드시 나옵니다.
export const PITY_OLD = { 4: 61, 5: 211 };     // 무한 등급이 생기기 전의 규칙. 서버를 새로 바꾸기 전까지 화면에 보여 줄 값입니다.
const STEPS = Object.keys(PITY).map(Number).sort((a, b) => b - a); // 높은 등급부터
/** 11연 뽑기를 계속할 때, 확정과 11연 보장까지 더해 실제로 나오는 비율(%). 4억 번 뽑아 잰 값이고 tests/odds.test.mjs가 pull과 견줍니다. */
export const REAL = [46.22, 30.49, 13.18, 7.1, 2.46, 0.42, 0.13];
export const MULTI_FLOOR = 2;       // 11연에서는 프리즘 이상이 하나 이상 나옵니다.

/** 0 이상 1 미만의 난수. 브라우저의 암호용 난수를 씁니다. */
export const random = () => {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53;
};

const roll = (rnd, floor) => {
  const pool = GRADES.slice(floor);
  let r = rnd() * pool.reduce((s, g) => s + g.rate, 0);
  for (let i = 0; i < pool.length; i++) { r -= pool[i].rate; if (r < 0) return floor + i; }
  return floor;
};

/**
 * 뽑기 결과를 정합니다. 상태를 바꾸지 않고 새 천장 값을 함께 돌려줍니다.
 * @param {{4:number,5:number,6:number}} pity 마지막으로 그 등급 이상이 나온 뒤 뽑은 횟수
 */
export function pull(pool, pity, count, rnd = random) {
  const p = Object.fromEntries(STEPS.map((k) => [k, pity[k] || 0]));
  const out = [];
  for (let i = 0; i < count; i++) {
    let floor = STEPS.find((k) => p[k] + 1 >= PITY[k]) || 0;
    if (!floor && count >= MULTI && i === count - 1 && !out.some((x) => pool.grade[x] >= MULTI_FLOOR)) floor = MULTI_FLOOR;
    const g = roll(rnd, floor);
    for (const k of STEPS) p[k] = g >= k ? 0 : p[k] + 1;
    const list = pool.byGrade[g];
    out.push(list[Math.floor(rnd() * list.length)]);
  }
  // 11연의 보장 칸이 늘 마지막에 오지 않도록 순서를 섞습니다. 천장 계산에는 영향이 없습니다.
  if (count > 1) for (let i = count - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return { primes: out, pity: p };
}
