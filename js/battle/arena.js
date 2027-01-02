// 대전이 그려지는 판. 캔버스와 카메라, 손짓, 칸 위에 떠오르는 글자를 맡습니다.
//   한 손가락으로 밀면 땅을 끌어 옮기고, 두 손가락으로 밀면 기울고 돌고, 벌리면 다가갑니다. (hands.js)
//   마우스는 왼쪽으로 끌면 돌고, 오른쪽으로 끌면 옆으로 가고, 휠로 다가갑니다.
import { h } from '../ui/common/dom.js';
import { clamp } from '../stage/math.js';
import { to, ease, clock } from '../ui/common/anim.js';
import { Gfx } from './view/gfx.js';
import { FlatGfx } from './view/flat.js';
import { Board } from './view/board.js';
import { Camera } from './view/camera.js';
import { Hands } from './hands.js';

const LONG = 420;

export class Arena {
  constructor(host, view, { flat = false, cap = 1.75, low = false, font = '"PG Num", sans-serif', ontap = () => {}, onlong = () => {}, onhover, onhand = () => {} } = {}) {
    Object.assign(this, { host, view, cap, low, font, ontap, onlong, onhover, onhand });
    this.canvas = h('canvas.b-field', { 'aria-hidden': 'true' });
    this.tips = h('div.b-tips', { 'aria-hidden': 'true' });
    host.prepend(this.canvas, this.tips);
    this.board = new Board(this.#open(flat), view);
    this.cam = this.board.cam;
    this.floats = new Set();
    this.free = false;            // 손짓으로 카메라를 움직여도 되는지
    this.spin = 0;                // 마우스로 돌리다 놓았을 때의 남은 힘
    this.slide = null;            // 손가락으로 밀다 놓았을 때의 남은 힘
    this.#hands();
    this.resize();
  }

  #open(flat) {
    if (!flat) {
      try {
        const g = new Gfx(this.canvas, { font: this.font });
        if (this.low) { g.samples = 0; g.shade = false; }
        this.#guard(this.canvas);
        return (this.gfx = g);
      } catch (e) { console.warn('필드를 간단히 그립니다:', e.message); const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; }
    }
    return (this.gfx = new FlatGfx(this.canvas, { font: this.font }));
  }
  /** 그래픽 장치를 빼앗기면 돌아올 때까지 기다렸다가 다시 짓고, 오래 걸리면 간단한 그림으로 바꿉니다. */
  #guard(canvas) {
    const flat = () => { if (!this.lost || this.canvas !== canvas || this.closed) return; const c = canvas.cloneNode(); canvas.replaceWith(c); this.canvas = c; this.#hands(); this.lost = false; this.gfx = new FlatGfx(c, { font: this.font }); this.board.rebind(this.gfx); this.resize(); };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.closed) return; this.lost = true; const look = () => { if (!this.lost) return; if (document.hidden) { document.addEventListener('visibilitychange', () => setTimeout(look, 4000), { once: true }); return; } flat(); }; setTimeout(look, 4000); });
    canvas.addEventListener('webglcontextrestored', () => { if (!this.lost || this.closed) return; try { this.gfx = new Gfx(canvas, { font: this.font }); this.board.rebind(this.gfx); this.lost = false; this.resize(); } catch { flat(); } });
  }

  resize() { const w = this.host.clientWidth || innerWidth, hh = this.host.clientHeight || innerHeight; this.size = [w, hh]; this.gfx.resize(w, hh, Math.min(devicePixelRatio || 1, this.cap)); }

  #hands() {
    const c = this.canvas;
    let timer = 0, last = 0;
    const local = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const free = (f) => (...a) => { if (!this.free) return; f(...a); this.cam.clamp(); this.touched = true; };
    const H = new Hands({
      grab: () => { this.spin = 0; this.slide = null; this.held = true; },
      tap: (p) => this.ontap(this.at(...p)),
      move: free((a, b, mouse) => {
        if (mouse) { this.onhand('move'); this.pan(b[0] - a[0], b[1] - a[1]); return; }
        this.onhand('move');
        const { cam } = this, x = cam.x, z = cam.z, now = performance.now(), dt = Math.max(8, now - last) / 1000;
        this.#grip();
        this.drag(a, b);
        const v = this.slide || [0, 0], k = last ? 0.35 : 0;
        this.slide = [lerp2(v[0], (cam.x - x) / dt, k), lerp2(v[1], (cam.z - z) / dt, k)];
        last = now;
      }),
      orbit: free((dx, dy, mouse) => {
        this.onhand('turn');
        const { cam } = this, k = 4.2 / Math.min(700, this.size[0]);
        this.#grip();
        cam.yaw -= dx * k; cam.pitch += dy * k * 0.75;
        if (mouse) this.spin = lerp2(this.spin, -dx * k * 60, 0.35);
        last = performance.now();
      }),
      // 두 손가락 사이의 땅이 그 자리에 머물게 다가가고 돕니다.
      pinch: free((k, a, p, q) => {
        this.onhand('turn');
        const { cam } = this;
        this.#grip();
        cam.update(...cam.size);
        const on = this.#land(p);
        cam.yaw += a; this.zoom(k); cam.update(...cam.size);
        const now = on && this.#land(q);
        if (now) this.#shift(on, now);
      }),
      drop: () => {
        const v = this.slide, top = this.cam.dist * 2.2;
        if (v) { const m = Math.hypot(...v); if (m > top) { v[0] *= top / m; v[1] *= top / m; } }
        if (performance.now() - last > 80 || clock.reduced) { this.spin = 0; this.slide = null; }
        last = 0;
      },
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* 이미 떼어진 손가락 */ }
      const p = local(e);
      last = 0;
      H.down(e.pointerId, p, { mouse: e.pointerType === 'mouse', right: e.button > 0 });
      clearTimeout(timer);
      if (H.count === 1) timer = setTimeout(() => { if (!H.resting) return; H.hush(); const i = this.at(...p); if (i >= 0) this.onlong(i); }, LONG);
    });
    c.addEventListener('pointermove', (e) => { if (!H.move(e.pointerId, local(e)) && this.onhover && e.pointerType === 'mouse') this.onhover(this.at(...local(e))); });
    const up = (e) => { clearTimeout(timer); H.up(e.pointerId, e.type === 'pointerup'); this.held = H.count > 0; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.free) { this.onhand('turn'); this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0018)); this.cam.clamp(); } }, { passive: false });
  }
  /** 손이 닿으면 스스로 움직이던 카메라를 그 자리에서 멈춥니다. */
  #grip() { to(this.cam, this.cam.get(['x', 'z', 'yaw', 'pitch', 'dist']), 0); }
  /** 화면의 점 아래에 있는 땅. 하늘 가까이면 null */
  #land(p) { const { cam } = this, k = cam.size[0] / this.size[0], d = cam.ray(p[0] * k, p[1] * k); if (d[1] / Math.hypot(...d) > -0.12) return null; const t = (cam.y - cam.eye[1]) / d[1]; return [cam.eye[0] + d[0] * t, cam.eye[2] + d[2] * t]; }
  #shift(p, q) { const { cam } = this, dx = p[0] - q[0], dz = p[1] - q[1], s = Math.min(1, (cam.dist * 0.8) / (Math.hypot(dx, dz) || 1)); cam.x += dx * s; cam.z += dz * s; }
  /** 손가락 아래의 땅이 손가락을 따라오게 옮깁니다. 하늘 가까이를 밀면 가운데를 기준으로 옮깁니다. */
  drag(a, b) {
    const p = this.#land(a), q = this.#land(b);
    if (p && q) this.#shift(p, q); else this.pan(b[0] - a[0], b[1] - a[1]);
  }
  /** 화면의 점이 가리키는 칸. 유닛을 누르면 그 유닛이 선 칸 */
  at(x, y) {
    const k = this.cam.size[0] / this.size[0];
    for (const u of [...this.view.team, ...this.view.enemies]) {
      const f = this.board.figs.get(u.id); if (!f || f.alpha < 0.5) continue;
      const a = this.cam.project([f.at[0], f.at[1] + 0.3, f.at[2]]), b = this.cam.project([f.at[0], f.at[1] + 1.5, f.at[2]]); if (!a || !b) continue;
      const w = Math.max(12 * k, Math.abs(a[1] - b[1]) * 0.36);
      if (Math.abs(x * k - (a[0] + b[0]) / 2) < w && y * k > b[1] - 4 * k && y * k < a[1]) return u.at;
    }
    return this.cam.pick(x * k, y * k);
  }
  pan(dx, dy) {
    const { cam } = this;
    const k = (this.cam.size[0] / this.size[0]) * cam.dist / cam.focal;
    const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), f = dy * k / Math.max(0.35, Math.sin(cam.pitch));
    cam.x -= dx * k * c + f * s; cam.z -= -dx * k * s + f * c;
    cam.clamp(); this.touched = true; this.drop?.();
  }
  zoom(k) { this.cam.dist = clamp(this.cam.dist * k, 4.5, this.cam.far); this.touched = true; }

  /** 카메라를 칸 앞으로 옮깁니다. */
  look(i, { dist, ms = 620, pitch, yaw, fy } = {}) {
    this.slide = null;
    const p = this.cam.spot(i), { cam } = this;
    const [w, hh] = this.size;
    const m = Math.max(0, this.view.F.n / 2 - Math.min(5, (dist || cam.dist) * 0.3 * Math.min(1, w / hh)));
    const aim = { x: clamp(p[0], -m, m), z: clamp(p[2], -m, m) };     // 필드 바깥의 빈 곳이 화면을 차지하지 않게
    // 아래쪽 판에 가리지 않도록 조금 위로 올려 봅니다.
    if (dist) aim.dist = Math.min(dist, this.cam.far);
    if (pitch) aim.pitch = pitch;
    if (fy !== undefined) aim.fy = fy;
    if (yaw !== undefined) aim.yaw = yaw;
    return to(cam, aim, clock.reduced ? 1 : ms, ease.inOut);
  }
  /** 그 칸이 점수판과 아래쪽 판에 가리지 않고 보이는지 */
  /** 여러 칸 가운데 되도록 많은 칸이 한 화면에 들어오는 곳을 봅니다. */
  gather(cells, ms = 900) {
    const { cam, board } = this, [w, hh] = this.size;
    const px = Camera.lens(w, hh) / cam.dist, [l, t, r, b] = board.box || [0.12, 0.16, 0.88, 0.78];
    const hx = (w * (r - l)) / px / 2 - 0.6, hz = (hh * (b - t)) / px / 2 / Math.sin(cam.pitch) - 0.6;
    const turn = Math.abs(Math.sin(cam.yaw)) > 0.7, X = turn ? hz : hx, Z = turn ? hx : hz;
    const at = cells.map((i) => cam.spot(i));
    let best = null;
    for (const p of at) for (const q of at) {
      const x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2;
      const in_ = at.filter((s) => Math.abs(s[0] - x) <= X && Math.abs(s[2] - z) <= Z);
      if (in_.length > (best?.length ?? 0)) best = in_;
    }
    if (!best) return null;
    const mid = (k) => { const v = best.map((s) => s[k]); return (Math.min(...v) + Math.max(...v)) / 2; };
    const n = this.view.F.n, edge = (half) => Math.max(0, n / 2 - Math.max(0.8, half === hz ? half * 0.5 : half - 0.6));   // 아래쪽 단추에 가리지 않게 앞뒤는 더 넉넉히
    return to(cam, { x: clamp(mid(0), -edge(X), edge(X)), z: clamp(mid(2), -edge(Z), edge(Z)) }, clock.reduced ? 1 : ms, ease.inOut);
  }
  sees(i) { const p = this.cam.project(this.cam.spot(i)); const [w, hh] = this.cam.size, [l, t, r, b] = this.board.box || [0.12, 0.16, 0.88, 0.78]; return !!p && p[0] > w * l && p[0] < w * r && p[1] > hh * t && p[1] < hh * b; }
  /** 화면의 모양이 바뀌었을 때(가로세로 돌리기), 보던 곳은 그대로 두고 새 판에 가리지 않는 자리로 옮깁니다. */
  refit(f) {
    const { board, cam } = this, was = board.reach();
    Object.assign(board, f, { size: this.size });
    const k = board.reach() / was;                 // 칸이 보이는 크기를 그대로 지킵니다.
    if (this.free) to(cam, { fx: board.shift || 0, fy: board.lift || 0, dist: clamp(cam.dist * k, 4.5, cam.far) }, clock.reduced ? 1 : 320, ease.inOut);
    return k;
  }
  home(ms = 700) { this.slide = null; this.onhand('home'); const { cam, board } = this; const now = cam.get(); board.home(); const h2 = cam.get(); cam.mix(now, now, 1); const yaw = h2.yaw + Math.round((now.yaw - h2.yaw) / (Math.PI * 2)) * Math.PI * 2; return to(cam, { ...h2, yaw }, clock.reduced ? 1 : ms, ease.inOut); }
  turn(d) { const q = Math.PI / 2; const want = (Math.round(this.cam.yaw / q) + d) * q; return to(this.cam, { yaw: want }, 380, ease.out); }

  /** 칸 위에 글자를 띄웁니다. */
  float(at, text, cls = '') {
    if (!this.tips) return;
    const el = h(`b.b-float${cls}`, text);
    this.tips.append(el);
    const f = { at, el, t: 0, life: cls.includes('name') ? 1.3 : cls.includes('hit') ? 1.25 : 1, side: cls.includes('hit') ? this.#side(at) : 0 };
    this.floats.add(f);
    this.#pin(f);
  }
  /** 깎인 양은 이름표를 가리지 않게 옆에 둡니다. 오른쪽에 다른 소수가 붙어 있으면 왼쪽에 둡니다. */
  #side(at) {
    const p = this.cam.vp && this.cam.project(at); if (!p) return 1;
    const k = this.size[0] / (this.cam.size?.[0] || 1);
    for (const g of this.board.figs.values()) {
      const q = this.cam.project([g.at[0], at[1], g.at[2]]); if (!q) continue;
      const dx = (q[0] - p[0]) * k;
      if (dx > 12 && dx < 120 && Math.abs(q[1] - p[1]) * k < 26) return -1;
    }
    return 1;
  }
  #pin(f) { const p = this.cam.vp && this.cam.project([f.at[0], f.at[1] + 0.25 + f.t * (f.side ? 0.2 : 0.75), f.at[2]]); const k = this.size[0] / (this.cam.size?.[0] || 1); f.el.style.transform = p ? `translate(${(p[0] * k).toFixed(1)}px, ${(p[1] * k).toFixed(1)}px) ${f.side ? `translate(${f.side > 0 ? '34px' : 'calc(-100% - 34px)'}, -70%)` : 'translate(-50%, -100%)'}` : 'translate(-999px, 0)'; f.el.style.opacity = f.t > f.life * 0.65 ? String(1 - (f.t / f.life - 0.65) / 0.35) : 1; }

  frame(ms) {
    if (this.lost) return;
    const dt = (ms / 1000) * Math.min(3, clock.rate);
    const { cam } = this;
    if (this.free) {
      if (Math.abs(this.spin) > 0.02) { cam.yaw += this.spin * dt; this.spin *= Math.exp(-dt * 5); }
      const v = this.slide;
      if (v && !this.held) { cam.x += v[0] * dt; cam.z += v[1] * dt; const e = Math.exp(-dt * 5.5); v[0] *= e; v[1] *= e; cam.clamp(); if (Math.hypot(...v) < 0.05) this.slide = null; }
      cam.y += (cam.ground(cam.x, cam.z) * 0.6 - cam.y) * (1 - Math.exp(-dt * 4));
    }
    this.board.frame(dt);
    for (const f of this.floats) { f.t += dt; if (f.t >= f.life) { f.el.remove(); this.floats.delete(f); } else this.#pin(f); }
  }
  close() { this.closed = true; this.gfx.dispose(); this.canvas.remove(); this.tips.remove(); }
}
const lerp2 = (a, b, t) => a + (b - a) * t;
