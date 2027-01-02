// 이번 턴에 내릴 행동. 눌린 칸을 뜻으로 바꾸고, 갈 수 있는 곳을 셉니다. 화면은 모르는 순수한 계산입니다.
import { moves, rangeOf, need } from './rules/match.js';
import { SKILLS } from './rules/skills.js';
import { MARK } from './mark.js';

export class Orders {
  constructor(view) { this.V = view; this.all = new Map(); }
  clear() { this.all.clear(); }
  of(u) { return this.all.get(u.id); }
  /** 이동을 마친 자리 */
  end(u) { const o = this.of(u); return o ? (o.leap >= 0 ? o.leap : o.path.at(-1) ?? u.at) : u.at; }
  drop(u) { this.all.delete(u.id); }
  #make(u) { let o = this.of(u); if (!o) this.all.set(u.id, (o = { u: u.id, path: [], leap: -1, hit: -1, skill: '', at: -1 })); return o; }
  #tidy(u) { const o = this.of(u); if (o && !o.path.length && o.leap < 0 && o.hit < 0 && !o.skill && !o.hold) this.drop(u); }

  /** 길에서 쓴 걸음 */
  spent(u) { const o = this.of(u); let t = 0, a = u.at; for (const b of o?.path || []) { t += this.V.cost(u, a, b); a = b; } return t; }
  left(u) { const o = this.of(u); return o?.leap >= 0 ? 0 : moves(this.V.F, u) - this.spent(u); }
  /** 다른 내 유닛이 가기로 한 자리 */
  booked(u) { return new Set(this.V.team.filter((v) => v !== u).map((v) => this.end(v))); }

  /** 이 유닛이 지금 할 수 있는 일을 셉니다. */
  options(u) {
    const { V } = this;
    const o = this.of(u);
    const busy = this.booked(u);
    const clean = (m) => { for (const i of busy) m.delete(i); return m; };
    const walk = clean(V.walk(u));
    const more = o?.path.length ? clean(V.walk(u, this.end(u), this.left(u))) : null;
    if (more) { more.delete(u.at); for (const i of o.path) more.delete(i); }
    const at = this.end(u), r = rangeOf(V.F, u);
    return { walk, more, jumps: new Set(V.jumps(u).filter((i) => !busy.has(i))), foes: V.enemies.filter((v) => V.inReach(at, v.at, r)), reach: r, at };
  }

  /** a에서 b까지, 걸음이 모자라지 않는 길 가운데 가장 많이 얻는 길 */
  route(u, a, b, left, walk) {
    const { V } = this, { n } = V.F;
    const quick = V.route(walk, b);
    if (left > 6) return quick;
    let best = { g: -1, c: 99, path: quick };
    const seen = new Set([a]), path = [];
    const worth = (i) => (V.canTake(u, i) ? 1 + (V.F.land[i] ? 4 : 0) + u.bond.bits[V.F.num[i]] / 500 : 0);
    const go = (at, rest, g, c) => {
      if (at === b) { if (g > best.g + 1e-6 || (g > best.g - 1e-6 && c < best.c)) best = { g, c, path: [...path] }; return; }
      const x = at % n, far = Math.max(Math.abs((b % n) - x), Math.abs(Math.floor(b / n) - Math.floor(at / n)));
      if (far > rest) return;
      for (const d of [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1]) {
        const i = at + d;
        if (seen.has(i) || (i !== b && !walk.has(i))) continue;
        const w = V.cost(u, at, i);
        if (!w || w > rest) continue;
        seen.add(i); path.push(i);
        go(i, rest - w, g + worth(i), c + w);
        path.pop(); seen.delete(i);
      }
    };
    go(a, left, 0, 0);
    return best.path;
  }

  /** 칸을 눌렀을 때. 무슨 일이 되었는지 돌려줍니다. */
  tap(u, i) {
    const { V } = this;
    const foe = V.enemies.find((v) => v.at === i);
    const op = this.options(u);
    if (foe) {
      const o = this.of(u);
      if (o?.hit === foe.id) { o.hit = -1; this.#tidy(u); return 'unhit'; }
      if (!op.foes.includes(foe)) return 'far';
      const q = this.#make(u);
      q.hit = foe.id; q.skill = ''; q.at = -1; q.hold = false;
      return 'hit';
    }
    if (i === u.at) { const o = this.of(u); if (o && (o.path.length || o.leap >= 0)) { o.path = []; o.leap = -1; this.#aim(u); return 'stay'; } return 'self'; }
    const o = this.of(u);
    const k = o ? o.path.indexOf(i) : -1;
    if (k >= 0) { o.path = k === o.path.length - 1 ? o.path.slice(0, -1) : o.path.slice(0, k + 1); this.#aim(u); return 'cut'; }
    if (o?.leap === i) { o.leap = -1; this.#aim(u); return 'stay'; }
    if (op.more?.has(i)) { o.path.push(...this.route(u, this.end(u), i, this.left(u), op.more)); this.#aim(u); return 'move'; }
    if (op.walk.has(i)) { const q = this.#make(u); q.leap = -1; q.path = this.route(u, u.at, i, moves(V.F, u), op.walk); this.#aim(u); return 'move'; }
    if (op.jumps.has(i)) { const q = this.#make(u); q.path = []; q.leap = i; this.#aim(u); return 'leap'; }
    return 'no';
  }
  /** 자리가 바뀌어 닿지 않게 된 공격은 지웁니다. */
  #aim(u) { const o = this.of(u); if (o?.hit >= 0) { const v = this.V.units[o.hit]; if (!v?.alive || v.at < 0 || !this.V.inReach(this.end(u), v.at, rangeOf(this.V.F, u))) o.hit = -1; } this.#tidy(u); }

  /** 능력을 쓸 수 있는 칸인지. 능력은 움직이기 전의 자리에서 닿는 곳에 씁니다. */
  canCast(u, id, i) { const { V } = this, n = V.F.n, r = V.skillReach(id); const x = (i % n) - (u.at % n), y = Math.floor(i / n) - Math.floor(u.at / n); return !!V.vis[i] && x * x + y * y <= r * r; }
  cast(u, id, i) { if (!this.canCast(u, id, i)) return false; const o = this.#make(u); o.skill = id; o.at = i; o.hit = -1; o.hold = false; return true; }
  uncast(u) { const o = this.of(u); if (o) { o.skill = ''; o.at = -1; this.#tidy(u); } }
  hold(u) { const o = this.#make(u); o.hold = !o.hold; if (o.hold) { o.hit = -1; o.skill = ''; o.at = -1; } this.#tidy(u); return !!o.hold; }
  /** 아직 정하지 않은 유닛을 자동으로 채웁니다. */
  fill(list) { for (const o of list) if (!this.all.has(o.u)) this.all.set(o.u, { u: o.u, path: o.path || [], leap: o.leap ?? -1, hit: -1, skill: o.skill || '', at: o.at ?? -1 }); }

  disc(c, r) { const { n } = this.V.F; const out = [], x = c % n, y = Math.floor(c / n); for (let b = Math.max(0, y - r); b <= Math.min(n - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(n - 1, x + r); a++) if ((a - x) ** 2 + (b - y) ** 2 <= r * r + 0.5) out.push(b * n + a); return out; }

  /** 칸의 표시를 모읍니다. */
  marks(u, mode) {
    const { V } = this, { F } = V;
    const m = new Map();
    if (u && mode) {
      for (const i of this.disc(u.at, V.skillReach(mode))) if (this.canCast(u, mode, i) && !F.hole[i]) m.set(i, MARK.range);
      const o = this.of(u);
      if (o?.skill === mode) for (const i of this.disc(o.at, Math.round(SKILLS[mode].wide * F.size.sight))) if (!F.hole[i]) m.set(i, MARK.area);
      return [...m];
    }
    if (u) {
      const op = this.options(u);
      for (const i of (op.more || op.walk).keys()) m.set(i, V.canTake(u, i) ? MARK.can : MARK.pass);
      for (const i of op.jumps) if (!m.has(i)) m.set(i, MARK.leap);
      for (const v of op.foes) m.set(v.at, MARK.foe);
    }
    for (const o of this.all.values()) { for (const i of o.leap >= 0 ? [o.leap] : o.path) m.set(i, MARK.path); if (o.skill && V.units[o.u] === u) m.set(o.at, MARK.area); }
    return [...m];
  }
  /** 서버에 보낼 모양 */
  send() { return [...this.all.values()].map((o) => ({ u: o.u, ...(o.leap >= 0 ? { leap: o.leap } : o.path.length ? { path: o.path } : {}), ...(o.skill ? { skill: o.skill, at: o.at } : o.hit >= 0 ? { hit: o.hit } : {}), ...(o.hold ? { hold: true } : {}) })); }
  /** 어떤 칸을 얻는 데 모자란 값 */
  short(u, i) { const { V } = this; return V.worth(i) - V.power(u); }
}
export { need };
