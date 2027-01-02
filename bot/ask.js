// /문의: 유저가 운영자에게만 보내는 글. 운영 카테고리의 유저-문의 채널에 쌓이고, 답은 봇의 DM으로 갑니다.
// 글은 디스코드 메시지로만 남기고 데이터베이스에는 적지 않습니다.
import { BLUE, button, row, say, when } from './text.js';

export const KINDS = ['버그', '유저 신고', '계정과 광자', '그 밖의 문의'];
const GRAY = 0x8a94a6, MANY = 3, SPAN = 10 * 60000;
/** 꾸밈 글자와 링크가 그대로 글자로 보이게 합니다. */
export const plain = (s) => String(s).replace(/([\\*_~`|>#[\]()<@:-])/g, '\\$1');
/** 디스코드의 번호에 들어 있는 시각 */
export const born = (id) => Number(BigInt(id) >> 22n) + 1420070400000;
const text = (id, label, max, more = {}) => ({ type: 18, label, ...more, component: { type: 4, custom_id: id, style: 2, max_length: max, required: true } });
const read = (i) => String((i.data.components || []).map((c) => c.component || c.components?.[0]).find((c) => c?.custom_id === 'body')?.value || '').trim();

export const askModal = (kind) => ({ custom_id: `ask:send:${kind}`, title: '운영자에게 문의하기', components: [text('body', KINDS[kind], 1000, { description: '운영자만 볼 수 있고, 답은 봇의 DM으로 가요.' })] });

const tools = (user, open) => row(button(`staff:ask:reply:${user}`, '답하기', 1), open ? button(`staff:ask:done:${user}`, '처리 완료', 3) : button(`staff:ask:open:${user}`, '다시 열기'));

export async function send({ i, user, bot, ctx }, kind) {
  const body = read(i), name = KINDS[kind] || KINDS.at(-1);
  const at = bot.channels?.ask || bot.channels?.desk;
  if (!body) return say('내용을 입력해 주세요.');
  if (!at) return say('아직 문의를 받을 채널이 없어요. 운영자에게 직접 알려 주세요.');
  const last = await ctx.discord.call('GET', `/channels/${at}/messages?limit=50`);
  if (last.filter((m) => m.embeds?.[0]?.footer?.text === user.id && ctx.now() - born(m.id) < SPAN).length >= MANY) return say('문의를 잇달아 보내셨어요. 10분쯤 뒤에 다시 보내 주세요.');
  const staff = bot.roles?.staff;
  await ctx.discord.call('POST', `/channels/${at}/messages`, {
    content: staff ? `<@&${staff}>` : '', allowed_mentions: { roles: staff ? [staff] : [] }, nonce: `ask-${i.id}`.slice(0, 25), enforce_nonce: true,
    embeds: [{ color: BLUE, title: `새 문의 · ${name}`, description: plain(body).slice(0, 4000), fields: [{ name: '보낸 유저', value: `<@${user.id}> (${plain(user.global_name || user.username)})`, inline: false }], footer: { text: user.id } }],
    components: [tools(user.id, true)],
  });
  return say('운영자에게 보냈어요. 답은 봇의 DM으로 가요.\n이 서버의 개인정보 보호 설정에서 다이렉트 메시지를 꺼 두면 답을 받을 수 없어요.');
}

const keep = (e = {}) => ({ color: e.color, title: e.title, description: e.description, fields: (e.fields || []).map(({ name, value, inline }) => ({ name, value, inline: !!inline })), footer: e.footer && { text: e.footer.text } });

/** 운영자가 문의 글의 버튼을 눌렀을 때 */
export function desk({ i, user, ctx }, [what, target]) {
  const e = keep(i.message?.embeds?.[0]);
  const open = e.color !== GRAY;
  if (what === 'reply') return { modal: { custom_id: `staff:ask:send:${target}`, title: '문의에 답하기', components: [text('body', '답변', 1000, { description: '봇이 유저에게 DM으로 보내요.' })] } };
  if (what === 'done' || what === 'open') return { update: true, run: async () => ({ embeds: [{ ...e, color: what === 'done' ? GRAY : BLUE, title: String(e.title || '').replace(/^\S+ 문의/, what === 'done' ? '처리한 문의' : '새 문의'), fields: [...e.fields, { name: what === 'done' ? '처리 완료' : '다시 엶', value: `<@${user.id}> ${when(ctx.now())}`, inline: false }].slice(-20) }], components: [tools(target, what === 'open')] }) };
  if (what !== 'send') return null;
  return { update: true, run: async () => {
    const answer = read(i);
    try {
      const dm = await ctx.discord.call('POST', '/users/@me/channels', { recipient_id: target });
      await ctx.discord.call('POST', `/channels/${dm.id}/messages`, { allowed_mentions: { parse: [] }, embeds: [{ color: BLUE, title: '문의하신 내용에 답이 왔어요', description: plain(answer), fields: [{ name: '보내신 문의', value: String(e.description || '').slice(0, 900) || '없음', inline: false }], footer: { text: '이 DM에 답장해도 운영자는 볼 수 없어요. 더 궁금한 점은 서버에서 /문의를 써 주세요.' } }] });
    } catch (x) {
      if (x.status !== 403) throw x;
      return { content: '이 유저가 DM을 받지 않아서 답을 보내지 못했어요.', embeds: [e], components: [tools(target, open)] };
    }
    return { content: '', embeds: [{ ...e, fields: [...e.fields, { name: '답변', value: `${plain(answer).slice(0, 950)}\n<@${user.id}> ${when(ctx.now())}`, inline: false }].slice(-20) }], components: [tools(target, open)] };
  } };
}
