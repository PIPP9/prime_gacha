// 같은 한국 날짜에는 어느 기기에서나 같은 문제입니다. 계정, 광자, 대전 전적과는 무관합니다.
import { dayKey } from '../../core/store.js';
import { josa } from '../../ui/common/josa.js';
import { CHAIN, LEAP, SIEVE, PUNCH } from './boards.js';

const DAY = 86400000, START = Date.UTC(2027, 0, 2);
export const today = (now = Date.now()) => dayKey(now, 540);
export const recent = (now = Date.now()) => Array.from({ length: 7 }, (_, i) => today(now - i * DAY));
export const label = (day) => `${+day.slice(4, 6)}월 ${+day.slice(6)}일`;

const types = [
  [CHAIN, (path) => ({
    name: '공명의 길', turns: 1, goal: { count: 4 },
    text: '한 턴에 네 칸을 획득하세요.',
    hint: '끝자리가 같은 수부터 찾아보세요. 공명으로 위력이 오르면 더 강한 칸도 획득할 수 있어요.',
    why: `공명을 모으며 네 칸을 이었어요. 가능한 경로는 ${path} 순서예요.`,
  })],
  [LEAP, (to, path) => ({
    name: '건너편으로', turns: 2, goal: { cells: [to] },
    text: `두 턴 안에 ${josa(to, '을')} 획득하세요.`,
    hint: '목표에서 거꾸로 세어 보세요. 5는 가로와 세로로 1칸과 2칸, 13은 2칸과 3칸 떨어진 곳으로 도약해요.',
    why: `첫 턴에 ${path.split(' / ')[0].replace('⤳', '도약 ')} 순서로 이동하면 다음 턴에 ${josa(to, '으로')} 도약할 수 있어요.`,
  })],
  [SIEVE, (cells, path) => ({
    name: '거르기와 공명', turns: 1, goal: { cells },
    text: `한 턴에 ${josa(cells[0], '과')} ${josa(cells[1], '을')} 모두 획득하세요.`,
    hint: '두 칸 중 하나에 거르기를 쓰고, 나머지 한 칸은 공명으로 위력을 올려 획득해 보세요.',
    why: `${path.match(/\d+/)[0]}에 거르기를 쓰면 ${path.split(' ')[1]} 순서로 두 목표를 모두 획득할 수 있어요.`,
  })],
  [PUNCH, ([on, hp], path) => ({
    name: '두 번째 일격', turns: 2, foes: [{ n: '8191', on, hp }], goal: { kill: 1 },
    text: '두 턴 안에 적을 파괴하세요.',
    hint: '공격은 이동보다 먼저 진행돼요. 첫 턴에 공명을 모으고 적이 사거리 안에 있도록 하세요.',
    why: `첫 공격 뒤 ${path.split(' / ')[0]} 순서로 이동하면 공격력이 올라서 다음 턴에 적을 파괴할 수 있어요.`,
  })],
];
export const PERIOD = types.length * CHAIN.length;

export function daily(day, now = Date.now()) {
  if (typeof day !== 'string' || !/^\d{8}$/.test(day) || day > today(now)) return null;
  const time = Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6));
  if (dayKey(time, 0) !== day) return null;
  const slot = ((time - START) / DAY % PERIOD + PERIOD) % PERIOD;
  const [boards, describe] = types[slot % types.length];
  const [map, n, on, ...args] = boards[Math.floor(slot / types.length)];
  return { id: `daily-${day}`, day, map: map.split('/'), mine: [{ n, on }], ...describe(...args) };
}

/** 끝까지 푼 판만 셉니다. 다시 풀어도 처음 성공한 횟수는 그대로 둡니다. */
export function record(history, day, win) {
  const old = history?.[day];
  const tries = Number.isSafeInteger(old?.tries) && old.tries > 0 ? old.tries + 1 : 1;
  const first = Number.isSafeInteger(old?.first) && old.first > 0 && old.first < tries ? old.first : win ? tries : 0;
  const kept = Object.keys(history || {}).filter((k) => /^\d{8}$/.test(k) && k !== day).sort().slice(1 - PERIOD);
  return { ...Object.fromEntries(kept.map((k) => [k, history[k]])), [day]: { tries, first } };
}

/** 주소의 다른 검색 항목이나 계정 정보, 풀이를 공유하지 않습니다. */
export function shareText(day, first, href) {
  const link = new URL(href);
  link.search = '';
  link.searchParams.set('puzzle', day);
  link.hash = 'battle';
  return `소수 가챠 · ${label(day)} 오늘의 퍼즐\n${first}번째 도전에 성공했어요!\n${link}`;
}
