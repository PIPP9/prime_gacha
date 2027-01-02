// 두 레이아웃이 함께 쓰는 대전 화면의 부품. 놓는 자리와 크기는 mobile.js, pc.js와 각자의 CSS가 정합니다.
import { h, svg, ko } from '../../ui/common/dom.js';
import { emblem, icon, short } from '../../ui/common/parts.js';
import { play, clock } from '../../ui/common/anim.js';
import { GRADES } from '../../core/grades.js';
import { factor } from '../rules/num.js';
import { ROLES } from '../rules/unit.js';
import { SKILLS, RELATIONS, kindName, landmark } from '../words.js';
import { mightAt } from '../forecast.js';
import { josa } from '../../ui/common/josa.js';
import { layers } from '../cover.js';
import { might, punch, resist, rangeOf, moves, leapOf } from '../rules/match.js';
import { TEAM, slot, flipped } from '../view/gfx.js';
import { grown } from '../../ui/common/look.js';

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const split = (n) => (n === 1 ? '1' : factor(n).map(([p, k]) => (k > 1 ? [p, h('sup', k)] : [p])).reduce((a, x, i) => (i ? [...a, ' × ', ...x] : x), []));
export const sup = (k) => [...String(k)].map((c) => SUP[+c]).join('');
/** 그 유닛의 도약을 한 줄로 */
export function leaps(F, u) {
  const out = [];
  const v = leapOf(F, u);
  if (v) out.push(v[0] ? `제곱합 도약: 가로세로 ${v[0]}칸, ${v[1]}칸` : `제곱합 도약: 직선으로 ${v[1]}칸`);
  if (u.key) out.push(`수 도약: ${kindName(u.key.kind)}`);
  return out;
}

// 막대의 끝이 뜻하는 값. 모든 소수에 같은 잣대를 써서, 두 소수의 막대를 그대로 견줄 수 있습니다.
const FULL = { hp: 120, power: 120, atk: 120, move: 5, range: 5, resist: 50, vision: 10 };
/** 능력치를 중요한 것부터. 체력은 살아남는 것, 위력은 땅을 얻고 지키는 것, 공격은 쓰러뜨리는 것이라 앞에 둡니다. */
export function stats(F, u) {
  const v = { ...u, sum: u.sum || 0 }, now = u.bond ? might(u) : u.power;
  return [
    { id: 'power', name: '위력', v: now, up: now - u.power, from: u.power },
    { id: 'atk', name: '공격력', v: punch(v) },
    { id: 'move', name: '이동력', v: moves(F, u), of: FULL.move * F.size.step },
    { id: 'range', name: '사거리', v: rangeOf(F, u), of: FULL.range * F.size.reach },
    { id: 'resist', name: '저항', v: resist(v) },
    { id: 'vision', name: '시야', v: Math.round(u.vision * F.size.sight), of: FULL.vision * F.size.sight },
  ];
}
const part = (v, of) => Math.min(1, Math.max(0, v / of)).toFixed(3);
/** 체력과 보호막을 함께 그리는 막대의 값 (css의 .life) */
const life = (hp, full, cover) => { const L = layers(cover); return { '--hp': part(hp, full), '--sh': L.fill.toFixed(3), '--un': L.under ? 1 : 0 }; };
const wall = (cover, foe) => (cover > 0 ? `+${ko(Math.round(cover))}${foe ? '~' : ''}` : '');
/** 능력치 막대들. cover를 주면 체력 옆에 영역이 만드는 보호막을 붙입니다. */
export function statRow(F, u, cover) {
  const hp = u.hp === undefined ? u.full : u.hp, full = u.full || hp;
  return h('dl.b-stats',
    h(`div.s-hp${cover === undefined ? '' : '.two'}`, { 'data-life': cover === undefined ? null : u.id }, h('dt', '체력'), cover === undefined ? h('i.bar', { style: { '--v': part(hp, FULL.hp) } }) : h('i.life', { style: life(hp, full, cover) }),
      h('dd', h('span.n', String(hp)), cover === undefined ? null : h('small', `/${full}`), cover === undefined ? null : h('em.w', { title: '영역이 대신 받는 피해' }, wall(cover)))),
    stats(F, u).map((s) => h(`div.s-${s.id}`, h('dt', s.name), h('i.bar', { style: { '--v': part(s.v, s.of || FULL[s.id]), '--u': part(s.up || 0, FULL[s.id]) } }), h('dd', s.up > 0 ? h('small.sum', { title: '기본 위력과 공명으로 오른 위력' }, `${s.from} + `, h('em', s.up), ' = ') : null, String(s.v)))));
}
/** 맞는 순간, 화면에 나와 있는 그 유닛의 막대를 모두 줄입니다. */
export function hurt(root, u, hp, cover, by) {
  for (const el of root.querySelectorAll(`[data-life="${u.id}"]`)) {
    const bar = el.querySelector('.life'), n = el.querySelector('.n'), w = el.querySelector('.w');
    for (const [k, v] of Object.entries(life(hp, u.full, cover))) bar.style.setProperty(k, v);
    if (n) n.textContent = hp;
    if (w) w.textContent = wall(cover);
    play(el, [{ filter: 'brightness(1.5) saturate(1.6)', transform: 'translateX(-4px)' }, { transform: 'translateX(3px)', offset: 0.4 }, { filter: 'none', transform: 'none' }], 320);
    const tip = h('b.b-off', `-${by}`);
    el.append(tip);
    play(tip, [{ opacity: 1, transform: 'none' }, { opacity: 1, offset: 0.6 }, { opacity: 0, transform: 'translateY(-10px)' }], 900)?.finished?.then(() => tip.remove(), () => tip.remove());
  }
}

/** 유닛 하나의 칩 */
export function chip(b, u, { key } = {}) {
  const o = b.orders.of(u);
  const placing = b.phase === 'place';
  const state = !u.alive ? '파괴됨' : placing ? (u.at >= 0 ? '배치됨' : '대기') : o ? [o.leap >= 0 ? '도약' : o.path.length ? '이동' : '', o.skill ? SKILLS[o.skill].name : o.hit >= 0 ? '공격' : '', o.hold ? '공격 안 함' : ''].filter(Boolean).join(' · ') : '행동 미정';
  return h(`button.b-chip.g${u.grade}${b.sel === u.id ? '.on' : ''}${!u.alive ? '.dead' : o || (placing && u.at >= 0) ? '.set' : ''}`, { type: 'button', 'data-life': u.id, disabled: !u.alive, 'aria-pressed': String(b.sel === u.id), onclick: () => b.select(u.id, true) },
    grown(u.grade, u.lv, u.st), h('b', short(u.n, 7)), h('small', state), h('i.life', { style: life(u.hp, u.full, b.cover(u)) }), key ? h('kbd', key) : null);
}

/** 고른 유닛이 할 수 있는 일 */
export function unitHead(u, extra) { return h(`header.b-uh.g${u.grade}`, grown(u.grade, u.lv, u.st), h('b', short(u.n, 12)), h('span', `${GRADES[u.grade].name} · ${ROLES[u.role]}`), extra); }
export function unitActs(b, u) {
  const o = b.orders.of(u);
  const on = b.phase === 'plan';
  const act = u.skills.filter((s) => SKILLS[s].kind === 'active').map((s) => h(`button.b-act.skill${b.mode === s ? '.on' : ''}${o?.skill === s ? '.set' : ''}`, { type: 'button', disabled: !on || u.cool > 0, 'aria-pressed': String(b.mode === s), onclick: () => b.skill(s) }, h('strong', SKILLS[s].name), h('small', u.cool > 0 ? `${u.cool}턴 후 가능` : o?.skill === s ? '사용 예정' : '사용 가능')));
  const calm = u.skills.filter((s) => SKILLS[s].kind === 'passive').map((s) => h('button.b-act.calm', { type: 'button', onclick: () => b.tell(`${SKILLS[s].name}: ${SKILLS[s].desc}`) }, h('strong', SKILLS[s].name), h('small', '상시 적용')));
  return h('div.b-acts', act, calm,
    h(`button.b-act${o?.hold ? '.set' : ''}`, { type: 'button', disabled: !on, 'aria-pressed': String(!!o?.hold), onclick: () => b.hold() }, h('strong', '공격 안 함')),
    h('button.b-act', { type: 'button', disabled: !on || !o, onclick: () => b.undo() }, h('strong', '행동 취소')),
    b.view.F.size.deck > 5 && h('button.b-act.go', { type: 'button', disabled: !on, 'aria-label': '행동을 정하지 않은 다음 소수', onclick: () => b.idle() }, h('strong', '다음'), icon('right')));
}

/** 이 칸을 얻을 수 있는지를 위력으로 견준 말. 실제 턴과 같은 셈(forecast.js)에서 나옵니다. */
export function verdict(b, i) {
  const { view: V, unit: u } = b;
  if (!u || V.gone(i) || V.sideAt(i) === V.side) return null;
  const r = b.orders.outlook(u, i), late = r.have !== V.power(u), lack = r.need - r.have;
  const mine = r.id < 0 || r.id === u.id, what = V.sideAt(i) >= 0 ? '탈취' : '획득';
  if (V.seals.has(i)) return { ...r, ok: false, text: '봉인된 칸이라 들어갈 수 없어요' };
  if (!mine) return { ...r, ok: true, text: `${josa(short(V.units[r.id].n, 9), '이')} 먼저 ${what}해요` };
  const head = `${r.far ? '능력 위력' : late ? '도착할 때 위력' : '내 위력'} ${r.have}`;
  return { ...r, ok: r.id === u.id, text: r.id === u.id ? `${head} · ${what} 가능` : lack > 0 ? `${head} · ${lack} 부족` : `${head} · ${what} 불가` };
}
/** 칸의 정보 */
export function cellInfo(b, i) {
  const { view: V } = b, { F } = V;
  if (i < 0 || F.hole[i]) return null;
  const n = F.num[i], u = b.unit;
  const side = V.sideAt(i), gone = V.gone(i);
  const own = gone ? '파괴된 칸' : side < 0 ? '빈 칸' : side === V.side ? '내 영역' : V.F.players > 2 ? `${nickname(b, side)} 영역` : '상대 영역';
  const say = verdict(b, i), need = say ? say.need : V.worth(i), wall = side >= 0 ? V.res[i] : 0;
  const ties = u?.bond ? u.bond.of(n) : [];
  const sum = say?.sum ?? u?.sum ?? 0;
  const gain = say && u?.bond ? mightAt(u, sum + u.bond.bits[n]) - mightAt(u, sum) : 0;
  const foe = V.enemies.find((v) => v.at === i);
  return h('div.b-cell',
    h('b.n', ko(n)),
    h('div.c-a', h('p', landmark(n) ? h('em', landmark(n)) : null, h('span', factor(n).length === 1 && factor(n)[0][1] === 1 ? '소수' : split(n)), F.h[i] ? h('span', `높이 ${F.h[i] > 0 ? '+' : ''}${F.h[i]}`) : null),
      h('p', h('span', own), !gone && h('span', side === V.side ? '상대 필요 위력 ' : '필요 위력 ', h('strong', need), wall ? ` (저항 ${wall} 포함)` : ''), say ? h(`span.${say.ok ? 'yes' : 'no'}`, say.text) : null),
      u && !gone ? h('p.tie', ties.length ? [h('span', ties.map((t) => RELATIONS[t.id]).join(', ')), gain > 0 ? h('span.yes', `${side < 0 ? '획득' : '탈취'}하면 위력 +${gain}`) : null] : h('span', '연관성 없음')) : null,
      foe ? h('p.foe', h('span', `${short(foe.n, 9)} · 체력 ${foe.hp}/${foe.full} · 보호막 ${ko(b.cover(foe))} 이상 · 위력 ${V.power(foe)} · 공격력 ${foe.atk + ((V.power(foe) - foe.power) >> 1)}`)) : null));
}

/** 작은 지도. 내 진영이 늘 아래에 옵니다. */
export class Map2 {
  constructor(b) {
    this.b = b;
    const { n } = b.view.F;
    this.c = h('canvas', { width: n, height: n });
    this.eye = svg('svg', { viewBox: '0 0 100 100' }, svg('path', { d: '', fill: 'rgba(31,107,255,.22)', stroke: '#1f6bff', 'stroke-width': 1.2 }));
    this.el = h('button.b-map', { type: 'button', 'aria-label': '미니맵. 누른 위치로 시점을 옮겨요.', onclick: (e) => this.#go(e) }, this.c, this.eye);
    if (b.view.F.players === 3) this.el.style.background = '#7999c8';
    if (flipped(b.view)) this.el.style.rotate = '180deg';
  }
  #go(e) { const r = this.el.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; if (flipped(this.b.view)) { x = 1 - x; y = 1 - y; } const { n } = this.b.view.F; this.b.arena.look(Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n))); }
  update() {
    const { view: V } = this.b, { F } = V;
    const x = this.c.getContext('2d');
    const im = x.createImageData(F.n, F.n);
    const colors = TEAM.map((c) => c.map((v) => v * 255));
    for (let i = 0; i < F.N; i++) {
      if (F.players === 3 && F.hole[i]) continue;
      const g = V.turn && !V.vis[i] ? 0.72 : 1;
      let c = F.hole[i] || V.gone(i) ? [96, 128, 178] : [214 + F.h[i] * 5, 230 + F.h[i] * 3, 248];
      const s = V.sideAt(i);
      if (s >= 0) c = colors[slot(V, s)]; else if (F.land[i]) c = [150, 120, 255];
      if (b2(this.b, i)) c = [120, 190, 255];
      im.data.set([c[0] * g, c[1] * g, c[2] * g + (1 - g) * 40, 255], i * 4);
    }
    x.putImageData(im, 0, 0);
    const dot = (u, col) => { const a = u.at % F.n, y = Math.floor(u.at / F.n); const s = Math.max(1, Math.round(F.n / 31)); x.fillStyle = '#fff'; x.fillRect(a - s, y - s, s * 2 + 1, s * 2 + 1); x.fillStyle = col; x.fillRect(a - s + 1, y - s + 1, Math.max(1, s * 2 - 1), Math.max(1, s * 2 - 1)); };
    for (const u of V.team) dot(u, '#0b3fd0');
    for (const u of V.enemies) dot(u, MARKS[slot(V, u.side)]);
  }
  /** 카메라가 보는 곳 */
  watch() {
    const { cam } = this.b.arena, { n } = this.b.view.F;
    const k = 100 / n, x = (cam.x + n / 2) * k, y = (cam.z + n / 2) * k, r = Math.min(46, cam.dist * 0.75 * k + 6);
    const a = cam.yaw, w = 0.5;
    const ex = x + Math.sin(a) * r * 0.7, ey = y + Math.cos(a) * r * 0.7;
    const P = (d) => `${(ex - Math.sin(a + d) * r * 1.7).toFixed(1)} ${(ey - Math.cos(a + d) * r * 1.7).toFixed(1)}`;
    this.eye.firstChild.setAttribute('d', `M${ex.toFixed(1)} ${ey.toFixed(1)}L${P(-w)}L${P(w)}Z`);
  }
}
const b2 = (b, i) => b.phase === 'place' && b.view.zone(i);

const MARKS = ['#165ede', '#c50c72', '#007658', '#b65000'];
const rivals = (b) => Array.from({ length: b.view.F.players }, (_, s) => s).filter((s) => s !== b.view.side);
const nickname = (b, s) => s === b.view.side ? '나' : b.match.names?.[s] || `상대 ${slot(b.view, s)}`;

/** 점수판: 내 영역, 턴, 상대 */
export function board(b) {
  const me = h('b', '0'), you = h('b'), turn = h('strong'), of = h('small'), time = h('i');
  const mine = h('div.b-pips'), foes = h('div.b-pips');
  let shown = 0;
  const el = h('div.b-board', h('div.me', h('small', '내 영역'), me, mine), h('div.mid', turn, of, h('div.b-time', time)), h('div.foe', h('small', b.match.foe.name), you, foes));
  return {
    el, time,
    update() {
      const { view: V } = b;
      const s = V.score[0];
      if (s !== shown) { const d = s - shown; shown = s; me.textContent = ko(s); if (d && V.turn > 1) { const t = h(`em${d < 0 ? '.down' : ''}`, `${d > 0 ? '+' : ''}${d}`); me.append(t); play(t, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: 1600, easing: 'ease-in', fill: 'forwards' }); } }
      const S = V.F.size;
      turn.textContent = b.phase === 'place' || !V.turn ? '배치' : `${Math.min(V.turn, S.turns)}턴`;
      of.textContent = b.phase === 'place' || !V.turn ? S.name : `총 ${S.turns}턴`;
      const pip = (list) => list.map((a) => h(`i${a ? '' : '.x'}`));
      mine.replaceChildren(...pip(V.units.filter((u) => u && u.side === V.side).map((u) => u.alive)));
      if (V.F.players > 2) {
        you.className = 'b-rivals';
        you.replaceChildren(...rivals(b).map((s) => h(`span${V.out.includes(s) ? '.out' : ''}`,
          { style: { background: MARKS[slot(V, s)] }, title: nickname(b, s), 'aria-label': nickname(b, s) + (V.out.includes(s) ? ' 탈락' : '') }, slot(V, s))));
        return;
      }
      const dead = V.units.filter((u) => u && u.side !== V.side && !u.alive).length;
      foes.replaceChildren(...pip(Array.from({ length: V.foes }, (_, k) => k >= dead)));
      you.textContent = V.score[1] >= 0 ? ko(V.score[1]) : '?';
    },
  };
}

// ── 연출 ──
const poly = (n, r, turn = 0) => `M${Array.from({ length: n }, (_, k) => { const a = ((k + turn) / n) * 6.28319 - 1.5708; return `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`; }).join('L')}Z`;

const fieldName = (size, players) => players > 2
  ? `${players}인전 · ${size.name} ${players === 3 ? `△ ${size.n}` : `${size.n} × ${size.n}`}`
  : `${size.name} ${size.n} × ${size.n}`;

/** 상대를 찾는 화면. found()를 부르면 찾은 연출로 바뀝니다. */
export function matching(size, label, oncancel, players = 2) {
  const ring = (n, r, w, c) => svg('svg', { viewBox: '-110 -110 220 220', class: `m-ring r${n}` }, svg('path', { d: poly(n, r), fill: 'none', stroke: c, 'stroke-width': w }));
  const core = svg('svg', { viewBox: '-110 -110 220 220', class: 'm-core' }, ['#38b6ff', '#1748c9', '#5b7bff', '#12c9c0', '#1f6bff'].map((f, k) => { const a = (k / 5) * 6.28319 - 1.5708, b = ((k + 1) / 5) * 6.28319 - 1.5708; return svg('path', { d: `M0 0L${Math.cos(a) * 40} ${Math.sin(a) * 40}L${Math.cos(b) * 40} ${Math.sin(b) * 40}Z`, fill: f }); }));
  const title = h('strong', label), sub = h('span', fieldName(size, players));
  const stop = oncancel && h('button.btn.sm', { type: 'button', onclick: oncancel }, '찾기 취소');
  const el = h('section.b-match', h('div.m-bg', h('i'), h('i'), h('i')), h('div.m-gem', ring(11, 104, 1, '#19b8dc'), ring(7, 84, 1.6, '#1f6bff'), ring(5, 62, 2.4, '#7a5cff'), core), h('div.m-txt', title, sub, stop));
  return {
    el,
    say(t) { title.textContent = t; },
    async found(name) {
      stop?.remove();
      el.classList.add('found');
      title.textContent = '상대를 찾았어요'; sub.textContent = name;
      play(title, [{ opacity: 0, transform: 'translateX(-60px) skewX(-18deg)' }, { opacity: 1, transform: 'none' }], 620);
      play(sub, [{ opacity: 0, transform: 'translateX(60px) skewX(-18deg)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 90 });
    },
  };
}

/** 대전 정보. 양쪽에서 비스듬한 판이 들어와 맞물렸다가 지나갑니다. */
export async function versus(host, b) {
  const { view: V } = b;
  const list = V.units.filter((u) => u && u.side === V.side);
  const row = (kids) => h('div.v-row', kids);
  const me = h('div.v-side.me', b.name === '나' ? null : h('small', '나'), h('strong', b.name), row(list.slice(0, 8).map((u) => h(`span.g${u.grade}`, grown(u.grade, u.lv, u.st), h('b', short(u.n, 7))))));
  const you = h('div.v-side.foe', b.match.practice ? null : h('small', '상대'), h('strong', b.match.foe.name), row(Array.from({ length: Math.min(8, V.foes) }, () => h('span.hid', h('i'), h('b', '?')))));
  const mid = h('div.v-mid', h('b', 'VS'), h('span', `${fieldName(V.F.size, V.F.players)} · ${V.F.size.turns}턴`));
  const el = h('div.b-vs', you, me, mid);
  host.append(el);
  const ms = clock.reduced ? 1 : 620;
  const fly = (x, dir, out) => x.animate([{ transform: `translateX(${out ? 0 : dir * 110}%)` }, { transform: `translateX(${out ? -dir * 110 : 0}%)` }], { duration: ms, easing: out ? 'cubic-bezier(.6,0,.9,.3)' : 'cubic-bezier(.1,1,.2,1)', fill: 'both' }).finished;
  b.app.sound.move(); b.app.sound.tone(50, { dur: 0.8, gain: 0.14, to: 38, type: 'triangle' });
  play(mid, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(1.8)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], { duration: 420, delay: clock.reduced ? 0 : 260 });
  await Promise.all([fly(me, -1), fly(you, 1)]);
  await b.pause(1700);
  b.app.sound.move();
  mid.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
  await Promise.all([fly(me, -1, true), fly(you, 1, true)]);
  el.remove();
}

/** 내 수치를 맨 앞에 놓고 나머지는 참가 순서대로 적습니다. */
export const tally = ({ side, result: R }) => [R.score, R.left, R.hp || R.score.map(() => 0)].map((a) => [a[side], ...a.filter((_, s) => s !== side)]);

/** 왜 끝났는지. 규칙(match.js의 judge)이 승패를 가른 까닭을 그대로 말합니다. */
export function reason(V) {
  if (V.result.score.length > 2) {
    const r = V.result;
    if (r.winner < 0) return r.why === 'time' ? '선두의 영역 점수와 남은 체력이 같았어요.' : '마지막 진영들이 동시에 탈락했어요.';
    return { time: '마지막 턴에 생존자의 영역 점수와 남은 체력을 비교했어요.',
      lead: '5턴 연속 다른 모든 생존 진영의 3배 이상을 득점했어요.', wipe: '한 진영만 살아남았어요.',
      gone: '시간 초과로 한 진영만 남았어요.', resign: '기권으로 한 진영만 남았어요.' }[r.why];
  }
  const { result: R } = V, [area, , hp] = tally(V), k = R.win === 1 ? 0 : 1, gap = Math.abs(area[0] - area[1]);
  if (R.win < 0) return R.why === 'wipe' ? '서로의 마지막 소수를 동시에 파괴했어요.' : R.why === 'gone' ? '두 사람 모두 자리를 비웠어요.' : '마지막 턴까지 영역 점수와 남은 체력이 모두 같았어요.';
  if (R.why === 'time' && !gap) return k ? '영역 점수는 같았지만, 남은 체력이 상대보다 적었어요.' : '영역 점수는 같았지만, 남은 체력이 상대보다 많았어요.';
  return {
    wipe: ['상대의 소수를 모두 파괴했어요.', '내 소수가 모두 파괴됐어요.'],
    time: [`마지막 턴에 영역 점수가 ${ko(gap)}점 높았어요.`, `마지막 턴에 영역 점수가 ${ko(gap)}점 낮았어요.`],
    lead: ['영역 점수를 5턴 연속 상대의 3배 이상으로 유지해서 일찍 승리했어요.', '상대의 영역 점수가 5턴 연속 내 3배 이상이어서 일찍 끝났어요.'],
    resign: ['상대가 기권했어요.', '대전을 기권했어요.'],
    gone: ['상대가 3턴 동안 행동하지 않았어요.', '3턴 동안 행동하지 않아 패배했어요.'],
  }[R.why][k];
}

/** 결과 */
export function outcome(b, { again, leave, look }) {
  const R = b.view.result;
  const [area, left, hp] = tally(b.view), win = R.win;
  const line = (t, a, c) => h('div.o-row', h('b', ko(a)), h('span', t), h('b', ko(c)));
  return h(`section.b-over.${win < 0 ? 'draw' : win ? 'win' : 'lose'}`, h('div.o-card',
    h('div.o-t', h('strong', win < 0 ? '무승부' : win ? '승리' : '패배'), h('p', reason(b.view))),
    R.score.length > 2 ? h('div.o-vs',
      h('div.o-rank', h('span', '진영'), h('span', '영역'), h('span', '생존'), h('span', '체력')),
      ...[b.view.side, ...rivals(b)].sort((a, c) => Number(!R.left[a]) - Number(!R.left[c]) || R.score[c] - R.score[a] || R.hp[c] - R.hp[a]).map((s) =>
        h('div.o-rank', h('strong', { style: { color: MARKS[slot(b.view, s)] } }, R.winner === s ? '★ ' : R.tied?.includes(s) ? '무 ' : '', nickname(b, s)),
          h('b', ko(R.score[s])), h('b', R.left[s]), h('b', ko(R.hp[s]))))) :
    h('div.o-vs', h('div.o-row.head', h('b', '나'), h('span'), h('b', b.match.foe.name)), line('영역 점수', ...area), line('남은 소수', ...left), R.hp ? line('남은 체력', ...hp) : null),
    b.match.practice ? h('p.set-note', '연습 대전은 전적에 기록되지 않아요.') : null,
    h('div.o-b', again && h('button.btn.main', { type: 'button', onclick: again }, '다시 하기'), h('button.btn', { type: 'button', onclick: look }, '필드 보기'), h('button.btn', { type: 'button', onclick: leave }, '나가기'))));
}

/** 묻는 창 */
export function ask(host, { title, text, yes, no = '계속하기', onyes, onno }) {
  const end = (f) => () => { el.remove(); f?.(); };
  const el = h('div.b-ask', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div.panel', h('strong', title), h('p', text), h('div.o-b', h('button.btn.main', { type: 'button', onclick: end(onno) }, no), h('button.btn.danger', { type: 'button', onclick: end(onyes) }, yes))));
  host.append(el);
  play(el, [{ opacity: 0 }, { opacity: 1 }], 200);
  el.querySelector('button').focus();
  return end(onno);
}
export { icon };

/** 연속 자동은 대기와 연출 중에도 끌 수 있습니다. 퍼즐에는 수동 제출만 둡니다. */
export function battleFoot(foot, b, list, pc) {
  const placing = b.phase === 'place', planning = b.phase === 'plan';
  const n = b.orders.all.size, all = b.view.team.length;
  const left = list.filter((x) => x.at < 0).length;
  const key = (k) => pc && h('kbd', k);
  const buttons = [];
  if (b.view.out?.includes(b.view.side)) {
    foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => b.quit() }, '탈락 · 나가기'));
    return;
  }
  if (!b.match.puzzle) {
    buttons.push(h('button.btn.b-auto', { type: 'button', 'aria-pressed': String(b.running), onclick: () => b.toggleAuto() },
      b.running ? '자동 중지' : '자동 전투', key('T')));
    if (!b.running) buttons.push(h('button.btn', { type: 'button', disabled: !placing && (!planning || b.thinking || n >= all),
      onclick: () => placing ? b.scatter() : b.auto() }, placing ? '무작위 배치' : b.thinking ? '계산 중' : '나머지 자동', key('F')));
  }
  const label = placing ? '준비 완료' : planning ? (b.thinking ? '계산 중' : '행동 완료') : b.phase === 'wait' ? '상대 대기 중' : '턴 진행 중';
  const hint = placing ? (left ? `${left}개 자동 배치` : '배치 완료') : planning ? `${n} / ${all}` : '';
  buttons.push(h('button.btn.main', { type: 'button', disabled: b.running || b.thinking || (!planning && !placing), onclick: () => placing ? b.ready() : b.done() },
    label, hint && h('small', hint), !b.running && (placing || planning) && key('Enter')));
  foot.replaceChildren(...buttons);
}
