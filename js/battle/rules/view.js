// 한쪽이 보는 대전. 화면과 자동 상대는 이것만 보고, 서버는 이것만 보냅니다. 숨겨진 것은 처음부터 들어 있지 않습니다.
import { unit, bond, GROW_2 } from './unit.js';
import { createField } from './field.js';
import { eliminated, score, near, inZone, need, stepCost, canLeap, keyTest, might, moves, span, other, RULES } from './match.js';
import { look } from './sight.js';
import { SKILLS } from './skills.js';

const spec = (u) => [u.id, u.side, u.i, u.lv, u.st];

/** 처음 한 번 보내는 것: 내 덱과 필드의 씨앗. 상대 덱은 만나기 전까지 수만 알려 줍니다. */
export function intro(M, side) {
  const { k, seed, players } = M.F;
  const mine = M.units.filter((u) => u.side === side).map(spec);
  const d = { v: RULES, k, seed, side, mine, foes: M.units.length - mine.length };
  if (players > 2) {
    d.players = players;
    d.counts = M.known.map((_, s) => M.units.filter((u) => u.side === s).length);
  }
  return d;
}

/** 지금 보이는 상태. cells가 있으면 달라진 칸만, 없으면 아는 칸 전부입니다. */
export function report(M, side, ev = null) {
  const K = M.known[side];
  const { F } = M;
  const out = F.players > 2 ? eliminated(M) : [];
  const draw = M.result?.win < 0 && (!M.result.tied || M.result.tied.includes(side));
  let cells = ev?.diff[side];
  if (!cells) { cells = []; for (let i = 0; i < F.N; i++) if (K.own[i]) cells.push(i, K.own[i], K.res[i], K.dur[i]); }
  const mine = (i) => K.own[i] > 0 && M.units[K.own[i] - 1].side === side;
  return {
    turn: M.turn, phase: M.phase, full: !ev, cells,
    units: M.units.filter((u) => u.side === side || K.met.has(u.id)).map((u) => {
      const seen = u.side === side || (u.alive && K.vis[u.at]);
      return { s: spec(u), alive: u.alive || (u.side !== side && !seen && !(ev?.dead.includes(u.id) && ev.seen[side][u.at]) && !out.includes(u.side) && !M.result), at: seen ? u.at : -1, hp: seen ? u.hp : -1, ...(u.side === side ? { sum: u.sum, cool: u.cool } : seen ? { up: might(u) - u.power } : {}) };
    }),
    seals: [...M.seals].filter(([i]) => K.vis[i] || mine(i)), soft: [...M.soft].filter(([i]) => K.vis[i]),
    veils: M.veils.map((v) => [v.x, v.y, v.r, v.side, v.until]),
    ...(F.players > 2 ? { out } : {}),
    score: M.result ? [M.result.score[side], ...M.result.score.filter((_, s) => s !== side)] : [score(M, side), -1],
    result: M.result && { ...M.result, ...(F.players > 2 ? { winner: M.result.win } : {}), win: draw ? -1 : M.result.win === side ? 1 : 0 },
    events: ev && hide(M, side, ev),
  };
}

/** 그 턴에 볼 수 있던 일만 남깁니다. */
function hide(M, side, ev) {
  const S = ev.seen[side];
  const my = (id) => M.units[id].side === side;
  const sees = (i) => i >= 0 && !!S[i];
  return {
    turn: ev.turn,
    prep: ev.prep.filter((p) => my(p.u) || sees(p.at)).map((p) => ({ ...p, cells: p.cells.filter((i) => my(p.u) || sees(i)) })),
    ticks: ev.ticks.map((t) => ({ moves: t.moves.filter(([id, a, b]) => my(id) || sees(a) || sees(b)), caps: t.caps.filter(([i, id]) => my(id) || sees(i)), stops: t.stops.filter((id) => my(id) || sees(M.units[id].at)) })),
    cast: ev.cast.filter((p) => my(p.u) || sees(p.at)),
    hits: ev.hits.filter((h) => my(h.from) || my(h.to) || (sees(h.a) && sees(h.b))).map((h) => ({ ...h, from: my(h.from) || sees(h.a) ? h.from : -1, a: my(h.from) || sees(h.a) ? h.a : -1, cells: h.cells.filter(([i]) => my(h.to) || sees(i)) })),
    dead: ev.dead.filter((id) => my(id) || sees(M.units[id].at)),
  };
}

/** 받은 것으로 화면의 상태를 이어 갑니다. */
export class View {
  constructor(pool, d, field = null) {
    this.pool = pool;
    this.grow = d.v ? undefined : GROW_2;      // 옛 심판은 판을 적어 보내지 않습니다.
    this.F = field || createField(d.k, d.seed, d.players);
    this.owners = d.counts?.flatMap((count, s) => Array(count).fill(s));
    this.out = [];
    this.side = d.side;
    this.foes = d.foes;
    const { N } = this.F;
    Object.assign(this, { own: new Int16Array(N), res: new Uint8Array(N), dur: new Uint8Array(N), vis: new Uint8Array(N), seals: new Map(), soft: new Map(), veils: [], units: [], turn: 0, phase: 'place', score: [0, -1], result: null });
    for (const s of d.mine) this.#unit(s);
  }
  #unit(s) {
    const [id, side, i, lv, st] = s;
    if (this.units[id]) return this.units[id];
    const b = unit(this.pool, i, lv, st, this.grow);
    return (this.units[id] = { ...b, id, side, full: b.hp, at: -1, alive: true, sum: 0, cool: 0, last: -1, bond: bond(this.pool, i) });
  }
  /** 이번에 처음 만난 상대를 미리 알아 둡니다. */
  meet(d) { for (const x of d.units) this.#unit(x.s); }
  apply(d) {
    this.out = d.out || [];
    if (d.full) { this.own.fill(0); this.res.fill(0); this.dur.fill(0); }
    for (let p = 0; p < d.cells.length; p += 4) { const i = d.cells[p]; this.own[i] = d.cells[p + 1]; this.res[i] = d.cells[p + 2]; this.dur[i] = d.cells[p + 3]; }
    for (const x of d.units) {
      const u = this.#unit(x.s);
      u.alive = x.alive; u.at = x.alive ? x.at : -1;
      if (x.at >= 0) u.last = x.at;
      if (x.hp >= 0) u.hp = x.hp;
      if (x.sum !== undefined) { u.sum = x.sum; u.cool = x.cool; } else if (x.up !== undefined) u.up = x.up;
    }
    Object.assign(this, { turn: d.turn, phase: d.phase, score: d.score, result: d.result, seals: new Map(d.seals), soft: new Map(d.soft), veils: d.veils.map(([x, y, r, side, until]) => ({ x, y, r, side, until })) });
    this.light();
  }
  /** 내 시야를 다시 셉니다. */
  light() { if (this.turn) look(this.F, this.turn, this.team, (i) => this.mine(i) && !this.seals.has(i), this.veils.filter((v) => v.side !== this.side), this.vis); }

  get team() { return this.units.filter((u) => u && u.side === this.side && u.alive && u.at >= 0); }
  get enemies() { return this.units.filter((u) => u && u.side !== this.side && u.alive && u.at >= 0); }
  sideAt(i) { const o = this.own[i]; return o > 0 ? (this.units[o - 1]?.side ?? this.owners?.[o - 1] ?? other(this.side)) : -1; }
  mine(i) { return this.own[i] > 0 && this.units[this.own[i] - 1]?.side === this.side; }
  gone(i) { return this.own[i] === -1; }
  zone(i) { return inZone(this.F, this.side, i); }
  power(u) { return u.up === undefined ? might(u) : u.power + u.up; }
  /** 칸의 지금 값: 단단함에 저항까지 */
  worth(i) { return need(this.F.str[i], this.res[i], this.soft.has(i), this.own[i] > 0); }
  canTake(u, i, rate = 1) { return !this.F.hole[i] && !this.gone(i) && !this.mine(i) && !this.seals.has(i) && Math.floor(this.power(u) * rate) >= this.worth(i); }

  /** 걸어서 닿는 칸. Map(칸 → { cost, from }) */
  walk(u, from = u.at, left = moves(this.F, u)) {
    const { F } = this;
    const glide = u.skills.includes('glide');
    const gone = (i) => this.own[i] === -1;
    const at = new Map([[from, { cost: 0, from: -1 }]]);
    const taken = new Set(this.units.filter((v) => v && v !== u && v.alive && v.at >= 0).map((v) => v.at));
    const rows = Array.from({ length: left + 1 }, () => []);
    rows[0].push(from);
    for (let c = 0; c < left; c++) for (const a of rows[c]) {
      if (at.get(a).cost !== c) continue;
      const x = a % F.n;
      for (const d of [1, -1, F.n, -F.n, F.n + 1, F.n - 1, -F.n + 1, -F.n - 1]) {
        const b = a + d;
        if (b < 0 || b >= F.N || Math.abs((b % F.n) - x) > 1 || taken.has(b)) continue;
        if (this.seals.has(b) && !this.mine(b)) continue;
        const w = stepCost(F, a, b, gone, glide);
        if (!w || c + w > left) continue;
        const o = at.get(b);
        if (o && o.cost <= c + w) continue;
        at.set(b, { cost: c + w, from: a });
        rows[c + w].push(b);
      }
    }
    at.delete(from);
    return at;
  }
  cost(u, a, b) { return stepCost(this.F, a, b, (i) => this.own[i] === -1, u.skills.includes('glide')); }
  route(map, to) { const out = []; for (let i = to; map.has(i); i = map.get(i).from) out.unshift(i); return out; }
  /** 도약으로 닿는 칸 */
  jumps(u) {
    const { F } = this;
    if (!u.leap && !u.key) return [];
    const taken = new Set(this.units.filter((v) => v && v.alive && v.at >= 0).map((v) => v.at));
    const R = Math.max(F.size.leap, u.key ? span(F, u.key.reach) : 0);
    const x = u.at % F.n, y = Math.floor(u.at / F.n), out = [];
    for (let b = Math.max(0, y - R); b <= Math.min(F.n - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(F.n - 1, x + R); a++) { const i = b * F.n + a; if (!taken.has(i) && !this.gone(i) && canLeap(F, u, i, (k) => this.vis[k], keyTest) && !(this.seals.has(i) && !this.mine(i))) out.push(i); }
    return out;
  }
  inReach(a, b, r) { return near(this.F.n, a, b, r); }
  skillReach(id) { return span(this.F, SKILLS[id].reach); }
}
