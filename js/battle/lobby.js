// 대전 탭의 내용: 덱 짜기, 소수 키우기, 대전 시작. 자리는 mobileLobby와 pcLobby가 각각 정합니다.
import { h, ko } from '../ui/common/dom.js';
import { priced, lack } from '../ui/common/price.js';
import { emblem, icon, short, photon, Grid, number } from '../ui/common/parts.js';
import { play } from '../ui/common/anim.js';
import { GRADES } from '../core/grades.js';
import { Growth, LEVEL_COST, LEVEL_MAX, STACK_MAX, DECKS, DECK_MAX, fusion } from '../core/growth.js';
import { json } from '../storage/local.js';
import { wide } from '../ui/mobile/turn.js';
import { unit, bond, ROLES } from './rules/unit.js';
import { SIZES } from './rules/field.js';
import { SKILLS, RELATIONS } from './words.js';
import { josa } from '../ui/common/josa.js';
import { LocalMatch, sample, lineup } from './session.js';
import { OnlineMatch, ONLINE, READS } from './online.js';
import { puzzleList, dailyNote } from './puzzle/view.js';
import { RULES } from './rules/match.js';
import { howto } from './howto.js';
import { gem, preview, STEPS, LAYER } from '../ui/common/look.js';
import { statRow, leaps } from './ui/parts.js';

const LEVELS = [['쉬움', 0], ['보통', 1], ['어려움', 2]];
const F0 = { size: SIZES[0], n: SIZES[0].n };       // 능력치는 미니 필드를 기준으로 보여 줍니다.

/** 로비의 상태. 덱과 유닛은 계정의 것만 쓰고, 로그인하지 않았으면 견본 덱을 씁니다. */
export class Lobby {
  constructor(app) {
    this.app = app;
    this.growth = app.growth ??= new Growth(app.store);
    const p = json.get('pg.battle', {});
    this.k = SIZES[p.k] ? p.k : 0;
    this.players = [2, 3, 4].includes(p.players) ? p.players : 2;
    this.level = p.level ?? 1;
    this.no = p.no < DECKS ? p.no : 0;
    this.look = -1;
    this.sort = 'power';
    this.clearFilters();
  }
  clearFilters() {
    this.query = '';
    this.grade = -1;
    this.role = -1;
    this.skill = '';
  }
  keep() { json.set('pg.battle', { k: this.k, players: this.players, level: this.level, no: this.no }); }
  get pool() { return this.app.pool; }
  get on() { return this.growth.on && this.growth.units.length > 0; }
  /** 왜 내 소수를 쓸 수 없는지 */
  get why() {
    const { app } = this;
    if (this.on) return '';
    if (app.store.server) return this.growth.on ? 'empty' : 'old';      // 게스트든 Discord 계정이든 서버의 기록이면 똑같이 씁니다.
    return app.cloud.session ? 'wait' : 'out';
  }
  row(i) { return this.growth.on ? [i, this.growth.level(i), this.growth.stack(i)] : [i, 1, 0]; }
  unit(i) { return unit(this.pool, ...this.row(i)); }
  get units() {
    const mine = this.growth.on ? this.growth.units : [];
    return mine.length ? mine : sample(this.pool);
  }
  get deck() { return this.on ? this.growth.deck(this.no) : sample(this.pool); }
  list() {
    const { pool, grade, role, skill, query } = this, exact = pool.index.get(query);
    const l = [];
    for (const i of this.units) {
      if ((grade >= 0 && pool.grade[i] !== grade) || !pool.nums[i].includes(query)) continue;
      const u = this.unit(i);
      if (role >= 0 && u.role !== role) continue;
      if (skill === 'leap' ? !u.leap && !u.key : skill && !u.skills.includes(skill)) continue;
      l.push([i, u]);
    }
    const by = { power: (a, b) => b[1].power - a[1].power, atk: (a, b) => b[1].atk - a[1].atk, hp: (a, b) => b[1].hp - a[1].hp, move: (a, b) => b[1].move - a[1].move || b[1].power - a[1].power, num: (a, b) => a[0] - b[0] }[this.sort];
    return l.sort((a, b) => +(b[0] === exact) - +(a[0] === exact) || by(a, b) || a[0] - b[0]).map(([i]) => i);
  }
  /** 대전에 나갈 소수. 덱의 빈 자리는 남은 내 소수로, 그래도 모자라면 빌린 소수로 채웁니다. */
  get line() { return this.lineOf(); }
  /** lead를 주면 그 소수를 맨 앞에 세웁니다. */
  lineOf(lead) { return lineup(this.pool, { deck: lead === undefined ? this.deck : [lead, ...this.deck.filter((i) => i !== lead)], units: this.units, count: SIZES[this.k].deck, power: (i) => this.unit(i).power }); }
  squad(lead) {
    const { list, lent } = this.lineOf(lead);
    return list.map((i) => (lent.includes(i) ? [i, 1, 0] : this.row(i)));
  }
  /** 온라인 대전을 하려면 더 필요한 소수의 수 */
  get short() { return this.on ? this.line.lent.length : 0; }

  /** 서버에 부탁하고, 안 되면 까닭을 알립니다. */
  async ask(job, at) {
    if (this.busy) return undefined;
    this.busy = true;
    if (at) at.disabled = true;
    try { return await job(); } catch (e) { this.app.toast(e.message.replace(/\.$/, '')); this.app.sound.deny(); return undefined; } finally { this.busy = false; if (at) at.disabled = false; }
  }
  async toggle(i, at) {
    const l = [...this.growth.deck(this.no)];
    const k = l.indexOf(i);
    if (k >= 0) l.splice(k, 1); else if (l.length >= DECK_MAX) { this.app.toast(`덱 하나에 최대 ${DECK_MAX}개까지 편성할 수 있어요`); return; } else l.push(i);
    await this.ask(() => this.growth.save(this.no, l), at);
    this.app.sound.tap();
  }
  async move(i, d) { const l = [...this.growth.deck(this.no)], k = l.indexOf(i), t = k + d; if (k < 0 || t < 0 || t >= l.length) return; [l[k], l[t]] = [l[t], l[k]]; await this.ask(() => this.growth.save(this.no, l)); this.app.sound.tap(); }
  async auto(at) { const l = this.squadOf(SIZES[this.k].deck); await this.ask(() => this.growth.save(this.no, l), at); this.app.sound.coin(); }
  /** 역할이 한쪽으로 쏠리지 않게 고른 덱 */
  squadOf(n) {
    const all = this.units.map((i) => this.unit(i)).sort((a, b) => b.power + b.atk * 0.5 + b.hp * 0.2 - (a.power + a.atk * 0.5 + a.hp * 0.2));
    const cap = [Math.ceil(n * 0.5), Math.ceil(n * 0.4), Math.ceil(n * 0.4)], out = [];
    for (const u of all) if (out.length < n && cap[u.role]-- > 0) out.push(u.i);
    for (const u of all) if (out.length < n && !out.includes(u.i)) out.push(u.i);
    return out;
  }

  /** 심판 서버가 켜져 있는지 한 번 물어봅니다. 켜져 있을 때만 온라인 대전 단추가 나옵니다. */
  probe(done) { if (this.judge !== undefined) return; this.judge = null; this.app.cloud.judging().then((r) => { this.judge = r; if (r) done(); }); }
  /** 온라인 대전은 Discord로 로그인한 사람만 합니다. 서버도 똑같이 확인합니다. */
  get signed() { return this.app.cloud.state === 'in' && !this.app.cloud.guest && !!this.app.store.server; }
  async online() {
    const { app } = this;
    if (app.director.busy || this.opening) return;
    if (!this.signed) { app.login(); return; }
    if (this.players > (this.judge.players || 2)) { app.toast('다인전 심판을 업데이트하고 있어요. 연습 대전은 할 수 있어요'); return; }
    if (+this.judge.rules > +RULES) { app.toast('새 버전이 나왔어요. 새로고침한 뒤 다시 시도해 주세요'); return; }
    if (!READS.includes(this.judge.rules)) { app.toast('온라인 대전을 업데이트하고 있어요. 연습 대전은 할 수 있어요'); return; }
    if (!this.on) { app.toast('소수를 뽑으면 온라인 대전을 할 수 있어요'); return; }
    if (this.short) { app.sound.deny(); app.toast(`${SIZES[this.k].name} 대전에는 소수 ${SIZES[this.k].deck}개가 필요해요. ${this.short}개를 더 획득하거나 연습 대전을 해 보세요`); return; }
    this.opening = true;
    const { k, no, players } = this;
    try {
      const want = this.squad().map(([i]) => i), have = this.growth.deck(no);
      if (want.some((i) => !have.includes(i))) await this.growth.save(no, [...want, ...have.filter((i) => !want.includes(i))]);
      const { openBattle } = await import('./index.js');
      await openBattle(app, { k, players, make: (gone, say) => OnlineMatch.find(app, { k, players, deck: no, rules: this.judge.rules }, gone, say), again: () => this.online() });
    } catch (e) { console.error(e); app.toast((e.message || '대전을 시작하지 못했어요').replace(/\.$/, '')); } finally { this.opening = false; }
  }

  /** 가장 최근에 뽑은 소수들. 한 번에 뽑은 것끼리, 귀한 쪽부터 */
  get fresh() {
    const log = this.app.store.s.log, t = log.at(-1)?.[1];
    const l = new Set(log.filter((x) => x[1] === t).map((x) => this.pool.index.get(String(x[0]))));
    return [...l].filter((i) => i !== undefined && (!this.on || this.units.includes(i))).sort((a, b) => this.pool.score[b] - this.pool.score[a]);
  }
  /** lead: 꼭 데려갈 소수. 저장된 덱은 그대로 둡니다. */
  async practice(lead) {
    const { app } = this;
    if (app.director.busy || this.opening) return;
    this.opening = true;
    const { k, level, players } = this, deck = this.squad(lead);
    try {
      const { openBattle } = await import('./index.js');
      await openBattle(app, { k, players, label: '연습 상대를 준비하고 있어요', make: async () => { await new Promise((r) => setTimeout(r, 700)); return new LocalMatch(this.pool, { k, deck, level, players }); }, again: () => this.practice(lead) });
    } catch (e) { console.error(e); app.toast('대전 화면을 불러오지 못했어요. 새로고침해 주세요'); } finally { this.opening = false; }
  }
}

/** 로그인이 필요하다는 안내 */
function notice(L) {
  const { app } = L;
  const t = { out: ['기본 덱으로 연습할 수 있어요', '로그인하면 직접 뽑은 소수를 강화하고 덱을 편성할 수 있어요.'], wait: ['계정 정보를 불러오고 있어요', '그동안 기본 덱으로 연습할 수 있어요.'], empty: ['아직 뽑은 소수가 없어요', '소수를 뽑으면 덱을 편성할 수 있어요. 지금은 기본 덱으로 연습할 수 있어요.'], old: ['서버를 업데이트하고 있어요', '업데이트가 끝나면 내 소수로 덱을 편성할 수 있어요. 지금은 기본 덱으로 연습할 수 있어요.'] }[L.why];
  if (!t) return null;
  return h('div.account.panel.bt-note', h('div', h('strong', t[0]), h('p', t[1])), L.why === 'out' && h('button.btn.main.sm', { type: 'button', onclick: () => app.login() }, '로그인'), L.why === 'empty' && h('button.btn.sm', { type: 'button', onclick: () => app.go('draw') }, '뽑으러 가기'));
}

const app_ = (L) => L.app.store.s.battle || { win: 0, lose: 0, draw: 0 };
const record = (b) => (b.win + b.lose + b.draw ? `${ko(b.win)}승 ${ko(b.lose)}패${b.draw ? ` ${ko(b.draw)}무` : ''}` : '전적 없음');

const seg = (items, now, pick) => h('div.seg', items.map(([t, v]) => h(`button${v === now ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(v === now), onclick: () => pick(v) }, t)));

/** 필드 크기와 상대 고르기, 시작 단추 */
const puzzles = (L) => { L.app.sound.tap(); L.show('퍼즐', puzzleList(L.app, { close: L.close, done: () => L.repaint?.() })); };
const say = (L, brief) => { const S = SIZES[L.k]; return h('div.bt-say', h('p.set-note', brief ? `소수 ${S.deck}개 · 총 ${S.turns}턴` : `${L.players}인전 · ${L.players === 3 ? `밑변 ${S.n}칸` : `${S.n} × ${S.n}칸`} · 소수 ${S.deck}개씩 · 총 ${S.turns}턴`), brief && h('button.pill', { type: 'button', onclick: () => puzzles(L) }, '오늘의 퍼즐'), h('button.pill', { type: 'button', onclick: () => { L.app.sound.tap(); L.show('대전 방법', howto()); } }, '대전 방법')); };
function starter(L, paint, note = say(L)) {
  return h('div.bt-start.panel',
    h('div.bt-sizes.bt-players', ['맞대결', '삼각형', '네 모서리'].map((shape, i) => {
      const v = i + 2;
      return h(`button${L.players === v ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(L.players === v),
        onclick: () => { L.players = v; L.keep(); L.app.sound.tap(); paint(); } }, h('b', `${v}인전`), h('small', shape));
    })),
    h('div.bt-sizes', SIZES.map((s, k) => h(`button${k === L.k ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(k === L.k), onclick: () => { L.k = k; L.keep(); L.app.sound.tap(); paint(); } }, h('b', s.name), h('small', L.players === 3 ? `△ ${s.n}` : `${s.n}²`)))),
    note,
    h('div.bt-go', h('div.bt-foe', h('small', '상대 난이도'), seg(LEVELS, L.level, (v) => { L.level = v; L.keep(); L.app.sound.tap(); paint(); })), h(`button.btn${L.judge ? '' : '.main'}`, { type: 'button', onclick: () => L.practice() }, '연습 대전')),
    L.judge && lack(h('button.btn.main.bt-online', { type: 'button', disabled: L.k >= ONLINE, onclick: () => L.online() }, '온라인 대전', L.signed && L.k < ONLINE && L.short ? null : h('small', L.k >= ONLINE ? '연습 대전만 가능한 크기예요' : !L.signed ? 'Discord로 로그인하기' : record(app_(L)))), L.signed && L.k < ONLINE && L.short ? `소수 ${L.short}개 더 필요` : ''),
    L.on && L.short ? h('p.set-note.bt-lent', `내 소수 ${SIZES[L.k].deck - L.short}개와 대여 소수 ${L.short}개로 연습해요. 대여 소수는 연습이 끝나면 돌려줘요.`) : null,
    note && h('button.bt-quiz', { type: 'button', onclick: () => puzzles(L) }, icon('battle'), h('strong', '오늘의 퍼즐'), h('small', dailyNote())));
}

/** 덱의 칸들 */
function slots(L, pick) {
  const n = SIZES[L.k].deck, deck = L.deck, { auto, lent } = L.line;
  const fill = [...auto.map((i) => [i, '자동']), ...lent.map((i) => [i, '대여'])];
  const size = L.on ? Math.max(n, Math.min(DECK_MAX, deck.length + 1)) : n;
  return h('div.bt-slots', Array.from({ length: size }, (_, k) => {
    const i = deck[k];
    // 비워 둔 자리에 대신 나가는 소수를 흐리게 미리 보여 줍니다.
    const [x, tag] = (i === undefined && k < n && fill[k - Math.min(n, deck.length)]) || [];
    if (x !== undefined) return h(`button.bt-slot.fill.g${L.pool.grade[x]}`, { type: 'button', 'aria-label': `${L.pool.nums[x]}, ${tag === '대여' ? '대여 소수' : '자동으로 출전'}`, onclick: () => (tag === '자동' ? pick(x) : L.app.toast('연습 대전에만 나오는 대여 소수예요. 소수를 더 뽑으면 내 소수로 바뀌어요')) }, emblem(L.pool.grade[x]), h('b', short(L.pool.nums[x], 6)), h('small', tag));
    if (i === undefined) return h(`button.bt-slot.void${k < n ? '' : '.bench'}`, { type: 'button', onclick: () => L.app.toast('내 소수 목록에서 편성할 소수를 골라 주세요') }, h('span', String(k + 1)));
    const [, lv] = L.row(i);
    return h(`button.bt-slot.g${L.pool.grade[i]}${k < n ? '' : '.bench'}${L.look === i ? '.sel' : ''}`, { type: 'button', 'aria-label': `${L.pool.nums[i]}, ${k + 1}번째 자리`, onclick: () => pick(i) }, gem(L.app, i), h('b', short(L.pool.nums[i], 6)), h('small', lv > 1 ? `레벨 ${lv}` : ROLES[L.unit(i).role]));
  }));
}

/** 최근 뽑은 소수: 누르면 그 소수를 펼쳐 보고, 거기서 덱에 넣거나 바로 연습합니다. */
function recent(L, pick) {
  const l = L.fresh;
  return l.length ? h('div.bt-fresh', h('h3', '최근 뽑은 소수'), h('div.bt-fresh-row', l.map((i) => h(`button.bt-slot.g${L.pool.grade[i]}`, { type: 'button', 'aria-label': `${L.pool.nums[i]}, ${GRADES[L.pool.grade[i]].name}`, onclick: () => pick(i) }, gem(L.app, i), h('b', short(L.pool.nums[i], 6)), h('small', GRADES[L.pool.grade[i]].name))))) : null;
}

/** 내 소수 한 칸 */
function card(L, i, pick) {
  const u = L.unit(i), g = L.pool.grade[i], s = L.pool.nums[i];
  const on = L.growth.on && L.growth.deck(L.no).includes(i);
  return h(`button.cell.own.bt-card.g${g}${on ? '.in' : ''}${L.look === i ? '.sel' : ''}`, { type: 'button', 'data-i': i, 'aria-label': `${s.length > 20 ? `${s.length}자리 소수` : s}, ${ROLES[u.role]}, 위력 ${u.power}${on ? ', 덱에 편성됨' : ''}`, onclick: () => pick(i) }, gem(L.app, i), h(`b${s.length > 6 ? '.s' : ''}`, short(s)), h('span', `${ROLES[u.role]} · ${u.power}`), h('small', [u.lv > 1 && `Lv ${u.lv}`, u.st > 0 && `+${u.st}`].filter(Boolean).join(' ')));
}

const SORTS = [['power', '위력순'], ['atk', '공격력순'], ['hp', '체력순'], ['move', '이동력순'], ['num', '숫자순']];
function tools(L, refresh) {
  const changed = () => refresh(true);
  const input = h('input', { type: 'search', inputmode: 'numeric', placeholder: '소수 검색', 'aria-label': '소수 검색', value: L.query,
    oninput: (e) => { L.query = e.target.value.trim(); changed(); } });
  const select = (key, name, items) => h('select', { 'aria-label': name, onchange: (e) => {
    L[key] = items[e.target.selectedIndex][0]; changed();
  } }, items.map(([v, t]) => h('option', { value: v, selected: L[key] === v }, t)));
  const grade = select('grade', '등급', [[-1, '모든 등급'], ...GRADES.map((g, i) => [i, g.name])]);
  const role = select('role', '역할', [[-1, '모든 역할'], ...ROLES.map((r, i) => [i, r])]);
  const skill = select('skill', '특수 능력', [['', '모든 능력'], ['leap', '도약'], ...Object.entries(SKILLS).map(([id, s]) => [id, s.name])]);
  const reset = h('button.pill', { type: 'button', onclick: () => {
    L.clearFilters(); input.value = ''; grade.selectedIndex = role.selectedIndex = skill.selectedIndex = 0;
    changed(); input.focus({ preventScroll: true });
  } }, '조건 해제');
  const count = h('small', { role: 'status' }), info = h('div.sec-head', count, reset);
  const el = h('div.bt-roster', h('label.search', icon('search'), input), role, grade, skill, select('sort', '정렬', SORTS), info);
  el.report = (n) => {
    info.hidden = !L.query && L.grade < 0 && L.role < 0 && !L.skill;
    count.textContent = n ? `검색 결과 ${ko(n)}개` : '조건에 맞는 소수가 없어요.';
  };
  return el;
}

const tabs = (L, paint) => h('div.chips.bt-tabs', Array.from({ length: DECKS }, (_, k) => h('button', { type: 'button', 'aria-pressed': String(k === L.no), onclick: () => { L.no = k; L.keep(); L.app.sound.tap(); paint(); } }, `덱 ${k + 1}`)));

/** 유닛 하나의 모든 것: 능력치, 도약, 능력, 잘 맞는 수, 키우기 */
export function unitView(L, i, { width = 300, onfuse } = {}) {
  const el = h('div.bt-unit');
  const { app, pool } = L;
  el.update = () => {
    const u = L.unit(i), g = pool.grade[i], G = L.growth;
    const [, lv, st] = L.row(i);
    const B = bond(pool, i);
    // 공명이 큰 수부터, 같은 관계만 늘어놓지 않도록 고릅니다.
    const best = [];
    const seen = new Set();
    for (const n of Array.from({ length: 9999 }, (_, k) => k + 1).sort((a, b) => B.bits[b] - B.bits[a] || a - b)) { const key = B.of(n).map((t) => t.id).join(); if (seen.has(key)) continue; seen.add(key); best.push([n, key.split(',').map((t) => RELATIONS[t])]); if (best.length === 4) break; }
    const inn = L.on && G.deck(L.no).includes(i);
    const pips = (n, k, cls = '') => h(`div.bt-pips${cls}`, Array.from({ length: n }, (_, x) => h(`i${x < k ? '.on' : ''}`)));
    const top = lv >= LEVEL_MAX, full = st >= STACK_MAX, spare = G.free(i) - 1;
    const grow = L.on && h('div.bt-grow',
      h('p.set-note', '강화와 겹침은 결정의 모습을 바꿔요. 능력치는 그대로예요.'),
      h('div.bt-g', h('div.bt-gt', h('strong', `강화 레벨 ${lv}`), pips(LEVEL_MAX - 1, lv - 1)),
        top ? h('p.lk-full', '모든 빛을 얻었어요.') : preview(g, [lv, st], [lv + 1, st], `${STEPS[lv - 1] || '더 화려해져요'}.`),
        !top && priced(app, h('button.btn.main', { type: 'button', onclick: (e) => run(e, () => G.enhance(i), '레벨이 올랐어요', '광자가 부족해서 강화할 수 없어요') }, '강화', photon(LEVEL_COST[lv - 1])), LEVEL_COST[lv - 1])),
      h('div.bt-g', h('div.bt-gt', h('strong', `겹침 ${st}단계`), pips(STACK_MAX, st, '.p5')),
        full ? h('p.lk-full', '최대 단계까지 겹쳤어요.') : preview(g, [lv, st], [lv, st + 1], `${LAYER}.`),
        !full && lack(h('button.btn', { type: 'button', onclick: (e) => run(e, () => G.pile(i), '겹침 단계가 올랐어요', '같은 소수를 하나 더 획득하면 겹칠 수 있어요') }, '겹치기', h('small', `중복 ${spare}개 보유`)), spare < 1 ? '같은 소수 1개 부족' : '')));
    el.replaceChildren(h(`div.dossier.g${g}`,
      h('header', gem(app, i, 'big'), h('div.dos-id', h('small', GRADES[g].en), h('span', GRADES[g].name)), h('div.dos-score', h('small', '역할'), h('b', ROLES[u.role]))),
      h('div.dos-num', number(pool.nums[i], width, () => (wide() ? 52 : 62))),
      statRow(F0, { ...u, full: u.hp, sum: 0 }),
      h('div.bt-acts', L.on && h(`button.btn.sm${inn ? '' : '.main'}`, { type: 'button', onclick: async (e) => { await L.toggle(i, e.currentTarget); el.update(); } }, inn ? `덱 ${L.no + 1}에서 빼기` : `덱 ${L.no + 1}에 넣기`),
        inn && h('button.btn.sm', { type: 'button', onclick: async () => { await L.move(i, -1); el.update(); } }, '순서 앞으로'), L.on && onfuse && h('button.btn.sm', { type: 'button', onclick: () => onfuse(i) }, '합성하기'), h('button.btn.sm', { type: 'button', onclick: () => L.practice(i) }, '이 소수로 연습')),
      grow,
      leaps(F0, u).length ? [h('h3', '특수 이동'), h('ul.bt-list', leaps(F0, u).map((t) => h('li', t)))] : null,
      u.skills.length ? [h('h3', '특수 능력'), u.skills.map((s) => h('div.feat', h('div.feat-top', h('strong', SKILLS[s].name), h('small', SKILLS[s].kind === 'active' ? `재사용 대기 ${SKILLS[s].wait}턴` : '상시 적용')), h('p', SKILLS[s].desc)))] : null,
      h('h3', '공명이 큰 수'), h('p.set-note', '이런 수가 적힌 칸을 획득하면 그 대전 동안 위력이 크게 올라요.'),
      h('div.bt-best', best.map(([n, why]) => h('div', h('b', ko(n)), h('small', why.join(', ')))))));
  };
  const run = async (e, job, said, no) => {
    const at = e.currentTarget;
    if (at.classList.contains('short')) { app.sound.deny(); app.toast(no); return; }
    const r = await L.ask(job, at);
    if (r === undefined) { el.update(); return; }
    app.sound.step(Math.min(5, r));
    app.toast(said);
    el.update();
    play(el.querySelector('.dos-num'), [{ transform: 'scale(1.06)', filter: 'brightness(1.5)' }, { transform: 'none', filter: 'none' }], 620);
  };
  el.update();
  return el;
}

/** 합성: 소수 셋을 더해 새 소수를 만듭니다. aim을 주면 그 소수를 만드는 재료부터 찾아 줍니다. */
export function fuseView(L, first = -1, done = () => {}, aim = -1) {
  const { app, pool } = L, G = L.growth;
  const el = h('div.bt-fuse');
  let at = first >= 0 && G.spare(first) > 0 ? [first] : [];
  const used = (i) => at.filter((x) => x === i).length;
  const add = (i) => { if (at.length < 3 && G.spare(i) > used(i)) { at.push(i); app.sound.sieve(at.length); el.update(); } else app.sound.deny(); };
  // 재료 찾기: 등급과 숫자로 거르고, 한 번에 PAGE개씩 보여 줍니다.
  const PAGE = 120;
  let q = aim >= 0 ? pool.nums[aim] : '', grade = -1, lim = PAGE, rows = [];
  const picks = h('div.bt-picks'), more = h('button.btn.sm', { type: 'button', onclick: () => { lim += PAGE; app.sound.tap(); draw(); } }), none = h('p.set-note'), goal = h('div.bt-goal');
  const find = h('div.bar-row.bt-tools.bt-find',
    h('select', { 'aria-label': '등급', onchange: (e) => { grade = +e.target.value; lim = PAGE; draw(); } }, h('option', { value: -1 }, '모든 등급'), GRADES.map((G, g) => h('option', { value: g }, G.name))),
    h('label.search', icon('search'), h('input', { type: 'text', inputmode: 'numeric', value: q, placeholder: '재료나 만들 소수', 'aria-label': '재료나 만들 소수를 숫자로 찾기', autocomplete: 'off', oninput: (e) => { q = e.target.value.replace(/\D/g, ''); lim = PAGE; draw(); } })));
  // 도감에 있는 소수를 그대로 적으면, 그 소수를 만드는 재료 셋을 아까운 것이 적은 순서로 보여 줍니다.
  let soon, turn = 0;
  const plan = async () => {
    const aim = pool.index.get(q), me = ++turn, title = h('h3', `${josa(short(pool.nums[aim], 13), '을')} 만드는 재료`);
    goal.replaceChildren(title, h('p.set-note', '재료를 찾고 있어요.'));
    const ways = await G.seek(aim, 5, () => me === turn && goal.isConnected);
    if (!ways || me !== turn) return;
    goal.replaceChildren(title, ways.length
      ? h('div.bt-picks', ways.map(({ list: w }) => h(`button.bt-pick.way.g${pool.grade[aim]}`, { type: 'button', onclick: () => { at = [...w]; app.sound.sieve(3); el.update(); } }, h('b', w.map((i) => short(pool.nums[i], 7)).join(' + ')), h('span', icon('right'), emblem(pool.grade[aim]), !app.store.has(aim) && h('em', '미보유')))))
      : h('p.set-note', '지금 가진 재료로는 만들 수 없어요.'));
  };
  const draw = () => {
    // 재료의 수나 완성되는 수에 그 숫자가 들어 있으면 나옵니다.
    const l = rows.filter((x) => (grade < 0 || pool.grade[x.c] === grade || (x.i !== undefined && pool.grade[x.i] === grade)) && (!q || pool.nums[x.c].includes(q) || (x.i !== undefined && pool.nums[x.i].includes(q))));
    clearTimeout(soon); turn++; goal.replaceChildren();
    if (!at.length && pool.index.has(q)) soon = setTimeout(plan, 260);
    picks.replaceChildren(...l.slice(0, lim).map((x) => x.el ??= x.make()));
    more.hidden = l.length <= lim; more.textContent = `${ko(Math.max(0, l.length - lim))}개 더 보기`;
    none.hidden = l.length > 0 || !rows.length || (!at.length && pool.index.has(q)); none.textContent = '조건에 맞는 재료가 없어요.';
  };
  el.update = () => {
    const r = fusion(pool, at);
    const slot = (k) => { const i = at[k]; return h(`button.bt-slot${i === undefined ? '.void' : `.g${pool.grade[i]}`}`, { type: 'button', 'aria-label': i === undefined ? '빈 재료 칸' : `${pool.nums[i]} 빼기`, onclick: () => { at.splice(k, 1); app.sound.tap(); el.update(); } }, i === undefined ? h('span', '재료') : [emblem(pool.grade[i]), h('b', short(pool.nums[i], 7))]); };
    const out = r.i !== undefined && at.length === 3;
    const text = at.length < 3 ? `합이 소수가 되는 재료 3개를 고르세요. ${3 - at.length}개 더 필요해요.` : !r.why ? `재료의 희소성 값이 충분해요 (${ko(r.worth)} / ${ko(pool.score[r.i])})` : r.why === 'worth' ? `재료의 희소성 값이 부족해요 (${ko(r.worth)} / ${ko(pool.score[r.i])})` : `합이 ${josa(short(r.sum, 13), '이라')} 합성할 수 없어요. 도감에 있는 소수여야 해요`;
    let head;
    rows = []; lim = PAGE;
    if (at.length === 2) { rows = G.thirds(at[0], at[1]).map((x) => ({ ...x, make: () => h(`button.bt-pick.g${pool.grade[x.c]}`, { type: 'button', onclick: () => add(x.c) }, emblem(pool.grade[x.c]), h('b', short(pool.nums[x.c], 8)), h(`span.g${pool.grade[x.i]}`, icon('right'), emblem(pool.grade[x.i]), h('b', short(pool.nums[x.i], 8)), !app.store.has(x.i) && h('em', '미보유'))) })); head = rows.length ? '합이 소수가 되는 재료' : '합이 소수가 되는 재료가 없어요'; }
    else if (at.length < 2) { rows = G.units.filter((i) => G.spare(i) > used(i)).sort((a, b) => pool.score[a] - pool.score[b]).map((i) => ({ c: i, make: () => h(`button.bt-pick.g${pool.grade[i]}`, { type: 'button', onclick: () => add(i) }, emblem(pool.grade[i]), h('b', short(pool.nums[i], 8)), h('small', `희소성 ${ko(pool.score[i])} · ${G.spare(i) - used(i)}개`)) })); head = rows.length ? '재료로 쓸 수 있는 소수' : '재료로 쓸 수 있는 소수가 없어요'; }
    draw();
    el.replaceChildren(
      h('div.bt-eq', slot(0), h('i', '+'), slot(1), h('i', '+'), slot(2), h('i', '='), h(`div.bt-slot.out${out ? `.g${pool.grade[r.i]}` : '.void'}`, out ? [emblem(pool.grade[r.i]), h('b', short(pool.nums[r.i], 7))] : h('span', '?'))),
      h('p.set-note', text),
      lack(h('button.btn.main', { type: 'button', onclick: (e) => { if (e.currentTarget.classList.contains('short')) { app.sound.deny(); app.toast(text.replace(/\.$/, '')); } else go(e.currentTarget); } }, '합성'),
        at.length < 3 ? `재료 ${3 - at.length}개 부족` : r.why === 'worth' ? `희소성 값 ${ko(pool.score[r.i] - r.worth)} 부족` : r.why ? '합성할 수 없는 합' : '', at.length < 3 ? at.length / 3 : r.why === 'worth' ? r.worth / pool.score[r.i] : 0),
      h('p.set-note', '재료로 쓴 소수는 사라져서 덱에 편성할 수 없지만, 도감에는 그대로 남아요.'),
      ...(head ? [h('div.sec-head', h('h3', head), rows.length ? h('small', `${ko(rows.length)}개`) : ''), rows.length > 8 || aim >= 0 ? find : '', goal, none, picks, more] : []));
  };
  const go = async (b) => {
    const r = await L.ask(() => G.fuse(at), b);
    if (!r) { el.update(); return; }
    app.sound.reveal(r.g);
    const g = pool.grade[r.i];
    at = [];
    el.replaceChildren(h(`div.bt-made.g${g}`, emblem(g, 'big'), h('small', r.isNew ? '새로 획득한 소수' : `${r.copies}번째 획득`), number(pool.nums[r.i], 300, () => (wide() ? 60 : 76)), h('p', GRADES[g].name), h('div.o-b', h('button.btn.main', { type: 'button', onclick: () => el.update() }, '계속 합성하기'), h('button.btn', { type: 'button', onclick: () => done(r.i) }, '소수 보기'))));
    play(el.firstElementChild, [{ opacity: 0, transform: 'scale(.7) rotate(-4deg)' }, { opacity: 1, transform: 'none' }], 720);
  };
  el.update();
  return el;
}

/** 모바일: 세우면 위에서부터 시작 판, 덱, 내 소수. 눕히면 시작 판이 왼쪽에 서 있고 오른쪽만 움직입니다. 소수를 누르면 시트가 나옵니다. */
export function mobileLobby(app, { sheet, close }) {
  const L = new Lobby(app);
  L.show = sheet; L.close = close; L.repaint = () => paint();
  const top = h('div.bt-top');
  const scroll = h('div.scroll', top);
  const bar = h('div.bt-bar'), go = h('div.bt-left');
  const el = h('section.screen.s-battle', bar, go, scroll);
  const open = (i) => { app.sound.tap(); sheet(null, unitView(L, i, { width: () => app.layout.width(), onfuse: (x) => fuse(x) })); };
  const fuse = (i) => sheet('합성', fuseView(L, i, (x) => { close(); open(x); }));
  let list, filters;
  const refresh = () => {
    list ??= new Grid({ scroller: scroll, rowH: 96, gap: 7, cols: (w) => Math.max(3, Math.floor((w - 28) / (wide() ? 80 : 88))), render: (i) => card(L, i, open) });
    const y = scroll.scrollTop, found = L.list();
    filters.report(found.length);
    list.set(found); scroll.scrollTop = y; list.paint();
  };
  const paint = () => {
    L.probe(paint);
    filters = tools(L, refresh);
    const flat = wide(), start = starter(L, paint, flat ? null : say(L));
    bar.replaceChildren(...(flat ? [h('h2', '대전'), say(L, true)] : []));
    go.replaceChildren(...(flat ? [start] : []));
    top.replaceChildren(...[notice(L), !flat && start,
      h('div.sec-head', L.on ? tabs(L, paint) : h('h3', '기본 덱'), L.on ? h('button.pill', { type: 'button', onclick: async (e) => { await L.auto(e.currentTarget); } }, '자동 편성') : null),
      slots(L, open), recent(L, open),
      h('div.sec-head', h('h3', L.on ? '내 소수' : '기본 소수'), L.on && h('button.pill', { type: 'button', onclick: () => fuse(-1) }, '합성')),
      filters].filter(Boolean));
    refresh();
  };
  // 도중에 돌리면 시작 판의 자리만 옮기고, 보던 소수는 그대로 보입니다.
  new MutationObserver(() => {
    if (!top.childElementCount) return;
    const past = scroll.scrollTop - top.offsetHeight, now = el.classList.contains('flat');
    if (now === wide()) return;
    el.classList.toggle('flat', wide());
    paint();
    if (past > 0) { scroll.scrollTop = top.offsetHeight + past; list.paint(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-turn'] });
  el.classList.toggle('flat', wide());
  return { el, update: (why) => { if (['enter', 'replace', 'grow', 'draw'].includes(why)) paint(); } };
}

/** PC: 왼쪽에 덱과 시작 판, 가운데에 내 소수, 오른쪽에 고른 소수를 펼쳐 둡니다. */
export function pcLobby(app, { modal, close }) {
  const L = new Lobby(app);
  L.show = modal; L.close = close; L.repaint = () => paint();
  const left = h('div.bt-left'), scroll = h('div.scroll'), head = h('div.bt-head'), side = h('aside.detail.panel');
  const el = h('section.screen.s-battle', left, h('div.bt-mid', head, scroll), side);
  const open = (i) => {
    const was = L.look;
    L.look = i; app.sound.tap();
    el.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    scroll.querySelector(`[data-i="${i}"]`)?.classList.add('sel');
    L.view = unitView(L, i, { width: 300, onfuse: fuse });
    side.replaceChildren(h('div.scroll', L.view));
    if (was !== i) play(side.firstElementChild, [{ opacity: 0, transform: 'translateX(22px)' }, { opacity: 1, transform: 'none' }], 420);
  };
  const fuse = (i) => modal('합성', fuseView(L, i, (x) => { close(); open(x); }));
  let list, filters;
  const refresh = (changed = false) => {
    list ??= new Grid({ scroller: scroll, rowH: 104, gap: 8, cols: (w) => Math.max(3, Math.floor(w / 108)), render: (i) => card(L, i, open) });
    const y = changed ? 0 : scroll.scrollTop, found = L.list();
    filters.report(found.length);
    list.set(found); scroll.scrollTop = y; list.paint();
  };
  const paint = () => {
    L.probe(paint);
    left.replaceChildren(...[h('div.sec-head', h('h2', '소수 대전')), notice(L), starter(L, paint), h('div.sec-head', L.on ? tabs(L, paint) : h('h3', '기본 덱'), L.on && h('button.pill', { type: 'button', onclick: (e) => L.auto(e.currentTarget) }, '자동 편성')), slots(L, open), recent(L, open)].filter(Boolean));
    filters = tools(L, refresh);
    head.replaceChildren(h('div.sec-head', h('h2', L.on ? '내 소수' : '기본 소수'), h('small', `${ko(L.units.length)}개`)), L.on ? h('button.pill', { type: 'button', onclick: () => fuse(-1) }, '합성') : '', filters);
    refresh();
    if (!L.units.includes(L.look)) { const first = L.deck[0] ?? L.list()[0]; if (first !== undefined) open(first); } else L.view?.update();
  };
  return { el, update: (why) => { if (['enter', 'replace', 'grow', 'draw'].includes(why)) paint(); } };
}
