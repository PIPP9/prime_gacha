// 한 번에 여럿 뽑았을 때 눈여겨볼 소수 하나를 고릅니다.
import { proof } from './proof.js';
import { hit } from './goal.js';

const PLAIN = /^(len\d|end\d|giant|seven|zero)$/;       // 너무 흔해서 그 소수를 말해 주지 못하는 특징

/** 그 소수를 가장 잘 말해 주는 특징. 특징은 드문 것부터 놓여 있습니다. */
export const best = (pool, i) => { const t = pool.tags[i].map((k) => pool.features[k]); return t.find((f) => !PLAIN.test(f.id)) ?? t[0]; };

/**
 * 목표로 둔 소수, 처음 발견한 이야기, 목표로 둔 특징, 처음 발견한 특징, 가장 드문 특징 순으로 고릅니다. 새로운 소수가 없으면 가장 많이 획득한 소수를 고릅니다.
 * feat: 특징마다 지금까지 획득한 소수의 수(뽑은 것을 더한 뒤)
 */
export function spot(pool, feat, items, goal = null) {
  const aim = hit(pool, goal, items);
  if (aim && !goal.f) return { i: aim.i, kind: 'goal', label: '목표 달성', title: best(pool, aim.i).name, line: '목표로 둔 소수를 획득했어요.' };
  const fresh = items.filter((x) => x.isNew);
  if (!fresh.length) {
    const x = items.reduce((a, b) => (b.copies > a.copies || (b.copies === a.copies && b.g > a.g) ? b : a));
    return { i: x.i, kind: 'again', label: '또 획득한 소수', title: '', line: `${x.copies}번째 획득이에요.` };
  }
  const got = new Map();
  for (const x of fresh) for (const k of pool.tags[x.i]) got.set(k, (got.get(k) || 0) + 1);
  let top = null;
  for (const x of fresh) for (const k of pool.tags[x.i]) {
    const f = pool.features[k];
    if (PLAIN.test(f.id)) continue;
    const first = (feat.get(f.id) || 0) <= got.get(k);
    const v = (f.story ? 1000 : 0) + (first ? 300 : 0) + f.w + pool.score[x.i] / 1e4;
    if (!top || v > top.v) top = { v, i: x.i, f, kind: f.story ? 'story' : first ? 'first' : 'rare' };
  }
  if (!top) { const x = fresh[0]; top = { i: x.i, f: best(pool, x.i), kind: 'rare' }; }
  if (aim && top.kind !== 'story') { const n = feat.get(goal.f.id) || 0; return { i: aim.i, kind: 'goal', label: n >= goal.f.n ? '목표 달성' : '목표 특징', title: goal.f.name, line: n >= goal.f.n ? `${goal.f.n}개를 모두 모았어요.` : `${goal.f.n}개 가운데 ${n}개를 모았어요.` }; }
  const { i, f, kind } = top;
  return { i, kind, label: { story: '새로운 이야기', first: '처음 발견한 특징', rare: '눈여겨볼 특징' }[kind], title: f.name, line: proof(pool, f, i) || pool.note(f, i) || f.desc };
}
