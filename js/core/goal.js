// 모으고 싶은 소수나 특징 하나를 목표로 둡니다. 이 기기에만 적어 두고, 뽑기 결과에는 아무 영향이 없습니다.

import { GRADES } from './grades.js';
import { MULTI, MULTI_FLOOR, PITY } from './gacha.js';

/** 적어 둔 목표를 읽습니다. 목록에서 사라진 소수나 특징이면 목표가 없는 것으로 봅니다. */
export function read(pool, raw) {
  if (typeof raw?.n === 'string') { const i = pool.index.get(raw.n); return i === undefined ? null : { i }; }
  if (typeof raw?.f === 'string') { const f = pool.featureById.get(raw.f); return f && !f.story ? { f } : null; }
  return null;
}
export const write = (pool, goal) => (goal?.f ? { f: goal.f.id } : goal ? { n: pool.nums[goal.i] } : null);

/** 얼마나 모았는지 */
export function progress(store, goal) {
  const have = goal.f ? store.summary.feat.get(goal.f.id) || 0 : +store.has(goal.i), all = goal.f ? goal.f.n : 1;
  return { have, all, done: have >= all };
}

const steps = Object.keys(PITY).map(Number).reverse();
const rates = GRADES.map((g) => g.rate);
const totals = rates.map((_, g) => rates.slice(g).reduce((a, b) => a + b, 0));

/** 다음 단차 또는 11연에서 아직 없는 목표 소수가 하나 이상 나올 확률. */
export function chance(pool, store, goal, n = MULTI) {
  if (n !== 1 && n !== MULTI) throw new RangeError('단차와 11연만 계산할 수 있어요.');
  const counts = rates.map(() => 0);
  for (const i of goal.f ? goal.f.members : [goal.i]) if (!store.has(i)) counts[pool.grade[i]]++;
  const hit = counts.map((c, g) => c / pool.byGrade[g].length);
  // 한 묶음은 가장 짧은 천장보다 짧습니다. 이번에 나온 최고 등급만 알면
  // 어떤 천장이 이미 초기화됐는지, 마지막 보장 칸이 필요한지 알 수 있습니다.
  let miss = rates.map((_, g) => +(g === 0)), result = 0;
  for (let draw = 1; draw <= n; draw++) {
    const next = rates.map(() => 0);
    miss.forEach((mass, best) => {
      if (!mass) return;
      const due = steps.find((k) => best < k && (store.s.pity[k] || 0) + draw >= PITY[k]);
      const floor = due || (draw === MULTI && best < MULTI_FLOOR ? MULTI_FLOOR : 0);
      for (let g = floor; g < rates.length; g++) {
        const p = mass * rates[g] / totals[floor];
        result += p * hit[g];
        next[Math.max(best, g)] += p * (1 - hit[g]);
      }
    });
    miss = next;
  }
  return Math.min(1, result);
}

/** 확률을 읽기 쉽게: 31%, 4.2%, 0.11%, 0.072% */
export function percent(p) { const v = p * 100; return `${v >= 10 ? Math.round(v) : v >= 1 ? +v.toFixed(1) : +v.toPrecision(2)}%`; }

/** 뽑은 것 가운데 목표에 맞는 새 소수. 여럿이면 등급이 가장 높은 것 */
export function hit(pool, goal, items) {
  if (!goal) return null;
  const l = items.filter((x) => x.isNew && (goal.f ? pool.tags[x.i].some((k) => pool.features[k] === goal.f) : x.i === goal.i));
  return l.length ? l.reduce((a, b) => (pool.score[b.i] > pool.score[a.i] ? b : a)) : null;
}
