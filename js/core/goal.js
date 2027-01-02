// 모으고 싶은 소수나 특징 하나를 목표로 둡니다. 이 기기에만 적어 두고, 뽑기 결과에는 아무 영향이 없습니다.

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

/** n번 뽑는 동안 목표에 맞는 새 소수가 하나라도 나올 확률. rate: 등급마다 나오는 비율(%) */
export function chance(pool, store, goal, rate, n) {
  const left = (goal.f ? goal.f.members : [goal.i]).filter((i) => !store.has(i));
  const p = left.reduce((t, i) => t + rate[pool.grade[i]] / 100 / pool.byGrade[pool.grade[i]].length, 0);
  return 1 - (1 - p) ** n;
}

/** 확률을 읽기 쉽게: 31%, 4.2%, 0.11%, 0.072% */
export function percent(p) { const v = p * 100; return `${v >= 10 ? Math.round(v) : v >= 1 ? +v.toFixed(1) : +v.toPrecision(2)}%`; }

/** 뽑은 것 가운데 목표에 맞는 새 소수. 여럿이면 등급이 가장 높은 것 */
export function hit(pool, goal, items) {
  if (!goal) return null;
  const l = items.filter((x) => x.isNew && (goal.f ? pool.tags[x.i].some((k) => pool.features[k] === goal.f) : x.i === goal.i));
  return l.length ? l.reduce((a, b) => (pool.score[b.i] > pool.score[a.i] ? b : a)) : null;
}
