// 화면 전환. 비스듬한 유리막이 내용 층만 가로지르며 지금 화면을 걷어 내고, 막이 지나간 자리에서 다음 화면을 드러냅니다.
//
//   다음 화면 │ 뒷날(B) ··· 유리막과 로고 ··· 앞날(A) │ 지금 화면
//
// 두 날의 자리, 두 화면을 자르는 선, 로고의 움직임은 모두 하나의 진행값 p(0~1)에서 나오므로 서로 어긋나지 않습니다.
//
// 촘촘한 화면(휴대폰)에서는 지나가는 동안 화면을 다시 그리지 않습니다. 비스듬한 상자(pane)가 화면을 자르며 움직이고, 그 안의 내용(hold)은
// 정확히 반대로 움직여 제자리에 서 있습니다. 이미 그려 둔 그림을 옮기기만 하므로, 자바스크립트가 바쁠 때도 막은 끊기지 않습니다.
// 그렇게 옮긴 그림은 반 점쯤 흐려집니다. 점이 큰 화면에서는 그것이 보이므로 clip-path로 또렷하게 자릅니다.
// 주소에 ?sweep=box나 ?sweep=path를 붙이면 방식을 정할 수 있습니다.
import { h, svg } from './dom.js';
import { clock, loop, play, to, wait, ease } from './anim.js';

const TILT = 18;
const SLOPE = Math.tan((TILT * Math.PI) / 180);
const OVER = 60;      // 화면 밖으로 번지는 그림자까지 함께 자르는 여유. base.css의 .cut과 같은 값
const LEAD = 0.6;     // 날 하나가 가로지르는 데 쓰는 몫. 두 날은 그 나머지만큼 떨어져 출발합니다.
const STEPS = 48;     // 곡선을 나누는 수. 한 칸이 한 프레임쯤입니다.
const glide = (t) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;

/** 막의 크기에서 나오는 값. w, h는 막의 크기이고, x, y는 그 안에서 내용 칸이 놓인 자리입니다. */
export function measure({ w, h: tall, x = 0, y = 0, pw = w, ph = tall }) {
  const blade = Math.round(Math.min(280, Math.max(110, w * 0.24)));
  return { w, tall, x, y, pw, ph, blade, slant: tall * SLOPE, way: w + tall * SLOPE + blade, reach: Math.ceil(pw + (ph + 2 * OVER) * SLOPE + 2 * OVER) };
}

/** 진행값에서 두 날의 자리(막의 맨 윗변에서 잰 x). 아래로 갈수록 왼쪽으로 기웁니다. */
export function edges(p, m) {
  return { a: glide(p / LEAD) * m.way, b: glide((p - 1 + LEAD) / LEAD) * m.way - m.blade };
}

/** 화면을 자르는 상자가 옮겨 갈 거리. side가 1이면 날의 오른쪽(지금 화면), -1이면 왼쪽(다음 화면)을 남깁니다. */
export function shift(edge, m, side) {
  return edge - m.x - (m.y - OVER) * SLOPE - (side < 0 ? m.reach : 0);
}

/** 다음 화면이 처음 드러나는 진행값 */
export function dawn(m) {
  let p = 0;
  while (p < 1 && edges(p, m).b <= 0) p += 0.01;
  return p;
}

/** 같은 일을 하는 clip-path. 화면은 그대로 두고 날의 한쪽만 남깁니다. */
export function cut(edge, m, side) {
  const e = edge - m.x - m.y * SLOPE, far = side < 0 ? -OVER : m.pw + OVER;
  const top = e + OVER * SLOPE, low = e - (m.ph + OVER) * SLOPE;
  return `polygon(${px(far)} ${px(-OVER)}, ${px(top)} ${px(-OVER)}, ${px(low)} ${px(m.ph + OVER)}, ${px(far)} ${px(m.ph + OVER)})`;
}
const between = (a, b, m) => `polygon(${px(b)} 0px, ${px(a)} 0px, ${px(a - m.slant)} 100%, ${px(b - m.slant)} 100%)`;

const px = (n) => `${n.toFixed(2)}px`;
const lean = (x) => `translateX(${px(x)}) skewX(${-TILT}deg)`;
const still = (x) => `skewX(${TILT}deg) translateX(${px(-x)})`;
/** 진행값마다의 자세를 이어 붙인 움직임 */
const film = (fn, n = STEPS, key = 'transform') => Array.from({ length: n + 1 }, (_, k) => ({ [key]: fn(k / n) }));

const FACETS = ['#38b6ff', '#1748c9', '#5b7bff', '#12c9c0', '#1f6bff'];
const poly = (n, r, turn = 0) => Array.from({ length: n }, (_, k) => { const a = ((k + turn) / n) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
const d = (pts) => `M${pts.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join('L')}Z`;
const leaf = (...kids) => svg('svg', { viewBox: '-100 -100 200 200' }, kids);

/** 오각형 로고. 다섯 조각이 모여 맞물렸다가 다시 흩어지고, 칠각형과 십일각형 고리가 엇갈려 돕니다. */
function crest() {
  const v = poly(5, 56);
  const parts = FACETS.map((fill, k) => {
    const a = ((k + 0.5) / 5) * Math.PI * 2 - Math.PI / 2;
    const el = leaf(svg('path', { d: d([[0, 0], v[k], v[(k + 1) % 5]]), fill }), svg('path', { d: d([[0, 0], v[k], [(v[k][0] + v[(k + 1) % 5][0]) / 2, (v[k][1] + v[(k + 1) % 5][1]) / 2]]), fill: '#fff', opacity: 0.2 }));
    return [el, film((p) => { const open = (p * 2 - 1) ** 2 * 15; return `translate(${(Math.cos(a) * open).toFixed(2)}%, ${(Math.sin(a) * open).toFixed(2)}%)`; }, 16)];
  });
  const spin = (deg) => film((p) => `rotate(${((p * 2 - 1) * deg).toFixed(2)}deg)`, 1);
  const gem = h('div', parts.map(([el]) => el));
  const seven = leaf(svg('path', { d: d(poly(7, 78)), fill: 'none', stroke: '#1f6bff', 'stroke-width': 1.6, 'stroke-opacity': 0.75 }));
  const eleven = leaf(svg('path', { d: d(poly(11, 95)), fill: 'none', stroke: '#19b8dc', 'stroke-width': 1, 'stroke-opacity': 0.7 }));
  return { el: h('div.crest', h('div.crest-g', eleven, seven, gem), h('b', 'PRIME'), h('span', 'GACHA')), films: [[gem, spin(36)], [seven, spin(-64)], [eleven, spin(42)], ...parts] };
}

export class Shutter {
  /** main: 화면이 놓이는 칸. ms: 한 번 지나가는 시간 */
  constructor(main, ms) {
    this.main = main;
    this.ms = ms;
    this.reel = [];
    this.crest = crest();
    this.lead = h('div.blade.lead', h('i'), h('i'), h('i'));
    this.tail = h('div.blade.tail', h('i'), h('i'), h('i'));
    this.calm = h('div.sh-still', this.crest.el);
    this.inner = h('div.sh-cut', this.calm);
    this.outer = h('div.sh-cut', this.inner);
    this.el = h('div.shutter', { 'aria-hidden': 'true' }, this.outer, this.lead, this.tail);
    addEventListener('resize', () => this.finish());
  }

  /** 막이 지나가는 중인지 */
  get busy() { return !!this.next; }
  /** 지금 가려는 화면 */
  get target() { return this.want || this.next || this.now; }
  get #time() { return Number(this.reel[0]?.currentTime) || 0; }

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
    if (pane === this.next) this.want = null;
    else if (pane !== this.now && this.#time < this.dawn) {
      this.want = null;
      if (this.set) this.#drop(this.next);
      this.next = pane;
      this.due = enter;
      if (this.set) this.#bring();
    } else {
      this.want = pane;
      this.fill = enter;
    }
    this.#sync();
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
    this.next = pane;
    this.due = enter;
    this.set = false;
    this.now.inert = true;
    this.main.after(this.el);
    this.el.classList.add('on');
    const want = new URLSearchParams(location.search).get('sweep');
    this.box = want ? want === 'box' : devicePixelRatio >= 2;
    this.el.classList.toggle('box', this.box);
    const m = this.#measure();
    this.dawn = dawn(m) * this.ms;
    const a = (p) => edges(p, m).a, b = (p) => edges(p, m).b;
    this.#run(this.lead, film((p) => lean(a(p) - m.blade))).onfinish = () => this.#done();
    this.#run(this.tail, film((p) => lean(b(p))));
    // 유리막은 두 날 사이에만 보입니다. 상자로 자를 때는 앞날의 왼쪽을 남기는 상자 안에, 뒷날의 오른쪽을 남기는 상자를 넣습니다.
    if (this.box) {
      this.#run(this.outer, film((p) => lean(a(p) - m.way)));
      this.#run(this.inner, film((p) => `translateX(${px(b(p) - a(p) + m.way)})`));
      this.#run(this.calm, film((p) => still(b(p))));
    } else this.#run(this.outer, film((p) => between(a(p), b(p), m), STEPS, 'clipPath'));
    for (const [el, f] of this.crest.films) this.#run(el, f);
    // 잘린 곳은 눌리지 않으므로, 드러나기 시작하면 바로 쓸 수 있습니다.
    this.#run(this.el, [], this.dawn).onfinish = () => { if (this.set) this.next.inert = false; };
    this.#cut(this.now, 1);
    // 상자로 자를 때는 새 화면을 막이 움직이기 시작한 다음 프레임에 만듭니다. 만드느라 바빠도 누른 즉시 막이 출발합니다.
    if (!this.box) { this.#bring(); return; }
    let n = 0;
    this.halt = loop(() => { if (++n < 2) return; this.halt(); this.#bring(); this.#sync(); });
  }

  #run(el, frames, ms = this.ms) {
    const x = el.animate(frames, { duration: ms, easing: 'linear', fill: 'both' });
    this.reel.push(x);
    return x;
  }

  /** 화면 하나를 날의 한쪽만 남기고 자릅니다. */
  #cut(pane, side) {
    const { m } = this, edge = (p) => edges(p, m)[side > 0 ? 'a' : 'b'], at = (p) => shift(edge(p), m, side);
    pane.classList.add('cut');
    if (!this.box) { pane.film = [this.#run(pane, film((p) => cut(edge(p), m, side), STEPS, 'clipPath'))]; return; }
    for (const [k, v] of [['--w', m.pw], ['--h', m.ph], ['--reach', m.reach]]) pane.style.setProperty(k, `${v}px`);
    pane.classList.add('box');
    pane.film = [this.#run(pane, film((p) => lean(at(p)))), this.#run(pane.firstElementChild, film((p) => still(at(p))))];
  }

  #bring() {
    const pane = this.next;
    this.set = true;
    pane.inert = this.#time < this.dawn;
    this.main.append(pane);
    this.#cut(pane, -1);
    this.due();
  }
  #drop(pane) { pane.remove(); this.#clean(pane); }
  #clean(pane) {
    for (const x of pane.film || []) { x.cancel(); this.reel = this.reel.filter((y) => y !== x); }
    pane.film = null;
    pane.inert = false;
    pane.classList.remove('cut', 'box');
  }

  /** 모든 움직임을 같은 시각, 같은 빠르기에 맞춥니다. 갈 곳이 더 남았으면 서두릅니다. */
  #sync() {
    const t = this.#time, rate = this.want ? 2.2 : 1, now = Number(document.timeline.currentTime);
    for (const x of this.reel) { x.playbackRate = rate; x.startTime = now - t / rate; }
  }

  #done() {
    const { want, fill } = this;
    this.#stop();
    if (want) this.#start(want, fill);
  }

  #stop() {
    this.halt?.();
    this.halt = this.want = this.fill = null;
    if (!this.next) return;
    const due = !this.set && this.due;
    this.#drop(this.now);
    this.now = this.next;
    this.next = null;
    this.#clean(this.now);
    if (due) { this.main.append(this.now); due(); }
    for (const x of this.reel) { x.onfinish = null; x.cancel(); }
    this.reel = [];
    this.el.classList.remove('on');
    this.el.remove();
  }

  #measure() {
    const a = this.el, b = this.main; // 연출 뒤 제자리로 미끄러지는 중이어도 흔들리지 않는 값으로 잽니다.
    const m = (this.m = measure({ w: a.offsetWidth, h: a.offsetHeight, x: b.offsetLeft - a.offsetLeft, y: b.offsetTop - a.offsetTop, pw: b.offsetWidth, ph: b.offsetHeight }));
    for (const x of [this.lead, this.tail]) x.style.width = px(m.blade);
    for (const x of [this.outer, this.inner]) x.style.width = px(this.box ? m.way : m.w);
    this.calm.style.width = px(m.w);
    return m;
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
