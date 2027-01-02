// /설치: 서버에 채널과 역할을 만듭니다.
// 만든 것의 번호를 하나씩 바로 적어 두어, 다시 불러도 없는 것만 만듭니다. 이미 있는 것은 이름이나 권한이 바뀌었어도 고치거나 지우지 않습니다.
import { GRADES } from '../js/core/grades.js';
import { BOT_PERMS, perm } from './discord.js';
import { BLUE, SITE, button, link, row, say } from './text.js';
import { COLLECT } from './rules.js';

// 새 역할은 늘 맨 아래에 생기므로 높은 것부터 만듭니다.
export const ROLES = [
  { key: 'staff', name: '운영자', color: 0x0c73c4, hoist: true, permissions: String(perm('messages', 'moderate')) },
  ...GRADES.map((g, i) => ({ key: `g${i}`, name: g.name, color: parseInt(g.color.slice(1), 16), hoist: i >= 4, permissions: '0' })).reverse(),
  ...[...COLLECT].reverse().map((n) => ({ key: `c${n}`, name: `소수 ${n.toLocaleString('ko-KR')}개`, color: 0, hoist: false, permissions: '0' })),
  { key: 'notice', name: '공지 알림', color: 0, hoist: false, permissions: '0' },
  { key: 'match', name: '대전 알림', color: 0, hoist: false, permissions: '0' },
];

// was: 예전에 붙였던 주제. 그대로 남아 있으면 /설치를 다시 부를 때 새 글로 바꿉니다.
// bot: 누구나 읽고 봇만 씀 / read: 누구나 읽고 봇과 운영자만 씀 / open: 누구나 씀 / staff: 운영자만 보임 / log: 운영자만 보고 봇만 씀
export const AREAS = [
  { key: 'a_info', name: '안내', kind: 'read', channels: [
    { key: 'guide', name: '처음-오셨다면', kind: 'bot', topic: '처음 오셨다면 여기부터 읽어 주세요.' },
    { key: 'notice', name: '공지', topic: '소수 가챠의 새 소식을 알려 드려요.', was: '소수 가챠의 소식을 알려 드려요.' }] },
  { key: 'a_play', name: '소수 가챠', kind: 'open', channels: [
    { key: 'play', name: '뽑기', topic: '/뽑기, /출석, /기록, /도감, /소수 명령어를 여기서 써 보세요.', was: '/뽑기, /출석, /기록, /도감, /소수를 여기에서 써 보세요.' },
    { key: 'match', name: '대전-모집', topic: '/대전모집으로 온라인 대전 상대를 찾아요. 모집 알림은 /설정에서 켤 수 있어요.' },
    { key: 'rare', name: '빛난-순간', kind: 'bot', topic: '누군가 특이점 이상을 획득하면 여기에 올라와요.', was: '성좌 이상을 만난 순간이 올라와요.' },
    { key: 'today', name: '오늘의-소수', kind: 'bot', topic: '매일 아침 9시에 소수 하나를 소개해요.', was: '날마다 아침 9시에 소수 하나를 소개해요.' }] },
  { key: 'a_talk', name: '이야기', kind: 'open', channels: [
    { key: 'chat', name: '자유-이야기', topic: '자유롭게 이야기하는 곳이에요.', was: '편하게 이야기해요.' },
    { key: 'idea', name: '건의와-제보', topic: '바라는 점이나 버그를 알려 주세요.', was: '바라는 점이나 고장 난 곳을 알려 주세요.', slow: 30 }] },
  { key: 'a_staff', name: '운영', kind: 'staff', channels: [
    { key: 'desk', name: '운영-회의', topic: '운영자만 볼 수 있어요. /운영 명령어는 여기서 써 주세요.', was: '운영자만 보여요. /운영 명령을 여기에서 쓰면 좋아요.' },
    { key: 'ask', name: '유저-문의', topic: '유저가 /문의로 보낸 글이 쌓여요. 답하기를 누르면 봇이 DM으로 전해요.' },
    { key: 'log', name: '운영-기록', kind: 'log', topic: '운영자가 한 일과 자동으로 차단된 메시지가 남아요.', was: '운영자가 한 일과 자동으로 막은 글이 남아요.' }] },
];

const WRITE = perm('send', 'threads', 'secretThreads', 'threadSend');
const HARM = perm('everyone', 'channels', 'messages', 'roles');     // 모든 유저에게 따로 허용되면 안 되는 것
const ME = { allow: perm('view', 'send', 'embed') };
/** 채널의 종류마다 바라는 권한. allow 허용, deny 막음, clear 따로 정하지 않음. 여기 없는 권한은 /운영 서버점검도 건드리지 않습니다. */
export const SPEC = {
  bot: { everyone: { deny: WRITE, clear: HARM }, staff: { clear: WRITE }, me: ME },
  read: { everyone: { deny: WRITE, clear: HARM }, staff: { allow: perm('send') }, me: ME },
  open: { everyone: { clear: HARM } },
  staff: { everyone: { deny: perm('view') }, staff: { allow: perm('view') }, me: ME },
  log: { everyone: { deny: perm('view') }, staff: { allow: perm('view'), deny: WRITE | perm('messages') }, me: ME },   // 운영 기록은 운영자도 쓰거나 지울 수 없습니다.
};
const overwrites = (kind, guild, me, staff) => Object.entries({ everyone: [guild, 0], staff: [staff, 0], me: [me, 1] }).flatMap(([k, [id, type]]) => {
  const { allow = 0n, deny = 0n } = SPEC[kind][k] || {};
  return allow | deny ? [{ id, type, allow: String(allow), deny: String(deny) }] : [];
});

const guide = (bot) => ({
  embeds: [{
    color: BLUE, title: '소수 가챠에 오신 걸 환영해요!', description: '소수를 뽑아서 모으는 게임이에요. 사이트와 이 서버는 같은 계정을 쓰기 때문에 어디서 뽑아도 똑같이 저장돼요.',
    fields: [
      { name: '시작하는 방법', value: '1. 사이트에서 Discord로 로그인해요.\n2. 아래의 **내 역할 받기** 버튼을 눌러요.' },
      { name: '쓸 수 있는 명령어', value: `${bot.channels?.play ? `<#${bot.channels.play}> 채널에서 써 보세요.\n` : ''}**/뽑기** **/출석** **/기록** **/도감** **/소수** **/업적** **/대표** **/대전모집**` },
      { name: '도움이 필요하다면', value: '아래의 **문의하기** 버튼이나 **/문의**를 쓰면 운영자에게만 보여요.' },
      { name: '기록을 공개하고 싶지 않다면', value: '특이점 이상을 획득하면 서버에 소개돼요. 아래의 **설정** 버튼에서 언제든 끌 수 있어요.' },
    ],
  }],
  components: [row(link(SITE, '사이트 열기'), button('roles', '내 역할 받기', 1), button('prefs', '설정'), button('ask', '문의하기'))],
});

const fail = (m) => Object.assign(new Error(m), { plain: true });

export async function setup({ i, user, bot, ctx, options }, edit) {
  const { db, discord } = ctx;
  bot = await ctx.boot(true);
  if (!bot.owner_id || user.id !== bot.owner_id) return say('봇 주인만 쓸 수 있어요.');
  const lacking = BOT_PERMS & ~BigInt(i.app_permissions || 0);
  if (lacking && !(BigInt(i.app_permissions || 0) & perm('admin'))) return say('봇에 필요한 권한이 부족해요. 아래 버튼으로 이 서버에 봇을 다시 추가하고, 권한을 모두 켠 상태로 승인해 주세요.', { components: [row(link(`https://discord.com/oauth2/authorize?client_id=${bot.app_id}&scope=bot+applications.commands&permissions=${BOT_PERMS}&guild_id=${i.guild_id}`, '봇 다시 추가하기'))] });
  bot = await db.call('bind', { guild: i.guild_id, move: !!options['옮기기'] });
  const made = [], kept = [], skipped = [];
  const G = `/guilds/${i.guild_id}`;
  const why = { reason: '소수 가챠 /설치' };
  const keep = async (kind, name, id) => { (bot[kind] ??= {})[name] = id; await db.call('keep', { kind, name, id }); };
  try {
    await edit(say('채널과 역할을 만들고 있어요. 1분 정도 걸릴 수 있어요.'));
    const [roles, channels, me] = [await discord.call('GET', `${G}/roles`), await discord.call('GET', `${G}/channels`), await discord.call('GET', '/users/@me')];
    const has = (list, id) => !!id && list.some((x) => x.id === id);

    for (const { key, ...r } of ROLES) {
      if (has(roles, bot.roles?.[key])) { kept.push(r.name); continue; }
      await keep('roles', key, (await discord.call('POST', `${G}/roles`, { ...r, mentionable: false }, why)).id);
      made.push(r.name);
    }
    for (const a of AREAS) {
      const open = (kind) => overwrites(kind, i.guild_id, me.id, bot.roles.staff);
      if (has(channels, bot.channels?.[a.key])) kept.push(a.name);
      else { await keep('channels', a.key, (await discord.call('POST', `${G}/channels`, { name: a.name, type: 4, permission_overwrites: open(a.kind) }, why)).id); made.push(a.name); }
      for (const c of a.channels) {
        if (has(channels, bot.channels[c.key])) {
          if (c.was && channels.find((x) => x.id === bot.channels[c.key]).topic === c.was) await discord.call('PATCH', `/channels/${bot.channels[c.key]}`, { topic: c.topic }, why).catch((e) => console.error('채널 주제:', e.message));
          kept.push(c.name); continue;
        }
        await keep('channels', c.key, (await discord.call('POST', `${G}/channels`, { name: c.name, type: 0, topic: c.topic, parent_id: bot.channels[a.key], permission_overwrites: open(c.kind || a.kind), ...(c.slow && { rate_limit_per_user: c.slow }) }, why)).id);
        made.push(c.name);
      }
    }

    // 도배와 지나친 부르기는 디스코드의 자동 관리가 막습니다. 이미 만들어 둔 규칙이 있으면 그대로 둡니다.
    const rules = await discord.call('GET', `${G}/auto-moderation/rules`).catch(() => []);
    const block = [{ type: 1, metadata: {} }, { type: 2, metadata: { channel_id: bot.channels.log } }];
    for (const [key, name, trigger_type, trigger_metadata] of [['spam', '도배 차단', 3], ['mention', '과도한 멘션 차단', 5, { mention_total_limit: 6, mention_raid_protection_enabled: true }]]) {
      if (rules.some((r) => r.trigger_type === trigger_type)) { kept.push(name); continue; }
      try { await discord.call('POST', `${G}/auto-moderation/rules`, { name, event_type: 1, trigger_type, ...(trigger_metadata && { trigger_metadata }), actions: block, enabled: true, exempt_roles: [bot.roles.staff] }, why); made.push(name); } catch (e) { console.error(name, e.message); skipped.push(name); }
    }

    // 안내 글은 하나만 두고, 다시 부르면 새 내용으로 고칩니다.
    const at = `/channels/${bot.channels.guide}/messages`;
    let old = null;
    if (bot.panel?.guide) old = await discord.call('PATCH', `${at}/${bot.panel.guide}`, guide(bot)).catch((e) => { if (e.status === 404) return null; throw e; });
    if (!old) await keep('panel', 'guide', (await discord.call('POST', at, { ...guide(bot), allowed_mentions: { parse: [] } })).id);

    let invite = '';
    if (options['바로가기'] !== false) {
      const code = (bot.invite || '').split('/').pop();
      const alive = code && await discord.call('GET', `/invites/${code}`).catch(() => null);
      invite = alive ? bot.invite : `https://discord.gg/${(await discord.call('POST', `/channels/${bot.channels.guide}/invites`, { max_age: 0, max_uses: 0 }, why)).code}`;
    }
    await db.call('configure', { invite });

    await discord.call('PUT', `${G}/members/${user.id}/roles/${bot.roles.staff}`, undefined, why).catch((e) => { console.error('운영자 역할:', e.message); skipped.push('운영자 역할 지급'); });
    try {
      const g = await discord.call('GET', G);
      if (!g.icon) { const r = await discord.fetch(`${SITE}assets/icon-512.png`, { signal: AbortSignal.timeout(8000) }); if (r.ok) { const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (const b of u) s += String.fromCharCode(b); await discord.call('PATCH', G, { icon: `data:image/png;base64,${btoa(s)}` }, why); } }
    } catch (e) { console.error('서버 그림:', e.message); }
    await ctx.boot(true);
    return say(`**${made.length ? '설치가 끝났어요' : '이미 모두 설치돼 있어요'}**\n새로 만든 항목 ${made.length}개, 원래 있던 항목 ${kept.length}개${skipped.length ? `\n실패한 항목: ${skipped.join(', ')}` : ''}\n\n${invite ? '사이트 설정에 이 서버로 들어오는 버튼이 표시돼요.' : '사이트에 이 서버로 들어오는 버튼을 표시하지 않아요.'}\n운영자 명령어는 <#${bot.channels.desk}> 채널에서 써 주세요. **/운영 규칙**에서 서버 규칙을 올리고, **/운영 서버점검**에서 권한을 확인하고, **/운영 현황**에서 상태를 볼 수 있어요.`);
  } catch (e) {
    console.error('설치:', e.message);
    throw fail(`설치가 중간에 멈췄어요. (${made.length}개 완료)\n/설치를 다시 쓰면 남은 것부터 이어서 만들어요.\n원인: ${e.message}`);
  } finally {
    await db.call('configure', { setup_at: 0 }).catch(() => {});
  }
}
