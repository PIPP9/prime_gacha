// 도감의 정렬과 거르기

/** 숫자를 읽었을 때 받침이 있으면 '은', 없으면 '는' */
export const eun = (n) => `${n}${'013678'.includes(String(n).slice(-1)) ? '은' : '는'}`;

export const SORTS = [['num', '작은 수부터'], ['score', '희소한 순'], ['recent', '최근 만난 순'], ['copies', '많이 만난 순']];

export function select(app, { grades, own, sort, feature, query }) {
  const { pool, store } = app;
  let list = feature ? pool.featureById.get(feature).members : pool.nums.map((_, i) => i);
  if (grades.size) list = list.filter((i) => grades.has(pool.grade[i]));
  if (own) list = list.filter((i) => store.has(i));
  const q = query.replace(/[^\d]/g, '');
  if (q) list = list.filter((i) => pool.nums[i].includes(q)).sort((a, b) => (pool.nums[b] === q) - (pool.nums[a] === q) || pool.nums[b].startsWith(q) - pool.nums[a].startsWith(q) || a - b);
  else if (sort === 'score') list = [...list].sort((a, b) => pool.score[b] - pool.score[a]);
  else if (sort === 'recent') list = [...list].sort((a, b) => (store.s.own[pool.nums[b]]?.[1] || 0) - (store.s.own[pool.nums[a]]?.[1] || 0) || a - b);
  else if (sort === 'copies') list = [...list].sort((a, b) => store.copies(b) - store.copies(a) || a - b);
  return list;
}

/** 찾은 수가 소수가 아니거나 범위를 벗어났을 때의 안내 */
export function explain(query, factor) {
  const q = query.replace(/[^\d]/g, '');
  if (!q) return '조건에 맞는 소수가 없어요.';
  const n = Number(q);
  if (n < 2) return `${eun(q)} 소수가 아니에요.`;
  if (n > 1e12) return '이 도감에 없는 큰 수예요.';
  const f = factor(n);
  return f.length > 1 ? `${q} = ${f.join(' × ')}. 소수가 아니에요.` : `${eun(q)} 소수지만, 10만보다 커서 이 도감에는 없어요.`;
}
