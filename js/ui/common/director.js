// 뽑기 연출. 에라토스테네스의 체로 숫자판을 걸러, 남은 소수의 빛을 결정에 모으고 터뜨립니다.
import { h, svg, ko } from './dom.js';
import { clock, to, tween, wait, ease, play, fade, aside } from './anim.js';
import { icon } from './parts.js';
import { GRADES } from '../../core/grades.js';
import { CELLS, SIEVE_PRIMES, SIEVE_TIMES, SIEVE_END } from '../../stage/stage.js';

// 체의 단계마다 실제로 남는 수를 미리 세어 둡니다. 2부터 961까지 960개에서 시작합니다.
const REMAIN = (() => {
  let left = Array.from({ length: CELLS * CELLS - 1 }, (_, i) => i + 2);
  return SIEVE_PRIMES.map((p) => { left = left.filter((n) => n === p || n % p); return left.length; });
})();
const PALE = [0.36, 0.72, 1];

export class Director {
  constructor(app) { this.app = app; this.busy = false; }
  get v() { return this.app.stage.v; }
  /** 연출 도중에 휴대폰을 돌리면, 지금 장면의 구도만 새 방향에 맞춥니다. */
  repose() {
    const { scale, yaw, ...p } = this.app.layout.poses[this.scene] || {};
    to(this.v, { ...p, ...(this.scene === 'reveal' || this.scene === 'summary' ? { scale, ...(this.v.loop > 0.01 ? { loop: scale } : {}) } : {}) }, 420);
  }

  async run(n) {
    const { app } = this;
    if (this.busy || this.waiting) return;
    this.waiting = true;                   // 저장할 곳을 정하는 동안 거듭 눌러도 한 번만 뽑습니다.
    try { if (!await app.place.take()) return; } finally { this.waiting = false; }
    if (this.busy) return;
    if (!app.store.can(n)) { app.sound.deny(); app.layout.shortage(n); return; }
    this.busy = true;
    let again = 0;
    try {
      app.sound.start();
      app.layout.cinema(true);
      const late = setTimeout(() => app.toast('소수를 뽑고 있어요'), 1500);
      const result = await Promise.resolve(app.store.draw(n)).finally(() => clearTimeout(late));
      if (result) {
        let told = false;
        this.tell = () => { if (!told) app.news?.drawn(result.best); told = true; };      // 소식은 결과가 화면에 공개된 뒤에 한 번만 알립니다.
        app.news?.ready(result.best);
        await this.#sieve(result.best);
        again = n === 1 ? await this.#single(result.items[0]) : await this.#multi(result);
        this.tell();
        await this.#clear();
      }
    } catch (e) {
      if (!app.store.server && !e.status) throw e;
      app.sound.deny();
      app.toast(e.message);
      if (e.status) app.store.refresh().catch(() => {});
    } finally {
      clock.rate = 1;
      this.busy = false;
    }
    if (again && app.store.can(again)) { this.run(again); return; }
    await this.#home();
    if (again) app.layout.shortage(again);
  }

  /** 기록에 남기지 않고 연출만 보여 줍니다. i를 주면 이미 획득한 소수를 다시 공개합니다. */
  async demo(g, i) {
    const { app } = this;
    if (this.busy) return;
    const list = app.pool.byGrade[g];
    const item = { g, i: i ?? list[Math.floor(Math.random() * list.length)], demo: i === undefined ? '미리 보기' : '다시 보기' };
    app.layout.closeSheet?.(true);
    app.layout.closeModal?.(true);
    this.busy = true;
    try {
      app.sound.start();
      app.layout.cinema(true);
      await this.#sieve(g);
      await this.#single(item);
      await this.#clear();
    } finally {
      clock.rate = 1;
      this.busy = false;
    }
    await this.#home();
  }

  /** 쉬고 있는 결정의 모습: 대표 소수를 정했으면 그 등급의 모양과 빛깔을 띱니다. */
  get #rest() {
    const i = this.app.tab === 'draw' ? this.app.store.face : -1;
    if (i < 0) return { sides: 7, tint: PALE, tintAmt: 0, iri: 0, loop: 0 };
    const G = GRADES[this.app.pool.grade[i]];
    return { sides: G.sides, tint: [...G.tint], tintAmt: 0.42, iri: G.iri > 1 ? G.iri : G.iri * 0.7, loop: G.iri > 1 ? 0.72 : 0 };
  }
  async dress(ms = 800) {
    const { v } = this;
    const { sides, ...tone } = this.#rest;
    to(v, tone, ms);
    if (v.sides === sides || this.app.tab !== 'draw') return;
    if (v.scale < 0.05 || !ms) { v.sides = sides; return; }
    await to(v, { scale: 0.02 }, 260, ease.in);
    v.sides = sides;
    to(v, { scale: this.app.layout.poses.draw.scale }, 620, ease.back);
  }

  /** 결과 화면을 먼저 다 거둔 뒤에 다음 화면으로 넘어갑니다. */
  async #clear() {
    const el = this.view;
    this.view = this.over = null;
    if (!el) return;
    await fade(el, 200);
    el.remove();
  }

  /** 체 거르기 → 빛 모으기 → 등급만큼 결정이 깎여 나가기 */
  async #sieve(best) {
    const { app, v } = this;
    const { stage, sound } = app;
    const pose = app.layout.poses;
    const count = h('b', ko(CELLS * CELLS - 1));
    const label = h('span', '숫자를 펼치고 있어요');
    const ticks = SIEVE_PRIMES.map((p) => h('i', String(p)));
    const hurry = () => { clock.rate = 40; sound.tap(); };
    const leave = app.layers.open(hurry, hurry);
    const skip = h('button.skip', { type: 'button', onclick: (e) => { e.stopPropagation(); hurry(); } }, '건너뛰기', icon('right'));
    const hud = h('div.cine', { onclick: () => { if (clock.rate < 3) clock.rate = 3; } },
      h('div.cine-hud', h('small', '남은 수'), count, label, h('div.ticks', ticks)), skip);
    app.root.append(hud);
    play(hud, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 380 });

    Object.assign(v, { burst: 0, sieve: 0, lift: 0, conv: 0, charge: 0, iri: 0, loop: 0 });
    if (clock.reduced) {
      count.textContent = ko(REMAIN[REMAIN.length - 1]);
      label.textContent = '소수만 남았어요';
      await to(v, { ...pose.sieve, dim: 0.5, tintAmt: 0.6, tint: GRADES[best].tint }, 500);
      v.sides = GRADES[best].sides;
      await wait(300);
      leave();
      hud.remove();
      return;
    }

    this.scene = 'sieve';
    v.sides = 2;
    to(v, { scale: 0.72 }, 420, ease.back);
    to(v, { tint: PALE, tintAmt: 0 }, 300);
    await to(v, { ...pose.sieve, dim: 0.42, ringSpin: 2.4, spin: 0.5, hot: 0.15 }, 760);

    let from = CELLS * CELLS - 1;
    SIEVE_PRIMES.forEach((p, k) => wait((SIEVE_TIMES[k] + 0.06) * 1000).then(() => {
      if (!hud.isConnected) return;
      const a = from, b = (from = REMAIN[k]);
      ticks[k].className = 'on';
      if (clock.rate < 10) sound.sieve(k);
      label.textContent = k < 4 ? `${p}의 배수를 걸러 냈어요` : '남은 배수를 걸러 내고 있어요';
      tween(260, (t) => { count.textContent = ko(Math.round(a + (b - a) * t)); });
    }));
    to(v, { yaw: v.yaw + 0.5 }, SIEVE_END * 1000 + 1700, ease.inOut);
    await tween(SIEVE_END * 1000, (_, t) => { v.sieve = t * SIEVE_END; }, ease.linear);
    label.textContent = '소수만 남았어요';
    hud.classList.add('done');

    // 모으기: 등급이 높을수록 결정이 여러 번 깎이므로 그만큼 길어집니다.
    const steps = best + 1;
    const ms = 900 + steps * 330;
    if (clock.rate < 10) sound.rise(ms / clock.rate);
    this.scene = 'gather';
    to(v, { lift: 1 }, 420, ease.out);
    to(v, { dim: 0.9, gather: 0.85, hot: 0.9, ringSpin: 7, spin: 2.6, ...pose.gather }, ms, ease.in);
    to(v, { conv: 1 }, Math.min(1500, ms), ease.inOut);
    to(v, { rays: 0.55 }, ms, ease.in);
    await wait(520);
    for (let g = 0; g <= best; g++) {
      const G = GRADES[g];
      if (g) v.sides = G.sides;
      if (clock.rate < 10) sound.step(g);
      to(v, { tint: G.tint, tintAmt: 0.55 + g * 0.08, iri: G.iri }, 200, ease.out);
      v.scale = 0.66;
      to(v, { scale: 0.8 + g * 0.035 }, 300, ease.back);
      v.charge = 0.95;
      to(v, { charge: 0.28 + g * 0.05 }, 320, ease.out);
      await wait(330);
    }
    if (best >= 4) { play(hud.firstElementChild, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }); await this.#seal(best); }
    // 터지기 직전의 짧은 정적
    play(hud, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    to(v, { scale: 0.42, charge: 1, rays: 1, star: best >= 3 ? 1 : 0.4, ca: 0.8 }, 300, ease.in);
    await wait(310);
    clock.rate = Math.min(clock.rate, 1);
    leave();
    hud.remove();
  }

  /** 성좌 이상: 등급의 변 수만큼 선이 하나씩 이어져 결정을 에워싼 뒤, 한꺼번에 조여듭니다. */
  async #seal(g) {
    const { app, v } = this;
    const n = GRADES[g].sides;
    const [fx, fy] = app.stage.focus || [0, 0];
    const R = Math.min(innerWidth * 0.455, innerHeight * 0.36);
    const at = (r, k) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const path = (r, hop, t) => {
      const p = Math.min(n, t * n), m = Math.floor(p), out = [];
      for (let k = 0; k <= m; k++) out.push(at(r, (k * hop) % n));
      if (m < n) { const a = at(r, (m * hop) % n), b = at(r, ((m + 1) * hop) % n), f = p - m; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
      return out.map((q) => q.map((x) => x.toFixed(1)).join()).join(' ');
    };
    const max = g === GRADES.length - 1;       // 무한: 별이 하나 더 겹치고, 마지막에 ∞가 이어집니다.
    const line = (w, o, c = '#fff') => svg('polyline', { fill: 'none', stroke: c, 'stroke-width': w, 'stroke-opacity': o, 'stroke-linejoin': 'miter' });
    const sets = [[R, 1, line(7, 0.14), line(1.6, 0.95)], [R * 0.93, g >= 5 ? 5 : 3, line(1, 0.5)], ...(max ? [[R * 0.97, 7, line(1, 0.4, 'url(#seal-p)')]] : [])];
    const dots = Array.from({ length: n }, (_, k) => { const [x, y] = at(R, k); return svg('path', { d: `M${x} ${y - 6}l4.5 6-4.5 6-4.5-6z`, fill: '#fff', opacity: 0 }); });
    const spin = svg('g', {}, ...sets.flatMap((s) => s.slice(2)), ...dots);
    const knot = max ? [line(9, 0.22, 'url(#seal-p)'), line(2, 1)] : [];
    const defs = max && svg('defs', {}, svg('linearGradient', { id: 'seal-p', gradientUnits: 'userSpaceOnUse', x1: -R, y1: 0, x2: R, y2: 0 }, ...[['0', '#4df0ff'], ['.45', '#8f8bff'], ['1', '#ff9df0']].map(([offset, c]) => svg('stop', { offset, 'stop-color': c }))));
    const el = svg('svg', { class: 'seal', 'aria-hidden': 'true', style: `left:${((fx + 1) / 2) * 100}%;top:${((1 - fy) / 2) * 100}%` }, ...(max ? [defs] : []), spin, ...knot);
    app.root.append(el);
    to(v, { dim: 1, charge: 0.75, ringSpin: 1.2, spin: 0.7, rays: 0.3, scale: v.scale * 0.86 }, 500, ease.out);
    let lit = -1;
    await tween(n * (max ? 78 : 92), (_, t) => {
      for (const [r, hop, ...ls] of sets) for (const l of ls) l.setAttribute('points', path(r, hop, t));
      const k = Math.min(n - 1, Math.floor(t * n));
      while (lit < k) { dots[++lit].setAttribute('opacity', 1); if (clock.rate < 10) app.sound.sieve(lit); }
      spin.setAttribute('transform', `rotate(${(t * 24).toFixed(2)})`);
    }, ease.linear);
    if (max) {
      // 잇던 선이 멈춘 뒤, 끝없이 이어지는 선 하나가 별을 가로지릅니다.
      const turn = (k) => { const a = k * Math.PI * 2 + Math.PI / 2, d = 1 + Math.sin(a) ** 2; return [(Math.cos(a) * R * 1.06) / d, (Math.sin(a) * Math.cos(a) * R * 1.18) / d].map((x) => x.toFixed(1)).join(); };
      to(v, { charge: 1, rays: 0.7, ca: 0.5 }, 720, ease.in);
      if (clock.rate < 10) app.sound.endless();
      await tween(760, (t) => { const pts = Array.from({ length: 69 }, (_, i) => turn((i / 68) * t)).join(' '); for (const l of knot) l.setAttribute('points', pts); });
      tween(330, (t) => { for (const l of knot) l.setAttribute('transform', `scale(${(1 + t * 1.5).toFixed(3)})`); }, ease.in);
    }
    await wait(g >= 5 ? 420 : 220);
    tween(330, (t) => { spin.setAttribute('transform', `rotate(${24 + t * 130}) scale(${(1 - t * 0.9).toFixed(3)})`); el.style.opacity = 1 - t ** 4; }, ease.in).then(() => el.remove());
    await wait(60);
  }

  /** 결정이 부서지며 흩어집니다. */
  #burst(g, pose) {
    const { app, v } = this;
    const G = GRADES[g];
    const turn = (this.turn = {});
    const max = g === GRADES.length - 1;
    Object.assign(v, { sides: G.sides, tint: [...G.tint], iri: G.iri, loop: 0 });
    if (clock.reduced) { to(v, { ...pose, dim: 0, flash: 0, rays: 0.08, conv: 0, sieve: 0, lift: 0, gather: 0, hot: 0, charge: 0, tintAmt: 0.6, scale: pose.scale, loop: max ? pose.scale : 0 }, 300); return; }
    app.sound.burst(g);
    const p = 0.45 + g * 0.11;
    Object.assign(v, { scale: 0, flash: Math.min(0.92, 0.55 + g * 0.08), shock: 0.001, conv: 0, sieve: 0, lift: 0 });
    tween(2900, (_, t) => { v.burst = t >= 1 ? 0 : 0.0001 + t * 2.9; }, ease.linear);
    tween(1100, (t) => { v.shock = t >= 1 ? 0 : 0.001 + t * 0.998; }, ease.out);
    to(v, { flash: 0 }, 620 + g * 60, ease.out);
    to(v, { dim: 0, ca: 0.1, hot: 0.2, gather: 0, ringSpin: 1, spin: 0.3 }, 900, ease.out);
    to(v, { rays: 0.10 + p * 0.2, star: max ? 0.35 : 0 }, 1300, ease.out);
    if (max) wait(620).then(() => {             // 첫 물결이 지난 자리에서 ∞가 펼쳐지며 한 번 더 퍼집니다.
      if (this.turn !== turn) return;
      to(v, { loop: pose.scale }, 1100, ease.back);
      wait(520).then(() => this.turn === turn && tween(1300, (t) => { v.shock = t >= 1 ? 0 : 0.001 + t * 0.998; }, ease.out));
      if (clock.rate < 10) app.sound.endless();
    });
    const { scale, ...rest } = pose;
    to(v, { ...rest, tintAmt: 0.55 + g * 0.06 }, 1000, ease.out);
    wait(480).then(() => this.turn === turn && to(v, { scale, charge: g >= 4 ? 0.16 : 0 }, 900, ease.back));
  }

  async #single(item) {
    const { app } = this;
    this.scene = 'reveal';
    this.#burst(item.g, app.layout.poses.reveal);
    await wait(clock.reduced ? 80 : 230);
    app.sound.reveal(item.g);
    if (!item.demo) this.tell?.();
    return this.#show(app.layout.reveal(item, { single: true }));
  }

  /** 결과를 보던 중이면 더 뽑지 않고 거둔 뒤, 첫 화면으로 돌아올 때까지 기다립니다. */
  async idle() {
    this.over?.();
    while (this.busy) await new Promise((r) => setTimeout(r, 30));
  }

  /** 결과 화면을 띄우고 사람이 고를 때까지 기다립니다. 다시 뽑을 횟수(없으면 0)를 돌려줍니다. */
  #show(view) {
    const old = this.view;
    this.view = view.el;
    this.over = view.over;
    this.app.root.append(view.el);
    old?.remove();
    view.enter?.();
    return view.result;
  }

  async #multi(r) {
    const { app } = this;
    this.scene = 'summary';
    this.#burst(r.best, app.layout.poses.summary);
    await wait(clock.reduced ? 80 : 260);
    let big = r.items.filter((x) => x.g === r.best).length;
    const view = app.layout.summary(r, {
      // 성좌 이상은 결과판에서 잠시 벗어나 따로 크게 보여 줍니다.
      spotlight: async (item) => {
        if (clock.reduced) return;
        this.turn = null;
        to(this.v, { scale: 0.24, charge: 0.9, rays: 0.5 }, 240, ease.in);
        await aside(view.el, async () => {
          this.scene = 'reveal';
          this.#burst(item.g, app.layout.poses.reveal);
          await wait(160);
          app.sound.reveal(item.g);
          if (item.g === r.best && !--big) this.tell?.();
          const s = app.layout.reveal(item, { single: false });
          this.front = s.el;
          app.root.append(s.el);
          s.enter?.();
          await s.result;
          await fade(s.el);
          s.el.remove();
          this.front = null;
          this.turn = null;
          this.scene = 'summary';
          const pose = app.layout.poses.summary;
          to(this.v, { ...pose, charge: 0, star: 0, loop: this.v.loop > 0.01 ? pose.scale : 0 }, 620);
        });
        await wait(190);
      },
    });
    return this.#show(view);
  }

  async #home() {
    const { app, v } = this;
    this.view?.remove();
    this.view = this.front = null;
    app.layout.cinema(false);
    app.layout.update('enter');
    const { sides, ...tone } = this.#rest;
    to(v, tone, 900);
    if (v.sides !== sides) { await to(v, { scale: 0.02 }, 240, ease.in); v.sides = sides; }
    await to(v, { ...app.layout.poses[app.tab], rays: 0, star: 0, dim: 0, charge: 0, hot: 0, ca: 0, gather: 0, ringSpin: 1, spin: 0.22 }, 800);
  }
}
