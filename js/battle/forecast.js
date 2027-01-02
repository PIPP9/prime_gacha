// 이번 턴의 예상. 내가 정한 행동만 규칙(match.js의 resolve)과 같은 순서로 풀어, 칸마다 그 순간의 위력으로 얻을 수 있는지 봅니다.
// 지나는 길에 얻은 칸이 위력을 올려 주므로, 턴이 시작될 때의 위력만 보고 말하면 틀립니다.
// 상대의 행동은 알 수 없으니 셈에 넣지 않습니다. tests/forecast.test.mjs가 실제 턴과 견줍니다.
import { might, resist, need, span } from './rules/match.js';
import { SKILLS } from './rules/skills.js';
import { factor } from './rules/num.js';
import { DIRS } from './rules/field.js';

/** 공명의 합이 sum일 때 그 유닛의 위력 */
export const mightAt = (u, sum) => might({ power: u.power, skills: u.skills, sum });
export const SHORT = 6;                       // 걸음이 이보다 많으면 길을 다 따지지 않고 가장 짧은 길로 봅니다.

export class Forecast {
  /** list: 내 행동들 (Orders의 모양) */
  constructor(V, list = []) {
    this.V = V;
    this.own = new Map(); this.res = new Map();             // 이번 턴에 달라지는 칸만 적습니다.
    this.soft = new Set(V.soft.keys()); this.shut = new Set(V.seals.keys());
    this.got = new Map();                                   // 칸 → 얻는 유닛의 id
    this.tries = new Map();                                 // 'id:칸' → { have, need, far }
    this.S = new Map(V.team.map((u) => [u.id, { u, id: u.id, at: u.at, power: u.power, skills: u.skills, ratio: u.ratio, bits: u.bond.bits, sum: u.sum }]));
    this.list = [...list].filter((o) => this.S.has(o.u)).sort((a, b) => a.u - b.u);
    this.#prep();
    this.start = new Map([...this.S].map(([id, s]) => [id, s.sum]));
    this.#move();
    this.#stop();
  }
  #own(i) { return this.own.has(i) ? this.own.get(i) : this.V.own[i]; }
  #mine(i) { const o = this.#own(i); return o > 0 && this.V.units[o - 1]?.side === this.V.side; }
  #disc(c, r, f) { const { n } = this.V.F, x = c % n, y = (c - x) / n; for (let b = Math.max(0, y - r); b <= Math.min(n - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(n - 1, x + r); a++) if ((a - x) ** 2 + (b - y) ** 2 <= r * r + 0.5) f(b * n + a); }
  /** 이번 턴에 그 칸을 얻는 데 필요한 위력 */
  need(i) { const { V } = this; return need(V.F.str[i], this.res.has(i) ? this.res.get(i) : V.res[i], this.soft.has(i), this.#own(i) > 0); }
  open(i) { return !this.V.F.hole[i] && this.#own(i) !== -1 && !this.#mine(i) && !this.shut.has(i); }

  /** 봉인, 거르기, 복원은 이동보다 먼저 걸립니다. */
  #prep() {
    const { V } = this, { F } = V;
    for (const o of this.list) {
      const S = SKILLS[o.skill];
      if (!S || S.kind !== 'active') continue;
      const r = span(F, S.wide);
      if (o.skill === 'seal') this.#disc(o.at, r, (i) => { if (!this.#mine(i) || this.shut.has(i)) return; const w = this.S.get(this.#own(i) - 1); if (w) w.sum -= w.bits[F.num[i]]; this.shut.add(i); });
      if (o.skill === 'sieve') { const p = (factor(F.num[o.at])[0] || [1])[0]; if (p > 1) this.#disc(o.at, r, (i) => { if (F.num[i] % p === 0 && !F.hole[i]) this.soft.add(i); }); }
      if (o.skill === 'mend') this.#disc(o.at, r, (i) => { if (this.#own(i) === -1) { this.own.set(i, 0); this.res.set(i, 0); } });
    }
  }
  #move() {
    const { V } = this;
    const at = new Map([...this.S.values()].map((s) => [s.at, s]));
    const block = new Set(V.enemies.map((v) => v.at));
    const plan = new Map();
    for (const o of this.list) { const s = this.S.get(o.u); if (o.leap >= 0) plan.set(s, [o.leap]); else if (o.path?.length) plan.set(s, o.path); }
    for (let t = 0; plan.size; t++) {
      const go = new Map();
      for (const [s, path] of plan) { const to = path[t]; if (to === undefined || block.has(to) || this.#own(to) === -1 || (this.shut.has(to) && !this.#mine(to))) plan.delete(s); else go.set(s, to); }
      const stop = (s) => { go.delete(s); plan.delete(s); };
      // 같은 편끼리 한 칸에 몰리면 위력이 높은 쪽, 같으면 먼저 편성한 쪽이 들어갑니다.
      const rush = new Map();
      for (const [s, to] of go) rush.set(to, [...(rush.get(to) || []), s]);
      for (const l of rush.values()) if (l.length > 1) { const top = Math.max(...l.map(might)), keep = l.find((s) => might(s) === top); for (const s of l) if (s !== keep) stop(s); }
      for (let again = true; again;) { again = false; for (const [s, to] of [...go]) { const v = at.get(to); if (v && v !== s && !go.has(v)) { stop(s); again = true; } } }
      for (const s of go.keys()) at.delete(s.at);
      for (const [s, to] of go) { s.at = to; at.set(to, s); }
      this.#grab([...go.keys()].map((s) => [s, s.at, 1]));
    }
  }
  #stop() {
    const { V } = this, { F } = V, { n } = F, tries = [];
    const todo = new Map(this.list.map((o) => [o.u, o]));
    for (const s of this.S.values()) {
      tries.push([s, s.at, 1]);
      const x = s.at % n, y = (s.at - x) / n;
      if (s.skills.includes('echo')) for (let d = 0; d < 4; d++) { const a = x + DIRS[d][0], b = y + DIRS[d][1]; if (a >= 0 && b >= 0 && a < n && b < n) tries.push([s, b * n + a, SKILLS.echo.rate, 1]); }
      const o = todo.get(s.id);
      if (o?.skill === 'cast') this.#disc(o.at, span(F, SKILLS.cast.wide), (i) => tries.push([s, i, Math.max(0.3, 1 - (SKILLS.cast.fade * Math.hypot((i % n) - x, Math.floor(i / n) - y)) / F.size.sight), 1]));
    }
    this.#grab(tries);
  }
  #grab(tries) {
    const best = new Map();
    for (const [s, i, rate, far] of tries) {
      if (!this.open(i)) continue;
      const have = Math.floor(might(s) * rate), want = this.need(i), key = `${s.id}:${i}`, old = this.tries.get(key);
      if (!old || have - want > old.have - old.need) this.tries.set(key, { have, need: want, far: !!far, sum: s.sum });
      if (have < want) continue;
      const b = best.get(i);
      if (!b || have > b.have) best.set(i, { s, have });
    }
    for (const [i, { s }] of best) { this.own.set(i, s.id + 1); this.res.set(i, resist(s)); this.got.set(i, s.id); s.sum += s.bits[this.V.F.num[i]]; }
  }
  try(u, i) { return this.tries.get(`${u.id}:${i}`); }
  /** 그 행동을 모두 마쳤을 때의 위력 */
  end(u) { return mightAt(u, this.S.get(u.id)?.sum ?? u.sum); }

  /** a에서 left걸음 안에 닿는 칸마다: 가는 길에 가장 많이 얻는 길과, 도착할 때의 위력. Map(칸 → { path, have, take, sum })
   *  before: 거기까지 오는 동안 이미 얻은 칸. walk: View.walk의 결과 */
  reach(u, a, left, walk, before = []) {
    const { V } = this, { F } = V, { n } = F, bits = u.bond.bits;
    const held = new Set();
    let sum0 = this.start.get(u.id) ?? u.sum;
    const claim = (i, sum) => (!held.has(i) && this.#free(u, i) && mightAt(u, sum) >= this.#raw(i));
    for (const i of before) if (claim(i, sum0)) { held.add(i); sum0 += bits[F.num[i]]; }
    const out = new Map();
    if (left > SHORT) {
      // 먼 길은 가장 짧은 길을 따라가며 셉니다.
      const go = (i) => {
        if (out.has(i)) return out.get(i);
        const from = walk.get(i).from, p = from >= 0 && from !== a ? go(from) : { sum: sum0 };
        const take = claim(i, p.sum), r = { have: mightAt(u, p.sum), take, sum: p.sum + (take ? bits[F.num[i]] : 0), at: p.sum };
        out.set(i, r);
        return r;
      };
      for (const i of walk.keys()) go(i);
      return out;
    }
    const seen = new Set([a]), path = [], rank = new Map();
    const go = (at, rest, sum, g, c) => {
      const x = at % n;
      for (const d of [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1]) {
        const i = at + d;
        if (seen.has(i) || !walk.has(i)) continue;
        const w = V.cost(u, at, i);
        if (!w || w > rest || Math.abs((i % n) - x) > 1) continue;
        const take = claim(i, sum), s2 = sum + (take ? bits[F.num[i]] : 0), g2 = g + (take ? 1 + (F.land[i] ? 4 : 0) + bits[F.num[i]] / 500 : 0), c2 = c + w;
        seen.add(i); path.push(i);
        const b = rank.get(i);
        if (!b || g2 > b.g + 1e-6 || (g2 > b.g - 1e-6 && c2 < b.c)) { rank.set(i, { g: g2, c: c2 }); out.set(i, { path: [...path], have: mightAt(u, sum), take, sum: s2, at: sum }); }
        if (w < rest) go(i, rest - w, s2, g2, c2);
        path.pop(); seen.delete(i);
      }
    };
    go(a, left, sum0, 0, 0);
    return out;
  }
  // reach는 다른 소수가 이번에 얻을 칸을 아직 모르는 채로 봅니다. 그래서 턴이 시작된 모습에 준비하는 능력만 더해 견줍니다.
  #free(u, i) { const { V } = this; return !V.F.hole[i] && !(V.own[i] === -1 && this.own.get(i) !== 0) && !V.mine(i) && !this.shut.has(i); }
  #raw(i) { const { V } = this; return need(V.F.str[i], V.res[i], this.soft.has(i), V.own[i] > 0); }
}
