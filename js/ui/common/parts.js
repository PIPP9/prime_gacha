// 두 레이아웃이 함께 쓰는 작은 부품들. 배치는 각 레이아웃의 CSS가 따로 정합니다.
import { h, svg, ko, date } from './dom.js';
import { REAL } from '../../core/odds.js';
import { proof } from '../../core/proof.js';
import { GRADES } from '../../core/grades.js';
import { comma } from '../../core/pool.js';
import { levels, gem as grownGem } from './look.js';

const poly = (n, r, rot = -90) => Array.from({ length: n }, (_, i) => { const a = ((rot + (i * 360) / n) * Math.PI) / 180; return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]; });
const pts = (a) => a.map((p) => p.map((v) => v.toFixed(1)).join()).join(' ');

/** 무한의 빛깔: 하늘빛에서 남빛, 보랏빛을 지나 다시 하늘빛으로 */
export const spectrum = (k) => { const S = [[24, 206, 255], [52, 112, 255], [150, 84, 255], [88, 160, 255]], a = k * 4, i = Math.floor(a) % 4, f = a - Math.floor(a); return `rgb(${S[i].map((v, j) => Math.round(v + (S[(i + 1) % 4][j] - v) * f)).join()})`; };
const KNOT = Array.from({ length: 34 }, (_, i) => { const a = (i / 34) * Math.PI * 2, d = 1 + Math.sin(a) ** 2; return [50 + (20 * Math.cos(a)) / d, 50 + (25 * Math.sin(a) * Math.cos(a)) / d]; });

/** 등급 문양: 변의 수가 소수인 보석. 면마다 밝기가 달라 깎인 돌처럼 보입니다. */
export function emblem(g, cls = '') {
  const G = GRADES[g];
  const el = svg('svg', { viewBox: '0 0 100 100', class: `emblem g${g} ${cls}`, 'aria-hidden': 'true' });
  const shade = (i, n) => 0.28 + 0.62 * (0.5 + 0.5 * Math.cos((i / n) * Math.PI * 2 + 0.9));
  if (G.sides === 2) {
    [[[50, 4], [72, 50], [50, 50]], [[72, 50], [50, 96], [50, 50]], [[50, 96], [28, 50], [50, 50]], [[28, 50], [50, 4], [50, 50]]].forEach((t, i) => el.append(svg('polygon', { points: pts(t), fill: 'currentColor', opacity: [0.95, 0.55, 0.35, 0.7][i] })));
    return el;
  }
  const max = g === GRADES.length - 1;
  const o = poly(G.sides, 47);
  const m = poly(G.sides, 24);
  o.forEach((p, i) => {
    const j = (i + 1) % o.length;
    el.append(svg('polygon', { points: pts([p, o[j], m[j], m[i]]), fill: max ? spectrum(i / o.length) : 'currentColor', opacity: (max ? 0.5 + shade(i, o.length) * 0.55 : shade(i, o.length)).toFixed(2) }));
  });
  if (max) { el.append(svg('polygon', { points: pts(m), fill: 'currentColor', opacity: 0.1 }), svg('polygon', { points: pts(KNOT), fill: 'none', stroke: 'currentColor', 'stroke-width': 4.4, 'stroke-linejoin': 'round' })); return el; }
  el.append(svg('polygon', { points: pts(m), fill: 'currentColor', opacity: 0.16 }), svg('polygon', { points: pts(m), fill: 'none', stroke: 'currentColor', 'stroke-width': 2, opacity: 0.9 }));
  return el;
}

/** 도감 칸처럼 한꺼번에 많이 보이는 곳의 문양. 그림 한 장을 함께 써서, 넘길 때 만들 것이 줄어듭니다. */
const GEM = ['#7f9bb8', '#2ba4ff', '#10c4bb', '#3f5bff', '#8f4dff', '#9a5cff', '#16327f'];
let drawn = false;
function gem(g) {
  if (!drawn) {
    drawn = true;
    GEM.forEach((color, k) => {
      const el = emblem(k);
      el.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      document.documentElement.style.setProperty(`--gem${k}`, `url("data:image/svg+xml,${encodeURIComponent(el.outerHTML.replaceAll('currentColor', color))}")`);
    });
  }
  return h(`i.emblem.gem.g${g}`, { 'aria-hidden': 'true' });
}

const ICONS = {
  draw: 'M12 2 20 8.5 12 22 4 8.5Z M4 8.5H20 M12 2 8.5 8.5 12 22 15.5 8.5Z',
  battle: 'M12 2 21 12 12 22 3 12Z M7.5 7 16.5 17 M16.5 7 7.5 17',
  codex: 'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z',
  traits: 'M4 20V12 M9.3 20V4 M14.6 20V9 M20 20V15 M2 22H22',
  log: 'M4 4H20 M4 9.3H15 M4 14.6H20 M4 20H11',
  reward: 'M3 9H21V21H3Z M3 9 6 4H18L21 9 M12 4V21',
  set: 'M4 7H20 M4 17H20 M9 4V10 M15 14V20',
  photon: 'M12 1 14.6 9.4 23 12 14.6 14.6 12 23 9.4 14.6 1 12 9.4 9.4Z',
  close: 'M5 5 19 19 M19 5 5 19',
  search: 'M10.5 3.5 17 7.2V14.2L10.5 18 4 14.2V7.2Z M16 15.5 21 21',
  info: 'M12 2 21 7V17L12 22 3 17V7Z M12 11V17 M12 7V8.4',
  left: 'M15 4 7 12 15 20', right: 'M9 4 17 12 9 20', down: 'M4 9 12 17 20 9',
  aim: 'M12 3 21 12 12 21 3 12Z M12 9.2 14.8 12 12 14.8 9.2 12Z M12 1V5 M12 19V23 M1 12H5 M19 12H23',
  lock: 'M6 11H18V21H6Z M8.5 11V6.5L12 3 15.5 6.5V11',
  user: 'M12 3 16 6V10L12 13 8 10V6Z M3 21 6 16H18L21 21Z',
};
export const icon = (name) => svg('svg', { viewBox: '0 0 24 24', class: `icon i-${name}`, 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

export const photon = (n, cls = '') => h(`span.photon${cls}`, icon('photon'), h('b', ko(n)));

/** 화면에 맞는 글자 크기를 정해 수를 보여 줍니다. 아주 긴 수는 여러 줄로 나눕니다. width와 max를 함수로 주면, 휴대폰을 돌렸을 때 refit으로 다시 맞출 수 있습니다. */
export function number(s, width, max = 132) {
  const of = (v) => (typeof v === 'function' ? v() : v);
  const long = s.length > 13;
  const txt = long ? s.replace(/(\d{5})(?=\d)/g, '$1\u200b') : comma(s);
  const size = () => (long ? Math.max(13, Math.min(34, of(width) / Math.sqrt(s.length * 1.25))) : Math.min(of(max), of(width) / (s.length * 0.63 + (txt.length - s.length) * 0.3)));
  const el = h(`span.num${long ? '.long' : ''}`, txt);
  el.refit = () => { el.style.fontSize = `${size().toFixed(1)}px`; };
  el.refit();
  return el;
}

/** 칸 안에 들어가는 짧은 표기. 긴 수는 앞뒤만 남깁니다. */
export const short = (s, max = 9) => (s.length <= max ? s : `${s.slice(0, 3)}…${s.slice(-3)}`);

export const gradeChip = (g) => h(`span.chip.g${g}`, emblem(g), GRADES[g].name);

/** 특징 한 줄 */
export function featureRow(pool, f, i, { locked = false, onclick } = {}) {
  const note = i === undefined ? '' : pool.note(f, i) || proof(pool, f, i);
  return h(`${onclick ? 'button' : 'div'}.feat${f.story ? '.story' : ''}${locked ? '.locked' : ''}`, onclick ? { onclick, type: 'button' } : {},
    h('div.feat-top', h('strong', locked ? '숨겨진 특징' : f.name), h('span.feat-w', `+${f.w}`)),
    h('div.feat-bar', h('i', { style: { '--w': Math.max(0.02, f.w / 132) } })),
    !locked && h('p', f.desc), !locked && note && h('em', note));
}

/** 아직 발견하지 못한 이야기는 한 칸에 모읍니다. 작은 마름모 하나가 이야기 하나입니다. */
export function hiddenStories(n) {
  return h('div.trait.panel.hidden-st', h('div.tr-t', h('strong', '아직 발견하지 못한 이야기'), h('b', `${n}가지`)), h('p', '이야기가 있는 소수를 획득하면 하나씩 공개돼요.'), h('div.pips', { 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('i'))));
}

/** 희소성 값이 등급표 어디쯤인지 보여 주는 눈금 */
export function meter(score) {
  const at = (v) => Math.min(1, Math.log(1 + v / 60) / Math.log(1 + 2500 / 60));
  return h('div.meter', { role: 'img', 'aria-label': `희소성 값 ${score}` },
    GRADES.map((G, g) => h(`i.g${g}`, { style: { left: `${at(G.min) * 100}%`, right: `${(1 - (GRADES[g + 1] ? at(GRADES[g + 1].min) : 1)) * 100}%` } })),
    h('u', { style: { transform: `translateX(${(at(score) * 100).toFixed(2)}%)` } }, h('b')));
}

/** 소수 한 개의 상세 정보. mobile은 시트에, PC는 오른쪽 판에 넣습니다. */
export function dossier(app, i, { width = 320, max = 84, onfeature } = {}) {
  const { pool, store } = app;
  const g = pool.grade[i];
  const own = store.s.own[pool.nums[i]];
  const ord = pool.ordinal(i);
  const tags = pool.tags[i].map((k) => pool.features[k]);
  const facts = [ord && `${ko(ord)}번째 소수`, pool.nums[i].length > 5 && `${pool.nums[i].length}자리`, own ? `${own[0]}번 획득` : '미획득', own && `${date(own[1])} 첫 획득`].filter(Boolean);
  return h(`div.dossier.g${g}${own ? '' : '.unknown'}`,
    h('header', own ? grownGem(app, i, 'big') : emblem(g, 'big'), h('div.dos-id', h('small', GRADES[g].en), h('span', GRADES[g].name)), h('div.dos-score', h('small', '희소성 값'), h('b', ko(pool.score[i])))),
    h('div.dos-num', number(pool.nums[i], width, max)),
    h('ul.dos-facts', facts.map((t) => h('li', t))),
    meter(pool.score[i]),
    own ? actions(app, i) : wish(app, { i }),
    h('div.dos-head', h('span', `특징 ${tags.length}가지`), h('small', own ? '가중치를 모두 더한 값이 희소성 값이에요.' : '획득하면 특징이 모두 공개돼요.')),
    h('div.feats', tags.map((f) => featureRow(pool, f, i, { locked: !own, onclick: own && onfeature ? () => onfeature(f) : undefined }))));
}

/** 목표로 두거나 거두는 버튼 */
export function goalPill(app, goal) {
  const el = h('button.pill.aim', { type: 'button', onclick: () => { const on = app.isGoal(goal); app.setGoal(on ? null : goal); app.sound.tap(); el.update(); app.toast(on ? '목표를 해제했어요' : '목표로 설정했어요. 뽑기 화면에서 볼 수 있어요'); } });
  el.update = () => { const on = app.isGoal(goal); el.setAttribute('aria-pressed', String(on)); el.replaceChildren(icon('aim'), on ? '목표' : '목표로 설정'); };
  el.update();
  return el;
}

/** 아직 없는 소수로 할 수 있는 일 */
function wish(app, goal) {
  const n = app.pool.nums[goal.i];
  const find = app.growth?.on && !app.director.busy && n.length <= 15 && +n >= 7;
  return h('div.wish', h('div.dos-act', goalPill(app, goal),
    find && h('button.pill', { type: 'button', onclick: () => app.materials(goal.i) }, '합성 재료 찾기')),
    h('p.set-note', app.goalOdds(goal)));
}

/** 획득한 소수로 할 수 있는 일 */
function actions(app, i) {
  const { store } = app;
  const face = h('button.pill', { type: 'button', onclick: () => { store.setFace(i); app.sound.tap(); paint(); app.toast(store.face === i ? '대표 소수로 설정했어요' : '대표 소수를 해제했어요'); } });
  const paint = () => { const on = store.face === i; face.setAttribute('aria-pressed', String(on)); face.textContent = on ? '대표 소수' : '대표로 설정'; };
  paint();
  return h('div.dos-act', face,
    !app.director.busy && h('button.pill', { type: 'button', onclick: () => app.director.demo(app.pool.grade[i], i) }, '연출 다시 보기'),
    h('button.pill', { type: 'button', onclick: () => app.share(i) }, '카드 만들기'),
    drill(app, i));
}

/** 그 소수를 데리고 바로 연습합니다. 결과 화면에서 눌렀으면 결과를 먼저 거둡니다. */
function drill(app, i) {
  const d = app.drill?.(i);
  return d && h('button.pill', { type: 'button', 'aria-disabled': d.no && 'true', onclick: async () => {
    if (d.no) { app.sound.deny(); app.toast(d.no); return; }
    app.sound.tap();
    app.layout.closeSheet?.(true);
    app.layout.closeModal?.(true);
    await app.director.idle();
    d.go();
  } }, d.label);
}

/** 확률 안내 표 */
export function rates(pool, real = true) {
  const row = (g, G) => h(`div.rate-row.g${g}`,
    h('span', emblem(g), h('span', G.name, h('small', `${G.min}${GRADES[g + 1] ? `~${GRADES[g + 1].min - 1}` : ' 이상'} · ${ko(pool.byGrade[g].length)}개`))),
    h('span', `${G.rate}%`), real && h('span', `${REAL[g]}%`), h('span', ko(G.refund)));
  return h(`div.rates${real ? '' : '.old'}`,
    h('div.rate-row.head', h('span', '등급과 희소성 값'), h('span', '기본 확률'), real && h('span', '확정 포함'), h('span', '중복 광자')),
    GRADES.map((G, g) => row(g, G)));
}

/** 스크롤해도 가벼운 격자. 보이는 줄만 실제로 만듭니다. */
export class Grid {
  constructor({ scroller, cols, rowH, render, gap = 8 }) {
    Object.assign(this, { scroller, cols, rowH, render, gap, list: [] });
    this.inner = h('div.vgrid');
    scroller.append(this.inner);
    this.rows = new Map();
    scroller.addEventListener('scroll', () => this.#queue(), { passive: true });
    this.ro = new ResizeObserver(() => { this.reset(); });
    this.ro.observe(scroller);
  }
  #queue() { if (this.q) return; this.q = requestAnimationFrame(() => { this.q = 0; this.paint(); }); }
  set(list) { this.list = list; this.scroller.scrollTop = 0; this.reset(); }
  reset() {
    for (const r of this.rows.values()) r.remove(); this.rows.clear();
    const was = this.n, at = Math.floor(this.scroller.scrollTop / this.rowH) * (was || 0);
    this.n = this.cols(this.scroller.clientWidth); this.total = Math.ceil(this.list.length / this.n); this.inner.style.height = `${this.total * this.rowH}px`;
    if (was && was !== this.n && at) this.scroller.scrollTop = Math.floor(at / this.n) * this.rowH;     // 칸 수가 바뀌어도 보던 수를 그대로 봅니다.
    this.paint();
  }
  paint() {
    const top = this.scroller.scrollTop - this.inner.offsetTop;
    const a = Math.max(0, Math.floor(top / this.rowH) - 2);
    const b = Math.min(this.total - 1, Math.ceil((top + this.scroller.clientHeight) / this.rowH) + 2);
    for (const [k, r] of this.rows) if (k < a || k > b) { r.remove(); this.rows.delete(k); }
    for (let k = a; k <= b; k++) {
      if (this.rows.has(k)) continue;
      const r = h('div.vrow', { style: { transform: `translateY(${k * this.rowH}px)`, height: `${this.rowH - this.gap}px`, '--n': this.n } }, this.list.slice(k * this.n, (k + 1) * this.n).map((x) => this.render(x)));
      this.rows.set(k, r);
      this.inner.append(r);
    }
  }
  destroy() { this.ro.disconnect(); }
}

/** 도감 칸 */
export function cell(app, i, onclick, sel = false) {
  const { pool, store } = app;
  const g = pool.grade[i];
  const n = store.copies(i);
  const s = pool.nums[i];
  return h(`button.cell.g${g}${n ? '.own' : ''}${sel ? '.sel' : ''}`, { onclick, type: 'button', 'data-i': i, 'aria-label': `${s.length > 20 ? `${s.length}자리 소수` : s}, ${GRADES[g].name}, ${n ? `${n}번 획득` : '미획득'}` },
    levels(app, i).join() === '1,0' ? gem(g) : grownGem(app, i), h(`b${s.length > 6 ? '.s' : ''}`, short(s)), n > 1 && h('small', `×${n}`));
}
