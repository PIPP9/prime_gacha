// /대전모집: 온라인 대전을 함께할 사람을 부릅니다. 알림은 /설정에서 켠 사람에게만 갑니다.
import { josa } from '../js/ui/common/josa.js';
import { BLUE, SITE, button, link, row, say } from './text.js';
import { born } from './ask.js';

export const SIZES = ['미니', '미디움', '레귤러'];     // 온라인으로 겨룰 수 있는 크기
const GRAY = 0x8a94a6, AGAIN = 10 * 60000, OLD = 60 * 60000, PING = 600;
const shut = (title, description) => ({ content: '', embeds: [{ color: GRAY, title, description }], components: [] });

export async function gather({ i, user, bot, ctx }, size) {
  const at = bot.channels?.match;
  if (!at) return say('아직 대전-모집 채널이 없어요. 봇 주인이 /설치를 한 번 더 쓰면 생겨요.');
  await ctx.db.call('card', { user: user.id });          // 온라인 대전은 Discord로 로그인한 계정만 할 수 있습니다.
  const last = await ctx.discord.call('GET', `/channels/${at}/messages?limit=30`);
  if (last.some((m) => m.components?.[0]?.components?.some((c) => c.custom_id === `match:end:${user.id}`) && ctx.now() - born(m.id) < AGAIN)) return say(`이미 모집하고 있어요. <#${at}>에서 먼저 끝내거나 10분 뒤에 다시 써 주세요.`);
  const role = bot.roles?.match, call = !!role && await ctx.db.call('gate', { name: 'match_at', gap: PING });     // 여러 사람이 잇달아 모집해도 알림은 10분에 한 번만 갑니다.
  await ctx.discord.call('POST', `/channels/${at}/messages`, {
    content: call ? `<@&${role}>` : '', allowed_mentions: { roles: call ? [role] : [] }, nonce: `mt-${i.id}`.slice(0, 25), enforce_nonce: true,
    embeds: [{ color: BLUE, title: `${size} 대전 상대를 찾고 있어요`, description: `<@${user.id}>님과 겨룰 분은 **참가하기**를 눌러 주세요.\n두 분 모두 사이트에 Discord로 로그인하고, 대전에서 ${josa(size, '을', `**${size}**`)} 고른 뒤 **온라인 대전**을 누르면 만나요.` }],
    components: [row(button(`match:join:${user.id}`, '참가하기', 1), link(`${SITE}#battle`, '대전 화면 열기'), button(`match:end:${user.id}`, '모집 끝내기'))],
  });
  return say(`<#${at}>에 모집 글을 올렸어요.${call ? '' : ' 조금 전에 알림이 나가서, 이번에는 알림 없이 올렸어요.'}`);
}

export async function answer({ i, user, bot, ctx }, what, host) {
  const size = /^\S+/.exec(i.message?.embeds?.[0]?.title || '')?.[0] || '';
  if (what === 'end') {
    if (user.id !== host && user.id !== bot.owner_id && !i.member.roles?.includes(bot.roles?.staff)) return { whisper: '모집한 사람만 끝낼 수 있어요.' };
    return shut(`${size} 대전 모집이 끝났어요`, `<@${host}>님의 모집이에요.`);
  }
  if (user.id === host) return { whisper: '직접 올린 모집이에요. 다른 분이 참가할 때까지 기다려 주세요.' };
  if (ctx.now() - born(i.message.id) > OLD) return shut(`${size} 대전 모집이 끝났어요`, '한 시간이 지나서 끝난 모집이에요. **/대전모집**으로 새로 불러 보세요.');
  await ctx.db.call('card', { user: user.id });
  await ctx.discord.call('POST', `/channels/${i.message.channel_id || bot.channels.match}/messages`, { content: `<@${host}>님, <@${user.id}>님이 참가했어요! 지금 ${josa(size, '으로', `**${size}**`)} 온라인 대전을 시작해 주세요.`, allowed_mentions: { users: [host] }, nonce: `mj-${i.message.id}`.slice(0, 25), enforce_nonce: true, components: [row(link(`${SITE}#battle`, '대전 화면 열기'))] });
  return shut(`${size} 대전 상대를 찾았어요`, `<@${host}>님과 <@${user.id}>님이 겨뤄요.`);
}
