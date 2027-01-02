// 퍼즐의 목록과 결과. 푼 문제는 이 기기에만 적어 둡니다.
import { h, ko } from '../../ui/common/dom.js';
import { PUZZLES } from './list.js';
import { PuzzleMatch } from './match.js';
import { daily, label, recent, record, shareText, today } from './daily.js';
import { json } from '../../storage/local.js';
import { emblem } from '../../ui/common/parts.js';

const KEY = 'pg.puzzle', DAILY = 'pg.puzzle.daily';
const solved = () => { const l = json.get(KEY, []); return new Set(Array.isArray(l) ? l : []); };
const historyOf = () => json.get(DAILY, {});
export const dailyNote = () => historyOf()[today()]?.first ? '오늘 해결 · 지난 문제 보기' : `매일 한 문제 · 연습 ${PUZZLES.length}개`;

async function openPuzzle(app, P, done) {
  if (app.director.busy || app.field) return;
  const k = PUZZLES.indexOf(P), name = P.day ? `${label(P.day)} 퍼즐` : `한 턴 퍼즐 ${k + 1}`;
  try {
    const { openBattle } = await import('../index.js');
    await openBattle(app, {
      k: 0, size: { name, n: P.map[0].trim().split(/\s+/).length }, label: P.name,
      make: async () => { await new Promise((r) => setTimeout(r, 500)); return new PuzzleMatch(app.pool, P); },
      done, next: k >= 0 && k + 1 < PUZZLES.length ? () => openPuzzle(app, PUZZLES[k + 1], done) : null,
    });
  } catch (e) { console.error(e); app.toast('퍼즐을 불러오지 못했어요. 새로고침해 주세요'); }
}

/** 공유받은 날짜만 엽니다. 다시 불러올 때 진행하던 대전에 끼어들지 않도록 주소에서 지웁니다. */
export function openShared(app) {
  const url = new URL(location.href), day = url.searchParams.get('puzzle');
  if (day === null || app.tab !== 'battle' || app.layers.list.length) return;
  url.searchParams.delete('puzzle');
  history.replaceState(history.state, '', url);
  const P = daily(day === 'today' ? today() : day);
  if (!P) { app.toast('퍼즐 날짜를 확인해 주세요'); return; }
  return openPuzzle(app, P, () => app.layout.update('enter'));
}

async function share(app, day, first) {
  const text = shareText(day, first, location.href);
  if (navigator.share) {
    try { await navigator.share({ text }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); app.toast('결과와 퍼즐 주소를 복사했어요'); }
  catch { window.prompt('결과와 퍼즐 주소를 복사해 주세요.', text.replaceAll('\n', ' ')); }
}

/** 오늘과 지난 엿새. 기록과 날짜는 판을 열었을 때의 날짜를 따릅니다. */
function calendar(app, start) {
  const days = recent(), log = historyOf(), P = daily(days[0]), first = log[P.day]?.first;
  return h('section.bt-daily',
    h('div.sec-head', h('h3', '오늘의 퍼즐'), h('small', `${label(P.day)} · 한국 시각 자정에 변경`)),
    h('button.bt-today', { type: 'button', onclick: () => start(P) },
      h('strong', P.name), h('span', P.text), h('b', first ? '다시 풀기' : '도전하기')),
    first && h('div.sec-head', h('small', `${ko(first)}번째 도전에 성공했어요.`),
      h('button.pill', { type: 'button', onclick: () => share(app, P.day, first) }, '결과 공유')),
    h('div.bt-days', days.slice(1).reverse().map((day) => {
      const passed = !!log[day]?.first;
      return h(`button${passed ? '.ok' : ''}`, { type: 'button', 'aria-label': `${label(day)} 퍼즐${passed ? ' 해결' : ''}`, onclick: () => start(daily(day)) },
        `${+day.slice(4, 6)}/${+day.slice(6)}`, h('small', passed ? '해결' : log[day]?.tries ? '재도전' : '도전'));
    })),
    h('p.set-note', '기록은 이 기기에만 남아요. 광자와 전적에는 영향이 없어요.'));
}

export function puzzleList(app, { close, done }) {
  const have = solved();
  const start = (P) => { app.sound.tap(); close(); openPuzzle(app, P, done); };
  return h('div.bt-puzzles', calendar(app, start),
    h('div.sec-head', h('h3', '한 턴 퍼즐'), h('small', `${PUZZLES.filter((P) => have.has(P.id)).length} / ${PUZZLES.length} 해결`)),
    h('p.set-note', '한두 턴으로 대전 규칙을 익혀 보세요. 몇 번이든 다시 풀 수 있어요.'),
    h('div.bt-picks', PUZZLES.map((P, k) => h(`button.bt-pick.bt-puzzle${have.has(P.id) ? '.ok' : ''}`, { type: 'button', onclick: () => start(P) },
      h('b', String(k + 1)), h('strong', P.name), h('span', P.mine.map((u) => emblem(app.pool.grade[app.pool.index.get(u.n)])), h('em', have.has(P.id) ? '해결' : P.mine.map((u) => u.n).join(', ')))))));
}

export function puzzleEnd(b, { retry, next, leave }) {
  const P = b.match.puzzle, win = b.view.result.win === 1;
  let stat;
  if (P.day) {
    const log = record(historyOf(), P.day, win);
    json.set(DAILY, log);
    stat = log[P.day];
  } else if (win) json.set(KEY, [...solved().add(P.id)]);
  const more = win && (stat ? h('button.btn.main', { type: 'button', onclick: () => share(b.app, P.day, stat.first) }, '결과 공유')
    : next && h('button.btn.main', { type: 'button', onclick: next }, '다음 퍼즐'));
  return h(`section.b-over.b-puz.${win ? 'win' : 'lose'}`, h('div.o-card',
    h('div.o-t', h('strong', win ? '성공' : '실패'),
      stat && h('p', `${label(P.day)} · ${stat.first ? `${ko(stat.first)}번째에 첫 성공` : `${ko(stat.tries)}회 도전`}`), h('p', P.text)),
    h('p.o-why', win ? P.why : P.hint),
    h('div.o-b', more, h(`button.btn${more ? '' : '.main'}`, { type: 'button', onclick: retry }, '다시 풀기'),
      h('button.btn', { type: 'button', onclick: leave }, '나가기'))));
}
