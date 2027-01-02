// WebGL2로 필드를 그립니다. 16 × 16칸을 한 묶음으로 보고, 화면에 들어오는 묶음만 그립니다.
// 멀리 있는 묶음은 두 칸이나 네 칸을 한 덩이로 그려, 필드가 커져도 한 프레임의 일이 크게 늘지 않습니다.
import { GL } from '../../stage/gl.js';
import { model, clamp } from '../../stage/math.js';
import { crystal } from '../../stage/geometry.js';
import { QUAD_VS, BG_FS, BRIGHT_FS, DOWN_FS, UP_FS, POST_FS } from '../../stage/shaders.js';
import { GRADES } from '../../core/grades.js';
import { clouds } from '../rules/field.js';
import * as SH from './shaders.js';
import { STEP } from './camera.js';
import { layers } from '../cover.js';

const CHUNK = 16;
export const TEAM = [[0.10, 0.46, 1], [0.92, 0.20, 0.62], [0.02, 0.68, 0.48], [0.98, 0.53, 0.05]];
// 내 진영은 항상 파랑이고 나머지는 참가 순서대로 정합니다.
export const slot = (view, side) => side === view.side ? 0 : side < view.side ? side + 1 : side;
export const flipped = (view) => view.side === 0 || (view.F.players === 4 && view.side === 2);
const DUST = 600;
const TAG_W = 256, TAG_H = 64;

export class Gfx {
  constructor(canvas, { font = 'sans-serif', makeCanvas } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2를 쓸 수 없습니다.');
    this.canvas = canvas; this.gl = gl; this.font = font;
    this.makeCanvas = makeCanvas || ((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
    const g = (this.g = new GL(gl));
    const P = (v, f) => g.program(v, f);
    this.p = { bg: P(QUAD_VS, BG_FS), field: P(SH.FIELD_VS, SH.FIELD_FS), unit: P(SH.UNIT_VS, SH.UNIT_FS), disc: P(SH.DISC_VS, SH.DISC_FS), beam: P(SH.BEAM_VS, SH.BEAM_FS), tag: P(SH.TAG_VS, SH.TAG_FS), dust: P(SH.DUST_VS, SH.DUST_FS), bright: P(QUAD_VS, BRIGHT_FS), down: P(QUAD_VS, DOWN_FS), up: P(QUAD_VS, UP_FS), post: P(QUAD_VS, POST_FS) };
    this.empty = gl.createVertexArray();
    this.crystals = Object.fromEntries(GRADES.map((G) => [G.sides, g.mesh(crystal(G.sides), [[0, 3], [1, 3], [2, 3], [3, 1]])]));
    this.#digits();
    this.#dust();
    g.ready();
    this.scale = 1; this.samples = 4; this.shade = true; this.slow = 0; this.warm = 0;
    this.time = 0; this.tris = 0;
  }

  #digits() {
    const { gl } = this;
    const [w, h] = [128, 160];
    const c = this.makeCanvas(w * 10, h);
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, w * 10, h);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${h * 0.92}px ${this.font}`;
    for (let d = 0; d < 10; d++) x.fillText(String(d), (d + 0.5) * w, h * 0.54);
    this.digit = this.#image(c);
  }
  #image(c) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  }
  #dust() {
    const { gl } = this;
    this.dust = { data: new Float32Array(DUST * 12).fill(0), at: 0, until: 0, vao: gl.createVertexArray(), buf: gl.createBuffer() };
    for (let i = 0; i < DUST; i++) this.dust.data[i * 12 + 3] = -99, this.dust.data[i * 12 + 7] = 1;
    gl.bindVertexArray(this.dust.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dust.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dust.data, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 48, k * 16); gl.vertexAttribDivisor(k, 1); }
    gl.bindVertexArray(null);
  }
  /** 빛 조각을 흩뿌립니다. */
  spray(p, color, count = 10, speed = 1, fall = 1) {
    const D = this.dust;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * 6.283, s = speed * (0.4 + Math.random());
      D.data.set([p[0] + (Math.random() - 0.5) * 0.7, p[1] + 0.1, p[2] + (Math.random() - 0.5) * 0.7, this.time + Math.random() * 0.08, Math.cos(a) * s, 0.5 * s + Math.random() * 1.6 * speed, Math.sin(a) * s, 0.7 + Math.random() * 0.6, ...color, fall], D.at * 12);
      D.at = (D.at + 1) % DUST;
    }
    D.until = this.time + 1.6; D.dirty = true;
  }

  /** 새 필드를 올립니다. */
  field(F) {
    const { gl } = this;
    for (const t of [this.tState, this.tNum, this.tGlow]) if (t) gl.deleteTexture(t);
    this.F = F;
    const make = (ifmt, fmt, type, data) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texStorage2D(gl.TEXTURE_2D, 1, ifmt, F.n, F.n);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, F.n, F.n, fmt, type, data);
      return t;
    };
    this.state = new Uint8Array(F.N * 4);
    this.glow = new Uint8Array(F.N * 4);
    for (let i = 0; i < F.N; i++) { this.state.set([F.land[i] ? 16 : 0, F.str[i], 255, F.hole[i] ? 0 : F.h[i] + 128], i * 4); this.glow[i * 4] = 255; }
    this.tState = make(gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, this.state);
    this.tGlow = make(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.glow);
    this.tNum = make(gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT, F.num);
    // 묶음마다 가장 높은 곳. 화면 밖인지 가릴 때 씁니다.
    const m = Math.ceil(F.n / CHUNK);
    this.chunks = [];
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { let hi = -9, lo = 9; for (let b = y * CHUNK; b < Math.min(F.n, (y + 1) * CHUNK); b++) for (let a = x * CHUNK; a < Math.min(F.n, (x + 1) * CHUNK); a++) { const i = b * F.n + a; if (!F.hole[i]) { hi = Math.max(hi, F.h[i]); lo = Math.min(lo, F.h[i]); } } this.chunks.push({ x: x * CHUNK, y: y * CHUNK, hi: hi * STEP + 0.2, lo: -7 }); }
    this.v = { rise: 1, fall: 1, numT: 1, seen: 1, flash: 0, dim: 0 };
    this.dir = [1, 0]; this.turn = 0;
  }
  /** 바뀐 줄만 올립니다. which는 'state' 또는 'glow' */
  upload(which, y0 = 0, y1 = this.F.n - 1) {
    const { gl, F } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, which === 'state' ? this.tState : this.tGlow);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const part = this[which].subarray(y0 * F.n * 4, (y1 + 1) * F.n * 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y0, F.n, y1 - y0 + 1, which === 'state' ? gl.RGBA_INTEGER : gl.RGBA, gl.UNSIGNED_BYTE, part);
  }

  /** 유닛의 이름표 그림을 만듭니다. list: [글자, ...] */
  tags(list) {
    const { gl } = this;
    const rows = Math.max(1, Math.ceil(list.length / 4));
    const c = this.makeCanvas(TAG_W * 4, TAG_H * rows);
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    this.tagUv = list.map((s, k) => {
      const size = Math.min(44, (TAG_W - 24) / (s.length * 0.62));
      x.font = `700 ${size}px ${this.font}`;
      x.fillText(s, ((k % 4) + 0.5) * TAG_W, (Math.floor(k / 4) + 0.5) * TAG_H);
      const w = Math.min(TAG_W, Math.max(TAG_H * 2.6, s.length * size * 0.62 + 26));      // 짧은 수도 막대가 보일 만큼 넓게
      return { uv: [((k % 4) * TAG_W + (TAG_W - w) / 2) / c.width, Math.floor(k / 4) / rows, w / c.width, 1 / rows], w: w / TAG_H };
    });
    if (this.tTags) gl.deleteTexture(this.tTags);
    this.tTags = this.#image(c);
  }

  resize(w, h, dpr) {
    this.css = [w, h, dpr];
    const a = Math.max(2, Math.round(w * dpr * this.scale)), b = Math.max(2, Math.round(h * dpr * this.scale));
    if (this.main && a === this.main.w && b === this.main.h) return;
    this.canvas.width = a; this.canvas.height = b;
    this.free();
    this.main = this.g.target(a, b, { samples: this.samples, depth: true });
    this.blur = [];
    const fmt = this.g.packed ? this.gl.R11F_G11F_B10F : undefined;
    for (let i = 0, x = a >> 1, y = b >> 1; i < 5 && x > 8 && y > 8; i++, x >>= 1, y >>= 1) this.blur.push(this.g.target(x, y, { fmt }));
  }
  free() { this.main?.free(); this.blur?.forEach((b) => b.free()); this.main = this.blur = null; }
  dispose() { this.free(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

  /** 프레임이 느리면 그림자, 해상도, 계단 줄이기를 차례로 낮춥니다. */
  adapt(ms) {
    if (this.warm++ < 50) return;
    this.slow = ms > 23 ? this.slow + 1 : Math.max(0, this.slow - 0.34);
    if (this.slow < 22) return;
    this.slow = 0; this.warm = 25;
    if (this.scale > 0.72) this.scale *= 0.88; else if (this.shade) this.shade = false; else if (this.scale > 0.5) this.scale *= 0.88; else if (this.samples) { this.samples = 0; this.free(); } else return;
    this.resize(...this.css);
  }
  quad(prog, u) { prog.use(u); this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  #visible(c, planes) {
    const o = this.F.n / 2, n = this.F.n;
    const a = [c.x - o, c.lo, c.y - o], b = [Math.min(n, c.x + CHUNK) - o, c.hi, Math.min(n, c.y + CHUNK) - o];
    for (const p of planes) if (p[0] * (p[0] > 0 ? b[0] : a[0]) + p[1] * (p[1] > 0 ? b[1] : a[1]) + p[2] * (p[2] > 0 ? b[2] : a[2]) + p[3] < 0) return false;
    return true;
  }

  /**
   * scene: { cam, turn, units: [{ id, at:[x,y,z], sides, grade, team, hp, hot, pick, alpha, scale, crack, spin }], discs, beams }
   */
  render(dt, scene) {
    const { gl, g, p, F, v, main } = this;
    this.time += dt;
    const t = this.time;
    const { cam } = scene;
    cam.update(main.w, main.h);
    const { vp, eye } = cam;
    const aspect = main.w / main.h;
    const tex = (x, unit) => ({ tex: x, unit });
    const tint = [0.36, 0.72, 1];
    const common = { uTime: t, uDim: v.dim, uTint: tint };
    gl.disable(gl.CULL_FACE);
    gl.depthFunc(gl.LEQUAL);
    main.bind();
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    this.quad(p.bg, { ...common, uAspect: aspect, uFocus: [0, 0.35], uTintAmt: 0 });
    gl.enable(gl.DEPTH_TEST);

    // 칸
    const m = vp;
    const row = (k, s) => [m[3] + s * m[k], m[7] + s * m[4 + k], m[11] + s * m[8 + k], m[15] + s * m[12 + k]];
    const planes = [row(0, 1), row(0, -1), row(1, 1), row(1, -1)];
    const sky = new Float32Array(56);
    clouds(F, scene.turn ?? 0).forEach((c, i) => { if (i < 14) sky.set([c.x + 0.5 - F.n / 2, c.y + 0.5 - F.n / 2, c.r, c.kind === 'fog' ? 1 : 2], i * 4); });
    const fld = p.field;
    fld.use({ ...common, uVP: vp, uEye: eye, uDigit: tex(this.digit, 3), uGlow: tex(this.tGlow, 1), uState: tex(this.tState, 0), uNum: tex(this.tNum, 2), uRise: v.rise, uFall: v.fall, uNumT: v.numT, uSeen: v.seen, uDir: this.dir, uShade: this.shade && cam.dist < 60 ? 1 : 0, uHaze: cam.dist * 1.5 + 16, uMine: TEAM[0], uFoe: TEAM[1] });
    const loc = (this.loc ??= {});
    const at = (n) => (loc[n] ??= gl.getUniformLocation(fld.id, n));
    gl.uniform1i(at('uN'), F.n);
    gl.uniform4fv(at('uCloud[0]'), sky);
    gl.bindVertexArray(this.empty);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    this.tris = 0; this.calls = 0;
    const o = F.n / 2;
    for (const c of this.chunks) {
      if (!this.#visible(c, planes)) continue;
      const dx = Math.max(c.x - o - eye[0], 0, eye[0] - (c.x + CHUNK - o)), dz = Math.max(c.y - o - eye[2], 0, eye[2] - (c.y + CHUNK - o)), dy = Math.max(0, eye[1] - c.hi);
      const px = cam.focal / Math.max(0.5, Math.hypot(dx, dy, dz));
      const lod = px > 9 * (main.h / 900) ? 1 : px > 4.5 * (main.h / 900) ? 2 : 4;
      const side = CHUNK / lod;
      gl.uniform2i(at('uOrg'), c.x, c.y); gl.uniform1i(at('uLod'), lod); gl.uniform1i(at('uSide'), side);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, side * side);
      this.tris += side * side * 10; this.calls++;
    }
    gl.disable(gl.CULL_FACE);

    // 바닥의 고리와 그림자
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.depthMask(false);
    const disc = (d) => { p.disc.use({ uVP: vp, uAt: [d.at[0], d.at[1] + (d.lift ?? 0.03), d.at[2], d.r], uCol: d.col, uKind: d.kind, uSides: d.sides || 5, uTime: t, uFill: d.fill ?? 1, uSpin: d.spin || 0 }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    for (const u of scene.units) { if (u.alpha < 0.01) continue; const gy = [u.at[0], u.ground ?? u.at[1], u.at[2]]; disc({ at: gy, r: 0.62 * u.scale, col: [0, 0, 0, 0.30 * u.alpha], kind: 2, lift: 0.02 }); disc({ at: gy, r: 0.66 * u.scale, col: [...TEAM[u.team], 0.95 * u.alpha], kind: 0, sides: u.sides === 2 ? 4 : u.sides, fill: u.hp, spin: t * 0.25 + u.id, lift: 0.045 }); if (u.look?.rays) disc({ at: gy, r: 1.05 * u.scale, col: [...GRADES[u.grade].tint, 0.5 * u.alpha], kind: 5, spin: t, lift: 0.03 }); if (u.look?.layers) disc({ at: gy, r: 0.66 * u.scale, col: [...GRADES[u.grade].tint, 0.62 * u.alpha], kind: 4, sides: u.sides === 2 ? 4 : u.sides, fill: u.look.layers, spin: t * 0.25 + u.id, lift: 0.05 }); }
    for (const d of scene.discs || []) disc(d);
    gl.depthMask(true);

    // 유닛
    gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    for (const u of scene.units) {
      if (u.alpha < 0.01) continue;
      if (u.alpha < 0.99) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
      const G = GRADES[u.grade];
      const s = 0.37 * u.scale, L = u.look || {}, hover = u.at[1] + 0.76 * u.scale + Math.sin(t * 1.6 + u.id * 1.7) * 0.035;
      const paint = { uIri: Math.max(G.iri, L.iri ? 1 : 0), uEdge: L.edge || 0, uStar: (L.star || 0) * 3 };
      // 강화로 얻은 작은 결정들이 주위를 돕니다. 멀리서는 보이지 않으므로 그리지 않습니다.
      if (L.bits && cam.dist < 34) for (let k = 0; k < L.bits; k++) { const a = t * 0.7 + u.id + (k / L.bits) * 6.2832, r = 0.56 * u.scale, e = 0.085 * u.scale; p.unit.use({ ...common, uTint: G.tint, uVP: vp, uM: model([u.at[0] + Math.cos(a) * r, hover + Math.sin(a * 2 + k) * 0.03, u.at[2] + Math.sin(a) * r], [e, e * 1.5, e], a * 2, 0, 0), uEye: eye, uTeam: TEAM[u.team], uHot: 0.12, uAlpha: u.alpha, uPick: 0, uCrack: 0, ...paint }); this.crystals[GRADES[0].sides].draw(); }
      p.unit.use({ ...common, uTint: G.tint, uVP: vp, uM: model([u.at[0], hover, u.at[2]], [s, s * 1.06, s], t * 0.5 + u.id * 1.3 + (u.spin || 0), (u.lean || 0) * 0.3, 0), uEye: eye, uTeam: TEAM[u.team], uHot: u.hot || 0, ...paint, uAlpha: u.alpha, uPick: u.pick ? 1 : 0, uCrack: u.crack || 0 });
      this.crystals[G.sides].draw();
    }
    gl.disable(gl.CULL_FACE);

    // 빛줄기, 조각, 이름표
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    for (const u of scene.units) if (u.look?.ring && u.alpha > 0.01) disc({ at: [u.at[0], u.at[1] + 0.76 * u.scale + Math.sin(t * 1.6 + u.id * 1.7) * 0.035, u.at[2]], r: 0.63 * u.scale, col: [...GRADES[u.grade].tint, u.alpha], kind: 3, sides: u.look.sparks || 0.1, spin: t * 0.7 + u.id, lift: 0 });
    for (const b of scene.beams || []) { p.beam.use({ uVP: vp, uA: b.a, uB: b.b, uEye: eye, uW: b.w ?? 0.12, uArc: b.arc ?? 0, uCol: b.col, uT: b.t ?? 1.6, uTime: t, uDash: b.dash || 0 }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 50); }
    const D = this.dust;
    if (t < D.until) {
      gl.bindVertexArray(D.vao);
      if (D.dirty) { gl.bindBuffer(gl.ARRAY_BUFFER, D.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D.data); D.dirty = false; }
      p.dust.use({ uVP: vp, uTime: t });
      gl.bindVertexArray(D.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, DUST);
    }
    gl.disable(gl.DEPTH_TEST);
    if (this.tTags) {
      const k = main.h / this.css[1];
      const near = clamp(26 / cam.dist, 0.62, 1.15);
      for (const u of [...scene.units].sort((a, b) => (b.far || 0) - (a.far || 0))) {
        const T = this.tagUv[u.tag]; if (!T || u.alpha < 0.3 || u.noTag) continue;
        const h = 21 * k * near * (u.pick ? 1.18 : 1);
        p.tag.use({ uVP: vp, uAt: [u.at[0], u.at[1] + 1.42 * u.scale, u.at[2]], uSize: [T.w * (h - 5 * k), h], uPxl: [1 / main.w, 1 / main.h], uUv: T.uv, uTags: tex(this.tTags, 0), uTeam: TEAM[u.team], uHp: u.hp, uGuard: layers(u.guard).fill, uUnder: layers(u.guard).under, uAlpha: u.alpha, uPick: u.pick ? 1 : 0 });
        gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    main.finish();

    // 밝은 곳이 번지는 후처리
    const B = this.blur;
    B[0].bind();
    this.quad(p.bright, { uT: tex(main.tex, 0), uPx: [1 / main.w, 1 / main.h], uCut: g.hdr ? 1.06 : 0.98 });
    for (let i = 1; i < B.length; i++) { B[i].bind(); this.quad(p.down, { uT: tex(B[i - 1].tex, 0), uPx: [0.5 / B[i - 1].w, 0.5 / B[i - 1].h] }); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.length - 2; i >= 0; i--) { B[i].bind(); this.quad(p.up, { uT: tex(B[i + 1].tex, 0), uPx: [0.5 / B[i + 1].w, 0.5 / B[i + 1].h] }); }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, main.w, main.h);
    this.quad(p.post, { ...common, uScene: tex(main.tex, 0), uBloom: tex(B[0].tex, 1), uAspect: aspect, uFlash: v.flash, uShock: 0, uCA: v.ca || 0, uC: [0, 0], uBloomAmt: 0.26 });
  }
}
