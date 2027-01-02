import { GL } from './gl.js';
import { perspective, lookAt, mul, model, lerp, clamp, seeded } from './math.js';
import { crystal, ring, endless, slab, ulam } from './geometry.js';
import * as SH from './shaders.js';

export const CELLS = 31;
export const SIEVE_PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];
// 각 소수의 배수를 지우는 물결이 출발하는 시각(초)
export const SIEVE_TIMES = [0.25, 0.85, 1.3, 1.65, 1.93, 2.13, 2.29, 2.43, 2.55, 2.66, 2.76];
export const SIEVE_END = 3.5;
const FLOOR = -1.55;

/** 무대의 상태. 연출은 이 값들만 바꾸고, 그리는 일은 Stage가 맡습니다. */
export const initial = () => ({
  sieve: 0, lift: 0, conv: 0, dim: 0, charge: 0, flash: 0, shock: 0, burst: 0, ca: 0, rays: 0, star: 0, iri: 0,
  tint: [0.36, 0.72, 1], tintAmt: 0, sides: 7, scale: 1, crack: 0, alpha: 1, spin: 0.22, gather: 0, hot: 0, loop: 0,
  ring: 1, ringSpin: 1, floorA: 1, yaw: 0, pitch: 0.34, dist: 7.2, height: 0.05, fx: 0, fy: 0.12, mirror: 1, y: 0,
});

export class Stage {
  constructor(canvas, { font = 'sans-serif', makeCanvas } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 사용 불가');
    this.canvas = canvas;
    this.gl = gl;
    this.g = new GL(gl);
    this.v = initial();
    this.time = 0;
    this.angle = 0.3;
    this.pointer = [0, 0];
    this.look = [0, 0];
    this.scale = 1;      // 해상도 배율. 프레임이 느리면 스스로 낮춥니다.
    this.samples = 4;
    this.mirror = true;
    this.slow = 0;
    this.warm = 0;
    this.#build(font, makeCanvas);
  }

  /** 작은 화면에 한 장을 그려 보고, 제대로 나오는지 확인합니다. 아니면 오류를 던져 간단한 무대로 바꾸게 합니다. */
  check() {
    const { gl } = this;
    if (gl.isContextLost()) throw new Error('그래픽 장치 사용 불가');
    const keep = [this.v, this.time];
    const [w, h] = [90, 160];
    const read = (v) => {
      this.v = { ...initial(), ...v };
      this.resize(w, h, 1);
      this.render(0.016);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let dark = 0, lo = 255, hi = 0;
      for (let i = 0; i < px.length; i += 4) { const s = (px[i] + px[i + 1] + px[i + 2]) / 3; if (s < 24) dark++; lo = Math.min(lo, s); hi = Math.max(hi, s); }
      if (dark > w * h * 0.05) throw new Error('검은 화면 감지');
      if (hi - lo < 12) throw new Error('빈 화면 감지');
    };
    try {
      while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost()) { /* 준비하는 동안 쌓인 것을 비웁니다. */ }
      read({});
      read({ sieve: 1.2, shock: 0.4, rays: 0.5, star: 0.5, charge: 0.3, burst: 0.3, iri: 1.3, loop: 1, sides: 17, dim: 0.3 });
      const e = gl.getError();      // 그림이 제대로 나왔다면 오류 번호는 기록만 해 둡니다.
      this.err = e === gl.NO_ERROR ? '' : `오류 ${e}`;
    } finally {
      [this.v, this.time] = keep;
      this.free();
    }
  }

  free() { this.main?.free(); this.refr?.free(); this.blur?.forEach((b) => b.free()); this.main = this.refr = this.blur = null; }

  /** 지금 어떤 무대가 어떤 크기로 도는지. 설정에 보여 줍니다. */
  get info() {
    const { gl } = this;
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    return { name: '3D 화면', w: this.main?.w, h: this.main?.h, gpu: gpu.replace(/^ANGLE \((?:[^,]*, )?([^,]*?)(?:,.*)?\)$/, '$1').slice(0, 60), note: [this.err, this.g.hdr ? '' : 'HDR 없음', this.main?.samples ? '' : '안티에일리어싱 끔', this.scale < 1 ? `해상도 ${Math.round(this.scale * 100)}%` : ''].filter(Boolean).join(', ') };
  }

  #build(font, makeCanvas) {
    const { g, gl } = this;
    const P = (v, f) => g.program(v, f);
    this.p = {
      bg: P(SH.QUAD_VS, SH.BG_FS), tile: P(SH.TILE_VS, SH.TILE_FS), crystal: P(SH.CRYSTAL_VS, SH.CRYSTAL_FS), ring: P(SH.RING_VS, SH.RING_FS),
      shard: P(SH.SHARD_VS, SH.SHARD_FS), ray: P(SH.RAY_VS, SH.RAY_FS), bright: P(SH.QUAD_VS, SH.BRIGHT_FS), down: P(SH.QUAD_VS, SH.DOWN_FS), up: P(SH.QUAD_VS, SH.UP_FS), post: P(SH.QUAD_VS, SH.POST_FS),
    };
    this.empty = gl.createVertexArray();
    this.crystals = {};
    for (const n of [2, 3, 5, 7, 11, 13, 17]) this.crystals[n] = g.mesh(crystal(n), [[0, 3], [1, 3], [2, 3], [3, 1]]);
    this.rings = [5, 7, 11, 13].map((n) => g.mesh(ring(n, n === 7 ? 0.02 : 0.011), [[0, 3], [1, 2]]));

    this.endless = g.mesh(endless(68, 0.0085), [[0, 3], [1, 2]]);

    // 숫자판: 1부터 961까지를 울람 나선으로 늘어놓습니다.
    const count = CELLS * CELLS;
    const pos = ulam(count);
    const inst = new Float32Array(count * 8);
    const rnd = seeded(11);
    for (let i = 0; i < count; i++) {
      const n = i + 1;
      const k = SIEVE_PRIMES.findIndex((p) => n % p === 0 && n !== p);
      const isPrime = n > 1 && k < 0;
      const [x, y] = pos[i];
      const d = Math.hypot(x, y);
      inst.set([x * 0.42, y * 0.42, n === 1 ? 0.1 : isPrime ? 99 : SIEVE_TIMES[k] + d * 0.024, rnd(), i % CELLS, Math.floor(i / CELLS), isPrime ? 1 : 0, d / 12], i * 8);
    }
    this.tiles = g.mesh(slab(), [[0, 3], [1, 3]], { data: inst, layout: [[2, 4], [3, 4]] });

    const S = 420;
    const sh = new Float32Array(S * 8);
    for (let i = 0; i < S; i++) {
      const a = rnd() * Math.PI * 2, u = rnd() * 2 - 1, r = Math.sqrt(1 - u * u);
      sh.set([Math.cos(a) * r, u * 0.9, Math.sin(a) * r, i / S, 1 + rnd() * 1.5, 0.04 + rnd() ** 3 * 0.2, rnd() * 6.28, rnd()], i * 8);
    }
    this.shards = g.mesh(new Float32Array([-0.6, -0.5, 0, 0.9, -0.2, 0, -0.1, 0.75, 0]), [[0, 3]], { data: sh, layout: [[1, 4], [2, 4]] });
    this.#atlas(font, makeCanvas);
    g.ready();
  }

  #atlas(font, makeCanvas) {
    const { gl } = this;
    const size = 2048;
    const cell = size / CELLS;
    const c = makeCanvas ? makeCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const x = c.getContext('2d');
    x.fillStyle = '#000';
    x.fillRect(0, 0, size, size);
    x.fillStyle = '#fff';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (let i = 0; i < CELLS * CELLS; i++) {
      const s = String(i + 1);
      x.font = `600 ${s.length > 2 ? cell * 0.42 : cell * 0.5}px ${font}`;
      x.fillText(s, ((i % CELLS) + 0.5) * cell, (Math.floor(i / CELLS) + 0.53) * cell);
    }
    this.atlas = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  resize(cssW, cssH, dpr) {
    this.css = [cssW, cssH, dpr];
    const w = Math.max(2, Math.round(cssW * dpr * this.scale));
    const h = Math.max(2, Math.round(cssH * dpr * this.scale));
    if (this.main && w === this.main.w && h === this.main.h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.free();
    this.main = this.g.target(w, h, { samples: this.samples, depth: true });
    // 결정 너머로 비치는 장면. 휘어 보이므로 절반 크기면 충분하고, 그림을 도중에 끊지 않아 휴대폰에서 빠릅니다.
    this.refr = this.g.target(Math.max(2, w >> 1), Math.max(2, h >> 1), { depth: true });
    this.blur = [];
    const fmt = this.g.packed ? this.gl.R11F_G11F_B10F : undefined;
    for (let i = 0, a = w >> 1, b = h >> 1; i < 5 && a > 8 && b > 8; i++, a >>= 1, b >>= 1) this.blur.push(this.g.target(a, b, { fmt }));
  }

  /** 프레임 시간을 보고 해상도를 조절합니다. */
  adapt(ms) {
    if (this.warm++ < 60) return;   // 막 열린 뒤에는 셰이더 준비로 잠시 느린 것이 정상입니다.
    this.slow = ms > 24 ? this.slow + 1 : Math.max(0, this.slow - 0.34);
    if (this.slow > 24) {
      this.slow = 0;
      this.warm = 30;
      if (this.scale > 0.5) this.scale *= 0.85;
      else if (this.samples) { this.samples = 0; this.free(); } else this.mirror = false;
      this.resize(...this.css);
    }
  }

  quad(prog, u) {
    const { gl } = this;
    prog.use(u);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  render(dt) {
    const { gl, v, p, main } = this;
    this.time += dt;
    this.angle += dt * v.spin;
    const ease = 1 - Math.exp(-dt * 4);
    this.look[0] = lerp(this.look[0], this.pointer[0], ease);
    this.look[1] = lerp(this.look[1], this.pointer[1], ease);
    const t = this.time;
    const aspect = main.w / main.h;
    // 세로 화면에서는 시야각을 넓혀 결정이 잘리지 않게 합니다.
    const fov = aspect < 1 ? 2 * Math.atan(Math.tan(0.29) * clamp(0.62 / aspect, 1, 1.5)) : 0.58;
    const yaw = v.yaw + this.look[0] * 0.16;
    const pitch = v.pitch + this.look[1] * 0.07;
    const eye = [Math.sin(yaw) * Math.cos(pitch) * v.dist, v.height + Math.sin(pitch) * v.dist, Math.cos(yaw) * Math.cos(pitch) * v.dist];
    const view = lookAt(eye, [0, v.height, 0]);
    const proj = perspective(fov, aspect, 0.1, 60);
    proj[8] -= v.fx;
    proj[9] -= v.fy;
    const vp = mul(proj, view);
    const core = [0, v.y + Math.sin(t * 0.8) * 0.045, 0];
    const cc = mul(vp, model(core, 1, 0));
    const C = [cc[12] / cc[15], cc[13] / cc[15]];
    this.focus = C;
    const common = { uTime: t, uDim: v.dim, uTint: v.tint };
    const tex = (x, unit) => ({ tex: x, unit });

    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);

    const M = model(core, v.scale * 0.92, this.angle, Math.sin(t * 0.5) * 0.06, Math.cos(t * 0.37) * 0.05);
    const mesh = this.crystals[v.sides] || this.crystals[7];
    const cu = { ...common, uVP: vp, uM: M, uV: view, uEye: eye, uScene: tex(this.refr.tex, 0), uCharge: v.charge, uCrack: v.crack, uIri: v.iri, uFloor: FLOOR, uAlpha: v.alpha, uBack: 0, uMirror: 0 };
    const visible = v.scale > 0.01 && v.alpha > 0.01;
    const sky = (target) => {
      target.bind();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      this.quad(p.bg, { ...common, uIri: v.iri, uAspect: aspect, uFocus: C, uTintAmt: v.tintAmt });
      gl.enable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    };
    const floor = () => {
      if (v.floorA <= 0.01) return;
      p.tile.use({ ...common, uVP: vp, uEye: eye, uSieve: v.sieve, uConv: v.conv, uLift: v.lift, uFloor: FLOOR, uCore: core, uAtlas: tex(this.atlas, 1), uCells: CELLS, uAlpha: v.floorA * 0.86, uShadow: visible ? clamp(v.scale) * v.alpha : 0 });
      this.tiles.draw();
    };
    if (visible) { sky(this.refr); floor(); this.refr.finish(); }
    sky(main);
    if (visible && this.mirror && v.mirror > 0.01 && v.conv < 0.33 && v.floorA > 0.01) {
      p.crystal.use({ ...cu, uMirror: 1, uAlpha: v.alpha * v.mirror * (1 - clamp(v.conv * 3)) });
      mesh.draw();
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    floor();
    if (visible) {
      p.crystal.use(cu);
      mesh.draw();
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      p.crystal.use({ ...cu, uBack: 1 });
      mesh.draw();
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.depthMask(false);
    if (v.ring > 0.01) {
      const line = [lerp(0.30, v.tint[0], v.tintAmt), lerp(0.55, v.tint[1], v.tintAmt), lerp(0.95, v.tint[2], v.tintAmt)];
      const R = [[0, 1.42, 0.10, 0.10, 5, 0.75], [1, 1.72, -0.07, -0.09, 7, 0.95], [2, 2.06, 0.05, 0.05, 11, 0.6], [3, 2.46, -0.035, 0.13, 13, 0.4]];
      R.forEach(([i, r, sp, tilt, seg, a], k) => {
        const open = clamp(v.ring * 1.6 - k * 0.2);
        const s = r * lerp(0.6, 1, open) * (1 - v.gather * (0.25 + k * 0.08));
        p.ring.use({ uVP: vp, uM: model([core[0], core[1] - 0.05, core[2]], s, t * sp * 2 * v.ringSpin + k, tilt + Math.sin(t * 0.3 + k) * 0.05, tilt * 0.6), uCol: line, uA: a * open, uPhase: (t * (0.05 + 0.02 * k) * (k % 2 ? -1 : 1)) % 1, uSeg: seg, uHot: v.hot });
        this.rings[i].draw();
      });
    }
    // 무한: 결정을 꿰뚫고 도는 ∞ 모양의 빛. 세 빛깔로 살짝 어긋나 있어 프리즘을 지난 빛처럼 보입니다.
    if (v.loop > 0.01) [[[0.30, 0.95, 1], 0, 1], [[0.52, 0.42, 1], 0.014, 1.02], [[1, 0.56, 0.95], 0.028, 1.04]].forEach(([c, lag, k]) => {
      const s = 2.35 * k * v.loop * (1 - v.gather * 0.35);
      for (const way of [0, 0.5]) {
        p.ring.use({ uVP: vp, uM: model(core, s, Math.sin(t * 0.35) * 0.32, 1.12 + Math.sin(t * 0.27) * 0.08, Math.sin(t * 0.21) * 0.06), uCol: c, uA: 1.1 * clamp(v.loop * 3) * (way ? 0.6 : 1), uPhase: (((t * 0.16 + way - lag) % 1) + 1) % 1, uSeg: 17, uHot: 0.35 + v.hot });
        this.endless.draw();
      }
    });
    p.shard.use({ ...common, uVP: vp, uEye: eye, uCore: core, uBurst: v.burst, uIdle: 0.1, uGather: v.gather, uHot: v.hot, uIri: v.iri });
    this.shards.draw();
    gl.disable(gl.DEPTH_TEST);
    if (v.rays > 0.005) {
      gl.blendFunc(gl.ONE, gl.ONE);
      p.ray.use({ ...common, uC: C, uSize: 1.5, uAspect: aspect, uA: v.rays, uN: v.sides === 2 ? 4 : v.sides, uIri: v.iri, uStar: v.star });
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    main.finish();

    // 밝은 곳만 골라 번지게 하는 후처리
    const B = this.blur;
    B[0].bind();
    this.quad(p.bright, { uT: tex(main.tex, 0), uPx: [1 / main.w, 1 / main.h], uCut: this.g.hdr ? 1.02 : 0.97 });
    for (let i = 1; i < B.length; i++) { B[i].bind(); this.quad(p.down, { uT: tex(B[i - 1].tex, 0), uPx: [0.5 / B[i - 1].w, 0.5 / B[i - 1].h] }); }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.length - 2; i >= 0; i--) { B[i].bind(); this.quad(p.up, { uT: tex(B[i + 1].tex, 0), uPx: [0.5 / B[i + 1].w, 0.5 / B[i + 1].h] }); }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, main.w, main.h);
    this.quad(p.post, { ...common, uScene: tex(main.tex, 0), uBloom: tex(B[0].tex, 1), uAspect: aspect, uFlash: v.flash, uShock: v.shock, uCA: v.ca, uC: C, uBloomAmt: 0.3 });
  }
}
