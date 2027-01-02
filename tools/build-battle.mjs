// 10만이 넘는 소수의 이웃 거리와 제곱합을 미리 계산해 js/battle/rules/big.js에 적습니다.
// 실행: node tools/build-battle.mjs   (data/primes.json의 큰 소수가 바뀌었을 때)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isPrime } from './features.mjs';

const pow = (b, e, m) => { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; };
const isqrt = (n) => { let x = 1n << BigInt((n.toString(2).length + 1) >> 1); for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; } };

/** p = a² + b² (4로 나누어 1이 남는 소수). 유클리드 호제법으로 찾습니다. */
export function squares(p) {
  if (p % 4n !== 1n) return null;
  let t = 0n;
  for (let g = 2n; ; g++) { const x = pow(g, (p - 1n) / 4n, p); if ((x * x) % p === p - 1n) { t = x; break; } }
  let [a, b] = [p, t];
  const r = isqrt(p);
  while (b > r) [a, b] = [b, a % b];
  const c = isqrt(p - b * b);
  if (b * b + c * c !== p) throw new Error(`제곱합을 찾지 못했습니다: ${p}`);
  return b < c ? [b, c] : [c, b];
}

export function build() {
  const { big } = JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url), 'utf8'));
  const rows = big.map((s) => {
    const p = BigInt(s);
    let d = 1n;
    while (!isPrime(p - d) && !isPrime(p + d)) d++;
    const q = squares(p);
    // 큰 수의 제곱합은 방향만 쓰므로 긴 쪽을 10,000으로 맞춥니다.
    const v = q && (q[1] <= 10000n ? q.map(Number) : [Number((q[0] * 10000n) / q[1]), 10000]);
    return `  '${s}': [${[Number(d), ...(v || [])].join(', ')}],`;
  });
  return `// tools/build-battle.mjs가 만든 파일입니다. 큰 소수: [가장 가까운 이웃 소수까지의 거리, 제곱합의 두 수(비율)]\nexport const BIG = {\n${rows.join('\n').replace(/^ {2}'(\d{121,})'/gm, (_, x) => `  [${x.match(/\d{1,100}/g).map((y) => `'${y}'`).join(' + ')}]`)}\n};\n`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { writeFileSync(new URL('../js/battle/rules/big.js', import.meta.url), build()); console.log('js/battle/rules/big.js를 만들었습니다.'); }
