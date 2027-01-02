// 대전의 규칙. 그림도 시계도 모르는 순수한 계산이라, 같은 씨앗과 같은 행동이면 어디서나 같은 결과가 나옵니다.
// 자리는 칸의 번호(y × n + x)로 적습니다.
import { rng, factor, KINDS } from './num.js';
import { SIZES, DIRS, createField, climb } from './field.js';
import { unit, bond, boost } from './unit.js';
import { SKILLS } from './skills.js';
import { look } from './sight.js';

/** 규칙의 판. 결과가 달라지게 고치면 올립니다. 판이 다른 화면과 서버는 대전을 시작하지 않습니다. */
export const RULES = '4';
const WALL = 10;                 // 영역의 내구도 = 10 + 저항
const GONE = -1;                 // 파괴된 칸
const LEAD = 3, LEAD_TURNS = 5;
export const other = (s) => 1 - s;

/** decks: 참가자별 [[소수의 번호, 레벨, 겹침], ...] */
export function createMatch({ pool, k, seed, decks }) {
  const F = createField(k, seed, decks.length);
  const M = {
    pool, F, turn: 0, phase: 'place', lead: decks.map(() => 0), result: null,
    units: [], own: new Int16Array(F.N), res: new Uint8Array(F.N), dur: new Uint8Array(F.N),
    seals: new Map(), soft: new Map(), veils: [],
  };
  decks.forEach((d, side) => d.slice(0, F.size.deck).forEach(([i, lv, st]) => {
    const b = unit(pool, i, lv, st);
    M.units.push({ ...b, id: M.units.length, side, full: b.hp, at: -1, alive: true, sum: 0, cells: new Set(), cool: 0, bits: bond(pool, i).bits });
  }));
  M.known = decks.map(() => ({ own: new Int16Array(F.N), res: new Uint8Array(F.N), dur: new Uint8Array(F.N), vis: new Uint8Array(F.N), met: new Set() }));
  return M;
}

export const team = (M, side) => M.units.filter((u) => u.side === side && u.alive);
/** 지금 위력: 바탕에 공명으로 오른 값을 더합니다. */
export const might = (u) => u.power + boost(u.skills.includes('choir') ? u.sum * SKILLS.choir.rate : u.sum);
export const punch = (u) => u.atk + (might(u) - u.power >> 1);
export const resist = (u) => Math.min(200, Math.round(might(u) * u.ratio * (u.skills.includes('root') ? SKILLS.root.rate : 1)));
export const moves = (F, u) => u.move * F.size.step;
export const rangeOf = (F, u) => (u.range === 1 ? 1 : Math.round(u.range * F.size.reach));
export const near = (n, a, b, r) => { const dx = (a % n) - (b % n), dy = Math.floor(a / n) - Math.floor(b / n); return dx * dx + dy * dy <= (r + 0.5) * (r + 0.5); };
const dist2 = (n, a, b) => { const dx = (a % n) - (b % n), dy = Math.floor(a / n) - Math.floor(b / n); return dx * dx + dy * dy; };
export const span = (F, v) => Math.round(v * F.size.sight);

/** 배치할 수 있는 칸인지. 0번 사람은 위쪽, 1번 사람은 아래쪽입니다. */
export const inZone = (F, side, i) => { if (F.zoneOwner) return F.zoneOwner[i] === side; const y = Math.floor(i / F.n); return i >= 0 && i < F.N && (side ? y >= F.n - F.size.depth : y < F.size.depth) && !F.hole[i]; };

/** 배치를 마칩니다. spots[side]는 { 유닛 id: 칸 }. 비었거나 잘못된 것은 무작위로 놓습니다. */
export function place(M, spots) {
  const { F } = M;
  const used = new Set();
  const r = rng(F.seed ^ 0x2545f491);
  const good = (u, i) => Number.isInteger(i) && inZone(F, u.side, i) && !used.has(i);
  for (const u of M.units) { const i = spots[u.side]?.[u.id]; if (good(u, i)) { u.at = i; used.add(i); } }
  for (const u of M.units) while (u.at < 0) { const i = F.zones ? F.zones[u.side][r.int(F.zones[u.side].length)] : (u.side ? (F.n - F.size.depth) * F.n : 0) + r.int(F.n * F.size.depth); if (good(u, i)) { u.at = i; used.add(i); } }
  M.phase = 'play'; M.turn = 1;
  for (const s of M.known.keys()) see(M, s);
}

const sideOf = (M, i) => { const o = M.own[i]; return o > 0 ? M.units[o - 1].side : -1; };
const sealed = (M, i) => M.seals.has(i);

/** 한쪽이 아는 것을 지금 보이는 만큼 새로 적습니다. */
function see(M, side) {
  const K = M.known[side];
  look(M.F, M.turn, team(M, side), (i) => sideOf(M, i) === side && !sealed(M, i), M.veils.filter((v) => v.side !== side), K.vis);
  for (let i = 0; i < M.F.N; i++) if (K.vis[i] || sideOf(M, i) === side || (K.own[i] > 0 && M.units[K.own[i] - 1].side === side)) {   // 내 영역이 어떻게 되었는지는 늘 압니다.
    K.own[i] = M.own[i]; K.res[i] = M.res[i]; K.dur[i] = M.dur[i]; }
  for (const u of M.units) if (u.side !== side && u.alive && K.vis[u.at]) K.met.add(u.id);
}

// ── 행동 ──

/** 걷는 길의 한 걸음. 낭떠러지의 모서리는 비스듬히 지날 수 없습니다. 안 되면 0 */
export function stepCost(F, a, b, gone, glide) {
  const { n, h, hole } = F;
  const ax = a % n, bx = b % n, ay = (a - ax) / n, by = (b - bx) / n;
  const dx = bx - ax, dy = by - ay;
  if (b < 0 || b >= F.N || Math.abs(dx) > 1 || Math.abs(dy) > 1 || a === b || hole[b] || gone(b)) return 0;
  if (dx && dy) { const p = ay * n + bx, q = by * n + ax; if (hole[p] || hole[q] || gone(p) || gone(q)) return 0; }
  return glide ? 1 : climb(h[a], h[b]);
}

/** 제곱합 도약으로 닿는 여덟 칸의 걸음 [a, b]. 필드보다 길면 같은 비율로 줄입니다. */
export function leapOf(F, u) {
  if (!u.leap) return null;
  const s = Math.max(1, Math.ceil(u.leap[1] / F.size.leap));
  const v = [Math.round(u.leap[0] / s), Math.round(u.leap[1] / s)];
  return v[1] > 1 || v[0] > 0 ? v : null;
}
/** 도약할 수 있는 칸인지. sees(i)는 그 칸이 보이는지 */
export function canLeap(F, u, to, sees, keyTest) {
  if (!(to >= 0 && to < F.N) || to === u.at || F.hole[to] || !sees(to)) return false;
  const dx = Math.abs((to % F.n) - (u.at % F.n)), dy = Math.abs(Math.floor(to / F.n) - Math.floor(u.at / F.n));
  const v = leapOf(F, u);
  if (v && ((dx === v[0] && dy === v[1]) || (dx === v[1] && dy === v[0]))) return true;
  return !!u.key && dist2(F.n, u.at, to) <= span(F, u.key.reach) ** 2 && keyTest(u.key.kind, F.num[to]);
}

export const keyTest = (kind, v) => KINDS[kind].test(v);

/** 받은 행동을 확인합니다. 어긋난 부분은 지우고, 그 유닛은 가만히 있습니다. */
export function check(M, side, orders) {
  const { F } = M;
  const K = M.known[side];
  const out = new Map();
  const gone = (i) => K.own[i] === GONE;
  for (const o of Array.isArray(orders) ? orders.slice(0, 64) : []) {
    const u = M.units[o?.u];
    if (!u || u.side !== side || !u.alive || out.has(u.id)) continue;
    const c = { u: u.id, path: [], leap: -1, hit: -1, skill: '', at: -1, hold: !!o.hold };
    if (Number.isInteger(o.leap) && canLeap(F, u, o.leap, (i) => K.vis[i], keyTest) && !gone(o.leap)) c.leap = o.leap;
    else if (Array.isArray(o.path)) {
      let left = moves(F, u), a = u.at;
      for (const b of o.path.slice(0, 64)) {
        const w = Number.isInteger(b) ? stepCost(F, a, b, gone, u.skills.includes('glide')) : 0;
        if (!w || w > left) break;
        left -= w; c.path.push(b); a = b;
      }
    }
    const skill = typeof o.skill === 'string' && u.skills.includes(o.skill) && SKILLS[o.skill].kind === 'active' ? SKILLS[o.skill] : null;
    if (skill && !u.cool && Number.isInteger(o.at) && o.at >= 0 && o.at < F.N && (F.players !== 3 || !F.hole[o.at]) && dist2(F.n, u.at, o.at) <= span(F, skill.reach) ** 2 && K.vis[o.at]) { c.skill = o.skill; c.at = o.at; }
    const t = M.units[o.hit];
    if (!c.skill && Number.isInteger(o.hit) && t && t.side !== side && t.alive && K.vis[t.at]) c.hit = t.id;
    out.set(u.id, c);
  }
  return out;
}

// ── 한 턴 풀기 ──

function release(M, i) {
  const o = M.own[i];
  if (o > 0) { const u = M.units[o - 1]; u.cells.delete(i); if (!sealed(M, i)) u.sum -= u.bits[M.F.num[i]]; M.seals.delete(i); }
}
function take(M, u, i) {
  release(M, i);
  M.own[i] = u.id + 1;
  M.res[i] = resist(u);
  M.dur[i] = WALL + M.res[i];
  u.cells.add(i);
  u.sum += u.bits[M.F.num[i]];
}
/** 그 칸을 얻는 데 필요한 값 */
export const need = (str, res, soft, owned) => (soft ? str >> 1 : str) + (owned ? res : 0);
const wants = (M, i) => need(M.F.str[i], M.res[i], M.soft.has(i), M.own[i] > 0);
const open = (M, u, i) => !M.F.hole[i] && M.own[i] !== GONE && sideOf(M, i) !== u.side && !(sealed(M, i));

/** orders: 참가자별 행동. 대전을 한 턴 나아가게 하고, 일어난 일을 돌려줍니다. */
export function resolve(M, orders) {
  const { F } = M;
  const { n } = F;
  if (M.known.length > 2) M.contenders = [...M.known.keys()].filter((s) => team(M, s).length);
  const before = M.known.map((K) => K.vis.slice());
  const was = M.known.map((K) => ({ own: K.own.slice(), res: K.res.slice(), dur: K.dur.slice() }));
  const acts = new Map(M.known.flatMap((_, s) => [...check(M, s, orders[s])]));
  const ev = { turn: M.turn, prep: [], ticks: [], cast: [], hits: [], dead: [], start: M.units.map((u) => u.at) };
  const act = (u) => acts.get(u.id);
  const live = () => M.units.filter((u) => u.alive);
  const disc = (c, r, f) => { const x = c % n, y = (c - x) / n; for (let b = Math.max(0, y - r); b <= Math.min(n - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(n - 1, x + r); a++) if ((a - x) * (a - x) + (b - y) * (b - y) <= r * r + 0.5) f(b * n + a); };

  // 1. 준비하는 능력
  for (const u of live()) {
    const o = act(u);
    if (!o?.skill || !['seal', 'sieve', 'veil', 'mend'].includes(o.skill)) continue;
    const S = SKILLS[o.skill];
    const r = span(F, S.wide), until = M.turn + S.turns - 1, cells = [];
    if (o.skill === 'seal') disc(o.at, r, (i) => { if (sideOf(M, i) !== u.side || sealed(M, i)) return; const w = M.units[M.own[i] - 1]; w.sum -= w.bits[F.num[i]]; M.seals.set(i, until); cells.push(i); });
    if (o.skill === 'sieve') { const p = (factor(F.num[o.at])[0] || [1])[0]; if (p > 1) disc(o.at, r, (i) => { if (F.num[i] % p === 0 && !F.hole[i]) { M.soft.set(i, until); cells.push(i); } }); }
    if (o.skill === 'veil') M.veils.push({ x: o.at % n, y: Math.floor(o.at / n), r, side: u.side, until });
    if (o.skill === 'mend') disc(o.at, r, (i) => { if (M.own[i] === GONE) { M.own[i] = 0; M.res[i] = M.dur[i] = 0; cells.push(i); } });
    u.cool = S.wait + 1;
    ev.prep.push({ u: u.id, skill: o.skill, at: o.at, r, cells });
  }

  // 2. 공격. 턴이 시작된 자리에서 모두 동시에 합니다. 여기서 쓰러진 유닛은 움직이지 못합니다.
  const eyes = M.known.map((_, s) => look(F, M.turn, team(M, s), (i) => sideOf(M, i) === s && !sealed(M, i), M.veils.filter((v) => v.side !== s)));
  const blows = [];
  for (const u of live()) {
    const o = act(u);
    if (o?.skill === 'burst') {
      const r = span(F, SKILLS.burst.wide);
      for (const v of live()) if (v.side !== u.side && dist2(n, o.at, v.at) <= r * r + 0.5) blows.push([u, v, Math.round(punch(u) * SKILLS.burst.rate)]);
      u.cool = SKILLS.burst.wait + 1;
      ev.cast.push({ u: u.id, skill: 'burst', at: o.at, r, cells: [] });
      continue;
    }
    if (o?.skill || o?.hold) continue;
    const r = rangeOf(F, u);
    const can = live().filter((v) => v.side !== u.side && near(n, u.at, v.at, r) && eyes[u.side][v.at]);
    if (!can.length) continue;
    const v = can.find((x) => x.id === o?.hit) || can.sort((a, b) => a.hp - b.hp || a.id - b.id)[0];
    blows.push([u, v, punch(u)]);
  }
  for (const [u, v, dmg] of blows) {
    const e = { from: u.id, to: v.id, dmg, cells: [], hp: 0, back: 0, a: u.at, b: v.at };
    wound(M, v, dmg, e);
    if (v.skills.includes('mirror')) { e.back = Math.round(dmg * SKILLS.mirror.rate); u.hp -= e.back; }
    ev.hits.push(e);
  }
  for (const u of live()) if (u.hp <= 0) { u.hp = 0; u.alive = false; ev.dead.push(u.id); }

  // 3. 이동. 모두 한 걸음씩 동시에 걷습니다.
  const at = new Map(live().map((u) => [u.at, u]));
  const plan = new Map();
  for (const u of live()) { const o = act(u); if (!o) continue; if (o.leap >= 0) plan.set(u, { list: [o.leap], leap: true }); else if (o.path.length) plan.set(u, { list: o.path, leap: false }); }
  for (let t = 0; plan.size; t++) {
    const tick = { moves: [], caps: [], stops: [] };
    const go = new Map();
    for (const [u, p] of plan) {
      const to = p.list[t];
      if (to === undefined) { plan.delete(u); continue; }
      const shut = M.own[to] === GONE || F.hole[to] || (sealed(M, to) && sideOf(M, to) !== u.side) || (!p.leap && !stepCost(F, u.at, to, (i) => M.own[i] === GONE, true));
      if (shut) { plan.delete(u); tick.stops.push(u.id); } else go.set(u, to);
    }
    const stop = (u) => { go.delete(u); plan.delete(u); tick.stops.push(u.id); };
    // 같은 칸을 노리면 위력이 높은 쪽만 들어갑니다. 같은 편끼리는 먼저 편성한 쪽이 들어갑니다.
    const rush = new Map();
    for (const [u, to] of go) rush.set(to, [...(rush.get(to) || []), u]);
    for (const list of rush.values()) {
      if (list.length < 2) continue;
      const top = Math.max(...list.map(might));
      const win = list.filter((u) => might(u) === top);
      const keep = win.every((u) => u.side === win[0].side) ? win[0] : null;
      for (const u of list) if (u !== keep) stop(u);
    }
    // 자리를 바꾸려는 두 적은 부딪혀 멈춥니다.
    for (const [u, to] of [...go]) { const v = at.get(to); if (v && v.side !== u.side && go.get(v) === u.at && go.has(u)) { stop(u); stop(v); } }
    // 비켜나지 않는 유닛이 있는 칸에는 들어갈 수 없습니다.
    for (let again = true; again;) { again = false; for (const [u, to] of [...go]) { const v = at.get(to); if (v && v !== u && !go.has(v)) { stop(u); again = true; } } }
    for (const u of go.keys()) at.delete(u.at);
    for (const [u, to] of go) { tick.moves.push([u.id, u.at, to]); u.at = to; at.set(to, u); }
    grab(M, [...go.keys()].map((u) => [u, u.at, 1]), tick.caps);
    if (tick.moves.length || tick.stops.length) ev.ticks.push(tick);
  }

  // 4. 멈춘 자리에서 한 번 더 봅니다. 멀리서 얻는 능력도 이때 풀립니다.
  const tries = [];
  for (const u of live()) {
    tries.push([u, u.at, 1]);
    if (u.skills.includes('echo')) for (let d = 0; d < 4; d++) { const x = (u.at % n) + DIRS[d][0], y = Math.floor(u.at / n) + DIRS[d][1]; if (x >= 0 && y >= 0 && x < n && y < n) tries.push([u, y * n + x, SKILLS.echo.rate]); }
    const o = act(u);
    if (o?.skill === 'cast') {
      const S = SKILLS.cast;
      const cells = [];
      disc(o.at, span(F, S.wide), (i) => { cells.push(i); tries.push([u, i, Math.max(0.3, 1 - (S.fade * Math.sqrt(dist2(n, u.at, i))) / F.size.sight)]); });
      u.cool = S.wait + 1;
      ev.cast.push({ u: u.id, skill: 'cast', at: o.at, r: span(F, S.wide), cells });
    }
  }
  const last = { moves: [], caps: [], stops: [] };
  grab(M, tries, last.caps);
  if (last.caps.length) ev.ticks.push(last);

  // 5. 정리
  for (const u of live()) if (u.cool) u.cool--;
  for (const [i, t] of [...M.seals]) if (t <= M.turn) { M.seals.delete(i); if (M.own[i] > 0) { const w = M.units[M.own[i] - 1]; w.sum += w.bits[F.num[i]]; } }
  for (const [i, t] of [...M.soft]) if (t <= M.turn) M.soft.delete(i);
  M.veils = M.veils.filter((v) => v.until > M.turn);
  M.turn++;
  for (const s of M.known.keys()) see(M, s);
  judge(M);
  ev.seen = before.map((b, s) => { const v = M.known[s].vis; const o = b; for (let i = 0; i < o.length; i++) o[i] |= v[i] | eyes[s][i]; return o; });
  // 보이는 칸을 스쳐 지나갔거나 거기서 무언가를 한 상대는 누구인지 알게 됩니다.
  for (const s of M.known.keys()) {
    const meet = (id, ...l) => { if (M.units[id].side !== s && l.some((i) => i >= 0 && ev.seen[s][i])) M.known[s].met.add(id); };
    for (const t of ev.ticks) { for (const [id, a, b] of t.moves) meet(id, a, b); for (const [i, id] of t.caps) meet(id, i); for (const id of t.stops) meet(id, M.units[id].at); }
    for (const p of [...ev.prep, ...ev.cast]) meet(p.u, p.at);
    for (const h of ev.hits) { meet(h.from, h.a); meet(h.to, h.b); }
    for (const id of ev.dead) meet(id, M.units[id].at);
  }
  ev.diff = M.known.map((K, s) => { const d = []; const w = was[s]; for (let i = 0; i < F.N; i++) if (K.own[i] !== w.own[i] || K.res[i] !== w.res[i] || K.dur[i] !== w.dur[i]) d.push(i, K.own[i], K.res[i], K.dur[i]); return d; });
  return ev;
}

/** 여러 유닛이 한꺼번에 칸을 얻으려 합니다. 견줄 때는 모두 시작할 때의 위력을 씁니다. */
function grab(M, tries, caps) {
  const best = new Map();
  for (const [u, i, rate] of tries) {
    if (!open(M, u, i)) continue;
    const p = Math.floor(might(u) * rate);
    if (p < wants(M, i)) continue;
    const b = best.get(i);
    if (!b) best.set(i, { u, p, tie: false });
    else if (p > b.p) best.set(i, { u, p, tie: false });
    else if (p === b.p && b.u.side !== u.side) b.tie = true;     // 비기면 아무도 얻지 못합니다.
  }
  for (const [i, { u, tie }] of best) if (!tie) { caps.push([i, u.id, M.own[i]]); take(M, u, i); }
}

/** 피해: 저항이 낮은 영역부터 내구도를 깎고, 영역이 없으면 체력을 깎습니다. */
function wound(M, v, dmg, e) {
  const { n } = M.F;
  const list = [...v.cells].filter((i) => !sealed(M, i));
  if (!list.length) { v.hp -= dmg; e.hp = dmg; return; }
  list.sort((a, b) => M.res[a] - M.res[b] || dist2(n, b, v.at) - dist2(n, a, v.at) || a - b);
  for (const i of list) {
    if (dmg <= 0) break;
    const d = Math.min(dmg, M.dur[i]);
    dmg -= d;
    M.dur[i] -= d;
    if (!M.dur[i]) { release(M, i); M.own[i] = GONE; M.res[i] = 0; }
    e.cells.push([i, M.dur[i]]);
  }
}

/** 영역 점수: 한 칸에 1, 명소는 5 */
export const score = (M, side) => { let t = 0; for (let i = 0; i < M.F.N; i++) if (sideOf(M, i) === side) t += M.F.land[i] ? 5 : 1; return t; };

export const eliminated = (M) => [...M.known.keys()].filter((s) => !team(M, s).length);

function standings(M) {
  const teams = M.known.map((_, s) => team(M, s));
  return { score: teams.map((_, s) => score(M, s)), left: teams.map((l) => l.length),
    hp: teams.map((l) => l.reduce((t, u) => t + u.hp, 0)) };
}

function judge(M) {
  const stats = standings(M), { score: S, hp, left } = stats;
  const remaining = [...left.keys()].filter((s) => left[s]);
  const end = (win, why, tied) => {
    M.phase = 'over';
    M.result = { win, why, ...stats, ...(win < 0 && tied && left.length > 2 ? { tied } : {}) };
  };
  if (remaining.length <= 1) return end(remaining[0] ?? -1, 'wipe', M.contenders);
  for (const s of remaining) {
    const ahead = S[s] > 20 && remaining.every((t) => t === s || S[s] >= LEAD * S[t]);
    M.lead[s] = ahead ? M.lead[s] + 1 : 0;
    if (M.turn > M.F.size.turns / 2 && M.lead[s] >= LEAD_TURNS) return end(s, 'lead');
  }
  if (M.turn > M.F.size.turns) {
    const [first] = remaining.sort((a, b) => S[b] - S[a] || hp[b] - hp[a]);
    const tied = remaining.filter((s) => S[s] === S[first] && hp[s] === hp[first]);
    return end(tied.length === 1 ? first : -1, 'time', tied);
  }
}

/** 기권과 시간 초과는 해당 진영만 탈락시킵니다. 이번 턴의 나머지 행동은 한 번만 풉니다. */
export function withdraw(M, sides, why = 'resign') {
  const playing = [...M.known.keys()].filter((s) => team(M, s).length);
  for (const u of M.units) if (sides.includes(u.side)) { u.alive = false; u.hp = 0; }
  const left = playing.filter((s) => !sides.includes(s));
  if (left.length <= 1) {
    M.phase = 'over';
    M.result = { win: left[0] ?? -1, why, ...standings(M), ...(!left.length ? { tied: playing } : {}) };
  }
}

export function resign(M, side) {
  if (M.known.length > 2) return withdraw(M, [side]);
  M.phase = 'over';
  M.result = { win: other(side), why: 'resign', ...standings(M) };
}
export { SIZES, SKILLS };
