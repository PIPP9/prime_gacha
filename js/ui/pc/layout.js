// PC 전용 레이아웃: 왼쪽 메뉴, 가운데 무대, 오른쪽 정보판. 마우스와 키보드로 다룹니다.
import { h, ko } from '../common/dom.js';
import { play, between } from '../common/anim.js';
import { Shutter, turnStage } from '../common/shutter.js';
import { emblem, icon, cell, Grid, featureRow, hiddenStories, dossier, short, goalPill } from '../common/parts.js';
import { GRADES } from '../../core/grades.js';
import { factor } from '../../core/pool.js';
import { drawButtons, pityView, photonView, revealView, summaryView, facesView, rewardView, logView, ratesView, howView, settingsView, trialTag } from '../common/views.js';
import { pcLobby } from '../../battle/lobby.js';
import { select, explain, SORTS } from '../common/filters.js';

const TABS = [['draw', '뽑기', '1'], ['battle', '대전', '2'], ['codex', '도감', '3'], ['traits', '특징', '4'], ['log', '기록', '5'], ['reward', '보상', '6']];

export class PcLayout {
  constructor(app) {
    this.app = app;
    const side = { yaw: 0.5, pitch: 0.95, dist: 11, height: 0, fx: 0, fy: 0.1, scale: 0, y: 0, ring: 0, floorA: 0.42 };
    this.poses = {
      draw: { yaw: 0, pitch: 0.33, dist: 7.1, height: 0, fx: -0.06, fy: 0.16, scale: 1, y: 0, ring: 1, floorA: 1 },
      battle: { ...side, yaw: 0.1 }, codex: side, traits: { ...side, yaw: 0.9 }, log: { ...side, yaw: 1.3 }, reward: { ...side, yaw: 1.7 },
      sieve: { pitch: 0.60, dist: 8.3, height: 0.1, fx: 0, fy: 0.04, y: 0.7, ring: 0.8, floorA: 1 },
      gather: { pitch: 0.36, dist: 7.2, fy: 0.06, y: 0.15 },
      reveal: { yaw: 0, pitch: 0.24, dist: 7.6, height: 0, fx: -0.36, fy: 0.42, scale: 0.66, y: 0, ring: 1, floorA: 0.36 },
      get summary() { return { yaw: 0, pitch: 0.42, dist: 9, height: 0, fx: 0, fy: between(innerHeight, [740, 0.86], [980, 0.77]), scale: between(innerHeight, [740, 0.17], [980, 0.32]), y: 0, ring: 0.6, floorA: 0.36 }; },
    };
  }

  mount() {
    const { app } = this;
    this.wallet = photonView(app);
    this.pity = pityView(app);
    this.badge = h('i.badge');
    const settings = () => this.modal('설정', settingsView(app));
    this.trial = trialTag(app, settings);
    this.rail = h('aside.rail', h('div.brand', h('b', 'PRIME'), h('span', 'GACHA')),
      h('nav', { 'aria-label': '메뉴' }, TABS.map(([id, t, k]) => h('button', { type: 'button', 'data-tab': id, onclick: () => { app.sound.move(); app.go(id); } }, icon(id), h('span', t), id === 'reward' && this.badge, h('kbd', k))), h('i.tab-mark')),
      h('div.rail-foot', this.trial, this.wallet, h('button.rail-set', { type: 'button', onclick: settings }, icon('set'), '설정')));
    this.main = h('main.desk');
    app.root.append(this.rail, this.main);
    this.screens = { draw: this.#draw(), battle: pcLobby(app, { modal: (t, x) => this.modal(t, x), close: () => this.closeModal(true) }), codex: this.#codex(), traits: this.#traits(), log: this.#log(), reward: this.#reward() };
    this.panes = Object.fromEntries(Object.entries(this.screens).map(([id, x]) => [id, h('div.pane', h('div.hold', x.el))]));
    this.shutter = new Shutter(this.main, 880);
    addEventListener('keydown', (e) => this.#key(e));
    addEventListener('pointermove', (e) => {
      app.stage.pointer = [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1];
      const p = e.target.closest?.('.panel');
      if (p) { const r = p.getBoundingClientRect(); p.style.setProperty('--mx', `${e.clientX - r.left}px`); p.style.setProperty('--my', `${e.clientY - r.top}px`); }
    }, { passive: true });
  }

  #key(e) {
    const { app } = this;
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (this.dialog) return;
    if (app.director.busy) return;
    const k = e.key.toLowerCase();
    const t = TABS.find(([, , n]) => n === k);
    if (t) app.go(t[0]);
    else if (app.tab === 'draw' && (k === 'q' || k === 'ㅂ')) app.director.run(1);
    else if (app.tab === 'draw' && (k === 'w' || k === 'ㅈ')) app.director.run(11);
    else if (app.tab === 'codex' && k === '/') { e.preventDefault(); document.getElementById('codex-q')?.focus(); }
  }

  #draw() {
    const { app } = this;
    const recent = h('div.recent');
    const have = h('div.have.panel');
    const el = h('section.screen.s-draw',
      h('div.hero-title', h('small', 'SIEVE OF PRIMES'), h('h1', '체로 걸러 낸', h('br'), '단 하나의 소수')),
      have,
      h('div.draw-dock', (this.face = facesView(app)), drawButtons(app, true)),
      h('aside.draw-side', h('div.panel.side-card', h('h3', '확정까지'), this.pity), h('div.panel.side-card.grow', h('h3', '최근 획득한 소수'), recent), h('button.pill', { type: 'button', onclick: () => this.modal('확률과 규칙', ratesView(app)) }, icon('info'), '확률과 규칙')));
    return {
      el, update: () => {
        this.pity.update();
        this.face.update();
        const s = app.store.summary;
        have.replaceChildren(h('div.have-t', h('small', '수집한 소수'), h('b', ko(s.own)), h('span', `/ ${ko(app.pool.size)}`)), h('div.have-g', GRADES.map((G, g) => h(`div.g${g}`, { title: G.name }, emblem(g), h('div.bar', h('i', { style: { transform: `scaleX(${s.grades[g] / app.pool.byGrade[g].length})` } })), h('small', ko(s.grades[g]))))));
        const list = [...app.store.s.log].reverse().filter(([n]) => app.pool.index.has(n)).slice(0, 30);
        recent.replaceChildren(...(list.length ? list.map(([n, , isNew]) => { const i = app.pool.index.get(n); return h(`button.g${app.pool.grade[i]}`, { type: 'button', onclick: () => this.openPrime(i) }, emblem(app.pool.grade[i]), h('b', short(n, 12)), isNew ? h('em', '첫 획득') : null, h('small', ko(app.pool.score[i]))); }) : [h('p.empty', '아직 뽑은 소수가 없어요.')]));
      },
    };
  }

  #codex() {
    const { app } = this;
    const f = (this.filter = { grades: new Set(), own: false, sort: 'num', feature: null, query: '' });
    const scroller = h('div.scroll.codex-grid');
    const count = h('small');
    const empty = h('p.empty');
    const detail = h('aside.detail.panel');
    const gbtn = GRADES.map((G, g) => h(`button.g${g}`, { type: 'button', 'aria-pressed': 'false', onclick: () => { f.grades.has(g) ? f.grades.delete(g) : f.grades.add(g); app.sound.tap(); refresh(); } }, emblem(g), h('span', G.name), h('small')));
    const own = h('input', { type: 'checkbox', role: 'switch', onchange: (e) => { f.own = e.target.checked; refresh(); } });
    const input = h('input', { id: 'codex-q', type: 'search', inputmode: 'numeric', placeholder: '소수 검색  /', autocomplete: 'off', oninput: (e) => { f.query = e.target.value; refresh(); } });
    const sort = h('select', { id: 'codex-sort', 'aria-label': '정렬', onchange: (e) => { f.sort = e.target.value; refresh(); } }, SORTS.map(([v, t]) => h('option', { value: v }, t)));
    const feat = h('select', { id: 'codex-f', 'aria-label': '특징', onchange: (e) => { f.feature = e.target.value || null; refresh(); } });
    const aim = h('div.aim-box');
    const wish = () => { const x = f.feature && app.pool.featureById.get(f.feature); const n = x && !x.story ? app.store.summary.feat.get(x.id) || 0 : 0; aim.replaceChildren(...(x && !x.story ? [h('p.set-note', n < x.n ? `${ko(n)} / ${ko(x.n)}개 획득. ${app.goalOdds({ f: x })}` : `${ko(x.n)}개를 모두 모았어요.`), n < x.n && goalPill(app, { f: x })].filter(Boolean) : [])); };
    const fill = () => {
      const seen = app.store.summary.feat;
      feat.replaceChildren(h('option', { value: '' }, '모든 특징'), ...Object.entries(app.pool.categories).map(([c, t]) => { const g = h('optgroup', { label: t }, app.pool.features.filter((x) => x.cat === c && (!x.story || seen.has(x.id))).map((x) => h('option', { value: x.id }, `${x.name} (${ko(x.n)})`))); return g.children.length ? g : null; }).filter(Boolean));
      feat.value = f.feature || '';
    };
    let grid;
    let sel = -1;
    const pick = (i) => {
      const old = scroller.querySelector('.cell.sel');
      old?.classList.remove('sel');
      scroller.querySelector(`[data-i="${i}"]`)?.classList.add('sel');
      sel = i;
      detail.replaceChildren(h('div.scroll', dossier(app, i, { width: 300, onfeature: (x) => { f.feature = x.id; fill(); refresh(); } })));
      play(detail.firstElementChild, [{ opacity: 0, transform: 'translateX(22px)' }, { opacity: 1, transform: 'none' }], 420);
    };
    this.pick = pick;
    const refresh = () => {
      const list = select(app, f);
      const g = app.store.summary.grades;
      gbtn.forEach((b, k) => { b.setAttribute('aria-pressed', String(f.grades.has(k))); b.lastChild.textContent = `${ko(g[k])} / ${ko(app.pool.byGrade[k].length)}`; });
      own.checked = f.own;
      count.textContent = `${ko(list.length)}개`;
      empty.textContent = list.length ? '' : explain(f.query, factor);
      feat.value = f.feature || '';
      wish();
      grid?.set(list);
      if (sel < 0 && list.length) pick(list.find((i) => app.store.has(i)) ?? list[0]);
    };
    const el = h('section.screen.s-codex',
      h('div.col-filter.panel', h('label.search', icon('search'), input), h('h3', '등급'), h('div.g-list', gbtn), h('h3', '특징'), feat, aim, h('h3', '정렬'), sort, h('label.set-row.tight', h('span', '획득한 소수만'), own)),
      h('div.col-grid', h('div.sec-head', h('h2', '소수 도감'), count), scroller, empty), detail);
    return {
      el, refresh, update: (why) => {
        if (!['enter', 'replace', 'grow'].includes(why)) return;
        const old = sel;
        grid ??= new Grid({ scroller, rowH: 92, gap: 8, cols: (w) => Math.max(4, Math.floor(w / 104)), render: (i) => cell(app, i, () => { app.sound.tap(); pick(i); }, i === sel) });
        fill();
        refresh();
        if (old >= 0) pick(old);
      },
    };
  }

  #traits() {
    const { app } = this;
    const wrap = h('div.scroll.trait-wrap');
    const paint = () => {
      const seen = app.store.summary.feat;
      const hidden = (fs, met) => { const n = fs.filter((x) => x.story && !met.has(x.id)).length; return n > 0 && hiddenStories(n); };
      wrap.replaceChildren(...Object.entries(app.pool.categories).map(([c, t]) => {
        const fs = app.pool.features.filter((x) => x.cat === c).sort((a, b) => a.w - b.w || a.k - b.k);
        return h('section', h('div.sec-head', h('h2', t), h('small', `${fs.filter((x) => seen.has(x.id)).length} / ${fs.length} 발견`)), h('div.trait-grid', fs.filter((x) => !x.story || seen.has(x.id)).map((x) => {
          const n = seen.get(x.id) || 0;
          return h(`button.trait.panel${n ? '.seen' : ''}`, { type: 'button', onclick: () => { app.sound.tap(); if (x.story) this.openPrime(x.members[0]); else this.openTrait(x); } },
            h('div.tr-t', h('strong', x.name), h('b', `+${x.w}`)), h('p', x.desc),
            h('div.tr-b', h('div.bar', h('i', { style: { transform: `scaleX(${n / x.n})` } })), h('small', `${ko(n)} / ${ko(x.n)}`)));
        }), hidden(fs, seen)));
      }));
    };
    return { el: h('section.screen.s-traits', wrap, h('aside.panel.how-side', h('div.scroll', h('h3', '희소성 값 계산 방법'), howView(app)))), update: (why) => { if (why === 'enter' || why === 'replace') paint(); } };
  }

  openTrait(f) { Object.assign(this.filter, { feature: f.id, query: '', own: false, grades: new Set() }); const q = this.screens.codex.el.querySelector('#codex-q'); q.value = ''; this.app.go('codex'); }

  #log() { const v = logView(this.app, { onopen: (i) => this.openPrime(i) }); return { el: h('section.screen.s-log', h('div.scroll', v)), update: (w) => { if (w === 'enter' || w === 'replace') v.update(); } }; }
  #reward() { const v = rewardView(this.app); return { el: h('section.screen.s-reward', h('div.scroll', v)), update: () => { if (this.app.tab === 'reward') v.update(); } }; }

  show(tab, first) {
    const { app } = this;
    this.rail.style.setProperty('--at', TABS.findIndex(([id]) => id === tab));
    for (const b of this.rail.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    if (this.shutter.go(this.panes[tab], () => this.screens[tab].update('enter'), first)) turnStage(app, this.poses[tab], 1000, first);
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
    for (const el of [this.rail, this.main]) { el.inert = on; el.classList.toggle('away', on); }
  }

  reveal(item, { single }) { return revealView(this.app, item, { single, width: Math.min(820, innerWidth * 0.5), max: 190 }); }
  summary(r, o) { return summaryView(this.app, r, { ...o, open: (i) => this.openPrime(i) }); }
  openPrime(i) { if (this.app.tab === 'codex' && !this.app.director.busy) { this.pick(i); return; } this.modal(null, dossier(this.app, i, { width: 460, onfeature: (f) => { if (this.app.director.busy) return; this.closeModal(); if (f.story) this.openPrime(f.members[0]); else this.openTrait(f); } })); }
  shortage(n) { const need = this.app.store.cost(n) - this.app.store.photons(); this.app.toast(`광자가 ${ko(need)}개 부족해요. 약 ${Math.ceil(need / 60)}분 후에 충전돼요.`); }

  /** done은 창이 어떻게 닫히든 한 번 불립니다. */
  pop(title, body, done) { this.modal(title, body); this.done = done; }

  modal(title, body) {
    this.closeModal(true);
    const card = h('div.modal-card.panel', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '소수 정보', tabindex: '-1' }, h('header', h('h2', title || ''), h('button.ic', { type: 'button', 'aria-label': '닫기', onclick: () => this.closeModal() }, icon('close'))), h('div.scroll', body));
    const el = (this.dialog = h('div.modal', { onclick: (e) => { if (e.target === el) this.closeModal(); } }, card));
    this.app.root.append(el);
    body.update?.();
    this.body = body;
    this.app.sound.move();
    play(el, [{ opacity: 0 }, { opacity: 1 }], 240);
    play(card, [{ opacity: 0, transform: 'perspective(1200px) rotateX(-9deg) translateY(34px)' }, { opacity: 1, transform: 'perspective(1200px)' }], 560);
    this.leave = this.app.layers.open(() => this.closeModal());
    card.focus({ preventScroll: true });
  }

  closeModal(quiet) {
    const el = this.dialog;
    if (!el) return false;
    this.dialog = null;
    this.leave();
    this.body = null;
    const { done } = this; this.done = null; done?.();
    if (!quiet) this.app.sound.tap();
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.then(() => el.remove());
    return true;
  }
}
