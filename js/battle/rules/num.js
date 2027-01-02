// 필드에 놓이는 자연수의 성질과 능력치. 계산은 모두 이 파일 한 곳에 있고, 화면과 서버가 함께 씁니다.
// 기기마다 답이 달라지지 않도록 더하기, 빼기, 곱하기, 나누기, 제곱근만 씁니다 (Math.log는 기기마다 끝자리가 다를 수 있어요).
export const MAX = 9999;              // 칸에 적히는 가장 큰 수

/** 2를 밑으로 하는 로그. 사칙연산만으로 구해 어디서나 같은 값이 나옵니다. */
export function lg(x) {
  let n = 0;
  while (x >= 2) { x /= 2; n++; }
  while (x < 1) { x *= 2; n--; }
  let f = 0.5, r = n;
  for (let i = 0; i < 20; i++) { x *= x; if (x >= 2) { x /= 2; r += f; } f /= 2; }
  return r;
}

/** 늘 같은 순서로 나오는 난수. 같은 씨앗이면 어느 기기에서나 같은 필드가 나옵니다. */
export function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  return { int: (n) => Math.floor((next() / 4294967296) * n), real: () => next() / 4294967296, chance: (p) => next() / 4294967296 < p };
}
/** 좌표에서 바로 얻는 난수(0 이상 1 미만) */
export const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// 작은 소인수 표: spf[n]은 n을 나누는 가장 작은 소수
const spf = new Uint16Array(MAX + 1);
for (let i = 2; i <= MAX; i++) if (!spf[i]) for (let j = i; j <= MAX; j += i) if (!spf[j]) spf[j] = i;

/** 소인수분해. [[소수, 지수]] 꼴 */
export function factor(n) {
  const out = [];
  while (n > 1) { const p = spf[n]; let k = 0; while (n % p === 0) { n /= p; k++; } out.push([p, k]); }
  return out;
}
export const isPrime = (n) => n > 1 && spf[n] === n;
export const digitSum = (s) => { let t = 0; for (const c of String(s)) t += +c; return t; };
const isSquare = (n) => { const r = Math.round(Math.sqrt(n)); return r * r === n; };
const isCube = (n) => { for (let r = 1; r * r * r <= n; r++) if (r * r * r === n) return true; return false; };
const series = (a, b, f) => { const s = new Set(); while (a <= MAX) { s.add(a); [a, b] = [b, f(a, b)]; } return s; };
const FIB = series(1, 2, (a, b) => a + b);
const LUCAS = series(1, 3, (a, b) => a + b);
const PELL = series(1, 2, (a, b) => a + 2 * b);

/** 수의 성질. 수 도약의 열쇠와 칸의 설명에 씁니다. */
export const KINDS = {
  prime: { name: '소수', test: isPrime },
  square: { name: '제곱수', test: isSquare },
  cube: { name: '세제곱수', test: isCube },
  pow2: { name: '2의 거듭제곱', test: (n) => (n & (n - 1)) === 0 },
  tri: { name: '삼각수', test: (n) => isSquare(8 * n + 1) },
  fib: { name: '피보나치 수', test: (n) => FIB.has(n) },
  lucas: { name: '뤼카 수', test: (n) => LUCAS.has(n) },
  pell: { name: '펠 수', test: (n) => PELL.has(n) },
  palin: { name: '거울수', test: (n) => n > 9 && String(n) === [...String(n)].reverse().join('') },
  rep: { name: '같은 숫자가 반복되는 수', test: (n) => n > 9 && /^(\d)\1+$/.test(String(n)) },
  twin: { name: '쌍둥이 소수', test: (n) => isPrime(n) && (isPrime(n - 2) || (n + 2 <= MAX && isPrime(n + 2))) },
  nine: { name: '9의 배수', test: (n) => n % 9 === 0 },
  seven: { name: '7의 배수', test: (n) => n % 7 === 0 },
  eleven: { name: '11의 배수', test: (n) => n % 11 === 0 },
  thirteen: { name: '13의 배수', test: (n) => n % 13 === 0 },
  semi: { name: '소수 두 개의 곱', test: (n) => { const p = spf[n]; return n > 3 && p !== n && isPrime(n / p); } },
  smooth: { name: '2와 3만 곱한 수', test: (n) => { while (n % 2 === 0) n /= 2; while (n % 3 === 0) n /= 3; return n === 1; } },
};

/** 명소: 이름난 수. 필드 곳곳에 드물게 놓이고, 차지하면 영역 다섯 칸으로 칩니다. */
export const LANDMARKS = {
  6: '첫 완전수', 28: '두 번째 완전수', 496: '세 번째 완전수', 8128: '네 번째 완전수',
  120: '5!', 720: '6!', 5040: '7!', 1024: '2의 10제곱', 4096: '2의 12제곱', 729: '3의 6제곱', 6561: '3의 8제곱', 7776: '6의 5제곱',
  220: '284의 친화수', 284: '220의 친화수', 1184: '1210의 친화수', 1210: '1184의 친화수',
  1729: '택시 수', 6174: '카프레카 상수', 153: '각 자리 세제곱의 합', 370: '각 자리 세제곱의 합', 371: '각 자리 세제곱의 합', 407: '각 자리 세제곱의 합', 1634: '각 자리 네제곱의 합', 8208: '각 자리 네제곱의 합', 9474: '각 자리 네제곱의 합',
  111: '반복되는 1', 1111: '반복되는 1', 7777: '반복되는 7', 1001: '7 × 11 × 13', 2520: '1부터 10까지의 최소공배수', 1260: '뱀파이어 수', 666: '첫 일곱 소수의 제곱 합',
};
export const LAND = Object.keys(LANDMARKS).map(Number);
export const LAND_SCORE = 5;

// 크기가 클수록, 쪼갰을 때 남는 가장 큰 소수가 클수록 단단합니다.
const hard = new Uint8Array(MAX + 1);
for (let n = 1; n <= MAX; n++) { const f = factor(n); const top = f.length ? f[f.length - 1][0] : 1; hard[n] = Math.round(8 + 1.5 * lg(n) + 1.5 * lg(top)) + (LANDMARKS[n] ? 9 : 0); }
/** 칸의 능력치: 자연수의 단단함 */
export const strength = (n) => hard[n];

/** 칸의 자릿수가 나오는 비율. 자릿수를 먼저 고르고, 그 안에서는 모든 수가 고르게 나옵니다. */
export const LENGTHS = [0.07, 0.25, 0.42, 0.26];
const SPAN = [[1, 9], [10, 90], [100, 900], [1000, 9000]];
const mass = new Float64Array(MAX + 1);   // 한 칸에 그 수가 놓일 확률
SPAN.forEach(([a, c], k) => { for (let i = 0; i < c; i++) mass[a + i] = LENGTHS[k] / c; });
export const draw = (r) => { let x = r.real(), k = 0; while (k < 3 && x >= LENGTHS[k]) x -= LENGTHS[k++]; return SPAN[k][0] + r.int(SPAN[k][1]); };
/** 조건에 맞는 수가 한 칸에 놓일 확률 */
export const share = (test) => { let s = 0; for (let n = 1; n <= MAX; n++) if (test(n)) s += mass[n]; return s; };
/** 드물수록 큰 값: 확률이 절반이 될 때마다 1씩 커집니다. 소수의 희소성 가중치와 같은 생각이에요. */
export const rarity = (p) => (p > 0 ? Math.max(0, -lg(p)) : 0);
