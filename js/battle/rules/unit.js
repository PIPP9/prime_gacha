// 소수 하나를 유닛으로 바꿉니다. 능력치는 따로 적어 둔 표가 아니라, 그 소수가 가진 특징과 수의 성질에서 나옵니다.
import { MAX, KINDS, lg, factor, isPrime, digitSum, share, rarity } from './num.js';
import { BIG } from './big.js';
import { skillsOf } from './skills.js';

export const LEVEL_MAX = 11;
export const STACK_MAX = 5;
const LEVEL_UP = 0.02, STACK_UP = 0.04;
/** 강화와 겹침이 위력, 공격, 체력에 곱하는 값 */
export const growth = (lv = 1, st = 0) => (1 + LEVEL_UP * (lv - 1)) * (1 + STACK_UP * st);

// 수 도약의 열쇠: 이 특징을 가진 소수는, 알맞은 수가 적힌 칸으로 멀리 뛰어오릅니다. 드문 특징부터 봅니다.
const KEYS = {
  fib: 'fib', lucas: 'lucas', pell: 'pell', sq1: 'square', sqsq: 'square', euler41: 'square', cuban: 'cube', star: 'tri', partition: 'tri', factorial: 'smooth', primorial: 'smooth',
  mersenne: 'pow2', fermat: 'pow2', mexp: 'pow2', proth: 'pow2', pierpont: 'smooth', palin: 'palin', binpal: 'palin', repunit: 'rep', nearrep: 'rep', triple: 'rep', two: 'eleven', wave: 'eleven', unique: 'eleven',
  quad: 'twin', super2: 'prime', circular: 'prime', permut: 'prime', rtrunc: 'prime', substr: 'prime', moonshine: 'thirteen', balanced: 'nine', chain4: 'semi', jackpot: 'seven', lonely: 'seven',
};
export const ROLES = ['근거리', '중거리', '원거리'];
const SAME = 25;                      // 같은 혈통으로 치는 특징의 가장 낮은 가중치
const PLAIN = /^(len\d|end\d|giant|seven|zero)$/;

/** p = a² + b² 인 a, b */
function squares(p) { for (let a = 1; 2 * a * a <= p; a++) { const b = Math.round(Math.sqrt(p - a * a)); if (a * a + b * b === p) return [a, b]; } return null; }

/** 이웃 소수까지의 거리 */
function nearest(pool, i) {
  const big = BIG[pool.nums[i]];
  if (big) return big[0];
  const p = +pool.nums[i];
  const a = i ? p - +pool.nums[i - 1] : 99, b = i + 1 < pool.small ? +pool.nums[i + 1] - p : 99;
  return Math.min(a, b);
}

const group = (f) => (f.cat === 'form' || f.cat === 'near' || f.cat === 'theory' ? f.cat : 'life');

/** 강화하지 않은 유닛의 바탕. 같은 소수면 늘 같습니다. */
const cache = new WeakMap();
export function base(pool, i) {
  const m = cache.get(pool) ?? cache.set(pool, new Map()).get(pool);
  if (m.has(i)) return m.get(i);
  const s = pool.nums[i];
  const S = pool.score[i];
  const part = { form: 0, near: 0, theory: 0, life: 0 };
  for (const k of pool.tags[i]) { const f = pool.features[k]; part[group(f)] += f.w / S; }
  const near = nearest(pool, i);
  const role = near <= 4 ? 0 : near <= 10 ? 1 : 2;
  const B = 20 + 6 * lg(S / 25);
  const pyth = s === '2' ? false : Number(s.slice(-2)) % 4 === 1;
  const big = BIG[s];
  const leap = !pyth ? null : big ? [big[1], big[2]] : squares(+s);
  let key = null, kw = 0;
  for (const k of pool.tags[i]) { const f = pool.features[k]; if (KEYS[f.id] && f.w > kw) { kw = f.w; key = { kind: KEYS[f.id], from: f.id }; } }
  if (key) key.reach = Math.round(2 + 1.3 * rarity(share(KINDS[key.kind].test)));
  const u = {
    i, n: s, grade: pool.grade[i], part, near, role,
    power: B * (1 + 0.3 * (part.theory - 0.3)),
    atk: B * 0.85 * [1, 0.8, 0.66][role] * (1 + 0.5 * (part.form - 0.45)),
    hp: 26 + B * 0.6 + 10 * Math.sqrt(Math.min(40, digitSum(s))),
    ratio: 0.2 + 0.12 * Math.min(1, part.theory) + (pyth ? 0 : 0.07),
    move: [4, 3, 2][role] + (part.near > 0.3 ? 1 : 0),
    range: near >= 20 ? 5 : [1, 2, 3][role] + (near >= 14 ? 1 : 0),
    vision: [5, 6, 7][role] + (part.life > 0.15 ? 1 : 0),
    leap, key,
  };
  u.skills = skillsOf(pool, i, u);
  m.set(i, u);
  return u;
}

/** 대전에 나가는 유닛의 능력치 */
export function unit(pool, i, lv = 1, st = 0) {
  const b = base(pool, i);
  const g = growth(lv, st);
  return { ...b, lv, st, power: Math.round(b.power * g), atk: Math.round(b.atk * g), hp: Math.round(b.hp * g) };
}

// ── 연관성 ──
// 칸의 수와 소수 사이의 다섯 가지 관계. 그 관계가 드물수록 큰 공명을 줍니다.
export const RELATIONS = {
  multiple: { name: '배수', desc: '칸의 수가 이 소수의 배수예요.' },
  divisor: { name: '이웃수의 약수', desc: '이 소수에서 1을 빼거나 더한 수를 나누어떨어지게 해요.' },
  digits: { name: '숫자 품기', desc: '한 수의 숫자가 다른 수 안에 그대로 이어져 있어요.' },
  blood: { name: '같은 혈통', desc: '칸의 수도 소수이고, 드문 특징을 함께 가지고 있어요.' },
  sum: { name: '같은 자릿수 합', desc: '자릿수를 모두 더한 값이 같아요.' },
  end: { name: '같은 끝자리', desc: '끝자리 숫자가 같아요.' },
};
const ties = new WeakMap();
/** 그 소수가 1부터 9,999까지의 수와 맺는 관계. bits[수]는 공명(10배로 적은 정수) */
export function bond(pool, i) {
  const m = ties.get(pool) ?? ties.set(pool, new Map()).get(pool);
  if (m.has(i)) return m.get(i);
  const s = pool.nums[i];
  const small = s.length < 16 ? +s : 0;
  const B = BigInt(s);
  const mod = small ? (n) => small % n : (n) => Number(B % BigInt(n));
  const ds = digitSum(s), end = s.at(-1);
  const mine = new Set(pool.tags[i].filter((k) => { const f = pool.features[k]; return !f.story && f.w >= SAME && !PLAIN.test(f.id); }));
  const test = {
    multiple: (n) => small > 0 && small <= n && n % small === 0,
    divisor: (n) => { if (n < 2) return false; const r = mod(n); return r === 1 % n || r === n - 1; },
    digits: (n) => { const t = String(n); return t !== s && ((t.length > 1 && s.includes(t)) || (s.length > 1 && t.includes(s))); },
    blood: (n) => { if (!isPrime(n) || n === small) return false; for (const k of pool.tags[pool.index.get(String(n))]) if (mine.has(k)) return true; return false; },
    sum: (n) => n > 9 && digitSum(n) === ds,
    end: (n) => n > 9 && String(n).at(-1) === end,
  };
  const names = Object.keys(test);
  const hit = new Uint8Array(MAX + 1);
  const weight = {};
  names.forEach((k, b) => { weight[k] = Math.round(10 * rarity(share((n) => { const t = test[k](n); if (t) hit[n] |= 1 << b; return t; }))); });
  const bits = new Uint16Array(MAX + 1);
  for (let n = 1; n <= MAX; n++) { let t = 0; names.forEach((k, b) => { if (hit[n] & (1 << b)) t += weight[k]; }); bits[n] = t; }
  const out = { bits, weight, of: (n) => names.filter((_, b) => hit[n] & (1 << b)).map((k) => ({ id: k, w: weight[k] })) };
  m.set(i, out);
  return out;
}
/** 공명의 합(10배로 적은 정수)이 위력에 더해 주는 값. 두 배로 모일 때마다 4씩 오릅니다. */
export const boost = (sum) => Math.floor(4 * lg(1 + sum / 80));
