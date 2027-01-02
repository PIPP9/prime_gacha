// 이번 턴에 내릴 행동. 눌린 칸을 뜻으로 바꾸고, 갈 수 있는 곳을 셉니다. 화면은 모르는 순수한 계산입니다.
import { moves, rangeOf } from './rules/match.js';
import { SKILLS } from './rules/skills.js';
import { MARK } from './mark.js';
import { Forecast, SHORT } from './forecast.js';

export class Orders {
  /** plain: 퍼즐에서는 많이 얻는 길을 대신 골라 주지 않고, 누른 칸까지 지름길로만 갑니다. */
  constructor(view, plain = false) { this.V = view; this.all = new Map(); this.plain = plain; }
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
    // 다른 내 소수가 가기로 한 칸은 이미 누가 서 있는 것처럼 비켜 갑니다.
    const W = Object.create(V, { units: { value: [...V.units, ...[...busy].map((at) => ({ alive: true, at }))] } });
    const walk = W.walk(u);
    const trail = o?.path.length ? W.walk(u, this.end(u), this.left(u)) : null, more = trail && new Map(trail);
    if (more) { more.delete(u.at); for (const i of o.path) more.delete(i); }
    const r = rangeOf(V.F, u);         // 공격은 움직이기 전, 지금 자리에서 먼저 합니다.
    return { walk, more, trail, jumps: new Set(V.jumps(u).filter((i) => !busy.has(i))), foes: V.enemies.filter((v) => V.inReach(u.at, v.at, r)), reach: r };
  }

  /** 지금 정한 대로 턴이 펼쳐지면 어떻게 될지. 정한 것이 바뀌면 다시 셉니다. */
  get forecast() {
    const key = `${this.V.turn} ${JSON.stringify(this.send())}`;
    if (this.key !== key) { this.key = key; this.next = new Forecast(this.V, this.all.values()); this.memo = new Map(); }
    return this.next;
  }
  /** 이 유닛이 앞으로 닿는 칸마다 가는 길과 도착할 때의 위력. more면 정한 길에 이어서 봅니다. */
  reach(u, more = false) {
    const f = this.forecast, key = `${u.id} ${more}`;
    if (!this.memo.has(key)) {
      const op = this.options(u), left = more ? this.left(u) : moves(this.V.F, u), plain = this.plain || left > SHORT, walk = !more ? op.walk : plain ? op.trail : op.more, o = this.of(u);
      this.memo.set(key, f.reach(u, more ? this.end(u) : u.at, plain ? SHORT + 1 : left, walk, more ? o.path : []));
    }
    return this.memo.get(key);
  }
  /** 고른 칸까지 가는 길. 걸음이 모자라지 않는 길 가운데 가장 많이 얻는 길입니다. */
  route(u, b, walk, more) { return this.reach(u, more).get(b)?.path || this.V.route(walk, b); }

  /** 이번 턴에 그 칸을 얻을 수 있는지. { id: 얻는 유닛(없으면 -1), have: 그 순간의 위력, need, sum: 그 순간의 공명, sure: 이미 정한 행동인지, far: 멀리서 얻는지 } */
  outlook(u, i) {
    const f = this.forecast, { V } = this;
    if (f.got.has(i)) { const id = f.got.get(i); return { id, sure: true, ...f.tries.get(`${id}:${i}`) }; }
    const t = f.try(u, i);
    if (t) return { id: -1, sure: true, ...t };
    const o = this.of(u), a = o?.path.length ? this.reach(u, true).get(i) : null, b = a || (V.team.includes(u) ? this.reach(u).get(i) : null);
    const sum = b ? b.at : f.S.get(u.id)?.sum ?? u.sum, have = b ? b.have : f.end(u), need = f.need(i);
    return { id: f.open(i) && have >= need ? u.id : -1, sure: false, have, need, sum, walk: !!b };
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
    if (i === u.at) { const o = this.of(u); if (o && (o.path.length || o.leap >= 0)) { o.path = []; o.leap = -1; this.#tidy(u); return 'stay'; } return 'self'; }
    const o = this.of(u);
    const k = o ? o.path.indexOf(i) : -1;
    if (k >= 0) { o.path = k === o.path.length - 1 ? o.path.slice(0, -1) : o.path.slice(0, k + 1); this.#tidy(u); return 'cut'; }
    if (o?.leap === i) { o.leap = -1; this.#tidy(u); return 'stay'; }
    if (op.more?.has(i)) { o.path.push(...this.route(u, i, op.trail, true)); this.#tidy(u); return 'move'; }
    if (op.walk.has(i)) { const path = this.route(u, i, op.walk, false), q = this.#make(u); q.leap = -1; q.path = path; this.#tidy(u); return 'move'; }
    if (op.jumps.has(i)) { const q = this.#make(u); q.path = []; q.leap = i; this.#tidy(u); return 'leap'; }
    return 'no';
  }
  /** 능력을 쓸 수 있는 칸인지. 능력은 움직이기 전의 자리에서 닿는 곳에 씁니다. */
  canCast(u, id, i) { const { V } = this, n = V.F.n, r = V.skillReach(id); const x = (i % n) - (u.at % n), y = Math.floor(i / n) - Math.floor(u.at / n); return !!V.vis[i] && x * x + y * y <= r * r; }
  cast(u, id, i) { if (!this.canCast(u, id, i)) return false; const o = this.#make(u); o.skill = id; o.at = i; o.hit = -1; o.hold = false; return true; }
  uncast(u) { const o = this.of(u); if (o) { o.skill = ''; o.at = -1; this.#tidy(u); } }
  hold(u) { const o = this.#make(u); o.hold = !o.hold; if (o.hold) { o.hit = -1; o.skill = ''; o.at = -1; } this.#tidy(u); return !!o.hold; }
  /** 아직 정하지 않은 유닛을 자동으로 채웁니다. */
  fill(list) { for (const o of list) if (!this.all.has(o.u)) this.all.set(o.u, { u: o.u, path: o.path || [], leap: o.leap ?? -1, hit: o.hit ?? -1, skill: o.skill || '', at: o.at ?? -1 }); }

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
      const to = this.reach(u, !!op.more);
      for (const i of (op.more || op.walk).keys()) m.set(i, to.get(i)?.take ? MARK.can : MARK.pass);
      for (const i of op.jumps) if (!m.has(i)) m.set(i, MARK.leap);
      for (const v of op.foes) m.set(v.at, MARK.foe);
    }
    for (const o of this.all.values()) { for (const i of o.leap >= 0 ? [o.leap] : o.path) m.set(i, MARK.path); if (o.skill && V.units[o.u] === u) m.set(o.at, MARK.area); }
    return [...m];
  }
  /** 서버에 보낼 모양 */
  send() { return [...this.all.values()].map((o) => ({ u: o.u, ...(o.leap >= 0 ? { leap: o.leap } : o.path.length ? { path: o.path } : {}), ...(o.skill ? { skill: o.skill, at: o.at } : o.hit >= 0 ? { hit: o.hit } : {}), ...(o.hold ? { hold: true } : {}) })); }
}
