// 화면 전환. 비스듬한 유리막이 내용 층만 가로지르며 지금 화면을 걷어 내고, 막이 지나간 자리에서 다음 화면을 드러냅니다.
//
//   다음 화면 │ 뒷날(B) ··· 유리막과 로고 ··· 앞날(A) │ 지금 화면
//
// 두 날의 자리, 두 화면을 자르는 선, 로고의 움직임은 모두 하나의 진행값 p(0~1)에서 나오므로 서로 어긋나지 않습니다.
import { h, svg } from './dom.js';
import { clock, loop, play, to, wait, ease } from './anim.js';

const SLOPE = Math.tan((18 * Math.PI) / 180);
const OVER = 60;      // 화면 밖으로 번지는 그림자까지 함께 자르는 여유
const LEAD = 0.6;     // 날 하나가 가로지르는 데 쓰는 몫. 두 날은 그 나머지만큼 떨어져 출발합니다.
const glide = (t) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;

/** 막의 크기에서 나오는 값. w, h는 막의 크기이고, x, y는 그 안에서 내용 칸이 놓인 자리입니다. */
export function measure({ w, h: tall, x = 0, y = 0, pw = w, ph = tall }) {
  const blade = Math.round(Math.min(280, Math.max(110, w * 0.24)));
  return { w, tall, x, y, pw, ph, blade, slant: tall * SLOPE, way: w + tall * SLOPE + blade };
}

/** 진행값에서 두 날의 자리(막의 맨 윗변에서 잰 x). 아래로 갈수록 왼쪽으로 기웁니다. */
export function edges(p, m) {
  return { a: glide(p / LEAD) * m.way, b: glide((p - 1 + LEAD) / LEAD) * m.way - m.blade };
}

const px = (n) => `${n.toFixed(1)}px`;
/** 내용 칸을 날의 왼쪽이나 오른쪽만 남기고 자릅니다. */
export function cut(edge, m, side) {
  const e = edge - m.x - m.y * SLOPE, far = side < 0 ? -OVER : m.pw + OVER;
  const top = e + OVER * SLOPE, low = e - (m.ph + OVER) * SLOPE;
  return `polygon(${px(far)} ${px(-OVER)}, ${px(top)} ${px(-OVER)}, ${px(low)} ${px(m.ph + OVER)}, ${px(far)} ${px(m.ph + OVER)})`;
}
const between = (a, b, m) => `polygon(${px(b)} 0, ${px(a)} 0, ${px(a - m.slant)} 100%, ${px(b - m.slant)} 100%)`;

const FACETS = ['#38b6ff', '#1748c9', '#5b7bff', '#12c9c0', '#1f6bff'];
const poly = (n, r, turn = 0) => Array.from({ length: n }, (_, k) => { const a = ((k + turn) / n) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
const d = (pts) => `M${pts.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join('L')}Z`;

/** 오각형 로고. 다섯 조각이 모여 맞물렸다가 다시 흩어지고, 칠각형과 십일각형 고리가 엇갈려 돕니다. */
function crest() {
  const v = poly(5, 56);
  const parts = FACETS.map((fill, k) => {
    const a = ((k + 0.5) / 5) * Math.PI * 2 - Math.PI / 2;
    const el = svg('g', {}, svg('path', { d: d([[0, 0], v[k], v[(k + 1) % 5]]), fill }), svg('path', { d: d([[0, 0], v[k], [(v[k][0] + v[(k + 1) % 5][0]) / 2, (v[k][1] + v[(k + 1) % 5][1]) / 2]]), fill: '#fff', opacity: 0.2 }));
    return { el, x: Math.cos(a), y: Math.sin(a) };
  });
  const gem = svg('g', {}, parts.map((q) => q.el));
  const seven = svg('path', { d: d(poly(7, 78)), fill: 'none', stroke: '#1f6bff', 'stroke-width': 1.6, 'stroke-opacity': 0.75 });
  const eleven = svg('path', { d: d(poly(11, 95)), fill: 'none', stroke: '#19b8dc', 'stroke-width': 1, 'stroke-opacity': 0.7 });
  const el = h('div.crest', svg('svg', { viewBox: '-100 -100 200 200' }, eleven, seven, gem), h('b', 'PRIME'), h('span', 'GACHA'));
  return {
    el,
    pose(p) {
      const q = p * 2 - 1, open = q * q * 30;
      gem.setAttribute('transform', `rotate(${(q * 36).toFixed(2)})`);
      for (const f of parts) f.el.setAttribute('transform', `translate(${(f.x * open).toFixed(2)} ${(f.y * open).toFixed(2)})`);
      seven.setAttribute('transform', `rotate(${(q * -64).toFixed(2)})`);
      eleven.setAttribute('transform', `rotate(${(q * 42).toFixed(2)})`);
    },
  };
}

export class Shutter {
  /** main: 화면이 놓이는 칸. ms: 한 번 지나가는 시간 */
  constructor(main, ms) {
    this.main = main;
    this.ms = ms;
    this.crest = crest();
    this.lead = h('div.blade.lead', h('i'), h('i'), h('i'));
    this.tail = h('div.blade.tail', h('i'), h('i'), h('i'));
    this.el = h('div.shutter', { 'aria-hidden': 'true' }, this.crest.el, this.lead, this.tail);
    addEventListener('resize', () => { this.m = null; });
  }

  /** 막이 지나가는 중인지 */
  get busy() { return !!this.next; }
  /** 지금 가려는 화면 */
  get target() { return this.want || this.next || this.now; }

  /** pane으로 바꿉니다. enter는 새 화면이 붙은 직후에 내용을 채웁니다. 바꿀 것이 없으면 false를 돌려줍니다. */
  go(pane, enter, first) {
    if (pane === this.target) return false;
    if (first || clock.reduced) {
      this.#stop();
      this.#swap(pane, enter);
      if (!first) play(pane, [{ opacity: 0 }, { opacity: 1 }], 120);
      return true;
    }
    if (!this.next) { this.#start(pane, enter); return true; }
    // 지나가는 도중에 또 누르면 마지막에 누른 것만 남습니다.
    if (pane === this.next) { this.want = null; return true; }
    if (pane !== this.now && edges(this.p, this.m || this.#measure()).b <= 0) {
      this.want = null;
      this.#drop(this.next);
      this.#bring(pane, enter);
      this.#draw();
      return true;
    }
    this.want = pane;
    this.fill = enter;
    return true;
  }

  /** 지나가던 막을 바로 끝냅니다. */
  finish() {
    if (!this.next) return;
    const { want, fill } = this;
    this.#stop();
    if (want) this.#swap(want, fill);
  }

  #swap(pane, enter) { this.main.replaceChildren(pane); this.now = pane; enter(); }

  #start(pane, enter) {
    this.p = 0;
    this.m = null;
    this.now.inert = true;
    this.#bring(pane, enter);
    this.main.after(this.el);
    this.el.classList.add('on');
    this.now.classList.add('cut');
    this.#draw();
    let fresh = true; // 새 화면을 채우느라 걸린 시간은 빼고 셉니다.
    this.halt = loop((ms) => {
      if (fresh) { fresh = false; return; }
      this.p = Math.min(1, this.p + (Math.min(40, ms) * (this.want ? 2.2 : 1)) / this.ms);
      if (this.p < 1) { this.#draw(); return; }
      const { want, fill } = this;
      this.#stop();
      if (want) this.#start(want, fill);
    });
  }

  #bring(pane, enter) {
    this.next = pane;
    pane.inert = true;
    pane.classList.add('cut');
    pane.style.clipPath = 'polygon(0 0, 0 0, 0 0)';
    this.main.append(pane);
    enter();
  }
  #drop(pane) { pane.remove(); this.#clean(pane); }
  #clean(pane) { pane.inert = false; pane.classList.remove('cut'); pane.style.clipPath = ''; }

  #stop() {
    this.halt?.();
    this.halt = this.want = this.fill = null;
    if (!this.next) return;
    this.#drop(this.now);
    this.now = this.next;
    this.next = null;
    this.#clean(this.now);
    this.el.classList.remove('on');
    this.el.remove();
  }

  #measure() {
    const a = this.el, b = this.main; // 연출 뒤 제자리로 미끄러지는 중이어도 흔들리지 않는 값으로 잽니다.
    this.m = measure({ w: a.offsetWidth, h: a.offsetHeight, x: b.offsetLeft - a.offsetLeft, y: b.offsetTop - a.offsetTop, pw: b.offsetWidth, ph: b.offsetHeight });
    for (const x of [this.lead, this.tail]) x.style.width = px(this.m.blade);
    return this.m;
  }

  #draw() {
    const m = this.m || this.#measure();
    const { a, b } = edges(this.p, m);
    this.now.style.clipPath = cut(a, m, 1);
    this.next.style.clipPath = cut(b, m, -1);
    if (b > 0) this.next.inert = false; // 잘린 곳은 눌리지 않으므로, 드러난 곳부터 바로 쓸 수 있습니다.
    this.el.style.clipPath = between(a, b, m);
    this.lead.style.transform = `translate3d(${px(a - m.blade)},0,0) skewX(-18deg)`;
    this.tail.style.transform = `translate3d(${px(b)},0,0) skewX(-18deg)`;
    this.crest.pose(this.p);
  }
}

/** 화면에 맞춰 무대를 돌립니다. 가운데 결정은 막이 오기 전에 접히고, 막이 지나간 뒤에 다시 펼쳐져 로고와 겹치지 않습니다. */
export function turnStage(app, pose, ms, first) {
  const { v } = app.stage, { scale, ...rest } = pose;
  app.director.dress(first ? 0 : ms);
  if (first || clock.reduced) { to(v, { ...pose }, first ? 0 : 200); return; }
  const mine = (app.turning = {});
  to(v, rest, ms);
  if (scale <= v.scale) { to(v, { scale }, 220, ease.in); return; }
  wait(ms * 0.58).then(() => { if (app.turning === mine && !app.director.busy) to(v, { scale }, 700, ease.out5); });
}
