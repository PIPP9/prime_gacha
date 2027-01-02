// 글과 모양을 만드는 작은 함수들
import { GRADES } from '../js/core/grades.js';
import { comma } from '../js/core/pool.js';

export const SITE = 'https://pipp9.github.io/prime_gacha/';
export const ko = (n) => Number(n).toLocaleString('ko-KR');
export const color = (g) => parseInt(GRADES[g].color.slice(1), 16);
export const BLUE = 0x2ba4ff;
const MARK = ['▱', '△', '⬠', '✦', '❖', '✺', '∞'];   // 그림 글자를 올리지 못했을 때 대신 씁니다.

/** 긴 수는 앞뒤만 남깁니다. */
export const num = (s, max = 15) => (s.length <= max ? comma(s) : `${s.slice(0, 5)}…${s.slice(-5)} (${ko(s.length)}자리)`);
/** 이름 속의 꾸밈 문자가 모양을 바꾸지 못하게 합니다. */
export const safe = (s) => String(s).replace(/([\\*_~`|>#[\]()<@:-])/g, '\\$1').replace(/\s+/g, ' ').slice(0, 120);
export const when = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
export const mark = (bot, g) => (bot.emojis?.[GRADES[g].id] ? `<:pg_${GRADES[g].id}:${bot.emojis[GRADES[g].id]}>` : MARK[g] || '✹');
export const grade = (bot, g) => `${mark(bot, g)} ${GRADES[g].name}`;
export const art = (g) => `${SITE}assets/bot/${GRADES[g].id}.png`;
export const bar = (v, max, len = 12) => { const k = Math.round(Math.min(1, v / max) * len); return '▰'.repeat(k) + '▱'.repeat(len - k); };

export const button = (id, label, style = 2) => ({ type: 2, style, label, custom_id: id });
export const link = (url, label) => ({ type: 2, style: 5, label, url });
export const row = (...c) => ({ type: 1, components: c.filter(Boolean) });
export const say = (text, extra = {}) => ({ content: text, embeds: [], components: [], ...extra });
export const field = (name, value, inline = true) => ({ name, value: String(value), inline });

export const todayKey = (now) => new Date(now + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
