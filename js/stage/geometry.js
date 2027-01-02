import { sub, cross, norm, seeded } from './math.js';

// 등급마다 면의 수가 소수인 결정. rings: [높이, 반지름, 반 칸 돌림, 별 모양의 깊이]
const SHAPES = {
  2: { n: 4, flat: 0.3, top: 1.5, bottom: -1.5, rings: [[0.35, 0.62, 0, 0], [-0.35, 0.62, 0, 0]] },
  3: { n: 3, flat: 1, top: 1.35, bottom: -1.35, rings: [[0.42, 0.78, 0, 0], [-0.42, 0.78, 1, 0]] },
  5: { n: 5, flat: 1, top: 1.3, bottom: -1.5, rings: [[0.72, 0.5, 0, 0], [0.18, 0.86, 1, 0], [-0.3, 0.8, 0, 0]] },
  7: { n: 7, flat: 1, top: 1.2, bottom: -1.5, rings: [[0.86, 0.42, 0, 0], [0.42, 0.84, 1, 0], [0, 0.95, 0, 0], [-0.5, 0.7, 1, 0]] },
  11: { n: 11, flat: 1, top: 1.35, bottom: -1.6, rings: [[0.95, 0.38, 0, 0], [0.5, 0.8, 1, 0], [0.08, 1.02, 0, 0], [-0.3, 0.92, 1, 0], [-0.85, 0.5, 0, 0]] },
  13: { n: 13, flat: 1, top: 1.6, bottom: -1.9, rings: [[1.05, 0.34, 0, 0], [0.62, 0.66, 1, 0], [0.2, 0.84, 0, 0.42], [-0.16, 0.88, 1, 0], [-0.6, 0.62, 0, 0.2], [-1.15, 0.34, 1, 0]] },
  17: { n: 17, flat: 1, top: 1.75, bottom: -2.05, rings: [[1.3, 0.2, 0, 0], [0.98, 0.5, 1, 0], [0.56, 0.62, 0, 0.62], [0.2, 0.9, 1, 0], [-0.1, 0.98, 0, 0.16], [-0.44, 0.66, 1, 0.5], [-0.88, 0.56, 0, 0], [-1.36, 0.22, 1, 0]] },
};

/** 면마다 법선이 하나인 결정 메시. [위치3, 법선3, 무게중심좌표3, 면 난수1] */
export function crystal(sides) {
  const { n, flat, top, bottom, rings } = SHAPES[sides];
  const rnd = seeded(sides * 97);
  const ring = ([y, r, half, star]) => Array.from({ length: n }, (_, i) => {
    const a = ((i + half * 0.5) / n) * Math.PI * 2;
    const R = r * (1 + star * 0.55);
    return [Math.cos(a) * R, y, Math.sin(a) * R * flat];
  });
  const R = rings.map(ring);
  const tri = [];
  for (let i = 0; i < n; i++) tri.push([[0, top, 0], R[0][(i + 1) % n], R[0][i]]);
  for (let k = 0; k + 1 < R.length; k++) {
    const a = R[k], b = R[k + 1];
    const fwd = rings[k + 1][2] > rings[k][2] || rings[k + 1][2] === rings[k][2];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (fwd) tri.push([a[i], a[j], b[i]], [a[j], b[j], b[i]]);
      else tri.push([a[i], b[j], b[i]], [a[i], a[j], b[j]]);
    }
  }
  const L = R[R.length - 1];
  for (let i = 0; i < n; i++) tri.push([[0, bottom, 0], L[i], L[(i + 1) % n]]);
  const out = [];
  for (const t of tri) {
    let m = norm(cross(sub(t[1], t[0]), sub(t[2], t[0])));
    const c = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);
    if (m[0] * c[0] + m[1] * (c[1] - (top + bottom) / 2) * 0.4 + m[2] * c[2] < 0) { m = m.map((v) => -v); t.reverse(); }
    const q = rnd();
    t.forEach((v, i) => out.push(...v, ...m, i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0, q));
  }
  return new Float32Array(out);
}

/** 가는 다각형 고리. 모서리가 살아 있는 얇은 띠입니다. [위치3, 진행도1, 안팎1] */
export function ring(n, width) {
  const out = [];
  const pt = (i, r) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, 0, Math.sin(a) * r]; };
  for (let i = 0; i < n; i++) {
    const a = pt(i, 1), b = pt(i + 1, 1), c = pt(i, 1 - width), d = pt(i + 1, 1 - width);
    for (const [v, s, e] of [[a, i, 1], [b, i + 1, 1], [c, i, 0], [b, i + 1, 1], [d, i + 1, 0], [c, i, 0]]) out.push(...v, s / n, e);
  }
  return new Float32Array(out);
}

/** ∞ 모양의 얇은 띠. ring과 같은 짜임이라 같은 셰이더로 그립니다. 마디가 n개라 각이 살아 있습니다. */
export function endless(n, width) {
  const at = (i) => { const a = (i / n) * Math.PI * 2, k = 1 + Math.sin(a) ** 2; return [Math.cos(a) / k, (Math.sin(a) * Math.cos(a) * 1.25) / k]; };
  const out = [];
  const rim = (i) => { const [x, z] = at(i), a = at(i - 0.5), b = at(i + 0.5), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [[x - (dz / l) * width, 0, z + (dx / l) * width], [x + (dz / l) * width, 0, z - (dx / l) * width]]; };
  for (let i = 0; i < n; i++) {
    const [a, c] = rim(i), [b, d] = rim(i + 1);
    for (const [v, s, e] of [[a, i, 1], [b, i + 1, 1], [c, i, 0], [b, i + 1, 1], [d, i + 1, 0], [c, i, 0]]) out.push(...v, s / n, e);
  }
  return new Float32Array(out);
}

/** 얇은 타일 상자. [위치3, 법선3] */
export function slab() {
  const f = (o, u, v, n) => {
    const p = (a, b) => [0, 1, 2].map((k) => o[k] + u[k] * a + v[k] * b);
    return [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]].flatMap(([a, b]) => [...p(a, b), ...n]);
  };
  return new Float32Array([
    ...f([-0.5, 0.5, 0.5], [1, 0, 0], [0, 0, -1], [0, 1, 0]),
    ...f([-0.5, -0.5, 0.5], [1, 0, 0], [0, 1, 0], [0, 0, 1]),
    ...f([0.5, -0.5, 0.5], [0, 0, -1], [0, 1, 0], [1, 0, 0]),
    ...f([0.5, -0.5, -0.5], [-1, 0, 0], [0, 1, 0], [0, 0, -1]),
    ...f([-0.5, -0.5, -0.5], [0, 0, 1], [0, 1, 0], [-1, 0, 0]),
  ]);
}

/** 울람 나선: 1을 가운데 두고 정사각 나선으로 늘어놓은 자연수의 좌표 */
export function ulam(count) {
  const out = [[0, 0]];
  let x = 0, y = 0, dx = 1, dy = 0, len = 1;
  while (out.length < count) {
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < len && out.length < count; i++) { x += dx; y += dy; out.push([x, y]); }
      [dx, dy] = [dy, -dx];
    }
    len++;
  }
  return out;
}
