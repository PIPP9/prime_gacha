// 시작점: 데이터를 읽고, 기기에 맞는 레이아웃 하나를 골라 불러옵니다.
import { CONFIG } from './config.js';
import { loadPool } from './core/pool.js';
import { Store, repair, fresh } from './core/store.js';
import { Place } from './core/place.js';
import { LocalSave, json } from './storage/local.js';
import { Cloud } from './storage/cloud.js';
import { Stage } from './stage/stage.js';
import { FlatStage } from './stage/flat.js';
import { lerp } from './stage/math.js';
import { h, ko, date } from './ui/common/dom.js';
import { clock, tick, play } from './ui/common/anim.js';
import { Sound } from './ui/common/sound.js';
import { Layers } from './ui/common/layers.js';
import { reprice } from './ui/common/price.js';
import { Director } from './ui/common/director.js';
import { News } from './ui/common/news.js';
import { Lobby, fuseView } from './battle/lobby.js';
import { openShared } from './battle/puzzle/view.js';
import * as target from './core/goal.js';
import { MULTI } from './core/gacha.js';

const PREFS = { sound: true, quality: 'auto', motion: 'auto', layout: 'auto' };
const TABS = ['draw', 'battle', 'codex', 'traits', 'log', 'reward'];
const FONT = { font: '"PG Num", sans-serif' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 손가락으로 쓰는 좁은 기기면 모바일, 나머지는 PC */
export const pickLayout = (pref) => {
  const q = new URLSearchParams(location.search).get('view');
  if (q === 'mobile' || q === 'pc') return q;
  if (pref !== 'auto') return pref;
  // 눕혀 든 휴대폰은 너비가 900을 넘기도 하고, 펜이 든 휴대폰은 마우스가 있다고 알리기도 합니다. 그래서 화면 자체의 짧은 쪽도 함께 봅니다.
  const touch = matchMedia('(pointer: coarse)').matches, short = Math.min(screen.width, screen.height) || Infinity;
  return innerWidth < 760 || (touch && Math.min(innerWidth, innerHeight) < 620) || (navigator.maxTouchPoints > 0 && short < 620) ? 'mobile' : 'pc';
};

class App {
  constructor() {
    this.root = document.getElementById('app');
    this.prefs = { ...PREFS, ...json.get('pg.prefs', {}) };
    this.tab = 'draw';
    this.sound = new Sound(this.prefs.sound);
  }

  async start() {
    const kind = pickLayout(this.prefs.layout);
    document.documentElement.dataset.layout = kind;
    const file = (f) => JSON.parse(document.getElementById('files')?.textContent || '{}')[f] || f;
    const styled = Promise.all((kind === 'mobile' ? ['mobile', 'mobile-wide'] : ['pc']).map((name) => new Promise((ok, no) => { document.head.append(h('link', { rel: 'stylesheet', href: file(`css/${name}.css`), onload: ok, onerror: no })); })));
    const [pool, mod] = await Promise.all([loadPool(file('data/primes.json')), kind === 'mobile' ? import('./ui/mobile/layout.js') : import('./ui/pc/layout.js'), styled, document.fonts?.load('600 20px "PG Num"').catch(() => {})]);
    this.pool = pool;
    this.cloud = new Cloud(CONFIG);
    const local = new LocalSave();
    this.store = new Store(pool, repair(local.load()) || fresh(), (d) => local.save(d));
    this.place = this.#placing();
    this.#stage();
    this.motion();
    this.layers = new Layers(() => `${location.search}#${this.tab}`);
    this.director = new Director(this);
    this.news = new News(this);
    this.layout = new (kind === 'mobile' ? mod.MobileLayout : mod.PcLayout)(this);
    this.layout.mount();
    this.store.addEventListener('change', (e) => { if (this.director.busy) return; this.layout.update(e.detail); if (e.detail === 'face' || e.detail === 'replace') this.director.dress(); });
    this.cloud.addEventListener('change', () => { if (this.cloud.state === 'out') { this.store.unlink(); if (this.place.settled || this.place.entering) queueMicrotask(() => this.place.enter()); } this.layout.body?.update?.(); });
    addEventListener('hashchange', () => this.go(location.hash.slice(1), false));
    addEventListener('resize', () => this.resize());
    addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.last = 0; this.#sync(); } });
    addEventListener('online', () => this.#sync());
    setInterval(() => { if (document.hidden) return; if (this.director.busy) reprice(this, ':is(.reveal, .summary)'); else this.layout.wallet.update(); }, 1000);
    const at = location.hash.slice(1);
    this.tab = TABS.includes(at) ? at : 'draw';
    this.layout.show(this.tab, true);
    this.layout.update('enter');
    this.last = 0;
    requestAnimationFrame((t) => this.#frame(t));
    const boot = document.getElementById('boot');
    const lift = () => { boot?.classList.add('out'); setTimeout(() => boot?.remove(), 900); };
    if (json.get('pg.session', null)) setTimeout(lift, 1800); else lift();       // 계정이나 게스트라면 서버의 데이터가 오기 전에 이 기기의 체험 데이터가 비치지 않게 잠시 가려 둡니다.
    play(this.root, [{ opacity: 0 }, { opacity: 1 }], 700);
    if (new URLSearchParams(location.search).has('meter')) import('./ui/common/meter.js').then((m) => m.meter(this));
    // 다른 탭에서 게스트가 생기거나 로그인이 바뀌면 이 탭도 따라갑니다.
    addEventListener('storage', (e) => { if (e.key === 'pg.session' && this.place.settled && this.cloud.follow()) { this.store.unlink(); this.place.enter(); } });
    const { cloud, place } = this;
    await cloud.start();
    if (cloud.back && cloud.state === 'in' && !place.picked) place.stay(false);       // 방금 로그인했으면 계정의 데이터로 합니다.
    if (cloud.back && !cloud.taken) this.toast(cloud.error || (cloud.joined ? '게스트 데이터를 Discord 계정에 연동했어요' : `${cloud.user?.name}님, 환영해요`));
    await place.enter();
    lift();
    if (cloud.taken) this.#taken();
    else await openShared(this);
    this.news.check();
  }

  /** 지금 보이는 것이 체험 데이터인지. 기기에 적힌 데이터는 누구나 고칠 수 있으므로, 계정의 데이터와 늘 구별해 보여 줍니다. */
  get trial() { return this.place.settled && !this.store.server; }
  /** 서버에 데이터가 있지만 아직 Discord로 로그인하지 않은 사람인지 */
  get guest() { return this.place.settled && !!this.store.server && this.cloud.state !== 'in'; }

  /** 저장할 곳을 정하는 일(js/core/place.js)이 화면에 부탁하는 것들 */
  #placing() {
    return new Place({
      store: this.store, cloud: this.cloud, toast: (t) => this.toast(t), ask: (...a) => this.#ask(...a),
      idle: async () => { while (this.director.busy) await new Promise((r) => setTimeout(r, 300)); },
      paint: () => { if (!this.store.server || this.guest) this.layout.update('replace'); this.layout.body?.update?.(); },
      busy: (on) => document.documentElement.toggleAttribute('data-placing', on),
    });
  }

  /** Discord로 로그인합니다. 게스트로 모은 데이터가 있으면 그대로 이어 가져갑니다. */
  async login() { try { await this.cloud.signIn(this.cloud.state === 'guest'); } catch (e) { this.toast(e.message); } }

  /** 게스트에 붙이려던 Discord 계정에 이미 데이터가 있을 때. 고르기 전에는 아무것도 바뀌지 않습니다. */
  async #taken() {
    const n = this.store.summary.own, other = () => this.cloud.signIn().catch((e) => this.toast(e.message));
    if (!this.store.s.pulls && !this.store.s.daily.total) { other(); return; }
    if (await this.#ask('이 Discord 계정에는 이미 데이터가 있어요', `두 데이터를 합칠 수는 없어요. Discord 계정으로 바꾸면 지금 게스트 데이터(소수 ${ko(n)}개)는 이 기기에 보관되고, 로그아웃하면 다시 불러올 수 있어요.`, [['in', 'Discord 계정으로 바꾸기'], ['guest', '게스트로 계속하기']]) === 'in') other();
  }
  /** 묻고, 고른 것의 이름을 돌려줍니다. 고르지 않고 닫으면 빈 글자입니다. until이 참으로 끝나면 물을 까닭이 없어진 것이므로 스스로 닫힙니다. */
  #ask(title, text, buttons, until) {
    return new Promise((ok) => {
      let pick = '', over = false;
      const close = () => { if (over) return; this.layout.closeSheet?.(); this.layout.closeModal?.(); };
      this.layout.pop(title, h('div.asking', h('p', text), h('div.set-btns', buttons.map(([id, t], k) => h(`button.btn${k ? '.ghost' : '.main'}`, { type: 'button', onclick: () => { pick = id; close(); } }, t)))), () => { over = true; ok(pick); });
      until?.then((yes) => { if (yes) close(); });
    });
  }

  async logout() { await this.cloud.signOut(); this.store.unlink(); await this.place.enter(); }

  /** 돌아왔을 때 다른 기기에서 한 일을 받아 오거나, 못 한 연결을 다시 해 봅니다. */
  #sync() {
    this.news.check();
    if (this.director.busy || !this.place.settled || this.cloud.state === 'off') return;
    if (!this.store.server) { if (!this.place.local && Date.now() - (this.tried || 0) > 30000) { this.tried = Date.now(); this.place.enter(); } } else if (Date.now() - this.store.synced > 60000) this.store.refresh().catch(() => {});
  }

  #stage() {
    const canvas = document.getElementById('stage');
    if (new URLSearchParams(location.search).get('stage') === 'flat') this.#flat('주소로 선택함');
    else {
      try { this.stage = new Stage(canvas, FONT); this.stage.check(); this.#guard(canvas); } catch (e) { this.#flat(e.message); }
    }
    this.quality();
    if (document.documentElement.dataset.layout === 'mobile') {
      // 기울이면 결정이 살짝 따라 돕니다. 따로 허락을 받아야 하는 기기에서는 쓰지 않습니다.
      addEventListener('deviceorientation', ({ beta, gamma }) => {
        if (gamma === null) return;
        const a = screen.orientation?.angle || 0;
        const [x, y] = a === 90 ? [beta, -gamma] : a === 270 ? [-beta, gamma] : [gamma, beta];      // 눕히면 좌우와 앞뒤가 서로 바뀝니다.
        this.stage.pointer = [Math.max(-1, Math.min(1, x / 28)), Math.max(-1, Math.min(1, (y - 45) / 40))];
      }, { passive: true });
    }
  }

  /** 입체 무대를 쓸 수 없으면 2D 무대로 바꿉니다. 진행하던 연출의 값은 그대로 이어받습니다. */
  #flat(why) {
    console.warn('2D 화면으로 바꿉니다:', why);
    const old = this.stage;
    const was = document.getElementById('stage');
    const c = was.cloneNode();       // 한 번 WebGL로 쓴 캔버스에는 2D로 그릴 수 없습니다.
    was.replaceWith(c);
    this.stage = this.#carry(new FlatStage(c), old);
    this.stage.why = why;
    this.lost = false;
    document.documentElement.dataset.flat = '';
  }
  #carry(next, old) { if (old) for (const k of ['v', 'time', 'angle', 'pointer', 'look', 'focus']) next[k] = old[k]; return next; }

  /** 휴대폰은 다른 앱을 쓰는 사이 그래픽 장치를 거둬 가기도 합니다. 돌아오면 무대를 다시 짓습니다. */
  #guard(canvas) {
    let count = 0;
    const mine = () => this.stage.canvas === canvas;
    const giveUp = (why) => { if (this.lost && mine() && !document.hidden) { this.#flat(why); this.quality(); } };
    const later = () => { if (this.lost) setTimeout(giveUp, 4000, '그래픽 장치 응답 없음'); };
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!mine()) return;
      this.lost = true;
      if (++count > 3) giveUp('그래픽 장치가 반복해서 끊김'); else later();
    });
    document.addEventListener('visibilitychange', later);
    canvas.addEventListener('webglcontextrestored', () => {
      if (!this.lost || !mine()) return;
      try { this.stage = this.#carry(new Stage(canvas, FONT), this.stage); this.lost = false; } catch (e) { this.#flat(e.message); }
      this.quality();
    });
  }

  quality() {
    const q = this.prefs.quality;
    this.even = false;
    this.rough = 0;
    this.cap = q === 'high' ? 2.5 : q === 'low' ? 1 : 1.75;
    if (this.stage.samples !== undefined) { this.stage.samples = q === 'low' ? 0 : 4; this.stage.mirror = q !== 'low'; this.stage.scale = 1; this.stage.free(); }
    this.resize();
  }
  resize() { this.stage.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, this.cap)); }

  motion() {
    const m = this.prefs.motion;
    clock.reduced = m === 'less' || (m === 'auto' && calm.matches);
    document.documentElement.toggleAttribute('data-calm', clock.reduced);
  }

  #frame(t) {
    requestAnimationFrame((n) => this.#frame(n));
    const ms = this.last ? Math.min(100, t - this.last) : 16;
    this.mark = performance.now();
    tick(ms);
    this.last = t;
    if (this.field) { this.field.frame(ms); this.acc = 0; return; } // 대전 중에는 필드만 그립니다.
    this.acc = (this.acc || 0) + ms;
    // 무대를 그리는 간격: 뽑기 화면이 아니면 초당 30번으로 배터리를 아끼고, 화면이 바뀌는 동안은 막에 힘을 몰아줍니다.
    // 주사율이 높은 화면에서 제때 못 그리는 일이 잦으면, 들쭉날쭉하지 않게 초당 60번으로 고르게 그립니다.
    const sweep = this.layout.shutter.busy;
    const idle = this.tab !== 'draw' && !this.director.busy && !sweep;
    this.step = Math.min(this.step || 16.7, Math.max(4, ms * 0.1 + (this.step || 16.7) * 0.9));
    if (!idle && !sweep && this.step < 12) this.rough = lerp(this.rough || 0, ms > this.step * 1.6 ? 1 : 0, 0.02);
    if (this.rough > 0.12) this.even = true;
    const plain = this.stage instanceof FlatStage; // 간단한 무대는 그리는 데 손이 많이 가므로, 막이 지나갈 때도 드물게 그립니다.
    if (this.lost || this.acc < (idle || (sweep && plain) ? 29 : sweep || this.even ? 12 : 0)) return;
    try { this.stage.render((this.acc / 1000) * Math.min(3, clock.rate)); } catch (e) { if (this.stage instanceof FlatStage) throw e; this.#flat(e.message); this.quality(); }
    this.pace = lerp(this.pace || 16.7, this.acc, 0.05);
    this.acc = 0;
    // 기울기나 마우스를 따라 공개된 수의 표면에서 빛의 경계가 움직입니다.
    const view = this.director.front || this.director.view;
    if (view) { const k = Math.round(this.stage.look[0] * 40) / 40; if (view.tilt !== k) { view.tilt = k; for (const n of view.querySelectorAll('.sliced')) n.style.setProperty('--tilt', k); } }
    if (this.prefs.quality === 'auto' && !document.hidden && !sweep) this.stage.adapt(idle ? ms * 0.7 : ms);
  }

  go(tab, push = true) {
    if (!TABS.includes(tab) || this.director.busy) return;
    this.layout.closeSheet?.(true);
    this.tab = tab;
    if (push && location.hash.slice(1) !== tab) history.replaceState(history.state, '', `#${tab}`);
    this.layout.show(tab);
    this.layout.update('tab');
  }

  /** 소수 정보에서 바로 연습하는 버튼. 저장된 덱은 바꾸지 않습니다. 계정의 소수가 없으면 기본 덱으로 연습합니다. */
  drill(i) {
    const L = new Lobby(this);
    if (!L.on) return { label: '기본 덱으로 연습', go: () => L.practice() };
    return { label: '이 소수로 연습', no: L.units.includes(i) ? '' : '합성 재료로 모두 사용해서 지금은 대전에 나갈 수 없어요', go: () => L.practice(i) };
  }

  /** 도감에서 고른 수를 합성 창에 미리 넣습니다. 실제 합성은 재료를 확인하고 버튼을 눌러야 합니다. */
  materials(i) {
    if (this.director.busy || !this.growth?.on) return;
    const show = (x) => {
      this.layout.closeSheet?.(true);
      this.layout.closeModal?.(true);
      this.layout.openPrime(x);
    };
    this.layout.pop('합성', fuseView(new Lobby(this), -1, show, i));
  }

  /** 목표로 둔 소수나 특징. 이 기기에만 적어 둡니다. */
  get goal() { return target.read(this.pool, json.get('pg.goal', null)); }
  setGoal(goal) { json.set('pg.goal', target.write(this.pool, goal)); this.layout.update('goal'); }
  isGoal(x) { const g = this.goal; return !!g && (x.f ? g.f === x.f : g.i === x.i); }
  /** 11연 뽑기 한 번에 그 목표의 새 소수가 나올 확률을 한 문장으로 */
  goalOdds(goal) {
    if (this.store.dated) return '서버의 등급표가 바뀌면 목표 확률을 볼 수 있어요.';
    const p = target.chance(this.pool, this.store, goal);
    if (p >= 1 - 1e-12) return `다음 ${MULTI}연 뽑기에서 반드시 새로 나와요.`;
    return p > 0.985 ? `다음 ${MULTI}연 뽑기에서 거의 확실히 새로 나와요.` : `다음 ${MULTI}연 뽑기에서 ${goal.f ? '새로 ' : ''}나올 확률은 약 ${target.percent(p)}예요.`;
  }

  toast(text) {
    document.querySelector('.toast')?.remove();
    const el = h('div.toast', { role: 'status' }, text);
    this.root.append(el);
    play(el, [{ opacity: 0, transform: 'translate(-50%, 18px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], 320);
    setTimeout(() => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).finished.then(() => el.remove()), 2800);
  }

  setPref(k, v) {
    this.prefs[k] = v;
    json.set('pg.prefs', this.prefs);
    if (k === 'sound') { this.sound.set(v); if (v) this.sound.coin(); }
    if (k === 'quality') this.quality();
    if (k === 'motion') this.motion();
    if (k === 'layout' && pickLayout(v) !== document.documentElement.dataset.layout) location.reload();
  }

  /** 소수 카드를 그림으로 만들어 보여 줍니다. */
  async share(i) {
    const { cardView } = await import('./ui/common/card.js');
    this.layout.pop('소수 카드', cardView(this, i));
  }

  wipe() { this.store.replace(fresh()); }
}

const app = new App();
app.start().catch((e) => {
  console.error(e);
  const b = document.getElementById('boot');
  if (b) { b.classList.add('fail'); b.querySelector('p').textContent = '불러오지 못했어요. 새로고침해 주세요.'; }
});
export { app };
