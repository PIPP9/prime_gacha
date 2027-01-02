// 기록에 따라 받는 역할. 가장 높은 등급 하나와, 모은 수 하나를 가집니다.
import { GRADES } from '../js/core/grades.js';
import { COLLECT } from './rules.js';

export const wanted = (card) => {
  const c = COLLECT.filter((n) => card.own >= n).pop();
  return [card.best >= 0 && `g${card.best}`, c && `c${c}`].filter(Boolean);
};
const KEYS = [...GRADES.map((_, g) => `g${g}`), ...COLLECT.map((n) => `c${n}`)];

/** 가진 역할과 견주어 다른 것만 바꿉니다. 이 봇이 만든 등급 역할 말고는 건드리지 않습니다. */
export async function syncRoles({ discord }, bot, user, have, card) {
  const want = new Set(wanted(card));
  let n = 0;
  for (const k of KEYS) {
    const id = bot.roles?.[k];
    if (!id || want.has(k) === have.includes(id)) continue;
    try { await discord.call(want.has(k) ? 'PUT' : 'DELETE', `/guilds/${bot.guild_id}/members/${user}/roles/${id}`, undefined, { reason: '소수 가챠 기록' }); n++; } catch (e) { if (e.status !== 404 && e.status !== 403) throw e; }
  }
  return n;
}
