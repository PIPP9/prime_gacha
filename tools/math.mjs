// 소수 계산에 쓰는 기본 도구. 외부 라이브러리 없이 Node만으로 돌아갑니다.

export function sieve(n) {
  const s = new Uint8Array(n + 1).fill(1);
  s[0] = s[1] = 0;
  for (let i = 2; i * i <= n; i++) if (s[i]) for (let j = i * i; j <= n; j += i) s[j] = 0;
  return s;
}

export function modpow(b, e, m) {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
}

const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n, 53n, 59n, 61n, 67n, 71n];

/** 밀러-라빈 판정. 3.3×10^24 미만은 확정적이고, 그보다 큰 수는 이미 증명된 소수만 목록에 넣습니다. */
export function isPrimeBig(v) {
  const n = BigInt(v);
  if (n < 2n) return false;
  for (const p of BASES) if (n % p === 0n) return n === p;
  let d = n - 1n;
  let r = 0;
  while (!(d & 1n)) { d >>= 1n; r++; }
  for (const a of BASES) {
    let x = modpow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let i = 1; i < r; i++) {
      x = (x * x) % n;
      if (x === n - 1n) { composite = false; break; }
    }
    if (composite) return false;
  }
  return true;
}

export function isqrt(n) {
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

export const isSquare = (n) => n >= 0n && isqrt(n) ** 2n === n;

export function primeFactors(n) {
  const f = [];
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { f.push(d); while (n % d === 0) n /= d; }
  if (n > 1) f.push(n);
  return f;
}

/** 10이 p의 원시근인가 (1/p의 순환마디가 p-1자리인가) */
export function isFullReptend(p) {
  if (p === 2 || p === 5) return false;
  const P = BigInt(p);
  return primeFactors(p - 1).every((q) => modpow(10n, BigInt((p - 1) / q), P) !== 1n);
}

export const rev = (s) => [...s].reverse().join('');
export const digitsOf = (s) => [...s].map(Number);
export const sum = (a) => a.reduce((x, y) => x + y, 0);
