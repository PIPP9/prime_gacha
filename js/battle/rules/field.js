// 필드: 크기, 수, 지형, 날씨. 씨앗 하나로 어디서나 똑같이 만들어집니다.
import { rng, hash, draw, strength, LAND, LANDMARKS } from './num.js';

// n 한 변, deck 나가는 소수, depth 배치 깊이, step 걸음 배율, reach 사정거리 배율, sight 시야와 능력 배율, leap 제곱합 도약의 가장 긴 걸음, turns 턴 수, sec 턴 시간(초)
export const SIZES = [
  { id: 'mini', name: '미니', n: 31, deck: 5, depth: 5, step: 1, reach: 1, sight: 1, leap: 6, turns: 23, sec: 40 },
  { id: 'medium', name: '미디움', n: 79, deck: 7, depth: 11, step: 2, reach: 1, sight: 1.5, leap: 11, turns: 31, sec: 50 },
  { id: 'regular', name: '레귤러', n: 149, deck: 11, depth: 19, step: 3, reach: 2, sight: 2, leap: 17, turns: 37, sec: 60 },
  { id: 'large', name: '라지', n: 233, deck: 13, depth: 29, step: 4, reach: 2, sight: 2.5, leap: 23, turns: 43, sec: 75 },
  { id: 'huge', name: '휴즈', n: 337, deck: 17, depth: 41, step: 6, reach: 3, sight: 3, leap: 31, turns: 47, sec: 90 },
  { id: 'extreme', name: '익스트림', n: 467, deck: 23, depth: 53, step: 8, reach: 3, sight: 4, leap: 41, turns: 53, sec: 120 },
];
export const PLACE_SEC = 60;
export const HOLE = 1;
/** 여덟 방향 */
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
/** 가장 느린 유닛도 오를 수 있는 높이 차이 */
const EASY = 1;

const smooth = (t) => t * t * (3 - 2 * t);
/** 부드럽게 이어지는 무작위 높낮이 (0에서 1) */
function noise(x, y, scale, seed) {
  const a = x / scale, b = y / scale;
  const i = Math.floor(a), j = Math.floor(b);
  const u = smooth(a - i), v = smooth(b - j);
  const p = hash(i, j, seed), q = hash(i + 1, j, seed), r = hash(i, j + 1, seed), s = hash(i + 1, j + 1, seed);
  return (p + (q - p) * u) * (1 - v) + (r + (s - r) * u) * v;
}
const layered = (x, y, scale, seed) => noise(x, y, scale, seed) * 0.68 + noise(x, y, scale * 0.45, seed + 31) * 0.32;

/** 한 칸 옮기는 데 드는 걸음: 한 단 오를 때마다 1, 두 단 내려갈 때마다 1이 더 듭니다. */
export const climb = (from, to) => 1 + (to > from ? to - from : (from - to) >> 1);

export function createField(k, seed, players = 2) {
  if (![2, 3, 4].includes(players)) throw new RangeError('대전 인원');
  if (players === 3) return triangle(k, seed);
  const S = SIZES[k];
  const { n } = S;
  const N = n * n;
  const r = rng(seed ^ 0x5f3759df);
  const num = new Uint16Array(N), str = new Uint8Array(N), h = new Int8Array(N), hole = new Uint8Array(N), land = new Uint8Array(N);
  const salt = seed & 0xffff;

  // 1. 높낮이. 한가운데를 중심으로 180도 돌려도 같은 모양이라 어느 쪽도 유리하지 않습니다.
  const big = Math.min(46, Math.max(8, n / 4.2)), mid = (n - 1) / 2;
  const sym = (x, y, f) => {      // 가운데 줄 가까이에서는 양쪽을 섞어 이음매를 없앱니다.
    const a = y > mid ? [n - 1 - x, n - 1 - y] : [x, y];
    const w = Math.min(1, Math.abs(y - mid) / 5);
    const v = f(a[0], a[1]);
    return w >= 1 ? v : v * (0.5 + w * 0.5) + f(n - 1 - a[0], n - 1 - a[1]) * (0.5 - w * 0.5);
  };
  const tall = n < 40 ? 15 : n < 100 ? 20 : 26;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const edge = Math.min(y, n - 1 - y) - S.depth;           // 배치하는 곳은 평평합니다.
    if (edge < 0) continue;
    const k2 = Math.min(1, (edge + 1) / 4);
    const m = sym(x, y, (a, b) => layered(a, b, big, salt));
    const g = sym(x, y, (a, b) => layered(a, b, big * 1.3, salt + 977));
    const c = sym(x, y, (a, b) => noise(a, b, big * 0.8, salt + 411));
    const d = sym(x, y, (a, b) => noise(a, b, 2.6, salt + 7) * 0.55 + noise(a, b, big * 0.6, salt + 59) * 0.45);
    let v = 0;
    if (m > 0.58) v = (m - 0.58) * tall + 0.6;               // 산
    if (c > 0.66) v += 2;                                    // 절벽으로 둘러싸인 대지
    const band = Math.abs(g - 0.5);
    if (band < 0.045 && v < 3) v = band < 0.02 ? -3 : -1.6;  // 협곡
    h[i] = Math.max(-4, Math.min(8, Math.round(v * k2)));
    if (d > 0.7 && edge > 0) hole[i] = HOLE;                 // 낭떠러지
  }
  // 대칭을 정확히 맞춥니다.
  for (let i = 0; i < N >> 1; i++) { h[N - 1 - i] = h[i]; hole[N - 1 - i] = hole[i]; }
  hole[N >> 1] = 0;
  connect({ n, h, hole });

  // 2. 수. 명소는 서로 떨어뜨려 놓고, 자리만 양쪽이 대칭입니다.
  for (let i = 0; i < N; i++) num[i] = draw(r);
  const want = Math.round(N * 0.0035) + 3;
  const spots = [];
  for (let t = 0; t < want * 30 && spots.length < want; t++) {
    const y = S.depth + 1 + r.int((n >> 1) - S.depth - 1), x = 1 + r.int(n - 2);
    const i = y * n + x;
    if (hole[i] || spots.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 5 || Math.abs(n - 1 - a - x) + Math.abs(n - 1 - b - y) < 5)) continue;
    spots.push([x, y]);
    for (const j of [i, N - 1 - i]) { num[j] = LAND[r.int(LAND.length)]; }
  }
  for (let i = 0; i < N; i++) { str[i] = strength(num[i]); land[i] = LANDMARKS[num[i]] ? 1 : 0; }

  // 3. 날씨. 둘씩 마주 보며 천천히 흘러갑니다.
  const weather = [];
  const pairs = n < 40 ? 1 : n < 100 ? 2 : n < 240 ? 4 : 7;
  for (let t = 0; t < pairs; t++) {
    const kind = r.chance(0.5) ? 'fog' : 'rain';
    const w = { kind, x: r.real() * n, y: n * (0.22 + r.real() * 0.28), r: n * (0.09 + r.real() * 0.07) + 1.5, vx: (r.real() - 0.5) * n * 0.05, vy: (r.real() - 0.5) * n * 0.03 };
    weather.push(w, { ...w, x: n - 1 - w.x, y: n - 1 - w.y, vx: -w.vx, vy: -w.vy });
  }
  const F = { k, size: S, n, N, seed, num, str, h, hole, land, weather, players };
  if (players === 4) {
    const d = S.depth;
    zones(F, [[0, 0], [n - d, n - d], [n - d, 0], [0, n - d]].map(([x, y]) =>
      Array.from({ length: d * d }, (_, i) => (y + Math.floor(i / d)) * n + x + i % d)));
  }
  return F;
}

function zones(F, lists) {
  F.zones = lists;
  F.zoneOwner = new Int8Array(F.N).fill(-1);
  lists.forEach((list, side) => { for (const i of list) F.zoneOwner[i] = side; });
}

// 정삼각형을 격자에 새기고 각 꼭짓점에서 가장 가까운 같은 수의 칸을 배정합니다.
// 바깥은 영구 낭떠러지로 처리해 이동, 도약, 수복, 점령 모두 경계를 따릅니다.
function triangle(k, seed) {
  const size = SIZES[k], { n, depth: d } = size, N = n * n;
  const mid = (n - 1) / 2, height = Math.round(mid * Math.sqrt(3));
  const top = Math.floor(mid - height / 2), bottom = top + height;
  const num = new Uint16Array(N).fill(1), str = new Uint8Array(N), h = new Int8Array(N);
  const hole = new Uint8Array(N).fill(HOLE), land = new Uint8Array(N);
  const F = { k, size, n, N, seed, num, str, h, hole, land, players: 3, weather: [], center: [mid, top + 2 * height / 3] };
  const r = rng(seed ^ 0x2f136598);
  for (let y = top; y <= bottom; y++) {
    const w = Math.floor(mid * (y - top) / height);
    for (let x = mid - w; x <= mid + w; x++) hole[y * n + x] = 0;
  }
  zones(F, [[mid, top], [0, bottom], [n - 1, bottom]].map(([a, b]) => {
    const candidates = [];
    for (let y = Math.max(top, b - 3 * d); y <= Math.min(bottom, b + 3 * d); y++) {
      for (let x = Math.max(0, a - 3 * d); x <= Math.min(n - 1, a + 3 * d); x++) {
        const i = y * n + x;
        if (!hole[i]) candidates.push([i, (x - a) ** 2 + (y - b) ** 2]);
      }
    }
    return candidates.sort((u, v) => u[1] - v[1]).slice(0, d * d).map(([i]) => i);
  }));
  for (let i = 0; i < N; i++) if (!hole[i]) {
    const x = i % n, y = Math.floor(i / n);
    if (F.zoneOwner[i] < 0) h[i] = layered(x, y, Math.max(6, n / 8), seed) > 0.55 ? 1 : 0;
    num[i] = F.zoneOwner[i] < 0 && r.chance(0.007) ? LAND[r.int(LAND.length)] : draw(r);
    str[i] = strength(num[i]);
    land[i] = LANDMARKS[num[i]] ? 1 : 0;
  }
  const count = 1 + Math.floor(n / 100);
  for (let j = 0; j < count; j++) {
    const kind = r.chance(0.5) ? 'fog' : 'rain';
    for (const [dx, dy] of [[0, -1], [Math.sqrt(3) / 2, 0.5], [-Math.sqrt(3) / 2, 0.5]]) {
      const radius = n * (0.17 + j * 0.045);
      F.weather.push({ kind, x: mid + dx * radius, y: F.center[1] + dy * radius, r: n * 0.09, vx: -dy * n * 0.007, vy: dx * n * 0.007 });
    }
  }
  return F;
}

/** 그 턴에 구름이 있는 자리. 필드 밖으로 나가면 반대쪽에서 다시 들어옵니다. */
export function clouds(F, turn) {
  const { n } = F;
  return F.weather.map((w) => { const pad = w.r + 2, L = n + pad * 2; const wrap = (v) => ((((v + pad) % L) + L) % L) - pad; return { kind: w.kind, r: w.r, x: wrap(w.x + w.vx * turn), y: wrap(w.y + w.vy * turn) }; });
}
export const cloudAt = (list, x, y) => { let out = ''; for (const c of list) if ((c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) <= c.r * c.r) { if (c.kind === 'fog') return 'fog'; out = c.kind; } return out; };

/** 한쪽 끝에서 나머지 땅까지 가장 느린 유닛도 갈 수 있게 비탈과 다리를 놓고, 아주 작은 외딴 땅은 낭떠러지로 바꿉니다. */
function connect({ n, h, hole }) {
  const N = n * n;
  const seen = new Uint8Array(N);
  const queue = new Int32Array(N);
  let head = 0, tail = 0;
  const push = (i) => { seen[i] = 1; queue[tail++] = i; };
  const around = (i, f) => { const x = i % n, y = (i - x) / n; for (let d = 0; d < 4; d++) { const a = x + DIRS[d][0], b = y + DIRS[d][1]; if (a >= 0 && b >= 0 && a < n && b < n) f(b * n + a); } };
  const flood = () => { while (head < tail) { const i = queue[head++]; around(i, (j) => { if (!seen[j] && !hole[j] && h[j] - h[i] <= EASY) push(j); }); } };
  const set = (i, v) => { h[i] = v; h[N - 1 - i] = v; };
  push(0);
  for (let guard = 0; guard < N; guard++) {
    flood();
    // 막힌 곳에서 가장 덜 깎아도 되는 칸 하나를 비탈로 만듭니다.
    let best = -1, low = 99, from = 0;
    for (let q = 0; q < tail; q++) { const i = queue[q]; around(i, (j) => { if (!seen[j] && !hole[j] && h[j] - h[i] < low) { low = h[j] - h[i]; best = j; from = i; } }); if (low === EASY + 1) break; }
    if (best < 0) break;
    set(best, h[from] + EASY);
    head = 0;                                   // 대칭 자리도 낮아졌으니 다시 살핍니다.
  }
  // 낭떠러지로 끊긴 땅
  for (let guard = 0; guard < 200; guard++) {
    const lost = [];
    const mark = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (!seen[i] && !hole[i] && !mark[i]) { const part = [i]; mark[i] = 1; for (let q = 0; q < part.length; q++) around(part[q], (j) => { if (!seen[j] && !hole[j] && !mark[j]) { mark[j] = 1; part.push(j); } }); lost.push(part); }
    if (!lost.length) return;
    const part = lost[0];
    if (part.length <= 9) { for (const i of part) { hole[i] = 1; hole[N - 1 - i] = 1; if (seen[N - 1 - i]) seen[N - 1 - i] = 0; } seen.fill(0); head = tail = 0; push(0); flood(); continue; }
    // 가장 짧은 낭떠러지를 메워 다리를 놓습니다.
    const prev = new Int32Array(N).fill(-2);
    const line = [...part];
    for (const i of part) prev[i] = -1;
    let end = -1;
    for (let q = 0; q < line.length && end < 0; q++) around(line[q], (j) => { if (end >= 0 || prev[j] !== -2) return; prev[j] = line[q]; if (seen[j]) end = j; else line.push(j); });
    if (end < 0) return;
    for (let i = prev[end]; i >= 0 && hole[i]; i = prev[i]) { hole[i] = hole[N - 1 - i] = 0; set(i, h[end]); }
    for (let pass = 0; pass < 2; pass++) { seen.fill(0); head = tail = 0; push(0); flood(); for (let q = 0; q < tail; q++) { const i = queue[q]; around(i, (j) => { if (!seen[j] && !hole[j] && h[j] - h[i] > EASY && part.includes(j) && !pass) { set(j, h[i] + EASY); } }); } }
    seen.fill(0); head = tail = 0; push(0); flood();
  }
}
