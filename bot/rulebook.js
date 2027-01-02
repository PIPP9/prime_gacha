// /운영 규칙: 서버 규칙을 먼저 보여 주고, 봇 주인이 고치거나 올립니다. 누르기 전에는 아무 데도 올라가지 않습니다.
import { BLUE, button, row, say } from './text.js';

export const rules = (bot) => {
  const at = (k, name) => (bot.channels?.[k] ? `<#${bot.channels[k]}>` : name);
  return `모두가 즐겁게 지낼 수 있도록 아래 규칙을 지켜 주세요.

**1. 서로 존중해 주세요.**
욕설, 비하, 차별, 성희롱, 괴롭힘은 금지예요.

**2. 도배와 홍보는 하지 말아 주세요.**
같은 말을 되풀이하거나, 다른 서버와 상품을 홍보하거나, 이유 없이 여러 사람을 멘션하지 말아 주세요.

**3. 성적이거나 잔인한 내용은 올리지 말아 주세요.**
글, 그림, 링크, 닉네임과 프로필 사진 모두 해당돼요.

**4. 개인정보를 지켜 주세요.**
다른 사람의 이름, 연락처, 사진, 대화 내용을 허락 없이 올리지 말아 주세요.

**5. 게임은 정직하게 즐겨 주세요.**
데이터를 조작하거나 버그를 악용하면 게임 이용이 제한될 수 있어요. 버그를 찾으면 ${at('idea', '건의와-제보')}나 **/문의**로 알려 주세요.

**6. 채널에 맞게 써 주세요.**
뽑기 명령어는 ${at('play', '뽑기')}, 이야기는 ${at('chat', '자유-이야기')}에서 나눠 주세요.

규칙을 어기면 정도에 따라 메시지 삭제, 타임아웃, 게임 이용 제한, 추방으로 이어질 수 있어요. Discord 커뮤니티 가이드도 함께 지켜 주세요.
불편한 일을 겪었다면 **/문의**로 운영자에게만 알려 주세요.`;
};

const TITLE = '서버 규칙';
const preview = (text, posted, head = '') => ({ content: head || (posted ? '지금 올라가 있는 규칙이에요.' : '아직 올리지 않은 규칙이에요. 읽어 보시고 그대로 올리거나 고쳐 주세요.'), embeds: [{ color: BLUE, title: TITLE, description: text.slice(0, 4000) }], components: [row(button('staff:rule:post', posted ? '이 내용으로 바꾸기' : '처음-오셨다면에 올리기', 3), button('staff:rule:edit', '고치기'))] });

export function rulebook({ i, user, bot, ctx }, what) {
  if (user.id !== bot.owner_id) return { run: async () => say('규칙은 봇 주인만 올리거나 바꿀 수 있어요.') };
  const now = i.message?.embeds?.[0]?.description || '';
  const at = `/channels/${bot.channels?.guide}/messages`;
  const posted = async () => (bot.panel?.rules ? ctx.discord.call('GET', `${at}/${bot.panel.rules}`).catch((e) => { if (e.status === 404) return null; throw e; }) : null);
  if (what === 'edit') return { modal: { custom_id: 'staff:rule:save', title: '서버 규칙 고치기', components: [{ type: 18, label: '규칙', description: '저장해도 바로 올라가지 않고, 미리 보기가 먼저 나와요.', component: { type: 4, custom_id: 'body', style: 2, max_length: 4000, required: true, value: now.slice(0, 4000) } }] } };
  if (what === 'save') return { update: true, run: async () => preview(String((i.data.components || []).map((c) => c.component || c.components?.[0]).find((c) => c?.custom_id === 'body')?.value || '').trim() || now, !!(await posted()), '고친 내용이에요. 아직 올리지 않았어요.') };
  if (what === 'post') return { update: true, run: async () => {
    if (!bot.channels?.guide || !now) return say('올릴 채널이나 내용이 없어요. 먼저 /설치를 써 주세요.');
    const body = { embeds: [{ color: BLUE, title: TITLE, description: now }], allowed_mentions: { parse: [] } };
    const old = await posted();
    const m = old ? await ctx.discord.call('PATCH', `${at}/${old.id}`, body) : await ctx.discord.call('POST', at, body);
    if (!old) { await ctx.db.call('keep', { kind: 'panel', name: 'rules', id: m.id }); await ctx.boot(true); }
    return say(`<#${bot.channels.guide}>에 규칙을 ${old ? '바꿔' : ''} 올렸어요.`.replace('  ', ' '));
  } };
  return { run: async () => { const old = await posted(); return preview(old?.embeds?.[0]?.description || rules(bot), !!old); } };
}
