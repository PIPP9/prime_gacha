// 한 턴 퍼즐 한 판. 작은 필드에서 진짜 대전과 똑같은 계산으로 풀고, 목표를 이루었는지만 따로 봅니다.
// 쓰는 법은 session.js의 LocalMatch와 같아서 대전 화면이 그대로 씁니다. 아무것도 저장하거나 보내지 않습니다.
import { createMatch, place, resolve } from '../rules/match.js';
import { View, intro, report } from '../rules/view.js';
import { SIZES, HOLE } from '../rules/field.js';
import { strength, LANDMARKS } from '../rules/num.js';

export const ME = 1;

/** 글로 적은 필드를 읽습니다. 한 칸은 '수' 또는 '수^높이', 점(.)은 낭떠러지입니다. 정사각형이 되도록 둘레를 낭떠러지로 채웁니다. */
export function field(map, turns) {
  const rows = map.map((r) => r.trim().split(/\s+/));
  const w = Math.max(...rows.map((r) => r.length)), n = Math.max(w, rows.length) + 2, N = n * n;
  const top = (n - rows.length) >> 1, left = (n - w) >> 1;
  const num = new Uint16Array(N).fill(1), str = new Uint8Array(N), h = new Int8Array(N), hole = new Uint8Array(N).fill(HOLE), land = new Uint8Array(N);
  rows.forEach((r, y) => r.forEach((t, x) => {
    if (t === '.') return;
    const i = (y + top) * n + x + left, [v, up] = t.split('^').map(Number);
    num[i] = v; h[i] = up || 0; hole[i] = 0;
  }));
  for (let i = 0; i < N; i++) { str[i] = strength(num[i]); land[i] = LANDMARKS[num[i]] && !hole[i] ? 1 : 0; }
  return { k: 0, n, N, seed: 1, num, str, h, hole, land, weather: [], size: { ...SIZES[0], name: '한 턴 퍼즐', n, deck: 5, depth: n, turns } };
}
/** 그 수가 적힌 칸. 퍼즐의 필드에는 같은 수를 두 번 적지 않습니다. */
export const find = (F, v) => F.num.findIndex((x, i) => x === v && !F.hole[i]);

const sheets = (N) => ({ own: new Int16Array(N), res: new Uint8Array(N), dur: new Uint8Array(N) });
export function build(pool, P) {
  const F = field(P.map, P.turns), deck = (l) => (l || []).map((u) => [pool.index.get(u.n), 1, 0]);
  // 심판이 쓰는 규칙 파일은 건드리지 않습니다. 보통의 판을 만든 뒤 필드만 작은 것으로 갈아 끼웁니다.
  const M = createMatch({ pool, k: 0, seed: 1, decks: [deck(P.foes), deck(P.mine)] });
  Object.assign(M, { F, ...sheets(F.N), known: [0, 1].map(() => ({ ...sheets(F.N), vis: new Uint8Array(F.N), met: new Set() })) });
  const spots = [{}, {}];
  [...(P.foes || []), ...P.mine].forEach((u, k) => { spots[M.units[k].side][k] = find(F, u.on); if (u.hp) M.units[k].hp = u.hp; });
  place(M, spots);
  return M;
}
/** 목표를 이루었는지. goal의 항목을 모두 채워야 합니다. */
export function met(M, goal) {
  const { F } = M, mine = M.units.filter((u) => u.side === ME), got = (i) => M.own[i] > 0 && M.units[M.own[i] - 1].side === ME;
  return (!goal.cells || goal.cells.every((v) => got(find(F, v))))
    && (!goal.count || mine.reduce((t, u) => t + u.cells.size, 0) >= goal.count)
    && (!goal.kill || M.units.every((u) => u.side === ME || !u.alive))
    && (!goal.safe || mine.every((u) => u.hp === u.full));
}
/** 한 턴을 풀고 끝났는지 봅니다. */
export function turn(M, P, orders) {
  const ev = resolve(M, [[], orders]);
  const last = M.turn > P.turns || !M.units.some((u) => u.side === ME && u.alive), ok = met(M, P.goal) && (last || !P.goal.safe);
  const { score } = M.result || { score: [0, 0] };
  M.result = ok || last ? { win: ok ? ME : 1 - ME, why: 'puzzle', score, left: [0, 1].map((s) => M.units.filter((u) => u.side === s && u.alive).length) } : null;
  M.phase = M.result ? 'over' : 'play';
  return ev;
}

export class PuzzleMatch {
  constructor(pool, P) { Object.assign(this, { pool, puzzle: P, foe: { name: '퍼즐' }, sec: 0, practice: true }); this.M = build(pool, P); this.resume = report(this.M, ME); }
  /** 대전 화면이 볼 상태. 씨앗으로 만든 필드 대신 퍼즐의 필드를 씁니다. */
  view() { const { F } = this.M, V = new View(this.pool, intro(this.M, ME)); return Object.assign(V, { F, ...sheets(F.N), vis: new Uint8Array(F.N) }); }
  get targets() { return (this.puzzle.goal.cells || []).map((v) => find(this.M.F, v)).filter((i) => this.M.own[i] <= 0); }
  get goal() { return this.puzzle.text; }
  async send(orders) { const ev = turn(this.M, this.puzzle, orders); return structuredClone(report(this.M, ME, ev)); }
  /** 처음부터 다시. 처음 모습을 통째로 돌려줍니다. */
  reset() { this.M = build(this.pool, this.puzzle); return (this.resume = report(this.M, ME)); }
  async give() {}
  close() {}
}
