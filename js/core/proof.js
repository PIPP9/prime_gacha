// 특징을 그 소수의 실제 숫자로 보여 줍니다. 예: 32467의 '앞을 잘라도 소수' → '32467 → 2467 → 467 → 67 → 7'
// 글이 아니라 계산한 값이며, tests/proof.test.mjs가 모든 소수에 대해 맞는지 다시 계산합니다.

const UP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const pow = (b, e) => (e === 1 ? `${b}` : `${b}${[...String(e)].map((c) => UP[c]).join('')}`);
const rev = (s) => [...s].reverse().join('');
const root = (n) => { const r = Math.round(Math.sqrt(n)); return r * r === n ? r : 0; };
const factors = (n) => { const f = []; for (let p = 2; p * p <= n; p++) while (n % p === 0) { f.push(p); n /= p; } if (n > 1) f.push(n); return f; };
const near = (has, p, d) => [p - d, p, p + d].filter((x) => has(x));
const LONG = 46;      // 한 줄에 담기지 않는 계산은 보여 주지 않습니다.

const SHOW = {
  emirp: (p, s) => `${s} ↔ ${rev(s)}`,
  ltrunc: (p, s) => [...s].map((_, k) => s.slice(k)).join(' → '),
  rtrunc: (p, s) => [...s].map((_, k) => s.slice(0, s.length - k)).join(' → '),
  circular: (p, s) => (/^1+$/.test(s) ? '' : [...new Set([...s].map((_, k) => s.slice(k) + s.slice(0, k)))].join(' → ')),
  dsum: (p, s) => `${[...s].join(' + ')} = ${[...s].reduce((a, x) => a + +x, 0)}`,
  happy: (p) => { const l = [p]; while (l.at(-1) !== 1 && l.length < 30) l.push([...String(l.at(-1))].reduce((a, x) => a + x * x, 0)); return l.join(' → '); },
  binpal: (p) => p.toString(2),
  twin: (p, s, has) => near(has, p, 2).join(', '),
  cousin: (p, s, has) => near(has, p, 4).join(', '),
  sexy: (p, s, has) => near(has, p, 6).join(', '),
  triplet: (p, s, has) => { for (const d of [0, 2, 4, 6]) { const a = p - d, l = [a, a + 2, a + 4, a + 6].filter(has); if (a > 3 && l.length === 3 && has(a) && has(a + 6) && l.includes(p)) return l.join(', '); } return ''; },
  quad: (p, s, has) => { for (const d of [0, 2, 6, 8]) { const l = [0, 2, 6, 8].map((x) => p - d + x); if (l[0] > 3 && l.every(has)) return l.join(', '); } return ''; },
  lonely: (p, s, has, a, b) => a && b && `${a}, ${p}, ${b}`,
  balanced: (p, s, has, a, b) => a && b && `${a} + ${p - a} = ${p}, ${p} + ${b - p} = ${b}`,
  pyth: (p) => { for (let a = 1; 2 * a * a <= p; a++) { const b = root(p - a * a); if (b) return `${pow(a, 2)} + ${pow(b, 2)} = ${p}`; } return ''; },
  sophie: (p) => `2 × ${p} + 1 = ${2 * p + 1}`,
  safe: (p) => `2 × ${(p - 1) / 2} + 1 = ${p}`,
  chen: (p) => { const f = factors(p + 2); return f.length === 2 ? `${p} + 2 = ${f[0]} × ${f[1]}` : `${p} + 2 = ${p + 2}`; },
  sq1: (p) => `${pow(root(p - 1), 2)} + 1 = ${p}`,
  sqsq: (p) => { const a = (root(2 * p - 1) - 1) / 2; return `${pow(a, 2)} + ${pow(a + 1, 2)} = ${p}`; },
  cuban: (p) => { const a = (root(12 * p - 3) - 3) / 6; return `${pow(a + 1, 3)} − ${pow(a, 3)} = ${p}`; },
  euler41: (p) => { const n = (root(4 * p - 163) - 1) / 2; return `${pow(n, 2)} + ${n} + 41 = ${p}`; },
  proth: (p) => { let k = p - 1, e = 0; while (k % 2 === 0) { k /= 2; e++; } return `${k} × ${pow(2, e)} + 1 = ${p}`; },
  pierpont: (p) => { let m = p - 1, a = 0, b = 0; while (m && m % 2 === 0) { m /= 2; a++; } while (m && m % 3 === 0) { m /= 3; b++; } return m === 1 && p > 2 ? `${[a && pow(2, a), b && pow(3, b)].filter(Boolean).join(' × ')} + 1 = ${p}` : ''; },
  mersenne: (p) => `${pow(2, Math.log2(p + 1))} − 1 = ${p}`,
};

/** 특징 f를 소수 i의 숫자로 보여 주는 한 줄. 보여 줄 것이 없으면 빈 글자입니다. */
export function proof(pool, f, i) {
  const go = SHOW[f.id], s = pool.nums[i], p = +s;
  if (!go || i >= pool.small) return '';       // 아주 큰 수는 이웃과 계산 범위를 알 수 없습니다.
  const has = (x) => pool.index.has(String(x));
  const t = go(p, s, has, i ? +pool.nums[i - 1] : 0, i + 1 < pool.small ? +pool.nums[i + 1] : 0) || '';
  return t.length > LONG ? '' : t;
}
