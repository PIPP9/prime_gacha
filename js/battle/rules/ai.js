// 자동으로 두는 상대. 사람과 똑같이 자기 쪽에서 보이는 것만 보고 둡니다.
import { rng, factor } from './num.js';
import { moves, rangeOf, punch, span } from './match.js';
import { SKILLS } from './skills.js';

/** 배치: 앞줄 가까이에 고르게 벌려 놓습니다. */
export function deploy(V, seed = 1) {
  const { F, side } = V;
  const r = rng(seed * 7 + side);
  const mine = V.units.filter((u) => u && u.side === side);
  const out = {};
  const used = new Set();
  mine.forEach((u, k) => {
    for (let t = 0; t < 200; t++) {
      const x = Math.min(F.n - 1, Math.max(0, Math.round(((k + 0.5) / mine.length) * F.n + (r.real() - 0.5) * (4 + t))));
      const back = u.role === 2 ? 2 : r.int(2);
      const d = Math.max(0, F.size.depth - 1 - back - (t >> 3));
      const i = (side ? F.n - 1 - d : d) * F.n + x;
      if (V.zone(i) && !used.has(i)) { used.add(i); out[u.id] = i; return; }
    }
  });
  return out;
}

const LAND = 4;
/** 한 턴의 행동을 정합니다. level 0은 서툴고 2는 꼼꼼합니다. */
export function plan(V, level = 2) {
  const { F } = V;
  const { n, N } = F;
  const foes = V.enemies;
  const team = V.team;
  const r = rng(V.turn * 97 + V.side * 13 + F.seed);
  // 얻을 만한 땅까지의 거리. 멀리 있는 유닛을 일감이 있는 쪽으로 이끕니다.
  const mean = team.reduce((t, u) => t + V.power(u), 0) / (team.length || 1);
  const far = new Int16Array(N).fill(9999);
  const queue = [];
  for (let i = 0; i < N; i++) if (!F.hole[i] && !V.gone(i) && !V.mine(i) && !V.seals.has(i) && V.worth(i) <= mean) { far[i] = 0; queue.push(i); }
  for (let q = 0; q < queue.length; q++) { const a = queue[q], x = a % n; for (const d of [1, -1, n, -n]) { const b = a + d; if (b < 0 || b >= N || Math.abs((b % n) - x) > 1 || F.hole[b] || V.gone(b) || far[b] !== 9999) continue; far[b] = far[a] + 1; queue.push(b); } }
  const claimed = new Set();
  const orders = [];
  const prize = (u, i) => {
    if (claimed.has(i) || !V.canTake(u, i)) return 0;
    return 1 + (F.land[i] ? LAND : 0) + u.bond.bits[F.num[i]] * (level ? 0.02 : 0) + (V.own[i] > 0 ? 0.9 : 0);
  };
  const edge = (i) => (V.side ? n - 1 - Math.floor(i / n) : Math.floor(i / n)) / n;
  for (const u of [...team].sort((a, b) => V.power(b) - V.power(a))) {
    const left = moves(F, u);
    const walk = V.walk(u);
    const reach = rangeOf(F, u);
    const hits = (i) => { let best = 0; for (const v of foes) if (V.inReach(i, v.at, reach)) { const kill = punch(u) >= v.hp ? 9 : 0; best = Math.max(best, punch(u) / 14 + kill); } return best; };
    // 공격은 턴이 시작된 자리에서 하므로, 다음 턴에 닿을 만한 자리로 다가섭니다. 근거리일수록 바짝 붙습니다.
    const chase = (i) => { let best = 0; for (const v of foes) { const d = Math.hypot((i % n) - (v.at % n), Math.floor(i / n) - Math.floor(v.at / n)) - reach; best = Math.max(best, (punch(u) / 14) * Math.max(0, 1 - Math.max(0, d) / (left + 3))); } return best * [0.9, 0.4, 0.2][u.role]; };
    const risk = (i) => { let t = 0; for (const v of foes) if (V.inReach(i, v.at, rangeOf(F, v) + moves(F, v))) t += punch(v) / 60; return t * (u.hp < u.full * 0.5 ? 2.5 : 1); };
    const end = (i) => hits(i) * (level ? 1 : 0.5) + (level ? chase(i) : 0) - (level > 1 ? risk(i) : 0) - Math.min(60, far[i]) * 0.35 / F.size.step + edge(i) * (V.turn < F.size.turns / 3 ? 1.5 : 0.2) + r.real() * (level ? 0.15 : 2.5);
    let best = { s: end(u.at) - 0.4, path: [], leap: -1 };
    if (left <= 6) {
      // 짧은 걸음은 길까지 따져, 지나며 가장 많이 얻는 길을 찾습니다.
      const own = new Set();
      const path = [];
      const dfs = (a, rest, gain) => {
        if (path.length) { const s = gain + end(a); if (s > best.s) best = { s, path: [...path], leap: -1 }; }
        if (rest <= 0) return;
        const x = a % n;
        for (const d of [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1]) {
          const b = a + d;
          if (!walk.has(b) || Math.abs((b % n) - x) > 1 || own.has(b)) continue;
          const w = V.cost(u, a, b);
          if (!w || w > rest) continue;
          own.add(b); path.push(b);
          dfs(b, rest - w, gain + prize(u, b));
          path.pop(); own.delete(b);
        }
      };
      dfs(u.at, left, 0);
    } else {
      // 긴 걸음은 가까운 칸부터 이어 가며 얻은 것을 더합니다.
      const gain = new Map([[u.at, 0]]);
      for (const [i, w] of [...walk].sort((a, b) => a[1].cost - b[1].cost)) { const g = (gain.get(w.from) || 0) + prize(u, i); gain.set(i, g); const s = g + end(i); if (s > best.s) best = { s, to: i, leap: -1 }; }
      if (best.to !== undefined) best.path = V.route(walk, best.to);
    }
    for (const i of V.jumps(u)) { const s = prize(u, i) + end(i) - 0.5; if (s > best.s) best = { s, path: [], leap: i }; }
    const o = { u: u.id };
    if (best.leap >= 0) o.leap = best.leap; else if (best.path.length) o.path = best.path;
    for (const i of best.leap >= 0 ? [best.leap] : best.path) if (V.canTake(u, i)) claimed.add(i);
    if (level) skill(V, u, o, foes);
    orders.push(o);
  }
  return orders;
}

function skill(V, u, o, foes) {
  if (u.cool) return;
  const { F } = V;
  const id = u.skills.find((s) => SKILLS[s].kind === 'active');
  if (!id) return;
  const S = SKILLS[id];
  const R = span(F, S.reach), w = span(F, S.wide);
  const x = u.at % F.n, y = Math.floor(u.at / F.n);
  const sum = (c, f) => { let t = 0; const cx = c % F.n, cy = Math.floor(c / F.n); for (let b = Math.max(0, cy - w); b <= Math.min(F.n - 1, cy + w); b++) for (let a = Math.max(0, cx - w); a <= Math.min(F.n - 1, cx + w); a++) if ((a - cx) ** 2 + (b - cy) ** 2 <= w * w + 0.5) t += f(b * F.n + a); return t; };
  const near = (c) => foes.some((v) => V.inReach(c, v.at, w + 3 * F.size.step));
  const value = {
    cast: (c) => sum(c, (i) => { const d = Math.hypot((i % F.n) - x, Math.floor(i / F.n) - y); return V.canTake(u, i, Math.max(0.3, 1 - (S.fade * d) / F.size.sight)) ? 1 + (F.land[i] ? LAND : 0) + (V.own[i] > 0 ? 1 : 0) : 0; }) - 2.5,
    burst: (c) => sum(c, (i) => (foes.some((v) => v.at === i) ? 3 : 0)) - 2.6,
    sieve: (c) => { const p = (factor(F.num[c])[0] || [1])[0]; return p < 2 ? 0 : sum(c, (i) => (F.num[i] % p === 0 && !F.hole[i] && !V.gone(i) && !V.mine(i) && V.worth(i) > V.power(u) ? 1 : 0)) - 4; },
    veil: (c) => (near(c) ? sum(c, (i) => (V.own[i] > 0 && !V.mine(i) ? 0.3 : 0)) + 1 : 0) - 2,
    seal: (c) => (near(c) ? sum(c, (i) => (V.mine(i) ? (F.land[i] ? 3 : 0.5) : 0)) : 0) - 4,
    mend: (c) => sum(c, (i) => (V.gone(i) ? 1 : 0)) - 2,
  }[id];
  let best = 0, at = -1;
  const step = Math.max(1, Math.round(F.size.sight));
  for (let b = Math.max(0, y - R); b <= Math.min(F.n - 1, y + R); b += step) for (let a = Math.max(0, x - R); a <= Math.min(F.n - 1, x + R); a += step) { const c = b * F.n + a; if (!V.vis[c] || (a - x) ** 2 + (b - y) ** 2 > R * R) continue; const s = value(c); if (s > best) { best = s; at = c; } }
  if (at >= 0) { o.skill = id; o.at = at; }
}
