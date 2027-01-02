// data/primes.json을 만듭니다.  실행: node tools/build-data.mjs
// 특징이나 이야기를 고친 뒤 한 번 돌리면 개수, 가중치, 등급이 전부 다시 계산됩니다.
import { readFileSync, writeFileSync } from 'node:fs';
import { FEATURES, CATEGORIES, POOL_LIMIT, S, indexOf, isPrime } from './features.mjs';
import { STORIES, STORY_KINDS, EXTRA } from './stories.mjs';
import { KNOWN_ORDER } from './more.mjs';
import { GRADES } from '../js/core/grades.js';

const log = (...a) => { if (!process.argv.includes('--quiet')) console.log(...a); };

// 1. 뽑기 대상: 10만 미만의 모든 소수 + 이야기가 있는 큰 소수
const set = new Set();
for (let i = 2; i < POOL_LIMIT; i++) if (S[i]) set.add(BigInt(i));
for (const v of [...STORIES.map((s) => s[0]), ...EXTRA]) {
  const n = BigInt(v);
  if (!isPrime(n)) throw new Error(`소수가 아닙니다: ${v}`);
  set.add(n);
}
const pool = [...set].sort((a, b) => (a < b ? -1 : 1));
const xs = pool.map((p) => {
  const s = String(p);
  return { p, s, d: [...s].map(Number), n: p <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(p) : 0, idx: indexOf.get(Number(p)) || KNOWN_ORDER[s] || 0 };
});
const at = new Map(pool.map((p, i) => [String(p), i]));

// 2. 특징별로 해당하는 소수를 모두 찾고, 그 개수로 가중치를 매깁니다.
const N = pool.length;
const weight = (count) => Math.round(10 * Math.log2(N / count));
// 소수를 더하면 어떤 특징은 흔해져 가중치가 내려갑니다. 이미 획득한 소수의 값과 등급이 떨어지지 않도록,
// 처음 공개한 날의 가중치(first-weights.json)보다는 내려가지 않게 합니다.
const FIRST = JSON.parse(readFileSync(new URL('./first-weights.json', import.meta.url), 'utf8'));
const feats = [];
for (const f of FEATURES) {
  const members = [];
  const notes = {};
  xs.forEach((x, i) => {
    if (!f.test(x)) return;
    members.push(i);
    const note = f.notes?.[x.s] ?? (typeof f.note === 'function' ? f.note(x) : undefined);
    if (f.notes && note) notes[i] = note;
  });
  if (!members.length) throw new Error(`해당하는 소수가 없습니다: ${f.id}`);
  feats.push({ id: f.id, cat: f.cat, name: f.name, desc: f.desc, count: members.length, w: Math.max(weight(members.length), FIRST[f.id] || 0), members, notes });
}
for (const [n, kind, name, desc] of STORIES) {
  if (!STORY_KINDS[kind]) throw new Error(`모르는 종류: ${kind}`);
  const dup = feats.filter((f) => f.id.startsWith(`s:${n}:${kind}`)).length; // 같은 종류의 이야기가 둘이면 뒤에 번호를 붙입니다.
  feats.push({ id: `s:${n}:${kind}${dup ? `:${dup + 1}` : ''}`, cat: kind, name, desc, count: 1, w: weight(1), members: [at.get(String(n))], notes: {} });
}

// 3. 소수의 희소성 값 = 가진 특징의 가중치를 모두 더한 값
const score = new Array(N).fill(0);
for (const f of feats) for (const i of f.members) score[i] += f.w;
const gradeOf = (v) => { let g = 0; GRADES.forEach((G, i) => { if (v >= G.min) g = i; }); return g; };
const grades = score.map(gradeOf);

// 4. 저장. 목록은 차이값으로 적어 크기를 줄입니다.
const delta = (a) => a.map((v, i) => (i ? v - a[i - 1] : v)).map((v) => v.toString(36)).join(' ');
const big = pool.filter((p) => p >= BigInt(POOL_LIMIT)).map(String);
const out = {
  version: 1,
  limit: POOL_LIMIT,
  size: N,
  big,
  categories: { ...CATEGORIES, ...STORY_KINDS },
  features: feats.map((f) => ({
    id: f.id,
    cat: f.cat, name: f.name, desc: f.desc, n: f.count, w: f.w, m: delta(f.members),
    ...(Object.keys(f.notes).length ? { notes: f.notes } : {}),
  })),
  order: xs.map((x) => x.idx).filter((_, i) => pool[i] >= BigInt(POOL_LIMIT)),
};
const ids = new Set();
for (const f of out.features) { if (ids.has(f.id)) throw new Error(`특징 id가 겹칩니다: ${f.id}`); ids.add(f.id); }
const json = `{${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${k === 'features' ? `[\n${v.map((f) => JSON.stringify(f)).join(',\n')}\n]` : JSON.stringify(v)}`).join(',\n')}}\n`;
writeFileSync(new URL('../data/primes.json', import.meta.url), json);

// 5. 요약
log(`소수 ${N}개 (10만 초과 ${big.length}개), 특징 ${feats.length}가지, 파일 ${(json.length / 1024).toFixed(0)}KB`);
const sorted = [...score].sort((a, b) => a - b);
log('희소성 분위수', [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.98, 0.99, 0.997, 1].map((q) => `${q}:${sorted[Math.min(N - 1, Math.floor(q * N))]}`).join(' '));
GRADES.forEach((G, g) => { const c = grades.filter((v) => v === g).length; log(G.name.padEnd(5), String(G.min).padStart(4), '이상', String(c).padStart(5), `${((100 * c) / N).toFixed(2)}%`); });
if (process.argv.includes('--table')) {
  log(STORIES.map(([n]) => `${String(n).slice(0, 20)}:${GRADES[grades[at.get(String(n))]].name}${score[at.get(String(n))]}`).join(' '));
  for (const f of [...feats].sort((a, b) => b.count - a.count)) if (!f.id.startsWith('s:')) log(String(f.count).padStart(5), String(f.w).padStart(4), f.id, f.name);
  const top = score.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
  log(top.slice(0, 120).map(([v, i]) => `${String(pool[i]).slice(0, 24)}=${v}`).join('  '));
}
export { pool, feats, score, grades, xs };
