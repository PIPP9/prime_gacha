// 시작점: 데이터를 읽고, 기기에 맞는 레이아웃 하나를 골라 불러옵니다.
import { CONFIG } from './config.js';
import { loadPool } from './core/pool.js';
import { Store, repair, fresh } from './core/store.js';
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
    this.ready = new Promise((ok) => { this.open = ok; });      // 누구의 기록인지 정해지면 풀립니다.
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
    this.#stage();
    this.motion();
    this.layers = new Layers(() => `${location.search}#${this.tab}`);
    this.director = new Director(this);
    this.news = new News(this);
    this.layout = new (kind === 'mobile' ? mod.MobileLayout : mod.PcLayout)(this);
    this.layout.mount();
    this.store.addEventListener('change', (e) => { if (this.director.busy) return; this.layout.update(e.detail); if (e.detail === 'face' || e.detail === 'replace') this.director.dress(); });
    this.cloud.addEventListener('change', () => { if (this.cloud.state === 'out') { this.store.unlink(); if (this.settled) queueMicrotask(() => this.#enter()); } this.layout.body?.update?.(); });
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
    boot?.classList.add('out');
    setTimeout(() => boot?.remove(), 900);
    play(this.root, [{ opacity: 0 }, { opacity: 1 }], 700);
    if (new URLSearchParams(location.search).has('meter')) import('./ui/common/meter.js').then((m) => m.meter(this));
    // 다른 탭에서 게스트가 생기거나 로그인이 바뀌면 이 탭도 따라갑니다.
    addEventListener('storage', (e) => { if (e.key === 'pg.session' && this.settled && this.cloud.follow()) { this.store.unlink(); this.#enter(); } });
    const { cloud } = this;
    await cloud.start();
    if (cloud.back && !cloud.taken) this.toast(cloud.error || (cloud.joined ? '게스트 데이터를 Discord 계정에 연동했어요' : `${cloud.user?.name}님, 환영해요`));
    await this.#enter();
    if (cloud.taken) this.#taken();
    this.news.check();
  }

  /** 지금 보이는 것이 체험 기록인지. 기기에 적힌 기록은 누구나 고칠 수 있으므로, 계정의 기록과 늘 구별해 보여 줍니다. */
  get trial() { return !!this.settled && !this.store.server; }
  /** 서버에 기록이 있지만 아직 Discord로 로그인하지 않은 사람인지 */
  get guest() { return !!this.settled && !!this.store.server && this.cloud.state !== 'in'; }

  /** 누구의 기록으로 할지 정합니다: 로그인했거나 게스트이면 서버의 기록, 처음이면 새 게스트, 서버를 쓸 수 없으면 체험. */
  async #enter() {
    const { cloud, store } = this;
    if (cloud.session) await this.link();
    else if (!store.server && await cloud.open()) {
      while (this.director.busy) await new Promise((r) => setTimeout(r, 300));
      const old = store.s.pulls > 0 && !json.get('pg.told');
      this.born = null;
      store.begin((name, args) => this.#guest(name, args));
      if (cloud.lost) this.toast(cloud.lost === 'guest' ? '이전 게스트 데이터를 불러올 수 없어 새로 시작해요' : '로그인이 만료됐어요. 다시 로그인하면 데이터를 불러와요');
      else if (old) { json.set('pg.told', 1); this.#ask('이제 데이터가 서버에 저장돼요', '로그인하지 않아도 게스트 데이터가 서버에 안전하게 저장되고, 나중에 Discord로 로그인하면 그대로 이어서 할 수 있어요. 이전 체험 데이터는 이 기기에만 있던 것이라 옮길 수 없어서, 새로 시작해요.', [['시작하기']]); }
      cloud.lost = '';
    }
    this.settled = true;
    this.open();
    if (!store.server || this.guest) this.layout.update('replace');
    this.layout.body?.update?.();
  }

  /** 게스트의 서버 함수 부르기. 처음 부를 때 게스트를 만듭니다. 구경만 하고 간 사람은 서버에 남지 않습니다. */
  async #guest(name, args) {
    const { cloud, store } = this;
    this.born ??= (async () => { await cloud.hatch(); await cloud.call('game_state'); })();
    try { await this.born; } catch (e) {
      this.born = null;
      if (e.status === 429) throw e;
      // 서버에 닿지 않거나 게스트를 받지 않으면, 멈춰 있지 않고 체험으로라도 할 수 있게 합니다.
      if (!e.status || e.status >= 500 || !cloud.session) { store.unlink(); this.layout.body?.update?.(); throw Object.assign(new Error('서버에 연결하지 못했어요. 지금은 체험으로 플레이할 수 있고, 체험 데이터는 서버로 옮겨지지 않아요'), { soft: true }); }
      throw e;
    }
    return cloud.call(name, args);
  }

  /** Discord로 로그인합니다. 게스트로 모은 기록이 있으면 그대로 이어 가져갑니다. */
  async login() { try { await this.cloud.signIn(this.cloud.state === 'guest'); } catch (e) { this.toast(e.message); } }

  /** 게스트에 붙이려던 Discord 계정에 이미 기록이 있을 때. 고르기 전에는 아무것도 바뀌지 않습니다. */
  #taken() {
    const n = this.store.summary.own, other = () => this.cloud.signIn().catch((e) => this.toast(e.message));
    if (!this.store.s.pulls && !this.store.s.daily.total) { other(); return; }
    this.#ask('이 Discord 계정에는 이미 데이터가 있어요', `두 데이터를 합칠 수는 없어요. Discord 계정으로 바꾸면 지금 게스트 데이터(소수 ${ko(n)}개)는 이 기기에 보관되고, 로그아웃하면 다시 불러올 수 있어요.`, [['Discord 계정으로 바꾸기', other], ['게스트로 계속하기']]);
  }
  #ask(title, text, buttons) {
    const close = () => { this.layout.closeSheet?.(); this.layout.closeModal?.(); };
    this.layout.pop(title, h('div.asking', h('p', text), h('div.set-btns', buttons.map(([t, go], k) => h(`button.btn${k ? '.ghost' : '.main'}`, { type: 'button', onclick: () => { close(); go?.(); } }, t)))));
  }

  /** 로그인한 계정의 기록으로 바꿉니다. 뽑는 도중이면 끝난 뒤에 바꿉니다. */
  async link() {
    if (this.linking || this.store.server) return;
    this.linking = true;
    try {
      while (this.director.busy) await new Promise((r) => setTimeout(r, 300));
      const had = this.store.s.pulls;
      await this.store.link((name, args) => this.cloud.call(name, args));
      if (had && !this.store.s.pulls && this.cloud.state === 'in') this.toast('계정에서는 새로 시작해요. 체험 데이터는 옮겨지지 않아요');
    } catch (e) { this.toast(e.status && e.status < 500 ? e.message : '계정 데이터를 불러오지 못했어요. 연결되면 다시 시도할게요'); } finally { this.linking = false; this.layout.body?.update?.(); }
  }
  async logout() { await this.cloud.signOut(); this.store.unlink(); await this.#enter(); }

  /** 돌아왔을 때 다른 기기에서 한 일을 받아 오거나, 못 한 연결을 다시 해 봅니다. */
  #sync() {
    this.news.check();
    if (this.director.busy || !this.settled || this.cloud.state === 'off') return;
    if (!this.store.server) { if (Date.now() - (this.tried || 0) > 30000) { this.tried = Date.now(); this.#enter(); } } else if (Date.now() - this.store.synced > 60000) this.store.refresh().catch(() => {});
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
