// 퍼즐을 끝까지 뒤져 보는 도구. 화면에서 정할 수 있는 행동을 모두 해 보고, 목표를 이루는 것이 몇 가지인지 셉니다.
import { stepCost, canLeap, keyTest, moves, span, team } from '../js/battle/rules/match.js';
import { build, turn, ME } from '../js/battle/puzzle/match.js';
import { SKILLS } from '../js/battle/rules/skills.js';

/** 한 유닛이 할 수 있는 이동과 능력 */
function acts(M, u) {
  const { F } = M, { n } = F, out = [{}];
  const gone = (i) => M.own[i] === -1, foe = new Set(M.units.filter((v) => v.alive && v.side !== ME).map((v) => v.at));
  const go = (path, a, left) => { for (const d of [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1]) { const b = a + d; if (b < 0 || b >= F.N || foe.has(b) || b === u.at || path.includes(b)) continue; const w = stepCost(F, a, b, gone, u.skills.includes('glide')); if (!w || w > left) continue; const p = [...path, b]; out.push({ path: p }); go(p, b, left - w); } };
  go([], u.at, moves(F, u));
  for (let i = 0; i < F.N; i++) if (!foe.has(i) && !gone(i) && canLeap(F, u, i, (k) => M.known[ME].vis[k], keyTest)) out.push({ leap: i });
  const casts = [{}];
  if (!u.cool) for (const s of u.skills) { const S = SKILLS[s]; if (S.kind !== 'active') continue; for (let i = 0; i < F.N; i++) if (!F.hole[i] && M.known[ME].vis[i] && ((i % n) - (u.at % n)) ** 2 + (Math.floor(i / n) - Math.floor(u.at / n)) ** 2 <= span(F, S.reach) ** 2) casts.push({ skill: s, at: i }); }
  return casts.flatMap((c) => out.map((m) => ({ u: u.id, ...m, ...c })));
}
const copy = (M) => ({ ...M, units: M.units.map((u) => ({ ...u, cells: new Set(u.cells) })), own: M.own.slice(), res: M.res.slice(), dur: M.dur.slice(), seals: new Map(M.seals), soft: new Map(M.soft), veils: [...M.veils], lead: [...M.lead], known: M.known.map((K) => ({ own: K.own.slice(), res: K.res.slice(), dur: K.dur.slice(), vis: K.vis.slice(), met: new Set(K.met) })) });
const print = (M) => `${M.units.map((u) => [u.at, u.hp, u.sum, u.cool])}|${M.own}|${M.dur}|${[...M.soft]}|${[...M.seals]}`;

/** { total, wins: [[턴마다의 행동들]...] }. 같은 상태가 되는 행동은 하나로 칩니다. */
export function solve(pool, P, most = 3e5) {
  let states = [[build(pool, P), []]], total = 0;
  const wins = [];
  for (let t = 0; t < P.turns; t++) {
    const next = new Map();
    for (const [M, log] of states) {
      let sets = [[]];
      for (const u of team(M, ME)) { const a = acts(M, u); sets = sets.flatMap((s) => a.map((x) => [...s, x])); if (sets.length > most) throw new Error(`행동이 너무 많습니다: ${sets.length}`); }
      for (const o of sets) {
        const N = copy(M); turn(N, P, o); total++;
        const l = [...log, o];
        if (N.result) { if (N.result.win === ME) wins.push({ log: l, M: N }); } else { const k = print(N); if (!next.has(k)) next.set(k, [N, l]); }
      }
    }
    states = [...next.values()];
  }
  return { total, wins };
}
/** 행동을 수로 적어 읽기 쉽게 */
export const say = (M, log) => log.map((t) => t.map((o) => `${o.skill ? `${o.skill}(${M.F.num[o.at]}) ` : ''}${o.path ? o.path.map((i) => M.F.num[i]).join('→') : o.leap >= 0 ? `⤳${M.F.num[o.leap]}` : '·'}`).join(' & ')).join(' / ');
