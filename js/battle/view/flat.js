// WebGL2를 쓸 수 없는 기기에서 필드를 2D 캔버스로 그립니다. Gfx와 쓰는 법이 같아서, 나머지 코드는 어느 쪽인지 모릅니다.
import { lerp, clamp, norm } from '../../stage/math.js';
import { GRADES } from '../../core/grades.js';
import { clouds } from '../rules/field.js';
import { STEP } from './camera.js';
import { layers } from '../cover.js';
import { TEAM } from './gfx.js';
import { paint } from '../../ui/common/look.js';

const h21 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const wave = (x, y) => 0.5 + 0.25 * Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2) + 0.25 * Math.sin(y * 0.17 - x * 0.07 + 1.7);
const rgb = (c, a = 1) => `rgba(${c.map((v) => Math.round(clamp(v) * 255)).join()},${a})`;
const mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
const MARKS = [null, [0.1, 0.7, 1, 0.4], [1, 1, 1, 0.3], [0.05, 0.45, 1, 0.6], [1, 0.22, 0.52, 0.5], [0.5, 0.28, 1, 0.45], [0.2, 0.75, 1, 0.45], [0.45, 0.75, 1, 0.18], [0.1, 0.8, 0.74, 0.5], [1, 1, 1, 0.3]];
const SUN = norm([-0.52, 0.78, 0.36]);

export class FlatGfx {
  constructor(canvas, { font = 'sans-serif' } = {}) {
    this.canvas = canvas; this.font = font; this.x = canvas.getContext('2d');
    this.time = 0; this.scale = 1; this.bits = []; this.flat = true;
  }
  field(F) {
    this.F = F;
    this.state = new Uint8Array(F.N * 4); this.glow = new Uint8Array(F.N * 4);
    for (let i = 0; i < F.N; i++) { this.state.set([F.land[i] ? 16 : 0, F.str[i], 255, F.hole[i] ? 0 : F.h[i] + 128], i * 4); this.glow[i * 4] = 255; }
    this.v = { rise: 1, fall: 1, numT: 1, seen: 1, flash: 0, dim: 0 };
    this.dir = [1, 0];
  }
  upload() {}
  tags(list) { this.names = list; }
  spray(p, color, count = 10, speed = 1, fall = 1) {
    for (let k = 0; k < count && this.bits.length < 240; k++) { const a = Math.random() * 6.283, s = speed * (0.4 + Math.random()); this.bits.push({ p: [p[0] + (Math.random() - 0.5) * 0.7, p[1] + 0.1, p[2] + (Math.random() - 0.5) * 0.7], v: [Math.cos(a) * s, 0.5 * s + Math.random() * 1.6 * speed, Math.sin(a) * s], t: 0, life: 0.7 + Math.random() * 0.6, c: color, fall }); }
  }
  resize(w, h, dpr) { this.css = [w, h, dpr]; const d = Math.min(1.5, dpr) * this.scale; this.canvas.width = Math.round(w * d); this.canvas.height = Math.round(h * d); this.main = { w: this.canvas.width, h: this.canvas.height }; }
  adapt(ms) { if (this.scale > 0.7 && (this.slow = ms > 45 ? (this.slow || 0) + 1 : 0) > 24) { this.slow = 0; this.scale *= 0.85; this.resize(...this.css); } }
  free() {}
  dispose() { this.canvas.width = this.canvas.height = 1; }

  /** [높이, 사라진 정도] */
  #level(i) {
    const { F, v } = this;
    const x = i % F.n, y = (i - x) / F.n, a = this.state[i * 4 + 3], r = h21(x, y);
    const t = clamp((v.rise - wave(x, y) * 0.52 - r * 0.16) / 0.32), u = t - 1;
    const top = a ? (a - 128) * STEP * (1 + 2.2 * u ** 3 + 1.2 * u * u) : 0;
    const f = !a ? clamp((v.fall - r * 0.7) / 0.3) : this.state[i * 4] & 32 ? this.glow[i * 4 + 3] / 255 : 0;
    return [top - f * f * 7, f];
  }

  render(dt, scene) {
    const { x, F, v, main, state, glow } = this, { n } = F, { cam } = scene;
    this.time += dt;
    const t = this.time, W = main.w, H = main.h;
    cam.update(W, H);
    const pj = (p) => cam.project(p);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const bg = x.createLinearGradient(0, 0, W * 0.3, H);
    bg.addColorStop(0, '#f4faff'); bg.addColorStop(0.5, '#dcecfb'); bg.addColorStop(1, '#bcd7f5');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);

    // 멀리서 가까운 순서로, 화면에 닿을 만한 칸만 그립니다.
    const o = n / 2, lod = Math.max(1, Math.round(Math.min(n, cam.dist * 2.6) / 68));
    const R = cam.dist * 1.9 + 8;
    const [ex, , ez] = cam.eye;
    const a0 = Math.max(0, Math.floor(cam.x + o - R)), a1 = Math.min(n - 1, Math.ceil(cam.x + o + R)), b0 = Math.max(0, Math.floor(cam.z + o - R)), b1 = Math.min(n - 1, Math.ceil(cam.z + o + R));
    const order = (lo, hi, e) => { const l = []; for (let k = lo - (lo % lod); k <= hi; k += lod) l.push(k); return l.sort((p, q) => Math.abs(q + lod / 2 - o - e) - Math.abs(p + lod / 2 - o - e)); };
    const xs = order(a0, a1, ex), zs = order(b0, b1, ez);
    const sky = clouds(F, scene.turn ?? 0);
    const quad = (p, fill) => { x.fillStyle = fill; x.beginPath(); x.moveTo(p[0][0], p[0][1]); for (let k = 1; k < p.length; k++) x.lineTo(p[k][0], p[k][1]); x.closePath(); x.fill(); };
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'bevel';
    for (const cy of zs) for (const cx of xs) {
      const i = cy * n + cx;
      const [y, gone] = this.#level(i);
      if (gone >= 1) continue;
      const L = lod, X = cx - o, Z = cy - o;
      const c = pj([X + L / 2, y, Z + L / 2]);
      if (!c) continue;
      const size = (cam.focal / c[2]) * L;
      if (c[0] < -size || c[0] > W + size || c[1] < -size * 1.5 || c[1] > H + size * 9) continue;
      const P = [pj([X, y, Z]), pj([X + L, y, Z]), pj([X + L, y, Z + L]), pj([X, y, Z + L])];
      if (P.includes(null)) continue;
      const S = state[i * 4], own = S & 67, seen = lerp(1, glow[i * 4] / 255, v.seen);
      const r = h21(cx + 3, cy), hh = (state[i * 4 + 3] ? state[i * 4 + 3] - 128 : 0) * v.rise;
      const team = TEAM[own === 64 ? 3 : own ? own - 1 : 0];
      let col = mix([0.60, 0.76, 0.955], [0.95, 0.985, 1], clamp(0.6 + hh * 0.075 + (r - 0.5) * 0.07));
      if (own) col = mix(col, team, 0.42 * lerp(0.55, 1, seen));
      const nt = clamp((v.numT - h21(cx + 9, cy) * 0.8) / 0.2);
      if (S & 16 && nt >= 1) col = mix(col, [0.5 + 0.5 * Math.cos(t + r * 6), 0.85, 1], 0.4);
      for (const k of sky) { const d = Math.hypot(cx + 0.5 - k.x, cy + 0.5 - k.y); if (d < k.r) col = mix(col, k.kind === 'fog' ? [0.92, 0.96, 1] : [0.58, 0.70, 0.88], 0.5 * v.rise); }
      col = mix(mix([0.52, 0.65, 0.85], [0.74, 0.84, 0.97], clamp((col[0] + col[1]) / 2)), col, lerp(0.15, 1, seen));
      const haze = clamp((c[2] - cam.dist * 1.3) / (cam.dist * 1.6 + 8)) * 0.8;
      col = mix(col, [0.86, 0.93, 0.99], haze);
      const fade = 1 - gone;
      x.globalAlpha = fade;
      // 보이는 두 옆면
      if (L === 1) for (const [dx, dz, p, q] of [[0, ez > Z + 0.5 ? 1 : -1, ez > Z + 0.5 ? 3 : 1, ez > Z + 0.5 ? 2 : 0], [ex > X + 0.5 ? 1 : -1, 0, ex > X + 0.5 ? 2 : 0, ex > X + 0.5 ? 1 : 3]]) {
        const ax = cx + dx, ay = cy + dz;
        let low = -3.2;
        if (ax >= 0 && ay >= 0 && ax < n && ay < n) { const b = this.#level(ay * n + ax); if (!b[1]) low = b[0]; }
        if (low >= y - 0.01) continue;
        const C = [[X, Z], [X + 1, Z], [X + 1, Z + 1], [X, Z + 1]];
        const e = pj([C[p][0], low, C[p][1]]), f = pj([C[q][0], low, C[q][1]]);
        if (!e || !f) continue;
        const lit = 0.5 + 0.5 * (dx * SUN[0] + dz * SUN[2]);
        let w = mix([0.42, 0.59, 0.87], [0.78, 0.88, 1], lit);
        if (own) w = mix(w, team, 0.32);
        quad([P[p], P[q], f, e], rgb(mix(w, [0.86, 0.93, 0.99], haze)));
      }
      quad(P, rgb(col));
      const gl = glow[i * 4 + 1] / 255;
      const mk = MARKS[glow[i * 4 + 2]];
      if (mk) quad(P, rgb(mk.slice(0, 3), mk[3] * (0.82 + 0.18 * Math.sin(t * 3.2))));
      if (size > 9) { x.strokeStyle = own ? rgb(mix(team, [1, 1, 1], 0.25), 0.9 * (1 - haze)) : `rgba(255,255,255,${0.75 * (1 - haze)})`; x.lineWidth = own ? Math.max(1, size * 0.045) : 1; x.beginPath(); P.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.stroke(); }
      if (S & 4) { x.strokeStyle = '#fff'; x.lineWidth = Math.max(1, size * 0.05); x.beginPath(); x.moveTo(P[0][0], P[0][1]); x.lineTo(P[2][0], P[2][1]); x.moveTo(P[1][0], P[1][1]); x.lineTo(P[3][0], P[3][1]); x.stroke(); }
      if (gl > 0.02) { x.globalCompositeOperation = 'lighter'; quad(P, rgb(own ? mix(team, [1, 1, 1], 0.5) : [0.6, 0.85, 1], gl * 0.8)); x.globalCompositeOperation = 'source-over'; }
      if (L === 1 && size > 15 && nt > 0) {
        // 칸의 기울기에 맞춰 숫자를 눕힙니다.
        const [dx, dz] = this.dir, m = [X + 0.5, Z + 0.5];
        const r1 = pj([m[0] + dx * 0.4, y, m[1] - dz * 0.4]), d1 = pj([m[0] + dz * 0.4, y, m[1] + dx * 0.4]);
        if (r1 && d1) {
          const num = nt < 1 ? Math.floor(h21(cx + Math.floor(t * 18), cy) * 9998) + 1 : F.num[i];
          const len = String(num).length;
          const q = [0, 1, 1, 0.92, 0.82][len];
          x.setTransform((r1[0] - c[0]) / 40 * q, (r1[1] - c[1]) / 40 * q, (d1[0] - c[0]) / 40, (d1[1] - c[1]) / 40, c[0], c[1]);
          x.font = `700 ${[0, 58, 55, 49, 44][len]}px ${this.font}`;
          const dark = own ? mix(team, [0.03, 0.1, 0.3], 0.6) : mix([0.24, 0.4, 0.68], [0.07, 0.2, 0.46], clamp((F.str[i] - 16) / 32));
          x.fillStyle = rgb(dark, (0.35 + 0.65 * seen) * nt * (1 - haze)); x.fillText(String(num), 0, 2);
          x.setTransform(1, 0, 0, 1, 0, 0);
        }
      }
    }
    x.globalAlpha = 1;

    const ring = (at, r, col, w, fill = 1) => { const q = []; for (let k = 0; k <= 28; k++) { const a = (k / 28) * 6.283 * fill - 1.57; const p = pj([at[0] + Math.cos(a) * r, at[1] + 0.05, at[2] + Math.sin(a) * r]); if (!p) return; q.push(p); } x.strokeStyle = col; x.lineWidth = w; x.beginPath(); q.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke(); };
    for (const d of scene.discs || []) ring(d.at, d.r * (d.life ? 1 - (1 - (d.fill ?? 1)) ** 3 : 1), rgb(d.col.slice(0, 3), (d.col[3] ?? 1) * (d.life ? 1 - (d.fill ?? 0) : 1)), 2 * (W / 400));
    const list = [...scene.units].filter((u) => u.alpha > 0.01).sort((a, b) => (b.far || 0) - (a.far || 0));
    for (const u of list) {
      const gy = [u.at[0], u.ground ?? u.at[1], u.at[2]];
      const team = TEAM[u.team];
      ring(gy, 0.58, rgb(team, 0.25 * u.alpha), Math.min(W / 130, H / 220)); ring(gy, 0.58, rgb(team, 0.95 * u.alpha), Math.min(W / 130, H / 220), Math.max(0.02, u.hp));
      const s = 0.37 * u.scale, y = u.at[1] + 0.76 * u.scale + Math.sin(t * 1.6 + u.id * 1.7) * 0.035;
      const N = GRADES[u.grade].sides === 2 ? 4 : Math.min(7, GRADES[u.grade].sides), spin = t * 0.5 + u.id * 1.3 + (u.spin || 0);
      const mid = Array.from({ length: N }, (_, k) => { const a = (k / N) * 6.283 + spin; return [Math.cos(a), Math.sin(a)]; });
      const faces = [];
      for (let k = 0; k < N; k++) for (const e of [1, -1]) { const p = mid[k], q = mid[(k + 1) % N], m = norm([(p[0] + q[0]) / 2, e * 0.7, (p[1] + q[1]) / 2]); const C = [[0, e * (e > 0 ? 1 : 1.15), 0], [p[0] * 0.92, 0.12, p[1] * 0.92], [q[0] * 0.92, 0.12, q[1] * 0.92]].map((w) => pj([u.at[0] + w[0] * s, y + w[1] * s, u.at[2] + w[2] * s])); if (C.includes(null)) continue; if (m[0] * (ex - u.at[0]) + m[1] * (cam.eye[1] - y) + m[2] * (ez - u.at[2]) < 0) continue; faces.push([C, m]); }
      const mid2 = pj([u.at[0], y, u.at[2]]), L = u.look, deco = (part) => mid2 && L && !L.plain && paint(x, { cx: mid2[0], cy: mid2[1], r: (cam.focal / mid2[2]) * s * 1.05, sides: GRADES[u.grade].sides, color: GRADES[u.grade].color, lv: L.lv, st: L.st, t: t * 0.5 + u.id, part, alpha: u.alpha });
      deco('back');
      x.globalAlpha = u.alpha;
      for (const [C, m] of faces) { const li = clamp(0.35 + 0.65 * (m[0] * SUN[0] + m[1] * SUN[1] + m[2] * SUN[2])); let c = mix(mix(GRADES[u.grade].tint, [0.03, 0.1, 0.3], 0.35), [1, 1, 1], li * 0.62); c = mix(c, [1, 1, 1], u.hot); quad(C, rgb(c)); x.strokeStyle = L?.edge ? '#fff' : 'rgba(255,255,255,.7)'; x.lineWidth = L?.edge ? 1 + L.edge * 1.4 : 1; x.stroke(); }
      x.globalAlpha = 1;
      deco('top');
    }
    for (const b of scene.beams || []) {
      const q = [];
      for (let k = 0; k <= 16; k++) { const f = k / 16; if (b.t !== undefined && f > b.t) break; const p = pj([lerp(b.a[0], b.b[0], f), lerp(b.a[1], b.b[1], f) + (b.arc || 0) * 4 * f * (1 - f), lerp(b.a[2], b.b[2], f)]); if (p) q.push(p); }
      if (q.length < 2) continue;
      x.strokeStyle = rgb(b.col.slice(0, 3), 0.9); x.lineWidth = Math.max(2, (b.w || 0.1) * (cam.focal / q[0][2])); x.setLineDash(b.dash ? [10, 7] : []); x.lineDashOffset = -t * 30;
      x.beginPath(); q.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke(); x.setLineDash([]);
    }
    this.bits = this.bits.filter((b) => (b.t += dt) < b.life);
    for (const b of this.bits) { const p = pj([0, 1, 2].map((k) => b.p[k] + b.v[k] * b.t - (k === 1 ? 2.2 * b.fall * b.t * b.t : 0))); if (!p) continue; const s = (cam.focal / p[2]) * 0.07 * (1 - b.t / b.life); quad([[p[0], p[1] - s], [p[0] + s, p[1]], [p[0], p[1] + s], [p[0] - s, p[1]]], rgb(b.c, 0.9)); }
    const k = W / this.css[0];
    for (const u of list) {
      const s = this.names?.[u.tag]; if (!s || u.alpha < 0.3 || u.noTag) continue;
      const p = pj([u.at[0], u.at[1] + 1.42 * u.scale, u.at[2]]); if (!p) continue;
      const h = 19 * k * clamp(26 / cam.dist, 0.62, 1.1) * (u.pick ? 1.18 : 1);
      x.font = `700 ${h * 0.72}px ${this.font}`;
      const w = Math.max(h * 2.6, x.measureText(s).width + h * 0.8), c = h * 0.28, X = p[0] - w / 2, Y = p[1] - h;
      quad([[X + c, Y], [X + w, Y], [X + w, Y + h - c], [X + w - c, Y + h], [X, Y + h], [X, Y + c]], rgb(u.pick ? TEAM[u.team] : [0.97, 0.99, 1], 0.95));
      const L = layers(u.guard), bar = (a, b, col) => quad([[X + w * a, Y + h], [X + w * b, Y + h], [X + w * b, Y + h + 5 * k], [X + w * a, Y + h + 5 * k]], rgb(col));
      bar(0, 1, [0.7, 0.78, 0.89]); bar(0, u.hp * 0.49, u.pick ? mix(TEAM[u.team], [1, 1, 1], 0.6) : TEAM[u.team]);
      if (L.under) bar(0.51, 1, [0.07, 0.5, 0.72]);
      if (L.fill) bar(0.51, 0.51 + L.fill * 0.49, [0.2, 0.9, 0.93]);
      x.fillStyle = u.pick ? '#fff' : rgb(mix(TEAM[u.team], [0.03, 0.1, 0.3], 0.55)); x.fillText(s, p[0], Y + h * 0.54);
    }
    if (v.flash > 0.01) { x.fillStyle = `rgba(255,255,255,${clamp(v.flash)})`; x.fillRect(0, 0, W, H); }
    if (v.dim > 0.01) { x.fillStyle = `rgba(10,34,84,${clamp(v.dim) * 0.6})`; x.fillRect(0, 0, W, H); }
  }
}
