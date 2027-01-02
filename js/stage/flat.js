// WebGL2를 쓸 수 없는 기기를 위한 간단한 무대. Stage와 같은 값을 받아 2D 캔버스로 그립니다.
import { initial, CELLS, SIEVE_PRIMES, SIEVE_TIMES } from './stage.js';
import { crystal, ulam } from './geometry.js';
import { perspective, lookAt, mul, model, norm, clamp, smooth, lerp, seeded } from './math.js';

const FLOOR = -1.55;

export class FlatStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.x = canvas.getContext('2d');
    this.v = initial();
    this.time = 0; this.angle = 0.3; this.pointer = [0, 0]; this.look = [0, 0];
    this.mesh = {};
    // 가운데 쪽 숫자판만 그립니다. 멀리 있는 칸은 어차피 흐려져 보이지 않습니다.
    const rnd = seeded(11);
    this.tiles = ulam(CELLS * CELLS).slice(0, 529).map(([x, y], i) => {
      const n = i + 1;
      const k = SIEVE_PRIMES.findIndex((p) => n % p === 0 && n !== p);
      const d = Math.hypot(x, y);
      return { n: String(n), x: x * 0.42, z: y * 0.42, d, prime: n > 1 && k < 0, at: n === 1 ? 0.1 : (SIEVE_TIMES[k] ?? 99) + d * 0.024, r: rnd() };
    });
  }

  get info() { return { name: '2D 화면', w: this.canvas.width, h: this.canvas.height, gpu: '', note: this.why || '' }; }

  /** 울람 나선 숫자판과 체 거르기. Stage의 셰이더와 같은 식을 씁니다. */
  #floor(pj, VP) {
    const { x, v, d: dpr, canvas: { width: W, height: H } } = this;
    if (v.floorA < 0.01 || v.conv >= 1) return;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const q of this.tiles) {
      const gone = q.prime ? 0 : clamp((v.sieve - q.at) / 0.55);
      if (gone >= 1) continue;
      let a = v.floorA ** 1.6 * (1 - smooth(4.2, 4.9, Math.hypot(q.x, q.z))) * (1 - gone);
      let [cx, cy, cz, s, k] = [q.x, FLOOR, q.z, 0.19, 0];
      const hit = v.sieve > 0 ? Math.exp(-(((v.sieve - q.at) * 5) ** 2)) : 0;
      if (q.prime) {
        cy += smooth(0, 1, v.lift - (q.d / 12) * 0.05) * (0.18 + 0.16 * q.r);
        k = smooth(0, 1, v.conv * 1.7 - q.r * 0.7);
        const g = k * (2.4 + q.r * 1.5);
        [cx, cz] = [(Math.cos(g) * cx - Math.sin(g) * cz) * (1 - k), (Math.sin(g) * cx + Math.cos(g) * cz) * (1 - k)];
        cy = lerp(cy, v.y, k * k) + Math.sin(k * 3.1416) * (0.5 + q.r * 0.9);
        s *= lerp(1, 0.25, k);
        a *= 1 - smooth(0.85, 1, k);
      } else { cy += hit * 0.16 - gone * gone * 2.1; s *= 1 - 0.55 * gone * gone; }
      if (a < 0.02) continue;
      const P = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([i, j]) => pj(VP, [cx + i, cy, cz + j]));
      if (P[0][2] < 0.3 || P.every((p) => p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H)) continue;
      x.globalAlpha = a;
      x.fillStyle = k > 0.02 || hit > 0.3 ? '#d6fbff' : q.prime ? 'rgba(236,246,255,.86)' : 'rgba(244,250,255,.6)';
      x.beginPath(); P.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill();
      const w = P[2][0] - P[3][0];
      if (w > 13 * dpr && k < 0.4) {
        x.fillStyle = q.prime ? '#1f63e0' : '#a5c1e0';
        x.font = `600 ${(w * 0.36).toFixed(1)}px "PG Num", sans-serif`;
        x.fillText(q.n, (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4, (P[0][1] + P[2][1]) / 2);
      }
    }
    x.globalAlpha = 1;
  }
  resize(w, h, dpr) { this.css = [w, h]; this.d = Math.min(dpr, 2); this.canvas.width = w * this.d; this.canvas.height = h * this.d; }
  adapt() {}
  render(dt) {
    const { x, v, canvas: { width: W, height: H } } = this;
    this.time += dt;
    this.angle += dt * v.spin;
    const t = this.time;
    const col = (a, k = 1) => `rgba(${v.tint.map((c) => Math.round(255 * clamp(c * k))).join()},${a})`;
    const g = x.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, '#f6fbff'); g.addColorStop(1, '#bfdcfa');
    x.globalAlpha = 1; x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      const a = 0.5 + i * 0.5 + Math.sin(t * 0.05 + i) * 0.05, cx = W * (0.5 + 0.12 * (i - 2.5)), cy = H * 0.45;
      x.fillStyle = i % 2 ? 'rgba(90,150,240,.05)' : 'rgba(255,255,255,.28)';
      x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * W * 2, cy + Math.sin(a) * W * 2); x.lineTo(cx + Math.cos(a + 0.9) * W * 2, cy + Math.sin(a + 0.9) * W * 2); x.fill();
    }
    if (v.tintAmt) { x.fillStyle = col(0.16 * v.tintAmt); x.fillRect(0, 0, W, H); }
    if (v.dim) { x.fillStyle = `rgba(52,98,190,${v.dim * 0.8})`; x.fillRect(0, 0, W, H); }
    const asp = W / H;
    const eye = [Math.sin(v.yaw) * Math.cos(v.pitch) * v.dist, v.height + Math.sin(v.pitch) * v.dist, Math.cos(v.yaw) * Math.cos(v.pitch) * v.dist];
    const P = perspective(asp < 1 ? 0.8 : 0.58, asp, 0.1, 60); P[8] -= v.fx; P[9] -= v.fy;
    const VP = mul(P, lookAt(eye, [0, v.height, 0]));
    const pj = (m, p) => { const o = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return [(o[0] / o[3] * 0.5 + 0.5) * W, (0.5 - o[1] / o[3] * 0.5) * H, o[3]]; };
    const c = pj(VP, [0, v.y, 0]);
    this.focus = [(c[0] / W) * 2 - 1, 1 - (c[1] / H) * 2];
    this.#floor(pj, VP);
    x.lineWidth = this.d;
    if (v.ring > 0) [5, 7, 11, 13].forEach((n, k) => {
      const m = mul(VP, model([0, v.y, 0], 1.45 + k * 0.32, t * 0.1 * (k % 2 ? -1 : 1), 0.1));
      x.strokeStyle = `rgba(60,130,240,${0.5 - k * 0.09})`; x.beginPath();
      for (let i = 0; i <= n; i++) { const q = pj(m, [Math.cos(i / n * 6.2832), 0, Math.sin(i / n * 6.2832)]); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); } x.stroke();
    });
    if (v.rays > 0) { const r = x.createRadialGradient(c[0], c[1], 0, c[0], c[1], H * 0.5); r.addColorStop(0, `rgba(255,255,255,${clamp(v.rays)})`); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, W, H); }
    if (v.scale > 0.01) {
      const d = (this.mesh[v.sides] ??= crystal(v.sides));
      const prism = clamp((v.iri - 0.5) * 1.3);   // 높은 등급은 면마다 빛깔이 달라집니다.
      const M = model([0, v.y + Math.sin(t * 0.8) * 0.04, 0], v.scale * 0.92, this.angle, 0.05);
      const m = mul(VP, M);
      const T = [];
      for (let i = 0; i < d.length; i += 30) {
        const q = [0, 10, 20].map((o) => pj(m, [d[i + o], d[i + o + 1], d[i + o + 2]]));
        const n = norm([0, 1, 2].map((r) => M[r] * d[i + 3] + M[4 + r] * d[i + 4] + M[8 + r] * d[i + 5]));
        T.push([q, n, (q[0][2] + q[1][2] + q[2][2]) / 3]);
      }
      T.sort((a, b) => b[2] - a[2]);
      for (const [q, n] of T) {
        const l = clamp(0.5 + 0.5 * (n[0] * -0.45 + n[1] * 0.75 + n[2] * 0.5));
        const k = 0.55 + l * 0.9, a = (n[0] + n[1] * 0.7 - n[2] * 0.4) * 2.4 + t * 0.2;
        x.fillStyle = prism ? `rgba(${v.tint.map((c, j) => Math.round(255 * clamp(lerp(c, [0.1, 0.3, 0.55][j] + [0.75, 0.6, 0.45][j] * (0.5 + 0.5 * Math.cos(a - j * 1.05)), prism * 0.75) * k))).join()},.56)` : col(0.5, k); x.strokeStyle = 'rgba(255,255,255,.75)';
        x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill(); x.stroke();
        if (l > 0.82) { x.fillStyle = `rgba(255,255,255,${(l - 0.82) * 3})`; x.fill(); }
      }
    }
    if (v.loop > 0.01) {       // 무한의 ∞ 모양 빛
      const m = mul(VP, model([0, v.y, 0], 2.35 * v.loop, Math.sin(t * 0.35) * 0.32, 1.12 + Math.sin(t * 0.27) * 0.08));
      const q = Array.from({ length: 69 }, (_, i) => { const a = (i / 68) * 6.2832, k = 1 + Math.sin(a) ** 2; return pj(m, [Math.cos(a) / k, 0, (Math.sin(a) * Math.cos(a) * 1.25) / k]); });
      const line = (from, n) => { x.beginPath(); for (let i = 0; i <= n; i++) { const p = q[(from + i) % 68]; i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); } x.stroke(); };
      x.lineJoin = 'miter';
      x.strokeStyle = 'rgba(120,190,255,.55)'; x.lineWidth = 2.4 * this.d; line(0, 68);
      for (const way of [0, 34]) [['rgba(255,170,240,.7)', 15], ['rgba(140,130,255,.8)', 11], ['#fff', 7]].forEach(([c, n]) => { x.strokeStyle = c; x.lineWidth = 2.8 * this.d; line(Math.floor(t * 10.9 + way) % 68, n); });
    }
    if (v.burst > 0) for (let i = 0; i < 60; i++) {
      const a = i * 2.4, r = (1 - Math.exp(-v.burst * 2.5)) * H * (0.15 + (i % 7) * 0.06), s = (8 + (i % 5) * 5) * this.d * clamp(1.5 - v.burst * 0.6);
      const [px, py] = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
      x.fillStyle = i % 3 ? col(0.7, 1.2) : 'rgba(255,255,255,.85)';
      x.beginPath(); x.moveTo(px + Math.cos(a) * s, py + Math.sin(a) * s); x.lineTo(px + Math.cos(a + 2.3) * s * 0.6, py + Math.sin(a + 2.3) * s * 0.6); x.lineTo(px + Math.cos(a + 4) * s * 0.7, py + Math.sin(a + 4) * s * 0.7); x.fill();
    }
    if (v.flash > 0) { x.fillStyle = `rgba(255,255,255,${clamp(v.flash)})`; x.fillRect(0, 0, W, H); }
  }
}
