// 소수의 특징 목록. 여기서 정한 특징을 build-data.mjs가 전체 소수에 적용해 개수를 세고,
// 그 개수로 희소성 가중치를 계산합니다. 가중치를 손으로 적는 곳은 없습니다.
import { STORIES } from './stories.mjs';
import { MORE_FEATURES } from './more.mjs';
import { sieve, isPrimeBig, isSquare, isqrt, isFullReptend, rev, digitsOf, sum } from './math.mjs';

export const POOL_LIMIT = 100_000;
const WIDE = 20_000_000; // 순번이 필요한 특징(몇 번째 소수인지 등)을 셀 수 있는 범위
const S = sieve(WIDE);

const small = (n) => n <= BigInt(WIDE);
export const isPrime = (n) => (n < 2n ? false : small(n) ? S[Number(n)] === 1 : isPrimeBig(n));
const prevPrime = (n) => { let x = n - 1n; while (x > 1n && !isPrime(x)) x--; return x > 1n ? x : null; };
const nextPrime = (n) => { let x = n + 1n; while (!isPrime(x)) x++; return x; };

// 순번 표: index.get(7) === 4
const wideList = [];
for (let i = 2; i <= WIDE; i++) if (S[i]) wideList.push(i);
const indexOf = new Map();
for (let i = 0; i < wideList.length; i++) indexOf.set(wideList[i], i + 1);

// 행운수 체
const luckySet = (() => {
  let a = [];
  for (let i = 1; i <= POOL_LIMIT; i += 2) a.push(i);
  for (let k = 1; k < a.length && a[k] <= a.length; k++) a = a.filter((_, i) => (i + 1) % a[k] !== 0);
  return new Set(a);
})();

// 라마누잔 소수: 모든 x >= R_n 에서 π(x) − π(x/2) >= n 이 되는 가장 작은 R_n
const ramanujanSet = (() => {
  const last = new Map();
  let pi = 0;
  const half = new Int32Array(WIDE + 1);
  let c = 0;
  for (let i = 0; i <= WIDE; i++) { c += S[i]; half[i] = c; }
  for (let x = 1; x <= WIDE; x++) { pi = half[x] - half[x >> 1]; last.set(pi, x); }
  const out = new Set();
  // 범위 끝 근처의 값은 아직 확정되지 않으므로 절반까지만 씁니다.
  for (const [n, x] of last) if (x + 1 <= WIDE / 2 && S[x + 1]) out.add(x + 1);
  return out;
})();

const seqSet = (gen, limitBits = 560n) => {
  const s = new Set();
  const max = 1n << limitBits;
  for (const v of gen(max)) s.add(v);
  return s;
};
const recur = (a, b, f) => seqSet(function* (max) { let x = a, y = b; while (x < max) { yield x; [x, y] = [y, f(x, y)]; } });
const fib = recur(1n, 2n, (x, y) => x + y);
const lucas = recur(2n, 1n, (x, y) => x + y);
const pell = recur(1n, 2n, (x, y) => x + 2n * y);
const partitions = (() => {
  const N = 600, p = [1n];
  for (let n = 1; n <= N; n++) {
    let t = 0n;
    for (let k = 1; ; k++) {
      const a = (k * (3 * k - 1)) / 2, b = (k * (3 * k + 1)) / 2;
      if (a > n) break;
      const sg = k % 2 ? 1n : -1n;
      t += sg * p[n - a];
      if (b <= n) t += sg * p[n - b];
    }
    p.push(t);
  }
  return new Set(p);
})();
const factorialSet = (() => { const s = new Set(); let f = 1n; for (let i = 1n; i < 80n; i++) { f *= i; s.add(f - 1n); s.add(f + 1n); } return s; })();
const primorialSet = (() => { const s = new Set([3n]); let f = 1n; for (const p of wideList.slice(0, 60)) { f *= BigInt(p); s.add(f - 1n); s.add(f + 1n); } return s; })();
const pow2 = (n) => n > 0n && (n & (n - 1n)) === 0n;
const quad = (p) => [0n, 2n, 6n, 8n].every((d) => isPrime(p + d));
const recordGaps = (() => {
  const s = new Set(); let best = 0;
  for (let i = 0; i + 1 < wideList.length; i++) { const g = wideList[i + 1] - wideList[i]; if (g > best) { best = g; s.add(wideList[i]); } }
  return s;
})();
const sternSet = (() => {
  // p = q + 2b² (q는 소수, b > 0) 꼴로 쓸 수 없는 소수
  const s = new Set();
  for (const p of wideList) {
    if (p > POOL_LIMIT) break;
    let ok = false;
    for (let b = 1; 2 * b * b < p; b++) if (S[p - 2 * b * b]) { ok = true; break; }
    if (!ok) s.add(p);
  }
  return s;
})();
const chain = (p) => { // 커닝엄 사슬(2p+1) 안에서 p가 속한 사슬의 길이
  let a = p; while ((a - 1n) % 2n === 0n && isPrime((a - 1n) / 2n)) a = (a - 1n) / 2n;
  let n = 1; while (isPrime(2n * a + 1n)) { a = 2n * a + 1n; n++; }
  return n;
};
const perms = (s) => {
  if (new Set(s).size === 1) return [s];
  const out = new Set();
  const go = (pre, rest) => { if (!rest) return out.add(pre); [...rest].forEach((c, i) => go(pre + c, rest.slice(0, i) + rest.slice(i + 1))); };
  go('', s);
  return [...out];
};
const allPrime = (arr) => arr.every((x) => x[0] !== '0' && isPrime(BigInt(x)));
const happy = (n) => { const seen = new Set(); while (n !== 1 && !seen.has(n)) { seen.add(n); n = sum(digitsOf(String(n)).map((d) => d * d)); } return n === 1; };
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const ROT = { 0: '0', 1: '1', 6: '9', 8: '8', 9: '6' };
const list = (...a) => { const s = new Set(a.map(BigInt)); return (x) => s.has(x.p); };
const noted = (o) => { const s = new Set(Object.keys(o).map(BigInt)); return { test: (x) => s.has(x.p), notes: o }; };

const MERSENNE_EXP = [2, 3, 5, 7, 13, 17, 19, 31, 61, 89, 107, 127, 521, 607, 1279, 2203, 2281, 3217, 4253, 4423, 9689, 9941, 11213, 19937, 21701, 23209, 44497, 86243, 110503, 132049, 216091, 756839, 859433, 1257787, 1398269, 2976221, 3021377, 6972593, 13466917, 20996011, 24036583, 25964951, 30402457, 32582657, 37156667, 42643801, 43112609, 57885161, 74207281, 77232917, 82589933, 136279841];
const PI_DIGITS = '31415926535897932384626433832795028841971693993751';
const E_DIGITS = '27182818284590452353602874713526624977572470936999';

const ELEMENTS = { 2: '헬륨', 3: '리튬', 5: '붕소', 7: '질소', 11: '나트륨', 13: '알루미늄', 17: '염소', 19: '칼륨', 23: '바나듐', 29: '구리', 31: '갈륨', 37: '루비듐', 41: '나이오븀', 43: '테크네튬', 47: '은', 53: '아이오딘', 59: '프라세오디뮴', 61: '프로메튬', 67: '홀뮴', 71: '루테튬', 73: '탄탈럼', 79: '금', 83: '비스무트', 89: '악티늄', 97: '버클륨', 101: '멘델레븀', 103: '로렌슘', 107: '보륨', 109: '마이트너륨', 113: '니호늄' };

// x = { p: BigInt, s: 십진 문자열, d: 자릿수 배열, n: 안전한 정수일 때의 Number, idx: 몇 번째 소수인지(모르면 0) }
export const CATEGORIES = {
  form: '숫자 모양',
  near: '이웃한 소수',
  theory: '수학적 성질',
  life: '생활 속 숫자',
};

export const FEATURES = [
  // ── 숫자 모양 ─────────────────────────────
  { id: 'len1', cat: 'form', name: '한 자리 소수', desc: '한 자리 소수는 2, 3, 5, 7뿐이에요.', test: (x) => x.s.length === 1 },
  { id: 'len2', cat: 'form', name: '두 자리 소수', desc: '10부터 99까지의 소수예요.', test: (x) => x.s.length === 2 },
  { id: 'len3', cat: 'form', name: '세 자리 소수', desc: '100부터 999까지의 소수예요.', test: (x) => x.s.length === 3 },
  { id: 'len4', cat: 'form', name: '네 자리 소수', desc: '1,000부터 9,999까지의 소수예요.', test: (x) => x.s.length === 4 },
  { id: 'len5', cat: 'form', name: '다섯 자리 소수', desc: '10,000부터 99,999까지의 소수예요. 가장 흔해요.', test: (x) => x.s.length === 5 },
  { id: 'giant', cat: 'form', name: '거대 소수', desc: '10만보다 큰 소수 중에서 특별한 이야기나 성질이 있어 뽑힌 수예요.', test: (x) => x.s.length > 5 },
  { id: 'palin', cat: 'form', name: '거울 소수', desc: '앞에서부터 읽어도 뒤에서부터 읽어도 같은 소수예요.', test: (x) => x.s.length > 1 && x.s === rev(x.s) },
  { id: 'emirp', cat: 'form', name: '거꾸로 소수', desc: '거꾸로 읽으면 다른 소수가 돼요. 영어로는 prime을 거꾸로 써서 emirp라고 해요.', test: (x) => x.s !== rev(x.s) && isPrime(BigInt(rev(x.s))) },
  { id: 'repunit', cat: 'form', name: '1로만 된 소수', desc: '모든 자리가 1인 소수예요. 레퓨닛 소수라고도 해요.', test: (x) => x.s.length > 1 && /^1+$/.test(x.s) },
  { id: 'strobo', cat: 'form', name: '뒤집어도 그대로', desc: '180도 돌려도 같은 수로 보여요.', test: (x) => [...rev(x.s)].map((c) => ROT[c] ?? '?').join('') === x.s },
  { id: 'pdigits', cat: 'form', name: '모든 자리가 소수', desc: '각 자리의 숫자가 모두 2, 3, 5, 7 중 하나예요.', test: (x) => /^[2357]+$/.test(x.s) },
  { id: 'odddigits', cat: 'form', name: '홀수로만 된 수', desc: '각 자리의 숫자가 모두 홀수예요.', test: (x) => x.s.length > 1 && /^[13579]+$/.test(x.s) },
  { id: 'dsum', cat: 'form', name: '더해도 소수', desc: '각 자리의 숫자를 모두 더한 값도 소수예요.', test: (x) => x.s.length > 1 && isPrime(BigInt(sum(x.d))) },
  { id: 'happy', cat: 'form', name: '행복한 소수', desc: '각 자리의 숫자를 제곱해서 더하기를 반복하면 1이 돼요.', test: (x) => x.s !== '1' && happy(sum(x.d.map((d) => d * d))) },
  { id: 'rtrunc', cat: 'form', name: '뒤를 잘라도 소수', desc: '끝자리를 하나씩 지워도 계속 소수예요.', test: (x) => x.s.length > 1 && x.d.every((_, i) => isPrime(BigInt(x.s.slice(0, i + 1)))) },
  { id: 'ltrunc', cat: 'form', name: '앞을 잘라도 소수', desc: '첫 자리를 하나씩 지워도 계속 소수예요. 0이 들어간 수는 제외했어요.', test: (x) => x.s.length > 1 && !x.s.includes('0') && x.d.every((_, i) => isPrime(BigInt(x.s.slice(i)))) },
  { id: 'substr', cat: 'form', name: '어디를 잘라도 소수', desc: '어느 부분을 잘라 읽어도 모두 소수예요. 전부 아홉 개뿐이에요.', test: (x) => { for (let i = 0; i < x.s.length; i++) for (let j = i + 1; j <= x.s.length; j++) if (!isPrime(BigInt(x.s.slice(i, j)))) return false; return true; } },
  { id: 'circular', cat: 'form', name: '돌려도 소수', desc: '맨 앞 숫자를 맨 뒤로 옮기기를 반복해도 계속 소수예요.', test: (x) => x.s.length > 1 && (/^1+$/.test(x.s) || (/^[1379]+$/.test(x.s) && x.d.every((_, i) => isPrime(BigInt(x.s.slice(i) + x.s.slice(0, i)))))) },
  { id: 'permut', cat: 'form', name: '어떻게 섞어도 소수', desc: '숫자의 순서를 어떻게 바꿔도 소수예요.', test: (x) => x.s.length > 1 && (/^1+$/.test(x.s) || (x.s.length < 9 && /^[1379]+$/.test(x.s) && allPrime(perms(x.s)))) },
  { id: 'minimal', cat: 'form', name: '더 줄일 수 없는 소수', desc: '숫자를 몇 개 지워도 더 작은 소수가 나오지 않아요. 전부 26개뿐이에요.', test: list(2, 3, 5, 7, 11, 19, 41, 61, 89, 409, 449, 499, 881, 991, 6469, 6949, 9001, 9049, 9649, 9949, 60649, 666649, 946669, 60000049, 66000049, 66600049) },
  { id: 'asc', cat: 'form', name: '오르막 숫자', desc: '왼쪽에서 오른쪽으로 갈수록 숫자가 커져요.', test: (x) => x.s.length > 2 && x.d.every((d, i) => !i || d > x.d[i - 1]) },
  { id: 'desc', cat: 'form', name: '내리막 숫자', desc: '왼쪽에서 오른쪽으로 갈수록 숫자가 작아져요.', test: (x) => x.s.length > 2 && x.d.every((d, i) => !i || d < x.d[i - 1]) },
  { id: 'consec', cat: 'form', name: '연속된 숫자', desc: '1, 2, 3이나 3, 2, 1처럼 이어지는 숫자가 차례대로 나와요.', test: (x) => x.s.length > 1 && (x.d.every((d, i) => !i || d === x.d[i - 1] + 1) || x.d.every((d, i) => !i || d === x.d[i - 1] - 1) || ['1234567891', '12345678910987654321', '12345678901234567891', '1234567891234567891234567891'].includes(x.s)) },
  { id: 'nearrep', cat: 'form', name: '한 끗 차이', desc: '한 자리만 빼고 모두 같은 숫자예요.', test: (x) => { if (x.s.length < 4) return false; const c = {}; for (const d of x.s) c[d] = (c[d] || 0) + 1; const v = Object.values(c); return v.length === 2 && Math.min(...v) === 1; } },
  { id: 'two', cat: 'form', name: '두 가지 숫자', desc: '서로 다른 숫자 두 가지로만 이루어져 있어요.', test: (x) => x.s.length >= 4 && new Set(x.s).size === 2 },
  { id: 'wave', cat: 'form', name: '물결 숫자', desc: '두 숫자가 번갈아 나와요.', test: (x) => x.s.length >= 3 && x.s[0] !== x.s[1] && [...x.s].every((c, i) => c === x.s[i % 2]) },
  { id: 'triple', cat: 'form', name: '세 번 연속', desc: '같은 숫자가 세 번 이상 이어서 나와요.', test: (x) => /(\d)\1\1/.test(x.s) },
  { id: 'distinct', cat: 'form', name: '겹치지 않는 숫자', desc: '다섯 자리 이상이고, 각 자리의 숫자가 모두 달라요.', test: (x) => x.s.length >= 5 && new Set(x.s).size === x.s.length },
  { id: 'seven', cat: 'form', name: '7이 들어간 수', desc: '숫자 7이 한 번 이상 나와요.', test: (x) => x.s.includes('7') },
  { id: 'jackpot', cat: 'form', name: '트리플 세븐', desc: '7이 세 번 이상 이어서 나와요.', test: (x) => x.s.includes('777') },
  { id: 'zero', cat: 'form', name: '0이 들어간 수', desc: '숫자 0이 한 번 이상 나와요.', test: (x) => x.s.includes('0') },
  { id: 'binpal', cat: 'form', name: '이진수로 쓰면 거울', desc: '이진수로 바꿔 쓰면 앞뒤 어느 쪽에서 읽어도 같아요.', test: (x) => { const b = x.p.toString(2); return b === rev(b); } },
  { id: 'end1', cat: 'form', name: '1로 끝나는 수', desc: '일의 자리 숫자가 1이에요.', test: (x) => x.s.length > 1 && x.s.endsWith('1') },
  { id: 'end3', cat: 'form', name: '3으로 끝나는 수', desc: '일의 자리 숫자가 3이에요.', test: (x) => x.s.length > 1 && x.s.endsWith('3') },
  { id: 'end7', cat: 'form', name: '7로 끝나는 수', desc: '일의 자리 숫자가 7이에요.', test: (x) => x.s.length > 1 && x.s.endsWith('7') },
  { id: 'end9', cat: 'form', name: '9로 끝나는 수', desc: '일의 자리 숫자가 9예요.', test: (x) => x.s.length > 1 && x.s.endsWith('9') },
  { id: 'gate', cat: 'form', name: '자릿수의 처음과 끝', desc: '자릿수가 같은 소수 중에서 가장 작거나 가장 커요.', test: (x) => { const n = BigInt(x.s.length); const lo = 10n ** (n - 1n), hi = 10n ** n; return prevPrime(x.p) === null || prevPrime(x.p) < lo || nextPrime(x.p) > hi; }, heavy: true },

  // ── 이웃한 소수 ─────────────────────────────
  { id: 'twin', cat: 'near', name: '쌍둥이 소수', desc: '차이가 2인 소수가 있어요.', test: (x) => isPrime(x.p - 2n) || isPrime(x.p + 2n) },
  { id: 'cousin', cat: 'near', name: '사촌 소수', desc: '차이가 4인 소수가 있어요.', test: (x) => isPrime(x.p - 4n) || isPrime(x.p + 4n) },
  { id: 'sexy', cat: 'near', name: '여섯 칸 이웃', desc: '차이가 6인 소수가 있어요.', test: (x) => isPrime(x.p - 6n) || isPrime(x.p + 6n) },
  { id: 'triplet', cat: 'near', name: '세쌍둥이 소수', desc: '3보다 큰 소수 셋이 차이 6 이내로 모여 있어요.', test: (x) => { const t = (a) => isPrime(a) && isPrime(a + 6n) && (isPrime(a + 2n) || isPrime(a + 4n)); return [0n, 2n, 4n, 6n].some((d) => { const a = x.p - d; return a > 3n && t(a) && (d === 0n || d === 6n || isPrime(a + d)); }); } },
  { id: 'quad', cat: 'near', name: '네쌍둥이 소수', desc: '3보다 큰 소수 넷이 차이 8 이내로 모여 있어요.', test: (x) => [0n, 2n, 6n, 8n].some((d) => x.p - d > 3n && quad(x.p - d)) },
  { id: 'lonely', cat: 'near', name: '외딴 소수', desc: '바로 앞과 바로 뒤의 소수가 모두 20 이상 떨어져 있어요.', test: (x) => x.p > 30n && x.p - prevPrime(x.p) >= 20n && nextPrime(x.p) - x.p >= 20n, heavy: true },
  { id: 'balanced', cat: 'near', name: '균형 소수', desc: '바로 앞 소수와 바로 뒤 소수의 정확히 한가운데에 있어요.', test: (x) => { const a = prevPrime(x.p); return a !== null && a + nextPrime(x.p) === 2n * x.p; }, heavy: true },
  { id: 'recgap', cat: 'near', name: '기록적인 간격', desc: '다음 소수까지의 간격이 그때까지 나온 간격 중에서 가장 길어요.', test: (x) => x.n && recordGaps.has(x.n) },

  // ── 수학적 성질 ─────────────────────────────────
  { id: 'pyth', cat: 'theory', name: '피타고라스 소수', desc: '4로 나누면 1이 남아요. 두 제곱수의 합으로 쓸 수 있어요.', test: (x) => x.p % 4n === 1n },
  { id: 'gauss', cat: 'theory', name: '가우스 소수', desc: '4로 나누면 3이 남아요. 허수가 들어간 가우스 정수에서도 더 나누어지지 않아요.', test: (x) => x.p % 4n === 3n },
  { id: 'sophie', cat: 'theory', name: '소피 제르맹 소수', desc: '2배에 1을 더한 수도 소수예요.', test: (x) => isPrime(2n * x.p + 1n) },
  { id: 'safe', cat: 'theory', name: '안전 소수', desc: '1을 빼고 2로 나눈 수도 소수예요. 암호를 만들 때 자주 써요.', test: (x) => isPrime((x.p - 1n) / 2n) && x.p > 3n },
  { id: 'chain4', cat: 'theory', name: '네 단계 사슬', desc: '2배에 1을 더하기를 반복할 때, 소수가 네 번 이상 이어지는 사슬에 들어 있어요.', test: (x) => chain(x.p) >= 4 },
  { id: 'chen', cat: 'theory', name: '천징룬 소수', desc: '2를 더한 수가 소수이거나 두 소수의 곱이에요.', test: (x) => { const q = x.p + 2n; if (isPrime(q)) return true; if (!x.n || x.n > 1e13) return false; for (const f of wideList) { if (BigInt(f) * BigInt(f) > q) return false; if (q % BigInt(f) === 0n) return isPrime(q / BigInt(f)); } return false; } },
  { id: 'reptend', cat: 'theory', name: '가장 긴 순환마디', desc: '1을 이 소수로 나누면 소수점 아래에 반복되는 마디가 가장 길게 나와요.', test: (x) => x.n && x.n <= WIDE && isFullReptend(x.n) },
  { id: 'unique', cat: 'theory', name: '하나뿐인 순환마디', desc: '1을 이 소수로 나누면 나오는 순환마디의 길이가 다른 어떤 소수와도 같지 않아요.', test: list(3, 11, 37, 101, 9091, 9901, 333667, 909091, 99990001, 999999000001, '9999999900000001', '909090909090909091', '1111111111111111111', '11111111111111111111111') },
  { id: 'super', cat: 'theory', name: '소수 번째 소수', desc: '소수를 작은 것부터 셌을 때 순번도 소수예요.', test: (x) => x.idx && S[x.idx] === 1 },
  { id: 'super2', cat: 'theory', name: '순번의 순번까지 소수', desc: '순번이 소수이고, 그 순번의 순번도 소수예요.', test: (x) => x.idx && S[x.idx] === 1 && S[indexOf.get(x.idx)] === 1 },
  { id: 'ramanujan', cat: 'theory', name: '라마누잔 소수', desc: '라마누잔이 소수의 분포를 연구하면서 찾아낸 소수예요.', test: (x) => x.n && ramanujanSet.has(x.n) },
  { id: 'lucky', cat: 'theory', name: '행운의 소수', desc: '행운수를 골라내는 체에서도 끝까지 남는 소수예요.', test: (x) => x.n && luckySet.has(x.n) },
  { id: 'sq1', cat: 'theory', name: '제곱수의 다음 수', desc: '어떤 수를 제곱하고 1을 더한 소수예요.', test: (x) => isSquare(x.p - 1n) },
  { id: 'sqsq', cat: 'theory', name: '연속한 제곱의 합', desc: '연속한 두 수를 각각 제곱해서 더한 소수예요.', test: (x) => { const t = 2n * x.p - 1n; return x.p > 2n && isSquare(t); } },
  { id: 'cuban', cat: 'theory', name: '세제곱수의 차이', desc: '연속한 두 세제곱수의 차이예요. 점을 벌집 모양으로 늘어놓은 개수이기도 해요.', test: (x) => { const t = 12n * x.p - 3n; return x.p > 3n && isSquare(t) && (isqrt(t) - 3n) % 6n === 0n; } },
  { id: 'star', cat: 'theory', name: '별 소수', desc: '점을 육각별 모양으로 늘어놓은 개수예요.', test: (x) => { const t = 6n * x.p + 3n; return isSquare(t) && (isqrt(t) + 3n) % 6n === 0n; } },
  { id: 'euler41', cat: 'theory', name: '오일러의 공식', desc: 'n² + n + 41의 n에 수를 넣으면 나오는 소수예요.', test: (x) => { const t = 4n * x.p - 163n; return x.p >= 41n && isSquare(t); } },
  { id: 'eulerlucky', cat: 'theory', name: '오일러의 행운수', desc: 'n² + n에 이 수를 더하면 소수가 연달아 나와요. 전부 여섯 개뿐이에요.', test: list(2, 3, 5, 11, 17, 41) },
  { id: 'proth', cat: 'theory', name: '프로트 소수', desc: 'k × 2ⁿ + 1 꼴의 소수예요. k는 2ⁿ보다 작은 홀수예요.', test: (x) => { let m = x.p - 1n, k = 1n; while (m % 2n === 0n && m > 0n) { m /= 2n; k *= 2n; } return x.p > 2n && k > m; } },
  { id: 'pierpont', cat: 'theory', name: '피어폰트 소수', desc: '1을 뺀 수가 2와 3만 곱해서 만든 수예요.', test: (x) => { let m = x.p - 1n; while (m % 2n === 0n && m) m /= 2n; while (m % 3n === 0n && m) m /= 3n; return m === 1n; } },
  { id: 'mersenne', cat: 'theory', name: '메르센 소수', desc: '2를 여러 번 곱한 뒤 1을 뺀 소수예요. 가장 큰 소수 기록은 대부분 메르센 소수예요.', test: (x) => pow2(x.p + 1n) },
  { id: 'mexp', cat: 'theory', name: '메르센 소수의 지수', desc: '2를 이 수만큼 거듭제곱하고 1을 빼면 소수가 돼요. 2024년까지 52개가 발견됐어요.', test: list(...MERSENNE_EXP) },
  { id: 'fermat', cat: 'theory', name: '페르마 소수', desc: '3, 5, 17, 257, 65537. 지금까지 이 다섯 개만 발견됐어요.', test: list(3, 5, 17, 257, 65537) },
  { id: 'fib', cat: 'theory', name: '피보나치 소수', desc: '앞의 두 수를 더해 가는 피보나치 수열에 나오는 소수예요.', test: (x) => fib.has(x.p) },
  { id: 'lucas', cat: 'theory', name: '뤼카 소수', desc: '2와 1로 시작해 앞의 두 수를 더해 가는 뤼카 수열에 나오는 소수예요.', test: (x) => lucas.has(x.p) },
  { id: 'pell', cat: 'theory', name: '펠 소수', desc: '√2에 점점 가까워지는 분수들의 분모로 나오는 소수예요.', test: (x) => pell.has(x.p) },
  { id: 'partition', cat: 'theory', name: '분할수 소수', desc: '어떤 수를 덧셈으로 나타내는 방법의 가짓수가 이 소수와 같아요.', test: (x) => partitions.has(x.p) },
  { id: 'factorial', cat: 'theory', name: '팩토리얼 옆 소수', desc: '1부터 차례로 곱한 팩토리얼보다 1 크거나 작은 소수예요.', test: (x) => factorialSet.has(x.p) },
  { id: 'primorial', cat: 'theory', name: '소수의 곱 옆 소수', desc: '소수를 2부터 차례로 곱한 수보다 1 크거나 작은 소수예요.', test: (x) => primorialSet.has(x.p) },
  { id: 'wilson', cat: 'theory', name: '윌슨 소수', desc: '윌슨 정리를 한 단계 더 강하게 만족하는 소수예요. 5, 13, 563만 알려져 있어요.', test: list(5, 13, 563) },
  { id: 'wieferich', cat: 'theory', name: '비퍼리히 소수', desc: '페르마의 마지막 정리를 연구하면서 알려진 소수예요. 1093과 3511만 발견됐어요.', test: list(1093, 3511) },
  { id: 'wolsten', cat: 'theory', name: '볼스텐홀름 소수', desc: '이항계수에 관한 볼스텐홀름 정리를 더 강하게 만족하는 소수예요. 두 개만 알려져 있어요.', test: list(16843, 2124679) },
  { id: 'stern', cat: 'theory', name: '슈테른 소수', desc: '더 작은 소수에 제곱수의 2배를 더해서는 만들 수 없는 소수예요. 여덟 개만 알려져 있어요.', test: (x) => x.n && sternSet.has(x.n) },
  { id: 'moonshine', cat: 'theory', name: '초특이 소수', desc: '몬스터 군의 크기를 나누는 소수 열다섯 개 중 하나예요.', test: list(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 41, 47, 59, 71) },
  { id: 'heegner', cat: 'theory', name: '헤그너 수', desc: '정수를 허수까지 넓혀도 소인수분해가 한 가지로만 되게 하는 아홉 개의 수 중 하나예요.', test: list(2, 3, 7, 11, 19, 43, 67, 163) },

  // ── 생활 속 숫자 ─────────────────────────────
  { id: 'date', cat: 'life', name: '날짜로 읽는 수', desc: '월과 일을 이어 쓴 실제 날짜로 읽을 수 있어요.', test: (x) => { if (x.s.length < 3 || x.s.length > 4) return false; const m = Math.floor(x.n / 100), d = x.n % 100; return m >= 1 && m <= 12 && d >= 1 && d <= DAYS[m - 1]; }, note: (x) => `${Math.floor(x.n / 100)}월 ${x.n % 100}일` },
  { id: 'clock', cat: 'life', name: '시각으로 읽는 수', desc: '24시간제 시계에 나오는 시각으로 읽을 수 있어요.', test: (x) => (x.s.length === 3 || x.s.length === 4) && Math.floor(x.n / 100) < 24 && x.n % 100 < 60, note: (x) => `${Math.floor(x.n / 100)}시 ${String(x.n % 100).padStart(2, '0')}분` },
  { id: 'year', cat: 'life', name: '연도로 읽는 수', desc: '1001년부터 2027년까지의 연도로 읽을 수 있어요.', test: (x) => x.n >= 1001 && x.n <= 2027, note: (x) => `서기 ${x.n}년` },
  { id: 'day8', cat: 'life', name: '여덟 자리 날짜', desc: '연월일을 이어 쓴 여덟 자리 수가 소수예요.', test: list(...STORIES.filter(([n, kind]) => kind === 'day' && n > 1e7).map(([n]) => n)) },
  { id: 'element', cat: 'life', name: '원자 번호', desc: '주기율표에 있는 원소의 원자 번호예요.', ...noted(Object.fromEntries(Object.entries(ELEMENTS).map(([k, v]) => [k, `원자 번호 ${k}, ${v}`]))) },
  { id: 'http', cat: 'life', name: '웹 응답 코드', desc: '웹 서버가 브라우저에 보내는 상태 코드예요.', ...noted({ 103: '103 Early Hints', 307: '307 Temporary Redirect', 409: '409 Conflict', 421: '421 Misdirected Request', 431: '431 Request Header Fields Too Large', 503: '503 Service Unavailable' }) },
  { id: 'port', cat: 'life', name: '인터넷 포트 번호', desc: '널리 쓰이는 인터넷 서비스의 기본 포트 번호예요.', ...noted({ 23: '텔넷', 53: 'DNS, 주소를 찾아 주는 서비스', 179: 'BGP, 데이터가 지나갈 길을 정하는 규칙', 443: 'HTTPS, 지금 이 사이트도 쓰는 포트', 3389: '원격 데스크톱', 6379: 'Redis' }) },
  { id: 'pi', cat: 'life', name: '원주율의 앞부분', desc: '원주율의 숫자를 맨 앞부터 이어 쓴 소수예요.', test: (x) => PI_DIGITS.startsWith(x.s) },
  { id: 'e', cat: 'life', name: '자연상수의 앞부분', desc: '자연상수 e의 숫자를 맨 앞부터 이어 쓴 소수예요.', test: (x) => E_DIGITS.startsWith(x.s) },
  { id: 'milestone', cat: 'life', name: '딱 떨어지는 순번', desc: '10번째, 100번째처럼 딱 떨어지는 순번의 소수예요.', test: (x) => x.idx >= 10 && /^10+$/.test(String(x.idx)), note: (x) => `${x.idx.toLocaleString('ko-KR')}번째 소수` },
];

// 무리마다 모아 보이도록 같은 갈래의 끝에 끼워 넣습니다.
for (const f of MORE_FEATURES) FEATURES.splice(FEATURES.findLastIndex((x) => x.cat === f.cat) + 1, 0, f);

export { S, indexOf, nextPrime, prevPrime };
