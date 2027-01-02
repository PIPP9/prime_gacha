// 강화와 겹침이 바꾸는 모습. 능력치는 바뀌지 않습니다(A, 2027-01-02).
//   강화(레벨 1~11)는 빛: 모서리, 속의 별, 고리, 도는 결정, 빛줄기, 무지갯빛이 차례로 더해집니다.
//   겹침(0~5단계)은 결: 가운데 면 안에 같은 모양의 면이 한 겹씩 더 새겨집니다.
// 모양은 shapes() 한 곳에서 나오고, 화면의 문양(SVG), 소수 카드와 2D 필드(캔버스)가 함께 씁니다. 3D 필드(gfx.js)는 look()의 값을 셰이더에 넘깁니다.
import { h, svg } from './dom.js';
import { emblem, spectrum } from './parts.js';
import { GRADES } from '../../core/grades.js';

/** 레벨마다 새로 더해지는 것. 차례가 곧 레벨입니다(첫 줄이 레벨 2). 레벨을 늘리면 줄을 더 적습니다. */
export const STEPS = [
  '모서리가 환하게 빛나요',
  '결정 속에 별빛이 켜져요',
  '속의 별빛이 더 커져요',
  '빛의 고리가 결정을 둘러요',
  '고리를 따라 빛이 달려요',
  '작은 결정 3개가 주위를 돌아요',
  '주위를 도는 결정이 5개로 늘어요',
  '주위를 도는 결정이 7개로 늘어요',
  '결정에서 빛줄기가 뻗어 나와요',
  '결정 전체에 무지갯빛이 감돌아요',
];
export const LAYER = '가운데에 같은 모양의 면이 한 겹 더 새겨져요';

/** 레벨과 겹침을 그리는 값으로. 0이면 그 꾸밈이 없습니다. */
export function look(lv = 1, st = 0) {
  return {
    lv, st, plain: lv <= 1 && !st,
    edge: lv < 2 ? 0 : Math.min(1, 0.5 + lv * 0.05),      // 모서리의 밝기
    star: lv < 3 ? 0 : lv < 4 ? 0.2 : Math.min(0.34, 0.26 + lv * 0.008),     // 속의 별 크기
    ring: lv < 5 ? 0 : 1, sparks: lv < 6 ? 0 : 2,
    bits: lv < 7 ? 0 : lv < 8 ? 3 : lv < 9 ? 5 : 7,        // 도는 결정
    rays: lv < 10 ? 0 : 14, iri: lv < 11 ? 0 : 1,
    layers: st,
  };
}
/** 꾸밈을 담으려고 결정을 줄이는 정도. 강화했는데 작아 보이지 않도록, 꾸밈의 끝은 그림 밖으로 조금 나갑니다(overflow: visible). */
const room = (L) => (L.rays ? 0.76 : L.bits ? 0.8 : L.ring ? 0.85 : 1);

const at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
const gon = (n, r, rot = -Math.PI / 2) => Array.from({ length: n }, (_, k) => at(rot + (k / n) * Math.PI * 2, r));
const thin = (r) => [[0, -r], [r * 0.5, 0], [0, r], [-r * 0.5, 0]];      // 면이 둘인 파편은 길쭉한 마름모
const ORBIT = 1.24;

/** 도형의 목록: { d: 꼭짓점들, open, fill, line, w, a, hue }. 결정의 반지름이 1이고, fill과 line은 'ink'(등급 색)나 'white' */
export function shapes(sides, L, t = 0) {
  const back = [], body = [], front = [], spin = [], tone = (v) => (L.iri ? v : undefined);
  const shape = (r) => (sides === 2 ? thin(r) : gon(sides, r));
  const out = shape(1), mid = shape(sides === 2 ? 0 : 0.51), n = out.length;
  for (let k = 0; k < L.rays; k++) {
    const a = (k / L.rays) * Math.PI * 2 + 0.2, far = k % 2 ? 1.4 : 1.48, w = 0.022;
    back.push({ d: [at(a - w, 1.0), at(a - w * 0.3, far), at(a + w * 0.3, far), at(a + w, 1.0)], fill: 'ink', a: k % 2 ? 0.28 : 0.46, hue: tone(k / L.rays) });
  }
  const shade = (k) => (sides === 2 ? [0.95, 0.55, 0.35, 0.7][k] : 0.28 + 0.62 * (0.5 + 0.5 * Math.cos((k / n) * Math.PI * 2 + 0.9)));
  out.forEach((p, k) => { const q = (k + 1) % n; body.push({ d: sides === 2 ? [p, out[q], [0, 0]] : [p, out[q], mid[q], mid[k]], fill: 'ink', a: sides === 17 ? 0.5 + shade(k) * 0.55 : shade(k), hue: tone(k / n), own: sides === 17 ? spectrum(k / n) : undefined }); });
  if (sides !== 2) body.push({ d: mid, fill: 'ink', a: 0.16 }, { d: mid, line: 'ink', w: 0.042, a: 0.9 });
  // 겹침: 안쪽으로 갈수록 작아지는 같은 모양의 면
  const big = sides === 2 ? 0.8 : 0.42;
  for (let k = 0; k < L.layers; k++) { const r = big * (1 - k * 0.17); front.push({ d: shape(r), fill: 'white', a: 0.1 }, { d: shape(r), line: k % 2 ? 'ink' : 'white', w: 0.03, a: 0.95 }); }
  if (L.edge) {
    front.push({ d: out, line: 'white', w: 0.05, a: L.edge, edge: true });
    out.forEach((p, k) => front.push({ d: [p, sides === 2 ? [0, 0] : mid[k]], open: true, line: 'white', w: 0.03, a: L.edge * 0.75, edge: true }));
  }
  if (L.star) { const s = L.star * (sides === 2 ? 0.8 : 1), c = s * 0.24; front.push({ d: [0, 1, 2, 3].flatMap((k) => [at((k * Math.PI) / 2 - Math.PI / 2, s * (k % 2 ? 0.8 : 1)), at((k * Math.PI) / 2 - Math.PI / 4, c)]), fill: 'white', a: 1 }); }
  if (L.ring) for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + t, arc = Array.from({ length: 15 }, (_, j) => at(a + (j / 14) * (Math.PI * 2 / 3 - 0.3), ORBIT)); spin.push({ d: arc, open: true, line: 'ink', w: 0.034, a: 0.75, hue: tone(k / 3) }); }
  for (let k = 0; k < L.sparks; k++) { const c = at(t + k * Math.PI - 0.15, ORBIT); spin.push({ d: gon(4, 0.085).map(([x, y]) => [x + c[0], y + c[1]]), fill: L.bits ? 'white' : 'ink', a: 1 }); }
  for (let k = 0; k < L.bits; k++) {
    const a = t + 0.5 + (k / L.bits) * Math.PI * 2, c = at(a, ORBIT), r = 0.15, [x, y] = [Math.cos(a), Math.sin(a)];
    const P = ([u, v]) => [c[0] + x * v - y * u, c[1] + y * v + x * u];
    const [p, q, s, v] = thin(r).map(P);
    [[p, q, 1], [q, s, 0.7], [s, v, 0.5], [v, p, 0.85]].forEach(([e, f, w]) => spin.push({ d: [e, f, c], fill: 'ink', a: w, hue: tone(k / L.bits) }));
  }
  return { back, body, front, spin };
}
const HUES = ['#38d6ff', '#4f8bff', '#8a6bff', '#d46bff', '#ff7fc8', '#7ff0e0'];
const tint = (o, ink) => (o.own && o.hue === undefined ? o.own : o.hue !== undefined ? HUES[Math.floor(o.hue * HUES.length) % HUES.length] : (o.fill || o.line) === 'white' ? '#fff' : ink);

/** 화면의 문양. big이면 고리가 돕니다. 꾸밈이 없으면 등급 문양 그대로입니다. */
export function grown(g, lv, st, cls = '') {
  const L = look(lv, st);
  if (L.plain) return emblem(g, cls);
  const S = shapes(GRADES[g].sides, L), r = 47 * room(L), f = (v) => (50 + v * r).toFixed(1);
  const draw = (o) => svg(o.open ? 'polyline' : 'polygon', { points: o.d.map(([x, y]) => `${f(x)},${f(y)}`).join(' '), fill: o.fill ? tint(o, 'currentColor') : 'none', ...(o.line ? { stroke: tint(o, 'currentColor'), 'stroke-width': (o.w * r).toFixed(2), 'stroke-linejoin': 'bevel' } : {}), opacity: o.a.toFixed(2) });
  const el = svg('svg', { viewBox: '0 0 100 100', class: `emblem g${g} lk ${cls}`, 'data-lv': lv, 'aria-hidden': 'true' });
  el.append(svg('g', { class: 'lk-rays' }, S.back.map(draw)), ...S.body.map(draw), ...S.front.map(draw), svg('g', { class: 'lk-spin' }, S.spin.map(draw)));
  return el;
}
/** 계정에 적힌 그 소수의 강화와 겹침. 기기에만 있는 체험 기록에는 없습니다. */
export const levels = (app, i) => { const r = app.store.server && app.store.s.units?.[app.pool.nums[i]]; return r ? [r[0], r[1]] : [1, 0]; };
/** 내 소수의 문양. emblem(등급) 대신 그대로 바꿔 쓸 수 있습니다. */
export const gem = (app, i, cls) => grown(app.pool.grade[i], ...levels(app, i), cls);

/** 캔버스에 그립니다. part: 'all'(결정까지), 'back'(이미 그린 결정의 뒤), 'top'(앞) */
export function paint(x, { cx, cy, r, sides, color, lv = 1, st = 0, t = 0, part = 'all', alpha = 1 }) {
  const L = look(lv, st);
  if (L.plain && part !== 'all') return;
  const S = shapes(sides, L, t);
  const list = part === 'back' ? S.back : part === 'top' ? [...S.front.filter((o) => !o.edge), ...S.spin] : [...S.back, ...S.body, ...S.front, ...S.spin];
  x.save();
  x.lineJoin = 'bevel';
  for (const o of list) {
    x.globalAlpha = o.a * alpha;
    x.beginPath(); o.d.forEach(([a, b], k) => (k ? x.lineTo(cx + a * r, cy + b * r) : x.moveTo(cx + a * r, cy + b * r)));
    if (!o.open) x.closePath();
    if (o.fill) { x.fillStyle = tint(o, color); x.fill(); }
    if (o.line) { x.strokeStyle = tint(o, color); x.lineWidth = Math.max(1, o.w * r); x.stroke(); }
  }
  x.restore();
}

/** 지금 모습과 다음 모습을 나란히. text는 무엇이 달라지는지 */
export const preview = (g, now, next, text) => h('div.lk-next',
  h('span', grown(g, ...now), h('small', '지금')), h('i', svg('svg', { viewBox: '0 0 24 24', class: 'icon' }, svg('path', { d: 'M9 4 17 12 9 20' }))), h('span.to', grown(g, ...next), h('small', '다음')), h('p', text));
