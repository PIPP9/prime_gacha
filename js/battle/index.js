// 대전 한 판을 엽니다. 대전 화면은 사이트 위에 한 겹으로 올라오고, 그동안 사이트의 무대는 쉽니다.
//   상대 찾기 → 유리막 → 시작 연출 → VS → 배치 → 턴마다 행동을 정하고 풀기 → 결과
import { h } from '../ui/common/dom.js';
import { clock, wait, play, tween, to, ease } from '../ui/common/anim.js';
import { Shutter } from '../ui/common/shutter.js';
import { View } from './rules/view.js';
import { SIZES } from './rules/field.js';
import { deploy, planAsync } from './rules/ai.js';
import { SKILLS } from './words.js';
import { Arena } from './arena.js';
import { Orders } from './orders.js';
import { MARK } from './mark.js';
import { opening } from './view/intro.js';
import { playTurn } from './view/play.js';
import { puzzleEnd } from './puzzle/view.js';
import { matching, versus, outcome, ask, icon, hurt } from './ui/parts.js';

const files = () => JSON.parse(document.getElementById('files')?.textContent || '{}');
const style = (f) => new Promise((ok) => { if (document.querySelector(`link[data-f="${f}"]`)) { ok(); return; } const l = h('link', { rel: 'stylesheet', href: files()[f] || f, 'data-f': f }); l.onload = l.onerror = ok; document.head.append(l); });
const pane = (...kids) => h('div.pane', h('div.hold', kids));

/** make(찾는 동안 그만두었는지 묻는 함수) → 상대. 못 찾으면 null */
export async function openBattle(app, { k = 0, players = 2, make, label = '상대를 찾고 있어요', again, flat, size, next, done }) {
  const kind = document.documentElement.dataset.layout;
  const [mod] = await Promise.all([kind === 'mobile' ? import('./ui/mobile.js') : import('./ui/pc.js'), style('css/battle.css'), style(`css/battle-${kind}.css`)]);
  const b = new Battle(app, mod.default, { k, again, flat, size, next, ended: done });
  return b.start(make, label, players);
}

const ZOOM = 1.32;                 // 소수를 골랐을 때 얼마나 더 크게 볼지
const match_ = (b) => !!b.match.resume && !b.match.resume.result;

class Battle {
  constructor(app, Layout, { k, again, flat, size = SIZES[k], next: onward, ended }) {
    Object.assign(this, { app, Layout, size, k, again, flat, onward, ended, phase: 'find', sel: -1, mode: '', focus: -1 });
    this.running = false;
    this.revision = 0;
    this.name = app.store.server ? app.cloud.user?.name || '나' : '나';
    this.stage = h('div.b-stage');
    this.host = h('div.b-host');
    this.root = h(`div.battle.b-${document.documentElement.dataset.layout}`, { role: 'application', 'aria-label': '소수 대전' }, this.stage, this.host);
    this.shutter = new Shutter(this.host, 900);
    this.keys = (e) => this.#key(e);
    this.size_ = () => { const { arena } = this; if (!arena) return; arena.resize(); const k = arena.refit(this.#frame(arena.size)); if (this.wide) { this.wide.dist *= k; this.wide.fy = arena.board.lift || 0; } };
  }

  async start(make, label, players) {
    const { app } = this;
    app.root.append(this.root);
    this.leave = app.layers.open(() => this.#back());
    addEventListener('keydown', this.keys, true);
    addEventListener('resize', this.size_);
    this.shutter.go(pane(), () => {}, true);
    app.layout.cinema(true);          // 사이트의 화면을 먼저 비워, 막이 빈 무대 위를 지나가게 합니다.
    let gone = false;
    const look = matching(this.size, label, () => { gone = true; this.quit(); }, players);
    this.shutter.go(pane(look.el), () => {});
    app.sound.start();
    const swept = this.#swept();
    try {
      const [match] = await Promise.all([make(() => gone || this.closed, (t) => look.say(t)), swept]);
      if (!match || this.closed) { this.quit(); return; }
      this.match = match;
    } catch (e) { await swept; app.toast((e.message || '대전을 시작하지 못했어요').replace(/\.$/, '')); this.quit(); return; }
    app.field = this;                 // 이제부터 사이트의 무대 대신 필드를 그립니다.
    app.stage.free?.();
    this.view = this.match.view?.() || new View(app.pool, this.match.intro);
    this.orders = new Orders(this.view, !!this.match.puzzle);
    await new Promise((r) => setTimeout(r, 60));
    if (this.closed) { if (app.field === this) app.field = null; return; }
    this.#field();
    if (match_(this)) { await this.#rejoin(); return; }
    look.found(this.match.foe.name);
    app.sound.reveal(2);
    await this.pause(1500);
    if (this.closed) return;
    this.#intro();
  }
  /** 막이 다 지나갈 때까지 */
  #swept() { return new Promise((r) => { const t = setInterval(() => { if (!this.shutter.busy) { clearInterval(t); r(); } }, 30); }); }
  /** 연출 사이의 쉼. 건너뛰면 함께 짧아집니다. */
  pause(ms) { return wait(clock.reduced ? Math.min(ms, 700) : ms); }

  /** 필드를 얼마나 크게, 화면의 어디에 둘지. 퍼즐은 작은 필드가 한눈에 들어오도록 맞춥니다. */
  #frame([w, hh]) {
    const f = this.Layout.frame([w, hh], this.view.F.k) || {}, { puzzle } = this.match;
    if (!puzzle) return f;
    // 위의 목표 글과 아래의 정보판에 가리지 않는 곳에, 필드의 네모를 꼭 맞게 넣습니다.
    const { F } = this.view, { n } = F, live = [...F.hole.keys()].filter((c) => !F.hole[c]), X = live.map((c) => c % n), Y = live.map((c) => Math.floor(c / n));
    const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), flat = w > hh, pc = !f.box;
    const fit = (q) => Math.min(pc ? 104 : 84, (w * (q[2] - q[0])) / (x1 - x0 + 1.5), (hh * (q[3] - q[1])) / ((y1 - y0 + 1.5) * 0.98));
    let box = pc ? [0.25, 90 / hh, 0.75, 1 - 170 / hh] : flat ? [f.box[0], 88 / hh, f.box[2], 1 - 74 / hh] : [0.03, 140 / hh, 0.97, 1 - 336 / hh];
    if (!pc && !flat && fit(box) < 44) box = [0.03, 140 / hh, 0.97, 1 - 246 / hh];      // 키가 작은 화면에서는 칸의 정보가 필드 아래쪽을 조금 가리더라도 칸을 크게 둡니다.
    const pitch = 1.2, cell = fit(box);
    return { ...f, pitch, cell, box, mid: [(x0 + x1 + 1 - n) / 2, (y0 + y1 + 1 - n) / 2], shift: box[0] + box[2] - 1, lift: 0.5 - (box[1] + box[3]) / 2, lean: 0.5 - (box[1] + box[3]) / 2 };
  }

  #field() {
    const { app } = this;
    const q = app.prefs.quality;
    this.arena = new Arena(this.stage, this.view, { flat: this.flat ?? !!app.stage.x, cap: q === 'high' ? 2 : q === 'low' ? 1 : 1.6, low: q === 'low', ontap: (i) => this.tap(i), onhand: (how) => this.#hand(how), onlong: (i) => this.peek(i), onhover: document.documentElement.dataset.layout === 'pc' ? (i) => this.hover(i) : undefined });
    const board = this.arena.board;
    Object.assign(board, this.#frame(this.arena.size), { size: this.arena.size });
    board.home();
    this.arena.gfx.v.numT = this.arena.gfx.v.rise = this.arena.gfx.v.fall = clock.reduced ? 1 : 0;
  }

  /** 하던 대전으로 돌아왔으면 연출 없이 지금 턴부터 이어 갑니다. */
  async #rejoin() {
    const V = this.view, d = this.match.resume, { gfx, board } = this.arena;
    Object.assign(gfx.v, { rise: 1, fall: 1, numT: 1, seen: 1 });
    V.meet(d); V.apply(d);
    board.sync(true);
    this.pane = pane();
    this.shutter.go(this.pane, () => {});
    this.#stand();
    if (!this.match.puzzle) this.app.toast('진행 중이던 대전으로 돌아왔어요');
    this.#turn();
  }
  #stand() { this.arena.free = true; this.ui = new this.Layout(this); this.ui.mount(this.pane.firstElementChild); }

  async #intro() {
    const { app, arena } = this;
    this.phase = 'intro';
    const hurry = h('button.skip.b-skip', { type: 'button', onclick: () => { clock.rate = 30; app.sound.tap(); } }, '건너뛰기', icon('right'));
    const el = h('div.b-open', { onclick: () => { if (clock.rate < 3) clock.rate = 3; } }, hurry);
    const field = (this.pane = pane(el));
    this.shutter.go(field, () => {});
    await opening(arena.board, { sound: { tone: (...a) => clock.rate < 10 && app.sound.tone(...a), hiss: (...a) => clock.rate < 10 && app.sound.hiss(...a) } });
    if (this.closed) return;
    this.shutter.finish();
    await versus(this.root, this);
    clock.rate = 1;
    if (this.closed) return;
    el.remove();
    this.#place();
  }

  // ── 배치 ──
  #place() {
    const { view: V } = this;
    this.phase = 'place';
    for (const u of V.units) if (u) u.at = -1;
    this.#stand();
    this.size_();                 // 시작 연출 도중에 화면을 돌렸을 수 있습니다.
    this.sel = V.units.find((u) => u?.side === V.side).id;
    this.#zone();
    this.ui.update();
    if (this.match.sent) { this.ready(); return; }
    this.#clock(this.match.sec, () => this.ready());
  }
  #zone() {
    const { view: V } = this;
    const list = [];
    for (let i = 0; i < V.F.N; i++) if (V.zone(i)) list.push([i, MARK.zone]);
    this.arena.board.mark(list);
    this.arena.board.choose(this.sel);
    this.arena.board.sync();
  }
  #put(i) {
    const { view: V, app } = this;
    const here = V.units.find((u) => u && u.at === i);
    if (here) { this.sel = here.id; app.sound.tap(); this.#zone(); this.ui.update(); return; }
    const u = V.units[this.sel];
    if (!u) return;
    if (!V.zone(i)) { app.sound.deny(); this.ui.update(); this.tell('파랗게 빛나는 칸에만 배치할 수 있어요.'); return; }
    u.at = i;
    const f = this.arena.board.fig(u.id);
    f.alpha = 0.2; f.hot = 1;
    this.arena.board.pulse(i, 1);
    app.sound.glass(72 + (u.id % 5) * 2);
    const next = V.units.find((v) => v && v.side === V.side && v.at < 0);
    if (next) this.sel = next.id;
    this.#zone();
    this.ui.update();
  }
  scatter() {
    if (this.phase === 'plan' || this.phase === 'place') this.interrupt();
    const { view: V } = this;
    const all = deploy(V, (Math.random() * 1e6) | 0);
    for (const u of V.units) if (u && u.side === V.side) { u.at = all[u.id] ?? -1; if (u.at >= 0) { this.arena.board.fig(u.id).hot = 1; this.arena.board.pulse(u.at, 0.8); } }
    this.app.sound.move();
    this.#zone(); this.ui.update();
  }
  async ready() {
    if (this.phase !== 'place') return;
    const { view: V } = this;
    const spots = Object.fromEntries(V.units.filter((u) => u && u.side === V.side && u.at >= 0).map((u) => [u.id, u.at]));
    this.revision++; this.thinking = false; clearTimeout(this.timer);
    this.phase = 'wait';
    this.#clock(0);
    this.arena.board.mark([]);
    this.app.sound.start();
    this.ui.update();
    const d = await this.#ask(() => this.match.ready(spots));
    if (!d) return;
    V.meet(d); V.apply(d);
    this.arena.board.sync();
    this.#turn();
  }

  /** 지금 영역이 만들어 주는 보호막 */
  cover(u) { return this.arena?.board.cover?.get(u.id) || 0; }

  // ── 턴 ──
  get unit() { const u = this.view.units[this.sel]; return u && u.side === this.view.side && u.alive ? u : null; }
  #turn() {
    const { view: V } = this;
    if (V.result) { this.#over(); return; }
    this.orders.clear();
    this.mode = '';
    this.phase = 'plan';
    this.sel = this.focus = -1;            // 처음에는 아무도 고르지 않고 넓게 봅니다.
    if (this.match.sent || V.out?.includes(V.side)) {
      this.interrupt();
      this.done();       // 재접속 전에 제출했거나 탈락한 참가자는 이미 완료 처리됩니다. 남은 턴의 결과만 기다립니다.
      return;
    }
    this.draw();
    this.#clock(this.match.sec, () => this.done());
    this.#schedule();
    // 첫 턴에는, 그리고 내 소수가 하나도 안 보이면 가장 많이 모인 곳을 봅니다.
    if (this.match.puzzle) return;
    if (V.team.length && (V.turn <= 1 || !V.team.some((u) => this.arena.sees(u.at)))) this.arena.gather(V.team.map((u) => u.at));
  }

  // ── 고른 소수에게 잠시 다가가기 ──
  /** 유닛을 고르면 보던 곳을 기억해 두고 다가갑니다. 다른 유닛으로 옮겨도 돌아갈 곳은 처음 그대로입니다. */
  #near(u) {
    if (this.match.puzzle) return;            // 퍼즐은 필드 전체가 늘 보입니다.
    const { arena } = this, { cam, board } = arena;
    this.wide ??= this.back || cam.get(['x', 'z', 'yaw', 'pitch', 'dist', 'fy']);
    this.back = null;
    arena.look(this.orders.end(u), { dist: Math.min(cam.dist, board.reach() / ZOOM), fy: board.lean ?? board.lift, ms: 420 });
  }
  /** 고르기를 그만두면 보던 곳으로 돌아갑니다. 그사이 손으로 옮긴 만큼은 그대로 둡니다. */
  #far(ms = 460) {
    const w = this.wide;
    this.sel = -1; this.mode = ''; this.wide = null;
    if (!w || !this.arena) return null;
    this.arena.slide = null;
    this.back = w;                        // 돌아가는 도중에 다시 고르면 여기를 이어받습니다.
    return to(this.arena.cam, w, clock.reduced ? 1 : ms, ease.inOut).then(() => { if (this.back === w) this.back = null; });
  }
  /** 다가가 있는 동안 손으로 카메라를 움직였을 때: 밀었으면 자리를, 돌리거나 벌렸으면 전부를 그대로 둡니다. */
  #hand(how) { this.back = null; if (!this.wide) return; if (how === 'move') { delete this.wide.x; delete this.wide.z; } else this.wide = { fy: this.wide.fy }; }
  /** 표시와 화면을 지금 상태에 맞춥니다. */
  draw() {
    const { board } = this.arena, { cam } = board;
    const plan_ = this.phase === 'plan';
    const marks = plan_ ? this.orders.marks(this.unit, this.mode) : [];
    if (plan_ && !this.unit && this.match.targets) for (const i of this.match.targets) marks.push([i, MARK.zone]);      // 퍼즐에서 이뤄야 할 칸
    board.mark(marks);
    board.choose(plan_ ? this.sel : -1);
    board.beams = board.beams.filter((x) => x.life);
    if (plan_) for (const o of this.orders.all.values()) {
      const u = this.view.units[o.u], up = (i, y) => { const p = cam.spot(i); return [p[0], p[1] + y, p[2]]; };
      if (o.leap >= 0) board.beams.push({ a: up(u.at, 0.5), b: up(o.leap, 0.1), col: [0.5, 0.28, 1, 0.9], w: 0.09, arc: 1, dash: 1 });
      const t = o.skill ? o.at : o.hit >= 0 ? this.view.units[o.hit].at : -1;
      if (t >= 0) board.beams.push({ a: up(u.at, 0.7), b: up(t, 0.5), col: o.skill ? [0.1, 0.75, 0.9, 0.9] : [1, 0.25, 0.55, 0.9], w: 0.08, arc: 0.5, dash: 1 });
    }
    this.ui.update();
  }
  select(id, go) {
    if (this.phase === 'plan' || this.phase === 'place') this.interrupt();
    const u = this.view.units[id];
    if (!u?.alive || (this.phase !== 'plan' && this.phase !== 'place')) return;
    this.sel = id; this.mode = '';
    this.app.sound.tap();
    if (this.phase === 'place') { this.#zone(); this.ui.update(); return; }
    this.#near(u);
    this.focus = u.at;
    this.draw();
  }
  /** 아직 행동을 정하지 않은 다음 유닛 */
  idle() { const list = this.view.team, k = list.findIndex((u) => u.id === this.sel); const u = [...list.slice(k + 1), ...list.slice(0, k + 1)].find((v) => v.id !== this.sel && !this.orders.of(v)); if (u) this.select(u.id, true); else this.tell('모든 소수의 행동을 정했어요.'); }
  next(d = 1) { const list = this.view.units.filter((u) => u && u.side === this.view.side && u.alive); const k = list.findIndex((u) => u.id === this.sel); if (list.length) this.select(list[(k + d + list.length) % list.length].id, true); }

  tap(i) {
    if (this.phase === 'plan' || this.phase === 'place') this.interrupt();
    if (i < 0) { this.ui?.update(); return; }
    if (this.phase === 'place') { this.#put(i); return; }
    this.focus = i;
    if (this.phase !== 'plan') { this.ui?.update(); return; }
    const { app, orders } = this;
    const u = this.unit;
    const own = this.view.team.find((v) => v.at === i || (orders.end(v) === i && v !== u));
    if (this.mode && u) {
      if (orders.cast(u, this.mode, i)) { app.sound.tone(79, { dur: 0.3, gain: 0.07, type: 'triangle' }); this.mode = ''; } else { app.sound.deny(); this.tell('시야와 능력의 범위 안에 있는 칸을 골라 주세요.'); }
      this.draw();
      return;
    }
    if (own && own !== u) { this.select(own.id, false); return; }
    if (!u) { app.sound.tap(); this.draw(); return; }
    const r = orders.tap(u, i);
    // 할 일이 없는 칸이나 자기 자신을 다시 누르면 고르기를 그만둡니다.
    if (r === 'no' || r === 'self') { this.#far(); if (r === 'self') this.focus = -1; app.sound.tap(); this.draw(); return; }
    if (r === 'move' || r === 'leap') app.sound.tone(r === 'leap' ? 81 : 76, { dur: 0.16, gain: 0.06, type: 'triangle' });
    else if (r === 'hit') app.sound.tone(64, { dur: 0.25, gain: 0.08, type: 'triangle', to: 57 });
    else if (r === 'far') { app.sound.deny(); this.tell('사거리 밖에 있는 적이에요. 공격은 이동하기 전 위치에서 해요.'); }
    else app.sound.tap();
    this.draw();
  }
  hover(i) { if (this.phase === 'plan' && i !== this.spot) { this.spot = i; this.ui?.hover?.(i); } }
  peek(i) { this.focus = i; this.app.sound.tap(); this.arena.board.pulse(i, 0.5); this.ui?.update(); }
  skill(id) { this.interrupt(); this.mode = this.mode === id ? '' : id; if (this.mode) this.tell(SKILLS[id].desc); else if (this.unit) this.orders.uncast(this.unit); this.app.sound.tap(); this.draw(); }
  hold() { this.interrupt(); if (this.unit) { const on = this.orders.hold(this.unit); this.app.sound.tap(); if (on) this.tell('이번 턴에는 공격하지 않아요. 따로 정하지 않으면 사거리 안의 적을 자동으로 공격해요.'); this.draw(); } }
  undo() { this.interrupt(); if (this.unit) { this.orders.drop(this.unit); this.mode = ''; this.app.sound.tap(); this.draw(); } }
  // ‘나머지 자동’은 이번 턴의 빈 명령만 채웁니다. 연속 모드는 매 턴에 한 번만 제출합니다.
  interrupt() {
    this.revision++;
    this.running = this.thinking = false;
    clearTimeout(this.timer);
  }
  toggleAuto() {
    if (this.closed || !this.ui || this.match.puzzle || this.view.out?.includes(this.view.side) || this.phase === 'over') return;
    const on = !this.running;
    this.interrupt();
    this.running = on;
    this.app.sound.tap();
    this.ui.update();
    this.#schedule();
  }
  #schedule() {
    if (!this.running || !['place', 'plan'].includes(this.phase)) return;
    clearTimeout(this.timer);
    const rev = this.revision;
    this.timer = setTimeout(() => {
      if (this.closed || this.asking || !this.running || rev !== this.revision) return;
      if (this.phase === 'place') {
        const V = this.view, spots = deploy(V, V.F.seed, true);
        for (const u of V.units) if (u?.side === V.side && u.at < 0) u.at = spots[u.id];
        this.ready();
      } else if (this.phase === 'plan') this.auto(true);
    }, 850);
  }
  async auto(continuous = false) {
    if (this.phase !== 'plan' || this.match.puzzle || this.thinking || this.closed) return;
    if (!continuous) this.interrupt();
    const rev = ++this.revision, turn = this.view.turn;
    const live = () => !this.closed && this.phase === 'plan' && this.view.turn === turn && rev === this.revision;
    this.thinking = true;
    this.ui.update();
    try {
      const list = await planAsync(this.view, 2, this.orders.send(), live);
      if (!live()) return;
      this.thinking = false;
      this.orders.fill(list);
      this.mode = '';
      if (continuous) { this.done(); return; }
      this.app.sound.coin(); this.draw();
    } catch (e) {
      if (!live()) return;
      this.interrupt(); this.ui.update(); this.tell('자동 전투를 멈췄어요. 직접 행동을 정할 수 있어요'); console.error(e);
    }
  }
  tell(t) { this.ui?.tell(t.replace(/\.$/, '')); }       // 잠깐 떴다 사라지는 알림에는 마침표를 찍지 않습니다.

  async done() {
    if (this.phase !== 'plan') return;
    const { arena, view: V } = this;
    this.revision++; this.thinking = false; clearTimeout(this.timer);
    this.phase = 'wait';
    this.#clock(0);
    const list = this.orders.send();
    this.#far(300);
    this.draw();
    this.app.sound.move();
    const d = await this.#ask(() => this.match.send(list));
    if (!d) return;
    this.phase = 'show';
    this.ui.update();
    if (!d.events) { V.meet(d); V.apply(d); arena.board.sync(); this.#turn(); return; }      // 한 턴을 넘게 놓쳤으면 지금 모습만 받습니다.
    const gaze = async (i) => { if (!this.running && !this.match.puzzle && !arena.sees(i)) await arena.look(i, { ms: 380 }); };
    await playTurn(arena.board, d, { fast: this.running, sound: this.app.sound, gaze, hurt: (id, hp, cover, by) => hurt(this.root, V.units[id], hp, cover, by), float: (at, t, mine, strong) => arena.float(at, t, `${t[0] === '+' ? '' : '.hit'}${mine ? '.mine' : '.foe'}${strong ? '.strong' : ''}`), note: (id, t, dead) => { const f = arena.board.fig(id); arena.float([f.at[0], f.at[1] + 1.5, f.at[2]], t, `.name${dead ? '.dead' : ''}`); } });
    if (this.closed) return;
    this.#turn();
  }
  /** 상대를 기다립니다. 끊기면 알리고 다시 해 봅니다. */
  async #ask(f) {
    for (let n = 0; !this.closed; n++) {
      try { const d = await f(); return this.closed ? null : d; } catch (e) { if (e.fatal) { this.app.toast(e.message.replace(/\.$/, '')); this.quit(); return null; } this.tell(e.message || '연결이 불안정해요. 다시 시도하고 있어요.'); await new Promise((r) => setTimeout(r, Math.min(8000, 1200 * (n + 1)))); }
    }
    return null;
  }

  /** 남은 시간. 0이면 시간 제한이 없습니다. */
  #clock(sec, end) { this.until = sec ? Date.now() + sec * 1000 : 0; this.span = sec * 1000; this.ring = end; this.ui?.time(this.until ? 1 : -1, sec); }
  #tick() { if (!this.until) return; const left = this.until - Date.now(); this.ui?.time(Math.max(0, left / this.span), Math.ceil(left / 1000)); if (left <= 0) { const f = this.ring; this.until = 0; f?.(); } }

  async #over() {
    const { app, view: V } = this;
    this.interrupt();
    this.phase = 'over';
    if (this.match.puzzle) this.focus = -1;
    this.arena.board.mark([]); this.arena.board.choose(-1);
    this.ui.update();
    const win = V.result.win === 1;
    if (win) app.sound.reveal(4); else { app.sound.tone(50, { dur: 1.4, gain: 0.12, to: 43, type: 'triangle' }); }
    const v = this.arena.gfx.v;
    this.arena.home(1600);
    tween(900, (t) => { v.dim = t * 0.55; });
    await this.pause(500);
    if (this.closed) return;
    const el = this.match.puzzle ? puzzleEnd(this, { leave: () => this.quit(), retry: () => this.#retry(el), next: this.onward && (async () => { const f = this.onward; await this.quit(); f(); }) }) : outcome(this, { again: this.again && (() => this.#again()), leave: () => this.quit(), look: () => { el.remove(); tween(400, (t) => { v.dim = 0.55 * (1 - t); }); this.ui.looking(() => this.quit()); } });
    this.root.append(el);
    const c = el.firstElementChild;
    play(el, [{ opacity: 0 }, { opacity: 1 }], 260);
    play(c, [{ transform: 'translateY(40px) skewY(-2deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], 620);
    el.querySelector('button').focus({ preventScroll: true });
  }
  /** 퍼즐을 그 자리에서 처음으로 되돌립니다. */
  #retry(el) {
    const { view: V, arena } = this;
    el.remove();
    tween(360, (t) => { arena.gfx.v.dim = 0.55 * (1 - t); });
    V.apply(this.match.reset());
    for (const u of V.units) if (u) u.up = undefined;
    arena.board.sync(true);
    this.app.sound.move();
    this.#turn();
  }
  async #again() { const f = this.again; await this.quit(); f(); }

  // ── 나가기 ──
  #back() {
    if (this.asking) { this.asking(); this.asking = null; return; }
    if (this.phase === 'find' || this.phase === 'over' || this.match?.puzzle) { this.quit(); return; }
    this.menu();
  }
  menu() {
    if (this.asking || this.closed) return;
    if (this.match.puzzle || this.view?.out?.includes(this.view.side)) { this.quit(); return; }
    this.interrupt(); this.ui?.update();
    const end = () => { this.asking = null; };
    this.asking = ask(this.root, { title: this.match.practice ? '연습 대전을 끝낼까요?' : '기권하고 나갈까요?', text: this.match.practice ? '연습 대전은 전적에 기록되지 않아요.' : '기권하면 이 대전은 패배로 기록돼요.', yes: this.match.practice ? '끝내기' : '기권하기', onyes: () => { end(); this.#give(); }, onno: end });
  }
  async #give() { if (!this.match.practice) { try { await this.match.give(); } catch { /* 연결이 끊겨도 시간이 지나면 끝납니다 */ } } this.quit(); }

  async quit() {
    if (this.closed) return;
    this.interrupt();
    this.closed = true;
    this.leave();
    clock.rate = 1;
    removeEventListener('keydown', this.keys, true);
    removeEventListener('resize', this.size_);
    this.match?.close();
    const { app } = this;
    app.sound.move();
    this.root.querySelectorAll('.b-over, .b-ask, .b-vs').forEach((x) => x.remove());
    if (this.arena) {
      this.shutter.finish();
      this.shutter.go(pane(h('section.b-match.bye', h('div.m-bg', h('i'), h('i'), h('i')))), () => {});
      await this.#swept();
      this.arena.close();
      this.stage.remove();
      if (app.field === this) app.field = null;
      app.quality();
      app.layout.update('enter');
    } else await this.#swept();
    this.shutter.go(pane(), () => {});
    await this.#swept();
    app.layout.cinema(false);
    this.root.remove();
    this.ended?.();
  }

  /** 사이트의 프레임이 부릅니다. */
  frame(ms) {
    if (!this.arena || this.arena.closed) return;
    this.#tick();
    this.arena.frame(ms);
    this.ui?.map.watch();
    if (this.app.prefs.quality === 'auto' && !document.hidden && this.phase !== 'find') this.arena.gfx.adapt(ms);
  }

  #key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.root.isConnected) return;
    if (e.key === 'Escape') return;       // 뒤로 가기와 함께 layers가 맡습니다.
    const k = e.key.toLowerCase();
    if (e.target instanceof HTMLButtonElement && (k === 'enter' || k === ' ')) { e.stopPropagation(); return; }
    e.stopImmediatePropagation();
    if (this.phase === 'intro' && (k === ' ' || k === 'enter')) { clock.rate = 30; return; }
    if (!this.arena || this.asking || !['plan', 'place', 'wait', 'show', 'over'].includes(this.phase)) return;
    const { arena } = this;
    const s = arena.size[1] * 0.12;
    const go = { arrowup: [0, s], w: [0, s], 'ㅈ': [0, s], arrowdown: [0, -s], s: [0, -s], 'ㄴ': [0, -s], arrowleft: [s, 0], a: [s, 0], 'ㅁ': [s, 0], arrowright: [-s, 0], d: [-s, 0], 'ㅇ': [-s, 0] }[k];
    if (go) { e.preventDefault(); arena.pan(...go); return; }
    if (k === 'q' || k === 'ㅂ') arena.turn(1); else if (k === 'e' || k === 'ㄷ') arena.turn(-1);
    else if (k === '+' || k === '=') arena.zoom(0.85); else if (k === '-') arena.zoom(1.18);
    else if (k === 'h' || k === 'ㅗ') arena.home();
    else if (k === 'tab') { e.preventDefault(); this.next(e.shiftKey ? -1 : 1); }
    else if (/^[1-9]$/.test(k)) { const u = this.view.units.filter((x) => x && x.side === this.view.side)[+k - 1]; if (u) this.select(u.id, true); }
    else if (k === 'r' || k === 'ㄱ') this.undo();
    else if (!e.repeat && (k === 't' || k === 'ㅅ')) this.toggleAuto();
    else if (k === 'f' || k === 'ㄹ') this.phase === 'place' ? this.scatter() : this.auto();
    else if (k === 'enter' || k === ' ') { e.preventDefault(); if (this.running || this.thinking) return; if (this.phase === 'place') this.ready(); else this.done(); }
  }
}
