// 모바일 전용 레이아웃. 세워 들면 아래쪽 메뉴와 시트, 눕혀 들면 왼쪽 메뉴와 오른쪽 판(css/mobile-wide.css)입니다. 돌려도 화면과 기록은 그대로입니다.
import { h, ko } from '../common/dom.js';
import { play, stagger, clock, between } from '../common/anim.js';
import { Shutter, turnStage } from '../common/shutter.js';
import { watchTurn, wide, safe } from './turn.js';
import { emblem, icon, cell, Grid, featureRow, hiddenStories, dossier, gradeChip, goalPill } from '../common/parts.js';
import { GRADES } from '../../core/grades.js';
import { factor } from '../../core/pool.js';
import { drawButtons, pityView, photonView, revealView, summaryView, facesView, rewardView, logView, ratesView, howView, settingsView, trialTag } from '../common/views.js';
import { mobileLobby } from '../../battle/lobby.js';
import { select, explain, SORTS } from '../common/filters.js';

const TABS = [['draw', '뽑기'], ['battle', '대전'], ['codex', '도감'], ['traits', '특징'], ['log', '기록'], ['reward', '보상']];

export class MobileLayout {
  constructor(app) {
    this.app = app;
    const flat = { yaw: 0, pitch: 1.02, dist: 10.5, height: 0, fx: 0, fy: 0.2, scale: 0, y: 0, ring: 0, floorA: 0.42 };
    const tall = {
      draw: { yaw: 0, pitch: 0.36, dist: 7.9, height: 0, fx: 0, fy: 0.13, scale: 1, y: 0, ring: 1, floorA: 1 },
      battle: { ...flat, yaw: 0.2 }, codex: flat, traits: { ...flat, yaw: 0.4 }, log: { ...flat, yaw: 0.8 }, reward: { ...flat, yaw: 1.2 },
      sieve: { pitch: 0.70, dist: 9.6, height: 0.1, fx: 0, fy: 0.02, y: 0.75, ring: 0.8, floorA: 1 },
      gather: { pitch: 0.42, dist: 8.2, fy: 0.08, y: 0.2 },
      reveal: { yaw: 0, pitch: 0.22, dist: 8.8, height: 0, fx: 0, fy: 0.46, scale: 0.62, y: 0, ring: 0.9, floorA: 0.3 },
      get summary() { return { yaw: 0, pitch: 0.5, dist: 10, height: 0, fx: 0, fy: between(innerHeight, [700, 0.82], [980, 0.7]), scale: between(innerHeight, [700, 0.27], [980, 0.4]), y: 0, ring: 0.5, floorA: 0.3 }; },
    };
    // 눕혀 들었을 때의 구도. 결정은 메뉴와 조작 사이, 남는 자리의 가운데에 섭니다.
    const info = () => Math.min(400, Math.max(264, innerWidth * 0.43));
    const middle = (left, right) => (left + innerWidth - right) / innerWidth - 1;
    const laid = {
      ...tall,
      get draw() { return { yaw: 0, pitch: 0.32, dist: 6.7, height: 0, fx: middle(60 + safe('l'), Math.min(350, Math.max(280, innerWidth * 0.38)) + 14 + safe('r')), fy: 0.02, scale: 1, y: 0, ring: 1, floorA: 1 }; },
      sieve: { pitch: 0.62, dist: 8.2, height: 0.1, fx: 0.1, fy: 0.02, y: 0.7, ring: 0.8, floorA: 1 },
      gather: { pitch: 0.36, dist: 7.0, fx: 0.1, fy: 0.02, y: 0.15 },
      get reveal() { return { yaw: 0, pitch: 0.24, dist: 7.6, height: 0, fx: middle(22 + safe('l'), info() + 34 + safe('r')), fy: 0.5, scale: 0.56, y: 0, ring: 0.9, floorA: 0.3 }; },
      summary: { yaw: 0, pitch: 0.6, dist: 9, height: 0, fx: 0, fy: 0.3, scale: 0, y: 0, ring: 0, floorA: 0.34 },
    };
    Object.defineProperty(this, 'poses', { get: () => (wide() ? laid : tall) });
    /** 시트 안에서 내용이 쓸 수 있는 너비 */
    this.width = () => (wide() ? Math.min(480, innerWidth * 0.66) : innerWidth) - 44;
    /** 결과 공개에서 수가 쓸 수 있는 너비와 가장 큰 글자 */
    this.big = { width: () => (wide() ? innerWidth - info() - 56 - safe('l') - safe('r') : innerWidth - 44), max: () => (wide() ? Math.min(92, innerHeight * 0.24) : 128) };
  }

  mount() {
    const { app } = this;
    this.wallet = photonView(app);
    this.pity = pityView(app);
    this.badge = h('i.badge');
    const settings = () => this.sheet('설정', settingsView(app));
    this.trial = trialTag(app, settings);
    this.top = h('header.top', h('div.brand', h('b', 'PRIME'), h('span', 'GACHA')), this.trial, this.wallet, h('button.ic', { type: 'button', 'aria-label': '설정', onclick: settings }, icon('set')));
    this.main = h('main.stage-ui');
    this.nav = h('nav.tabs', { 'aria-label': '메뉴' }, TABS.map(([id, t]) => h('button', { type: 'button', 'data-tab': id, onclick: () => { app.sound.move(); app.go(id); } }, icon(id), h('span', t), id === 'reward' && this.badge)), h('i.tab-mark'));
    app.root.append(this.top, this.main, this.nav);
    this.screens = { draw: this.#draw(), battle: mobileLobby(app, { sheet: (t, x) => this.sheet(t, x), close: () => this.closeSheet(true) }), codex: this.#codex(), traits: this.#traits(), log: this.#log(), reward: this.#reward() };
    this.panes = Object.fromEntries(Object.entries(this.screens).map(([id, x]) => [id, h('div.pane', h('div.hold', x.el))]));
    this.shutter = new Shutter(this.main, 820);
    // 눕혔을 때 각 화면의 첫 줄이 광자 표시를 피해 서도록, 그 너비를 알려 줍니다.
    new ResizeObserver(() => document.documentElement.style.setProperty('--hud', `${this.top.offsetWidth}px`)).observe(this.top);
    watchTurn(() => this.#turned());
  }

  /** 방향이나 너비가 바뀌었을 때. 열린 시트, 뽑던 결과, 보던 자리는 그대로 두고 구도와 글자 크기만 맞춥니다. */
  #turned() {
    const { app } = this;
    this.shutter.finish();
    for (const el of document.querySelectorAll('.num')) el.refit?.();
    if (app.field) return;
    if (app.director.busy) app.director.repose(); else turnStage(app, this.poses[app.tab], 420);
  }

  #draw() {
    const { app } = this;
    this.hint = h('p.stage-hint');
    const el = h('section.screen.s-draw', h('div.draw-top', this.hint, h('button.pill', { type: 'button', onclick: () => this.sheet('확률과 규칙', ratesView(app)) }, icon('info'), '확률과 규칙')), h('div.draw-bottom', (this.face = facesView(app)), this.pity, drawButtons(app)));
    return { el, update: () => { this.pity.update(); this.face.update(); const s = app.store.summary; this.hint.replaceChildren(h('b', ko(s.own)), ` / ${ko(app.pool.size)}개 수집`); } };
  }

  #codex() {
    const { app } = this;
    const f = (this.filter = { grades: new Set(), own: false, sort: 'num', feature: null, query: '' });
    const scroller = h('div.scroll.codex-grid');
    const count = h('small');
    const empty = h('p.empty');
    const input = h('input', { id: 'codex-q', type: 'search', inputmode: 'numeric', placeholder: '소수 검색', autocomplete: 'off', oninput: (e) => { f.query = e.target.value; refresh(); } });
    const grades = h('div.chips', GRADES.map((G, g) => h(`button.g${g}`, { type: 'button', 'aria-pressed': 'false', 'aria-label': G.name, onclick: (e) => { f.grades.has(g) ? f.grades.delete(g) : f.grades.add(g); e.currentTarget.setAttribute('aria-pressed', String(f.grades.has(g))); app.sound.tap(); refresh(); } }, emblem(g), h('span', G.name))));
    const own = h('button.pill', { type: 'button', 'aria-pressed': 'false', onclick: () => { f.own = !f.own; own.setAttribute('aria-pressed', String(f.own)); app.sound.tap(); refresh(); } }, '획득한 소수만');
    const sort = h('select', { id: 'codex-sort', 'aria-label': '정렬', onchange: (e) => { f.sort = e.target.value; refresh(); } }, SORTS.map(([v, t]) => h('option', { value: v }, t)));
    const tag = h('button.pill.tag', { type: 'button', hidden: true, onclick: () => { f.feature = null; refresh(); } });
    let grid;
    const refresh = () => {
      const list = select(app, f);
      count.textContent = `${ko(list.length)}개`;
      tag.hidden = !f.feature;
      if (f.feature) tag.replaceChildren(app.pool.featureById.get(f.feature).name, icon('close'));
      empty.textContent = list.length ? '' : explain(f.query, factor);
      grid?.set(list);
    };
    const el = h('section.screen.s-codex', h('div.bar-row', h('label.search', icon('search'), input), sort), grades, h('div.bar-row.thin', own, tag, count), scroller, empty);
    return {
      el, update: (why) => { if (!['enter', 'replace', 'grow'].includes(why)) return; grid ??= new Grid({ scroller, rowH: 84, gap: 7, cols: (w) => Math.max(3, Math.floor(w / 88)), render: (i) => cell(app, i, () => { app.sound.tap(); this.openPrime(i); }) }); refresh(); },
      refresh,
    };
  }

  #traits() {
    const { app } = this;
    const cats = Object.entries(app.pool.categories);
    let cat = cats[0][0];
    const list = h('div.scroll.trait-list');
    const seg = h('div.chips.cats', cats.map(([id, t]) => h('button', { type: 'button', 'data-c': id, onclick: () => { cat = id; app.sound.tap(); paint(true); } }, t)));
    const paint = (anim) => {
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.c === cat));
      const seen = app.store.summary.feat;
      const fs = app.pool.features.filter((x) => x.cat === cat).sort((a, b) => a.w - b.w || a.k - b.k);
      const open = fs.filter((x) => !x.story || seen.has(x.id));
      list.replaceChildren(...[h('button.how-open', { type: 'button', onclick: () => this.sheet('희소성 값 계산 방법', howView(app)) }, icon('info'), '희소성 값은 어떻게 계산하나요?'), ...open.map((x) => this.#trait(x, seen.get(x.id) || 0)), fs.length > open.length && hiddenStories(fs.length - open.length)].filter(Boolean));
      list.scrollTop = 0;
      if (anim) stagger([...list.children].slice(0, 12), { step: 26, y: 12, ms: 380 });
    };
    return { el: h('section.screen.s-traits', seg, list), update: (why) => { if (why === 'enter' || why === 'replace') paint(); } };
  }

  #trait(f, seen) {
    return h(`button.trait${seen ? '.seen' : ''}`, { type: 'button', onclick: () => { this.app.sound.tap(); this.openTrait(f, seen); } },
      h('div.tr-t', h('strong', f.name), h('b', `+${f.w}`)),
      h('p', f.desc),
      h('div.tr-b', h('div.bar', h('i', { style: { transform: `scaleX(${seen / f.n})` } })), h('small', `${ko(seen)} / ${ko(f.n)}`)));
  }

  openTrait(f, seen = this.app.store.summary.feat.get(f.id) || 0) {
    if (f.story) { if (seen) this.openPrime(f.members[0]); else this.app.sound.deny(); return; }
    const go = () => { this.closeSheet(); Object.assign(this.filter, { feature: f.id, query: '', own: false, grades: new Set() }); this.app.go('codex'); };
    this.sheet(f.name, h('div', featureRow(this.app.pool, f), h('p.set-note', `전체 소수 ${ko(this.app.pool.size)}개 중 ${ko(f.n)}개가 가진 특징이에요. 지금까지 ${ko(seen)}개를 획득했어요.${seen < f.n ? ` ${this.app.goalOdds({ f })}` : ''}`), h('div.two-b', seen < f.n && goalPill(this.app, { f }), h('button.btn.main', { type: 'button', onclick: go }, '도감에서 보기'))));
  }

  #log() { const v = logView(this.app, { onopen: (i) => this.openPrime(i) }); return { el: h('section.screen.s-log', h('div.scroll', v)), update: (w) => { if (w === 'enter' || w === 'replace') v.update(); } }; }
  #reward() { const v = rewardView(this.app); return { el: h('section.screen.s-reward', h('div.scroll', v)), update: () => { if (this.app.tab === 'reward') v.update(); } }; }

  show(tab, first) {
    const { app } = this;
    this.nav.style.setProperty('--at', TABS.findIndex(([id]) => id === tab));
    for (const b of this.nav.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    if (this.shutter.go(this.panes[tab], () => this.screens[tab].update('enter'), first)) turnStage(app, this.poses[tab], 900, first);
  }

  update(why) {
    this.wallet.update();
    this.trial.update();
    const n = this.app.store.pending;
    this.badge.textContent = n || '';
    this.badge.hidden = !n;
    this.screens[this.app.tab]?.update(why);
  }

  cinema(on) {
    if (on) this.shutter.finish();
    for (const el of [this.top, this.main, this.nav]) { el.inert = on; el.classList.toggle('away', on); }
  }

  reveal(item, { single }) { return revealView(this.app, item, { single, ...this.big }); }
  summary(r, o) { return summaryView(this.app, r, { ...o, open: (i) => this.openPrime(i) }); }
  openPrime(i) { this.sheet(null, dossier(this.app, i, { width: this.width, max: () => (wide() ? 56 : 84), onfeature: (f) => this.openTrait(f, this.app.store.summary.feat.get(f.id) || 0) })); }
  shortage(n) {
    const need = this.app.store.cost(n) - this.app.store.photons();
    this.app.toast(`광자가 ${ko(need)}개 부족해요. 약 ${Math.ceil(need / 60)}분 후에 충전돼요.`);
  }

  /** done은 창이 어떻게 닫히든 한 번 불립니다. */
  pop(title, body, done) { this.sheet(title, body); this.done = done; }

  /** 세웠을 때는 아래에서, 눕혔을 때는 오른쪽에서 나오는 시트. 바깥을 누르거나, 세웠을 때는 손잡이를 끌어내려 닫습니다. */
  sheet(title, body) {
    this.closeSheet(true);
    const close = () => this.closeSheet();
    const grip = h('div.grip', h('i'));
    const card = h('div.sheet-card', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '소수 정보' }, grip, title && h('h2', title), h('button.ic.x', { type: 'button', 'aria-label': '닫기', onclick: close }, icon('close')), h('div.scroll', body));
    const el = (this.open = h('div.sheet', { onclick: (e) => { if (e.target === el) close(); } }, card));
    this.app.root.append(el);
    body.update?.();
    this.body = body;
    this.app.sound.move();
    play(el, [{ opacity: 0 }, { opacity: 1 }], 240);
    play(card, [{ transform: wide() ? 'translateX(100%)' : 'translateY(100%)' }, { transform: 'none' }], 520);
    let y0 = null;
    grip.addEventListener('pointerdown', (e) => { y0 = e.clientY; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener('pointermove', (e) => { if (y0 !== null) card.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
    const up = (e) => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; if (d > 90) close(); else { card.style.transition = 'transform .25s'; card.style.transform = ''; setTimeout(() => { card.style.transition = ''; }, 260); } };
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    this.leave = this.app.layers.open(close);
  }

  closeSheet(quiet) {
    const el = this.open;
    if (!el) return false;
    this.open = null;
    this.leave();
    this.body = null;
    const { done } = this; this.done = null; done?.();
    if (!quiet) this.app.sound.tap();
    const card = el.firstElementChild;
    card.animate([{ transform: getComputedStyle(card).transform }, { transform: wide() ? 'translateX(100%)' : 'translateY(100%)' }], { duration: clock.reduced ? 1 : 260, easing: 'ease-in', fill: 'forwards' });
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: clock.reduced ? 1 : 260, fill: 'forwards' }).finished.then(() => el.remove());
    return true;
  }
}
