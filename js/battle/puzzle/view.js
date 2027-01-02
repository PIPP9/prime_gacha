// 한 턴 퍼즐의 목록과 결과. 푼 문제는 이 기기에만 적어 둡니다. 광자도 전적도 걸려 있지 않습니다.
import { h } from '../../ui/common/dom.js';
import { PUZZLES } from './list.js';
import { PuzzleMatch } from './match.js';
import { json } from '../../storage/local.js';
import { emblem } from '../../ui/common/parts.js';

const KEY = 'pg.puzzle';
const solved = () => { const l = json.get(KEY, []); return new Set(Array.isArray(l) ? l : []); };
const mark = (id) => json.set(KEY, [...solved().add(id)]);
/** 아직 못 푼 문제의 수 */
export const left = () => PUZZLES.filter((P) => !solved().has(P.id)).length;

/** k번째 문제를 대전 화면에 펼칩니다. */
export async function openPuzzle(app, k, done) {
  if (app.director.busy) return;
  const P = PUZZLES[k];
  try {
    const { openBattle } = await import('../index.js');
    await openBattle(app, {
      k: 0, size: { name: `한 턴 퍼즐 ${k + 1}`, n: P.map[0].trim().split(/\s+/).length }, label: P.name, make: async () => { await new Promise((r) => setTimeout(r, 500)); return new PuzzleMatch(app.pool, P); },
      done, next: k + 1 < PUZZLES.length ? () => openPuzzle(app, k + 1, done) : null,
    });
  } catch (e) { console.error(e); app.toast('퍼즐을 불러오지 못했어요. 새로고침해 주세요'); }
}

/** 문제 목록 */
export function puzzleList(app, { close, done }) {
  const have = solved();
  return h('div.bt-puzzles', h('p.set-note', '작은 필드에서 한두 턴 만에 목표를 이루는 퍼즐이에요. 대전과 똑같은 규칙으로 진행되고, 몇 번이든 다시 풀 수 있어요.'),
    h('div.bt-picks', PUZZLES.map((P, k) => h(`button.bt-pick.bt-puzzle${have.has(P.id) ? '.ok' : ''}`, { type: 'button', onclick: () => { app.sound.tap(); close(); openPuzzle(app, k, done); } },
      h('b', String(k + 1)), h('strong', P.name), h('span', P.mine.map((u) => emblem(app.pool.grade[app.pool.index.get(u.n)])), h('em', have.has(P.id) ? '해결' : P.mine.map((u) => u.n).join(', ')))))));
}

/** 한 판이 끝났을 때 */
export function puzzleEnd(b, { retry, next, leave }) {
  const P = b.match.puzzle, win = b.view.result.win === 1;
  if (win) mark(P.id);
  return h(`section.b-over.b-puz.${win ? 'win' : 'lose'}`, h('div.o-card',
    h('div.o-t', h('strong', win ? '성공' : '실패'), h('p', P.text)),
    h('p.o-why', win ? P.why : P.hint),
    h('div.o-b', win && next ? h('button.btn.main', { type: 'button', onclick: next }, '다음 퍼즐') : null,
      h(`button.btn${win && next ? '' : '.main'}`, { type: 'button', onclick: retry }, '다시 풀기'), h('button.btn', { type: 'button', onclick: leave }, '나가기'))));
}
