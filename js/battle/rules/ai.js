// 자동으로 두는 상대. 사람과 똑같이 자기 쪽에서 보이는 것만 보고 둡니다.
import { rng, factor } from './num.js';
import { moves, rangeOf, punch, span } from './match.js';
import { boost } from './unit.js';
import { SKILLS } from './skills.js';

/** 배치: 앞줄 가까이에 고르게 벌려 놓습니다. */
export function deploy(V, seed = 1, keep = false) {
  const { F, side } = V;
  const r = rng(seed * 7 + side);
  const mine = V.units.filter((u) => u && u.side === side);
  const out = {};
  const used = new Set();
  if (keep) for (const u of mine) if (V.zone(u.at)) { used.add(u.at); out[u.id] = u.at; }
  if (F.zones) {
    const [cx, cy] = F.center || [(F.n - 1) / 2, (F.n - 1) / 2];
    const distance = (i) => Math.hypot(i % F.n - cx, Math.floor(i / F.n) - cy);
    const free = F.zones[side].filter((i) => !used.has(i)).sort((a, b) => distance(a) - distance(b));
    for (const u of mine) if (out[u.id] === undefined) {
      const back = u.role === 2 ? Math.floor(free.length / 3) : 0;
      const [i] = free.splice(back + r.int(Math.min(free.length - back, mine.length * 2)), 1);
      out[u.id] = i;
    }
    return out;
  }
  mine.forEach((u, k) => {
    if (out[u.id] !== undefined) return;
    for (let t = 0; t < 200; t++) {
      const x = Math.min(F.n - 1, Math.max(0, Math.round(((k + 0.5) / mine.length) * F.n + (r.real() - 0.5) * (4 + t))));
      const back = u.role === 2 ? 2 : r.int(2);
      const d = Math.max(0, F.size.depth - 1 - back - (t >> 3));
      const i = (side ? F.n - 1 - d : d) * F.n + x;
      if (V.zone(i) && !used.has(i)) { used.add(i); out[u.id] = i; return; }
    }
    for (let i = 0; i < F.N; i++) if (V.zone(i) && !used.has(i)) { used.add(i); out[u.id] = i; break; }
  });
  return out;
}

const LAND = 4;
// 같은 팀의 이동을 먼저 예약합니다. 최종 칸은 그 뒤의 걸음에도 비워 둡니다.
function reservations() {
  const occupied = new Map(), stop = new Map(), claimed = new Set();
  const reserve = (o) => {
    const path = o.leap >= 0 ? [o.leap] : o.path || [];
    path.forEach((i, t) => {
      claimed.add(i);
      if (!occupied.has(i)) occupied.set(i, new Set());
      occupied.get(i).add(t);
    });
    if (path.length) stop.set(path.at(-1), path.length - 1);
  };
  const blocked = (i, t) => occupied.get(i)?.has(t) || stop.get(i) <= t;
  const canStop = (i) => !claimed.has(i);
  return { reserve, blocked, canStop, claimed };
}

/** 비용이 작은 경로부터 후보 수를 제한해 탐색합니다. 지나간 칸의 공명을 다음 걸음부터 반영합니다. */
function route(V, u, level, foes, cover, booked, far, r) {
  const { F } = V, { n } = F, left = moves(F, u), reach = rangeOf(F, u);
  const taken = new Set([...V.team, ...foes].map((v) => v.at));
  const width = [5, 10, 18][level];
  const busy = foes.filter((v) => V.inReach(u.at, v.at, left + reach + moves(F, v) + rangeOf(F, v) + F.size.leap + 4));
  const ends = new Map();
  const end = (i) => {
    if (ends.has(i)) return ends.get(i);
    const x = i % n, y = Math.floor(i / n), center = (n - 1) / 2;
    let chase = 0, danger = 0;
    for (const v of busy) {
      const d = Math.hypot(x - v.at % n, y - Math.floor(v.at / n));
      const near = Math.max(0, 1 - Math.max(0, d - reach) / (left + 3));
      chase = Math.max(chase, near * [1.5, 0.8, 0.4][u.role] + (d <= reach + 0.5 ? 2.4 : 0));
      const gap = d - rangeOf(F, v) - 0.5;
      danger += (gap <= 0 ? 1 : gap <= moves(F, v) ? 0.3 : 0) * (v.atk + Math.floor((V.power(v) - v.power) / 2));
    }
    const risk = danger / Math.max(1, u.hp + (cover.get(u.id) || 0));
    const forward = 1 - Math.hypot(x - center, y - (F.center?.[1] ?? center)) / n;
    const s = chase - (level === 2 ? Math.min(12, risk * 3) : 0)
      - Math.min(50, far[i]) * 0.38 / F.size.step + forward * (V.turn < F.size.turns / 3 ? 2 : 0.4)
      + r.real() * (level ? 0.15 : 2.8);
    ends.set(i, s);
    return s;
  };
  const rate = u.skills.includes('choir') ? SKILLS.choir.rate : 1;
  const start = { at: u.at, path: [], cost: 0, gain: 0, power: V.power(u), sum: u.sum, s: end(u.at) - 0.3 };
  let best = start, front = [start];
  const allowed = (i) => !taken.has(i) && !(V.seals.has(i) && !V.mine(i));
  const visit = (p, i, cost, leap = false) => {
    const take = !booked.claimed.has(i) && !V.mine(i) && p.power >= V.worth(i);
    const bits = take ? u.bond.bits[F.num[i]] : 0;
    const sum = p.sum + bits;
    const gain = p.gain + (take ? 1 + (F.land[i] ? 4 : 0) + (V.own[i] > 0 ? 1 : 0) + (level ? Math.min(2, bits * 0.025) : 0) : 0);
    const s = gain + end(i) - (leap ? 0.5 : 0);
    const next = { at: i, path: [...p.path, i], gain, s, sum, cost, leap, power: bits ? u.power + boost(sum * rate) : p.power };
    if (s > best.s && booked.canStop(i)) best = next;
    return next;
  };
  const dirs = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
  for (let t = 0; t < left && front.length; t++) {
    const choices = new Map();
    for (const p of front) for (const d of dirs) {
      const i = p.at + d;
      if (!allowed(i) || booked.blocked(i, t) || p.path.includes(i)) continue;
      const w = V.cost(u, p.at, i);
      if (!w || p.cost + w > left) continue;
      const next = visit(p, i, p.cost + w), old = choices.get(i);
      if (next.cost < left && (!old || next.s - next.cost * 0.4 > old.s - old.cost * 0.4)) choices.set(i, next);
    }
    front = [...choices.values()].sort((a, b) => b.s - a.s || a.cost - b.cost).slice(0, width);
  }
  for (const i of V.jumps(u)) if (booked.canStop(i)) visit(start, i, left, true);
  return best.leap ? { u: u.id, leap: best.at } : best.path.length ? { u: u.id, path: best.path } : { u: u.id };
}

/** 같은 시야로 추천과 연속 자동, 연습 상대를 계산합니다. 수동으로 내린 명령부터 반영합니다. */
function* choose(V, level, fixed) {
  const { F, team, enemies: foes } = V, { n, N } = F;
  const r = rng(V.turn * 97 + V.side * 13 + F.seed);
  const booked = reservations(), cover = new Map(), skip = new Set();
  const mean = team.reduce((t, u) => t + V.power(u), 0) / (team.length || 1);
  const far = new Int16Array(N).fill(9999), queue = new Int32Array(N);
  let len = 0;
  for (let i = 0; i < N; i++) {
    const id = V.own[i] - 1;
    if (id >= 0 && !V.seals.has(i)) cover.set(id, (cover.get(id) || 0) + V.dur[i]);
    if (!F.hole[i] && !V.gone(i) && !V.mine(i) && !V.seals.has(i) && V.worth(i) <= mean) {
      far[i] = 0; queue[len++] = i;
    }
  }
  const dirs = [1, -1, n, -n];
  for (let q = 0; q < len; q++) {
    const a = queue[q];
    for (const d of dirs) {
      const b = a + d;
      if (far[b] !== 9999 || Math.abs(b % n - a % n) > 1 || F.hole[b] || V.gone(b)) continue;
      far[b] = far[a] + 1; queue[len++] = b;
    }
  }
  const health = new Map(foes.map((v) => [v.id, v.hp + (cover.get(v.id) || 0)]));
  const attack = (o) => { if (health.has(o.hit)) health.set(o.hit, health.get(o.hit) - punch(V.units[o.u])); };
  for (const o of fixed) { skip.add(o.u); booked.reserve(o); attack(o); }
  for (const u of [...team].sort((a, b) => V.power(b) - V.power(a))) {
    if (skip.has(u.id)) continue;
    const o = route(V, u, level, foes, cover, booked, far, r);
    // 공격은 이동보다 먼저 합니다. 이미 쓰러뜨릴 만큼 공격한 적은 다음 순위로 둡니다.
    const range = rangeOf(F, u);
    const target = foes.filter((v) => V.inReach(u.at, v.at, range) && health.get(v.id) > 0)
      .sort((a, b) => health.get(a.id) - health.get(b.id))[0];
    if (target && level) o.hit = target.id;
    else if (level) skill(V, u, o, foes);
    attack(o);
    booked.reserve(o);
    yield o;
  }
}

export const plan = (V, level = 2, fixed = []) => [...choose(V, level, fixed)];

/** 큰 필드에서 계산 도중에도 중지나 나가기를 누를 수 있도록 제어권을 돌려줍니다. */
export async function planAsync(V, level = 2, fixed = [], alive = () => true) {
  const out = [];
  let start = performance.now();
  for (const o of choose(V, level, fixed)) {
    out.push(o);
    if (performance.now() - start < 12) continue;
    await new Promise((ok) => setTimeout(ok, 0));
    if (!alive()) return null;
    start = performance.now();
  }
  return alive() ? out : null;
}

function skill(V, u, o, foes) {
  if (u.cool) return;
  const { F } = V;
  const id = u.skills.find((s) => SKILLS[s].kind === 'active');
  if (!id) return;
  const S = SKILLS[id];
  const R = span(F, S.reach), w = span(F, S.wide);
  const x = u.at % F.n, y = Math.floor(u.at / F.n);
  const final = o.leap ?? o.path?.at(-1) ?? u.at;
  const sum = (c, f) => { let t = 0; const cx = c % F.n, cy = Math.floor(c / F.n); for (let b = Math.max(0, cy - w); b <= Math.min(F.n - 1, cy + w); b++) for (let a = Math.max(0, cx - w); a <= Math.min(F.n - 1, cx + w); a++) if ((a - cx) ** 2 + (b - cy) ** 2 <= w * w + 0.5) t += f(b * F.n + a); return t; };
  const near = (c) => foes.some((v) => V.inReach(c, v.at, w + 3 * F.size.step));
  const value = {
    cast: (c) => sum(c, (i) => { const d = Math.hypot((i % F.n) - final % F.n, Math.floor(i / F.n) - Math.floor(final / F.n)); return V.canTake(u, i, Math.max(0.3, 1 - (S.fade * d) / F.size.sight)) ? 1 + (F.land[i] ? LAND : 0) + (V.own[i] > 0 ? 1 : 0) : 0; }) - 2.5,
    burst: (c) => sum(c, (i) => (foes.some((v) => v.at === i) ? 3 : 0)) - 2.6,
    sieve: (c) => { const p = (factor(F.num[c])[0] || [1])[0]; return p < 2 ? 0 : sum(c, (i) => (F.num[i] % p === 0 && !F.hole[i] && !V.gone(i) && !V.mine(i) && V.worth(i) > V.power(u) ? 1 : 0)) - 4; },
    veil: (c) => (near(c) ? sum(c, (i) => (V.own[i] > 0 && !V.mine(i) ? 0.3 : 0)) + 1 : 0) - 2,
    seal: (c) => (near(c) ? sum(c, (i) => (V.mine(i) ? (F.land[i] ? 3 : 0.5) : 0)) : 0) - 4,
    mend: (c) => sum(c, (i) => (V.gone(i) ? 1 : 0)) - 2,
  }[id];
  let best = 0, at = -1;
  const step = Math.max(1, Math.round(F.size.sight));
  for (let b = Math.max(0, y - R); b <= Math.min(F.n - 1, y + R); b += step) for (let a = Math.max(0, x - R); a <= Math.min(F.n - 1, x + R); a += step) { const c = b * F.n + a; if (F.hole[c] || !V.vis[c] || (a - x) ** 2 + (b - y) ** 2 > R * R) continue; const s = value(c); if (s > best) { best = s; at = c; } }
  if (at >= 0) { o.skill = id; o.at = at; }
}
