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
import { clock, tick, play, sweep } from './ui/common/anim.js';
import { Sound } from './ui/common/sound.js';
import { Layers } from './ui/common/layers.js';
import { Director } from './ui/common/director.js';

const PREFS = { sound: true, quality: 'auto', motion: 'auto', layout: 'auto' };
const TABS = ['draw', 'codex', 'traits', 'log', 'reward'];
const FONT = { font: '"PG Num", sans-serif' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 손가락으로 쓰는 좁은 기기면 모바일, 나머지는 PC */
export const pickLayout = (pref) => {
  const q = new URLSearchParams(location.search).get('view');
  if (q === 'mobile' || q === 'pc') return q;
  if (pref !== 'auto') return pref;
  const touch = matchMedia('(pointer: coarse)').matches;
  return innerWidth < 760 || (touch && Math.min(innerWidth, innerHeight) < 620) ? 'mobile' : 'pc';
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
    const css = h('link', { rel: 'stylesheet', href: file(`css/${kind}.css`) });
    const styled = new Promise((ok, no) => { css.onload = ok; css.onerror = no; });
    document.head.append(css);
    const [pool, mod] = await Promise.all([loadPool(file('data/primes.json')), kind === 'mobile' ? import('./ui/mobile/layout.js') : import('./ui/pc/layout.js'), styled, document.fonts?.load('600 20px "PG Num"').catch(() => {})]);
    this.pool = pool;
    this.cloud = new Cloud(CONFIG);
    const local = new LocalSave();
    this.store = new Store(pool, repair(local.load()) || fresh(), (d) => local.save(d));
    this.#stage();
    this.motion();
    this.layers = new Layers(() => `${location.search}#${this.tab}`);
    this.director = new Director(this);
    this.layout = new (kind === 'mobile' ? mod.MobileLayout : mod.PcLayout)(this);
    this.layout.mount();
    this.store.addEventListener('change', (e) => { if (this.director.busy) return; this.layout.update(e.detail); if (e.detail === 'face' || e.detail === 'replace') this.director.dress(); });
    this.cloud.addEventListener('change', () => { if (this.cloud.state !== 'in') this.store.unlink(); this.layout.body?.update?.(); });
    addEventListener('hashchange', () => this.go(location.hash.slice(1), false));
    addEventListener('resize', () => this.resize());
    addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.last = 0; this.#sync(); } });
    addEventListener('online', () => this.#sync());
    setInterval(() => { if (!document.hidden && !this.director.busy) this.layout.wallet.update(); }, 1000);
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
    const signed = await this.cloud.start();
    if (this.cloud.back) this.toast(signed ? `${this.cloud.user?.name}님, 로그인했어요` : this.cloud.error);
    if (signed) this.link();
  }

  /** 로그인한 계정의 기록으로 바꿉니다. 뽑는 도중이면 끝난 뒤에 바꿉니다. */
  async link() {
    if (this.linking || this.store.server) return;
    this.linking = true;
    try {
      while (this.director.busy) await new Promise((r) => setTimeout(r, 300));
      const had = this.store.s.pulls;
      await this.store.link((name, args) => this.cloud.call(name, args));
      if (had && !this.store.s.pulls) this.toast('계정은 새 기록으로 시작해요. 이 기기의 기록은 로그아웃하면 다시 나와요');
    } catch (e) { this.toast(e.status && e.status < 500 ? e.message : '계정 기록을 불러오지 못했어요. 연결되면 다시 해 볼게요'); } finally { this.linking = false; this.layout.body?.update?.(); }
  }
  async logout() { this.store.unlink(); await this.cloud.signOut(); }

  /** 돌아왔을 때 다른 기기에서 한 일을 받아 오거나, 못 한 연결을 다시 해 봅니다. */
  #sync() {
    if (this.cloud.state !== 'in' || this.director.busy) return;
    if (!this.store.server) this.link(); else if (Date.now() - this.store.synced > 60000) this.store.refresh().catch(() => {});
  }

  #stage() {
    const canvas = document.getElementById('stage');
    if (new URLSearchParams(location.search).get('stage') === 'flat') this.#flat('주소에서 고름');
    else {
      try { this.stage = new Stage(canvas, FONT); this.stage.check(); this.#guard(canvas); } catch (e) { this.#flat(e.message); }
    }
    this.quality();
    if (document.documentElement.dataset.layout === 'mobile') {
      // 기울이면 결정이 살짝 따라 돕니다. 따로 허락을 받아야 하는 기기에서는 쓰지 않습니다.
      addEventListener('deviceorientation', (e) => { if (e.gamma !== null) this.stage.pointer = [Math.max(-1, Math.min(1, e.gamma / 28)), Math.max(-1, Math.min(1, (e.beta - 45) / 40))]; }, { passive: true });
    }
  }

  /** 입체 무대를 쓸 수 없으면 2D 무대로 바꿉니다. 진행하던 연출의 값은 그대로 이어받습니다. */
  #flat(why) {
    console.warn('간단한 무대로 바꿉니다:', why);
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
    const later = () => { if (this.lost) setTimeout(giveUp, 4000, '그래픽 장치가 돌아오지 않아요'); };
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!mine()) return;
      this.lost = true;
      if (++count > 3) giveUp('그래픽 장치가 자꾸 끊겨요'); else later();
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
    // 뽑기 화면이 아닐 때는 무대를 절반만 그려 배터리를 아낍니다.
    const idle = this.tab !== 'draw' && !this.director.busy;
    this.odd = !this.odd;
    tick(ms);
    this.last = t;
    this.acc = (this.acc || 0) + ms;
    if (this.lost || (idle && this.odd)) return;
    try { this.stage.render((this.acc / 1000) * Math.min(3, clock.rate)); } catch (e) { if (this.stage instanceof FlatStage) throw e; this.#flat(e.message); this.quality(); }
    this.pace = lerp(this.pace || 16.7, this.acc, 0.05);
    this.acc = 0;
    // 기울기나 마우스를 따라 공개된 수의 표면에서 빛의 경계가 움직입니다.
    const view = this.director.front || this.director.view;
    if (view) { const k = Math.round(this.stage.look[0] * 40) / 40; if (view.tilt !== k) { view.tilt = k; view.style.setProperty('--tilt', k); } }
    if (this.prefs.quality === 'auto' && !document.hidden) this.stage.adapt(idle ? ms * 0.7 : ms);
  }

  go(tab, push = true) {
    if (!TABS.includes(tab) || this.director.busy) return;
    this.layout.closeSheet?.(true);
    this.tab = tab;
    if (push && location.hash.slice(1) !== tab) history.replaceState(history.state, '', `#${tab}`);
    this.layout.show(tab);
    this.layout.update('tab');
  }

  /** 화면이 바뀔 때 지나가는 비스듬한 유리 날 */
  wipe_() {
    if (clock.reduced) return;
    const now = this.sweeping;
    if (now) {
      // 잇달아 누르면 겹쳐 쌓지 않습니다. 막 시작한 것은 그대로 두고, 거의 지나간 것만 거두고 새로 보냅니다.
      if (performance.now() - now.at < 420) return;
      now.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' }).finished.then(() => now.el.remove());
    }
    const p = sweep(this.root.clientWidth, this.root.clientHeight);
    const el = h('div.wipe', { 'aria-hidden': 'true' }, p.widths.map((w) => h('i', { style: { width: `${w}px` } })));
    const me = this.sweeping = { el, at: performance.now() };
    this.root.append(el);
    const pose = (x) => ({ transform: `translate3d(${x}px,0,0) skewX(-${p.lean}deg)` });
    const all = [...el.children].map((c, i) => c.animate([pose(p.from), pose(p.to)], { duration: 720, delay: i * 46, easing: 'cubic-bezier(.5,.05,.42,.96)', fill: 'both' }).finished);
    Promise.all(all).then(() => { el.remove(); if (this.sweeping === me) this.sweeping = null; });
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

  exportCode() { return `PG1.${btoa(unescape(encodeURIComponent(JSON.stringify(this.store.s))))}`; }
  importCode(c) {
    try {
      const d = repair(JSON.parse(decodeURIComponent(escape(atob(c.replace(/^PG1\./, ''))))));
      if (!d) return false;
      this.store.replace(d);
      return true;
    } catch { return false; }
  }
  wipe() { this.store.replace(fresh()); }
}

const app = new App();
app.start().catch((e) => {
  console.error(e);
  const b = document.getElementById('boot');
  if (b) { b.classList.add('fail'); b.querySelector('p').textContent = '불러오지 못했어요. 새로 고침해 주세요.'; }
});
export { app };
