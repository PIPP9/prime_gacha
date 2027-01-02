// 대전이 그려지는 판. 캔버스와 카메라, 손짓, 칸 위에 떠오르는 글자를 맡습니다.
//   한 손가락으로 밀면 돌고, 두 손가락으로 벌리면 다가가고, 두 손가락으로 밀면 옆으로 갑니다.
//   마우스는 왼쪽으로 끌면 돌고, 오른쪽으로 끌면 옆으로 가고, 휠로 다가갑니다.
import { h } from '../ui/common/dom.js';
import { clamp } from '../stage/math.js';
import { to, ease, clock } from '../ui/common/anim.js';
import { Gfx } from './view/gfx.js';
import { FlatGfx } from './view/flat.js';
import { Board } from './view/board.js';

const TAP = 9, LONG = 420;

export class Arena {
  constructor(host, view, { flat = false, cap = 1.75, low = false, font = '"PG Num", sans-serif', ontap = () => {}, onlong = () => {}, onhover } = {}) {
    Object.assign(this, { host, view, cap, low, font, ontap, onlong, onhover });
    this.canvas = h('canvas.b-field', { 'aria-hidden': 'true' });
    this.tips = h('div.b-tips', { 'aria-hidden': 'true' });
    host.prepend(this.canvas, this.tips);
    this.board = new Board(this.#open(flat), view);
    this.cam = this.board.cam;
    this.floats = new Set();
    this.free = false;            // 손짓으로 카메라를 움직여도 되는지
    this.spin = 0;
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
    const P = new Map();
    let start = null, pair = null, moved = 0, timer = 0, held = false;
    const local = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const [a, b] = [...P.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* 이미 떼어진 손가락 */ }
      P.set(e.pointerId, local(e));
      this.spin = 0;
      if (P.size === 1) {
        start = local(e); moved = 0; held = false;
        clearTimeout(timer);
        timer = setTimeout(() => { if (P.size === 1 && moved < TAP) { held = true; const i = this.at(...start); if (i >= 0) this.onlong(i); } }, LONG);
      } else { clearTimeout(timer); pair = two(); moved = 99; }
    });
    c.addEventListener('pointermove', (e) => {
      const q = local(e), p = P.get(e.pointerId);
      if (!p) { if (this.onhover && e.pointerType === 'mouse') this.onhover(this.at(...q)); return; }
      P.set(e.pointerId, q);
      const dx = q[0] - p[0], dy = q[1] - p[1];
      moved += Math.hypot(dx, dy);
      if (moved < TAP || !this.free || held) return;
      if (P.size >= 2) {
        const n = two();
        if (pair) { this.zoom(pair.d / Math.max(20, n.d)); this.pan(n.x - pair.x, n.y - pair.y); let t = n.a - pair.a; t = Math.atan2(Math.sin(t), Math.cos(t)); if (Math.abs(t) < 0.4) this.cam.yaw += t; }
        pair = n;
      } else if (e.buttons & 6) this.pan(dx, dy);
      else { const k = 4.2 / Math.min(700, this.size[0]); this.cam.yaw -= dx * k; this.cam.pitch = clamp(this.cam.pitch + dy * k * 0.75, 0.32, 1.5); this.spin = lerp2(this.spin, -dx * k * 60, 0.35); this.touched = true; }
      this.cam.clamp();
    });
    const up = (e) => {
      if (!P.delete(e.pointerId)) return;
      clearTimeout(timer);
      if (P.size === 1) pair = null;
      if (P.size) return;
      if (moved < TAP && !held && e.type === 'pointerup' && e.button === 0) { const i = this.at(...start); this.ontap(i); }
      if (performance.now() - (this.stamp || 0) > 80) this.spin = 0;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointermove', () => { this.stamp = performance.now(); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.free) { this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0018)); this.cam.clamp(); } }, { passive: false });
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
  look(i, { dist, ms = 620, pitch, yaw } = {}) {
    const p = this.cam.spot(i), { cam } = this;
    const [w, hh] = this.size;
    const m = Math.max(0, this.view.F.n / 2 - Math.min(5, (dist || cam.dist) * 0.3 * Math.min(1, w / hh)));
    const aim = { x: clamp(p[0], -m, m), z: clamp(p[2], -m, m) };     // 필드 바깥의 빈 곳이 화면을 차지하지 않게
    // 아래쪽 판에 가리지 않도록 조금 위로 올려 봅니다.
    if (dist) aim.dist = Math.min(dist, this.cam.far);
    if (pitch) aim.pitch = pitch;
    if (yaw !== undefined) aim.yaw = yaw;
    return to(cam, aim, clock.reduced ? 1 : ms, ease.inOut);
  }
  /** 그 칸이 점수판과 아래쪽 판에 가리지 않고 보이는지 */
  sees(i) { const p = this.cam.project(this.cam.spot(i)); const [w, hh] = this.cam.size, low = this.board.lift > 0.1 ? 0.6 : 0.78; return !!p && p[0] > w * 0.12 && p[0] < w * 0.88 && p[1] > hh * 0.16 && p[1] < hh * low; }
  home(ms = 700) { const { cam, board } = this; const now = cam.get(); board.home(); const h2 = cam.get(); cam.mix(now, now, 1); const yaw = h2.yaw + Math.round((now.yaw - h2.yaw) / (Math.PI * 2)) * Math.PI * 2; return to(cam, { ...h2, yaw }, clock.reduced ? 1 : ms, ease.inOut); }
  turn(d) { const q = Math.PI / 2; const want = (Math.round(this.cam.yaw / q) + d) * q; return to(this.cam, { yaw: want }, 380, ease.out); }

  /** 칸 위에 글자를 띄웁니다. */
  float(at, text, cls = '') {
    if (!this.tips) return;
    const el = h(`b.b-float${cls}`, text);
    this.tips.append(el);
    const f = { at, el, t: 0, life: cls.includes('name') ? 1.3 : 1 };
    this.floats.add(f);
    this.#pin(f);
  }
  #pin(f) { const p = this.cam.vp && this.cam.project([f.at[0], f.at[1] + 0.25 + f.t * 0.75, f.at[2]]); const k = this.size[0] / (this.cam.size?.[0] || 1); f.el.style.transform = p ? `translate(${(p[0] * k).toFixed(1)}px, ${(p[1] * k).toFixed(1)}px) translate(-50%, -100%)` : 'translate(-999px, 0)'; f.el.style.opacity = f.t > f.life * 0.65 ? String(1 - (f.t / f.life - 0.65) / 0.35) : 1; }

  frame(ms) {
    if (this.lost) return;
    const dt = (ms / 1000) * Math.min(3, clock.rate);
    const { cam } = this;
    if (this.free) {
      if (Math.abs(this.spin) > 0.02) { cam.yaw += this.spin * dt; this.spin *= Math.exp(-dt * 5); }
      cam.y += (cam.ground(cam.x, cam.z) * 0.6 - cam.y) * (1 - Math.exp(-dt * 4));
    }
    this.board.frame(dt);
    for (const f of this.floats) { f.t += dt; if (f.t >= f.life) { f.el.remove(); this.floats.delete(f); } else this.#pin(f); }
  }
  close() { this.closed = true; this.gfx.dispose(); this.canvas.remove(); this.tips.remove(); }
}
const lerp2 = (a, b, t) => a + (b - a) * t;
