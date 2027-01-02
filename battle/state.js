// 대전 도중의 상태를 데이터베이스에 적고 다시 살립니다. 씨앗과 덱으로 만들 수 있는 것은 적지 않습니다.
import { createMatch } from '../js/battle/rules/match.js';

// 칸의 값은 0이 아닌 칸만 [앞 칸과의 거리, 주인, 저항, 내구도]로 이어 적습니다.
const pack = (K, N) => { const out = []; let at = 0; for (let i = 0; i < N; i++) if (K.own[i]) { out.push(i - at, K.own[i], K.res[i], K.dur[i]); at = i; } return out; };
const unpack = (l, K) => { let at = 0; for (let p = 0; p < l.length; p += 4) { at += l[p]; K.own[at] = l[p + 1]; K.res[at] = l[p + 2]; K.dur[at] = l[p + 3]; } };
/** 켜진 칸을 [꺼진 길이, 켜진 길이, ...]로 적습니다. */
const runs = (v) => { const out = []; let on = 0, n = 0; for (const x of v) { if (!!x === !!on) n++; else { out.push(n); on = !on; n = 1; } } out.push(n); return out; };
const unrun = (l, v) => { let at = 0, on = 0; for (const n of l) { if (on) v.fill(1, at, at + n); at += n; on = !on; } };

export function freeze(M) {
  const { N } = M.F;
  return {
    lead: M.lead, cells: pack(M, N), seals: [...M.seals], soft: [...M.soft], veils: M.veils,
    units: M.units.map((u) => [u.at, u.hp, u.alive ? 1 : 0, u.sum, u.cool]),
    known: M.known.map((K) => ({ cells: pack(K, N), vis: runs(K.vis), met: [...K.met] })),
  };
}

export function thaw(pool, x, decks) {
  const M = createMatch({ pool, k: x.size, seed: x.seed, decks });
  const s = x.state;
  Object.assign(M, { turn: x.turn, phase: x.phase, lead: s.lead, seals: new Map(s.seals), soft: new Map(s.soft), veils: s.veils });
  unpack(s.cells, M);
  s.units.forEach(([at, hp, alive, sum, cool], id) => Object.assign(M.units[id], { at, hp, alive: !!alive, sum, cool }));
  for (let i = 0; i < M.F.N; i++) if (M.own[i] > 0) M.units[M.own[i] - 1].cells.add(i);
  s.known.forEach((k, side) => { const K = M.known[side]; unpack(k.cells, K); unrun(k.vis, K.vis); K.met = new Set(k.met); });
  return M;
}
