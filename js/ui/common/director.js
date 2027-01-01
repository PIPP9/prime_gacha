// 뽑기 연출. 에라토스테네스의 체로 숫자판을 걸러, 남은 소수의 빛을 결정에 모으고 터뜨립니다.
import { h, ko } from './dom.js';
import { clock, to, tween, wait, ease, play } from './anim.js';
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

  async run(n) {
    const { app } = this;
    if (this.busy) return;
    if (!app.store.can(n)) { app.sound.deny(); app.layout.shortage(n); return; }
    this.busy = true;
    let again = 0;
    try {
      const result = app.store.draw(n);
      app.sound.start();
      app.layout.cinema(true);
      await this.#sieve(result.best);
      again = n === 1 ? await this.#single(result.items[0]) : await this.#multi(result);
    } finally {
      clock.rate = 1;
      this.busy = false;
    }
    if (again && app.store.can(again)) { this.#clear(); this.run(again); return; }
    await this.#home();
    if (again) app.layout.shortage(again);
  }

  #clear() { this.view?.remove(); this.view = null; }

  /** 체 거르기 → 빛 모으기 → 등급만큼 결정이 깎여 나가기 */
  async #sieve(best) {
    const { app, v } = this;
    const { stage, sound } = app;
    const pose = app.layout.poses;
    const count = h('b', ko(CELLS * CELLS - 1));
    const label = h('span', '체를 준비하고 있어요');
    const ticks = SIEVE_PRIMES.map((p) => h('i', String(p)));
    const skip = h('button.skip', { type: 'button', onclick: (e) => { e.stopPropagation(); clock.rate = 40; sound.tap(); } }, '건너뛰기', icon('right'));
    const hud = h('div.cine', { onclick: () => { if (clock.rate < 3) clock.rate = 3; } },
      h('div.cine-hud', h('small', '남은 수'), count, label, h('div.ticks', ticks)), skip);
    app.root.append(hud);
    play(hud, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 380 });

    Object.assign(v, { burst: 0, sieve: 0, lift: 0, conv: 0, charge: 0, iri: 0 });
    if (clock.reduced) {
      count.textContent = ko(REMAIN[REMAIN.length - 1]);
      label.textContent = '소수만 남았어요';
      await to(v, { ...pose.sieve, dim: 0.5, tintAmt: 0.6, tint: GRADES[best].tint }, 500);
      v.sides = GRADES[best].sides;
      await wait(300);
      hud.remove();
      return;
    }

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
    // 터지기 직전의 짧은 정적
    play(hud, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    to(v, { scale: 0.42, charge: 1, rays: 1, star: best >= 3 ? 1 : 0.4, ca: 0.8 }, 300, ease.in);
    await wait(310);
    clock.rate = Math.min(clock.rate, 1);
    hud.remove();
  }

  /** 결정이 부서지며 흩어집니다. */
  #burst(g, pose) {
    const { app, v } = this;
    const G = GRADES[g];
    Object.assign(v, { sides: G.sides, tint: [...G.tint], iri: G.iri });
    if (clock.reduced) { to(v, { ...pose, dim: 0, flash: 0, rays: 0.08, conv: 0, sieve: 0, lift: 0, gather: 0, hot: 0, charge: 0, tintAmt: 0.6, scale: pose.scale }, 300); return; }
    app.sound.burst(g);
    const p = 0.45 + g * 0.11;
    Object.assign(v, { scale: 0, flash: Math.min(0.92, 0.55 + g * 0.08), shock: 0.001, conv: 0, sieve: 0, lift: 0 });
    tween(2900, (_, t) => { v.burst = t >= 1 ? 0 : 0.0001 + t * 2.9; }, ease.linear);
    tween(1100, (t) => { v.shock = t >= 1 ? 0 : 0.001 + t * 0.998; }, ease.out);
    to(v, { flash: 0 }, 620 + g * 60, ease.out);
    to(v, { dim: 0, ca: 0.1, hot: 0.2, gather: 0, ringSpin: 1, spin: 0.3 }, 900, ease.out);
    to(v, { rays: 0.10 + p * 0.2, star: 0 }, 1300, ease.out);
    const { scale, ...rest } = pose;
    to(v, { ...rest, tintAmt: 0.55 + g * 0.06 }, 1000, ease.out);
    wait(480).then(() => to(v, { scale, charge: g >= 4 ? 0.16 : 0 }, 900, ease.back));
  }

  async #single(item) {
    const { app } = this;
    this.#burst(item.g, app.layout.poses.reveal);
    await wait(clock.reduced ? 80 : 230);
    app.sound.reveal(item.g);
    return this.#show(app.layout.reveal(item, { single: true }));
  }

  /** 결과 화면을 띄우고 사람이 고를 때까지 기다립니다. 다시 뽑을 횟수(없으면 0)를 돌려줍니다. */
  #show(view) {
    const old = this.view;
    this.view = view.el;
    this.app.root.append(view.el);
    old?.remove();
    view.enter?.();
    return view.result;
  }

  async #multi(r) {
    const { app } = this;
    this.#burst(r.best, app.layout.poses.summary);
    await wait(clock.reduced ? 80 : 260);
    const view = app.layout.summary(r, {
      // 성좌 이상은 결과판에서 잠시 벗어나 따로 크게 보여 줍니다.
      spotlight: async (item) => {
        if (clock.reduced) return;
        const s = app.layout.reveal(item, { single: false });
        this.#burst(item.g, app.layout.poses.reveal);
        await wait(160);
        app.sound.reveal(item.g);
        app.root.append(s.el);
        s.enter?.();
        await s.result;
        await play(s.el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 220, fill: 'forwards' }).finished;
        s.el.remove();
        to(this.v, { ...app.layout.poses.summary }, 500);
      },
    });
    return this.#show(view);
  }

  async #home() {
    const { app, v } = this;
    const el = this.view;
    this.view = null;
    app.layout.cinema(false);
    app.layout.update('enter');
    if (el) play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).finished.then(() => el.remove());
    to(v, { tint: PALE, tintAmt: 0, iri: 0 }, 900);
    await to(v, { ...app.layout.poses[app.tab], rays: 0, star: 0, dim: 0, charge: 0, hot: 0, ca: 0, gather: 0, ringSpin: 1, spin: 0.22 }, 800);
  }
}
