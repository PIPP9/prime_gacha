// 대전 상태(View)를 그림으로 옮깁니다. 칸의 빛깔, 유닛, 표시를 들고 있다가 프레임마다 Gfx에 건네줍니다.
import { lerp, clamp } from '../../stage/math.js';
import { GRADES } from '../../core/grades.js';
import { short } from '../../ui/common/parts.js';
import { might } from '../rules/match.js';
import { Camera, STEP } from './camera.js';
import { MARK } from '../mark.js';
import { covers } from '../cover.js';
import { look } from '../../ui/common/look.js';

import { slot, flipped } from './gfx.js';

// 상태 텍스처의 비트 0, 1, 6을 영역 색에 사용합니다.
const ownership = (v, s) => s < 0 ? 0 : [1, 2, 3, 64][slot(v, s)];
const QUARTER = Math.PI / 2;

export class Board {
  constructor(gfx, view) {
    this.gfx = gfx; this.view = view; this.F = view.F;
    gfx.field(view.F);
    this.cam = new Camera(view.F);
    this.home();
    this.figs = new Map();
    this.lit = new Float32Array(this.F.N).fill(1);
    this.marks = new Map();
    this.hot = new Map();          // 번쩍이는 칸 → 남은 세기
    this.fall = new Map();         // 무너지는 칸 → 진행
    this.discs = []; this.beams = [];
    this.picked = -1;
    this.names = '';
    this.angle = Math.round(this.cam.yaw / QUARTER) * QUARTER;
    this.busy = 1;
  }

  /** 그래픽 장치가 돌아왔거나 그리는 방식이 바뀌었을 때, 지금 모습을 새 장치에 다시 올립니다. */
  rebind(gfx) { const { v } = this.gfx; this.gfx = gfx; gfx.field(this.F); Object.assign(gfx.v, v); this.names = ''; this.sync(true); this.#stamp(new Set(this.marks.keys())); }

  /** 내 진영 뒤에서 상대 쪽을 봅니다. */
  /** 평소에 보는 거리. cell은 그때 칸 하나가 화면에서 차지할 폭입니다. */
  reach() { return this.cell ? Camera.lens(...this.size) / this.cell : Math.min(26, Math.max(17, this.F.n * 0.5)); }
  home() { const { n, size } = this.F; const s = flipped(this.view) ? -1 : 1; Object.assign(this.cam, { x: this.mid?.[0] || 0, z: this.mid ? this.mid[1] : s * (n / 2 - size.depth * 0.5 - Math.min(5, n * 0.1) - (this.cell ? 1.5 : 0)), y: 0, yaw: s > 0 ? 0 : Math.PI, pitch: this.pitch || 0.92, dist: this.reach(), fx: this.shift || 0, fy: this.lift || 0 });
    const cells = this.F.zones?.[this.view.side];
    if (cells) {
      this.cam.x = cells.reduce((sum, i) => sum + i % n, 0) / cells.length - (n - 1) / 2;
      this.cam.z = cells.reduce((sum, i) => sum + Math.floor(i / n), 0) / cells.length - (n - 1) / 2;
    }
  }

  #tags() {
    const list = this.view.units.filter(Boolean);
    const key = list.map((u) => u.id).join();
    if (key === this.names) return;
    this.names = key;
    this.gfx.tags(list.map((u) => short(u.n, 7)));
    list.forEach((u, k) => { const f = this.fig(u.id); f.tag = k; });
  }
  fig(id) {
    if (this.figs.has(id)) return this.figs.get(id);
    const u = this.view.units[id];
    const G = GRADES[u.grade];
    const f = { id, sides: G.sides, grade: u.grade, look: look(u.lv, u.st), team: slot(this.view, u.side), at: [0, 0, 0], alpha: 0, show: 0, scale: 1, hp: 1, want: 1, guard: 0, cover: 0, hot: 0, crack: 0, lean: 0, tag: -1 };
    this.figs.set(id, f);
    return f;
  }

  /** 상태를 그림에 옮깁니다. instant면 서서히 바뀌지 않고 바로 바뀝니다. */
  sync(instant = false) {
    const { view: V, F, gfx } = this;
    const S = gfx.state;
    for (let i = 0; i < F.N; i++) {
      const o = V.own[i];
      const s = o > 0 ? ownership(V, V.sideAt(i)) : 0;
      S[i * 4] = s | (F.land[i] ? 16 : 0) | (o === -1 ? 32 : 0);
      S[i * 4 + 1] = Math.min(255, V.worth(i));
      S[i * 4 + 2] = o > 0 ? Math.round((V.dur[i] / (10 + V.res[i])) * 255) : 255;
    }
    for (const i of V.seals.keys()) S[i * 4] |= 4;
    for (const i of V.soft.keys()) S[i * 4] |= 8;
    gfx.upload('state');
    this.cover = covers(V);
    for (const u of V.units) {
      if (!u) continue;
      const f = this.fig(u.id);
      const on = u.alive && u.at >= 0;
      if (on) { const p = this.cam.spot(u.at); if (!f.moving) { f.at = [...p]; f.ground = p[1]; } }
      f.show = on ? 1 : 0;
      f.want = clamp(u.hp / u.full);
      f.cover = this.cover.get(u.id) || 0;
      if (instant) { f.alpha = f.show; f.hp = f.want; f.guard = f.cover; }
    }
    this.#tags();
    if (instant) { for (let i = 0; i < F.N; i++) this.lit[i] = V.vis[i] && V.turn ? 1 : V.turn ? 0 : 1; this.#glow(true); } else this.busy = 1;
  }

  /** 칸 하나의 주인만 먼저 바꿉니다 (연출 도중) */
  own(i, side) { const S = this.gfx.state; S[i * 4] = (S[i * 4] & ~67) | ownership(this.view, side); this.gfx.upload('state', Math.floor(i / this.F.n), Math.floor(i / this.F.n)); }
  crumble(i) { const S = this.gfx.state; S[i * 4] = (S[i * 4] & ~67) | 32; this.gfx.upload('state', Math.floor(i / this.F.n), Math.floor(i / this.F.n)); this.fall.set(i, 0); this.hot.set(i, 1); }
  spray(...a) { this.gfx.spray(...a); }
  pulse(i, v = 1) { this.hot.set(i, v); }

  mark(list = []) { const old = this.marks; this.marks = new Map(list); this.#stamp(new Set([...old.keys(), ...this.marks.keys()])); }
  #stamp(keys) {
    if (!keys.size) return;
    const { glow } = this.gfx; let a = this.F.n, b = -1;
    for (const i of keys) { glow[i * 4 + 2] = this.marks.get(i) || 0; const y = Math.floor(i / this.F.n); a = Math.min(a, y); b = Math.max(b, y); }
    this.gfx.upload('glow', a, b);
  }
  choose(id) { this.picked = id; }

  #glow(all) {
    const { F, gfx } = this;
    const g = gfx.glow;
    for (let i = 0; i < F.N; i++) { g[i * 4] = Math.round(this.lit[i] * 255); if (all) { g[i * 4 + 1] = Math.round((this.hot.get(i) || 0) * 255); g[i * 4 + 3] = (gfx.state[i * 4] & 32) && !this.fall.has(i) ? 255 : Math.round((this.fall.get(i) || 0) * 255); } }
    gfx.upload('glow');
  }

  frame(dt) {
    const { gfx, F, view: V, cam } = this;
    // 시야가 밝아지고 어두워지는 것은 천천히
    if (this.busy) {
      let left = 0;
      const k = 1 - Math.exp(-dt * 5);
      for (let i = 0; i < F.N; i++) { const t = !V.turn || V.vis[i] ? 1 : 0; const d = t - this.lit[i]; if (d) { if (Math.abs(d) < 0.01) this.lit[i] = t; else { this.lit[i] += d * k; left = 1; } } }
      this.busy = left;
      this.#glow(false);
    }
    if (this.hot.size || this.fall.size) {
      let a = F.n, b = -1;
      const row = (i) => { const y = Math.floor(i / F.n); a = Math.min(a, y); b = Math.max(b, y); };
      for (const [i, v] of this.hot) { const w = v - dt * 1.9; gfx.glow[i * 4 + 1] = Math.round(clamp(w) * 255); if (w <= 0) this.hot.delete(i); else this.hot.set(i, w); row(i); }
      for (const [i, v] of this.fall) { const w = v + dt * 1.15; gfx.glow[i * 4 + 3] = Math.round(clamp(w) * 255); if (w >= 1) this.fall.delete(i); else this.fall.set(i, w); row(i); }
      if (b >= 0) gfx.upload('glow', a, b);
    }
    // 숫자는 보는 쪽에 맞춰 90도씩 돌아섭니다.
    const want = Math.round(cam.yaw / QUARTER) * QUARTER;
    this.angle = Math.abs(want - this.angle) < 0.002 ? want : lerp(this.angle, want, 1 - Math.exp(-dt * 9));
    gfx.dir = [Math.cos(this.angle), Math.sin(this.angle)];
    const k = 1 - Math.exp(-dt * 7);
    const units = [];
    for (const f of this.figs.values()) {
      f.alpha = Math.abs(f.show - f.alpha) < 0.01 ? f.show : lerp(f.alpha, f.show, k);
      f.hp = lerp(f.hp, f.want, 1 - Math.exp(-dt * 4));
      f.guard = Math.abs(f.cover - f.guard) < 0.5 ? f.cover : lerp(f.guard, f.cover, 1 - Math.exp(-dt * 5));
      f.hot = Math.max(0, f.hot - dt * 2.4);
      f.pick = f.id === this.picked;
      if (f.alpha < 0.01) continue;
      f.far = cam.eye ? Math.hypot(f.at[0] - cam.eye[0], f.at[2] - cam.eye[2]) : 0;
      units.push(f);
    }
    this.discs = this.discs.filter((d) => { if (d.life) { d.age = (d.age || 0) + dt; d.fill = clamp(d.age / d.life); return d.fill < 1; } return true; });
    this.beams = this.beams.filter((b) => { if (b.life) { b.age = (b.age || 0) + dt; b.t = (b.age / b.life) * 1.6; return b.age < b.life; } return true; });
    gfx.render(dt, { cam, turn: V.turn, units, discs: this.discs, beams: this.beams });
  }
}
export { STEP, might, MARK };
