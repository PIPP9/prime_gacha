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
];

// read: 누구나 읽고 봇과 운영자만 씀 / open: 누구나 씀 / staff: 운영자만 보임
export const AREAS = [
  { key: 'a_info', name: '안내', kind: 'read', channels: [
    { key: 'guide', name: '처음-오셨다면', topic: '처음 오셨다면 여기부터 읽어 주세요.' },
    { key: 'notice', name: '공지', topic: '소수 가챠의 소식을 알려 드려요.' }] },
  { key: 'a_play', name: '소수 가챠', kind: 'open', channels: [
    { key: 'play', name: '뽑기', topic: '/뽑기, /출석, /기록, /도감, /소수를 여기에서 써 보세요.' },
    { key: 'rare', name: '빛난-순간', kind: 'read', topic: '성좌 이상을 만난 순간이 올라와요.' },
    { key: 'today', name: '오늘의-소수', kind: 'read', topic: '날마다 아침 9시에 소수 하나를 소개해요.' }] },
  { key: 'a_talk', name: '이야기', kind: 'open', channels: [
    { key: 'chat', name: '자유-이야기', topic: '편하게 이야기해요.' },
    { key: 'idea', name: '건의와-제보', topic: '바라는 점이나 고장 난 곳을 알려 주세요.', slow: 30 }] },
  { key: 'a_staff', name: '운영', kind: 'staff', channels: [
    { key: 'desk', name: '운영-회의', topic: '운영자만 보여요. /운영 명령을 여기에서 쓰면 좋아요.' },
    { key: 'log', name: '운영-기록', topic: '운영자가 한 일과 자동으로 막은 글이 남아요.' }] },
];

const WRITE = perm('send', 'threads', 'secretThreads');
const overwrites = (kind, guild, me, staff) => {
  const o = (id, type, allow = 0n, deny = 0n) => ({ id, type, allow: String(allow), deny: String(deny) });
  if (kind === 'read') return [o(guild, 0, 0n, WRITE), o(staff, 0, perm('send')), o(me, 1, perm('view', 'send', 'embed'))];
  if (kind === 'staff') return [o(guild, 0, 0n, perm('view')), o(staff, 0, perm('view')), o(me, 1, perm('view', 'send', 'embed'))];
  return [];
};

const guide = (bot) => ({
  embeds: [{
    color: BLUE, title: '소수 가챠에 오신 것을 환영해요', description: '수의 체를 통과한 소수를 뽑아 모으는 게임이에요. 사이트와 이 서버는 같은 계정을 써서, 어디에서 뽑아도 기록이 하나로 이어져요.',
    fields: [
      { name: '처음이라면', value: '1. 사이트에서 Discord로 로그인해요.\n2. 설정에서 계정이 이어진 것을 확인해요.\n3. 아래의 **내 역할 받기**를 눌러요.' },
      { name: '여기서 할 수 있는 것', value: `${bot.channels?.play ? `<#${bot.channels.play}>에서 ` : ''}**/뽑기** **/출석** **/기록** **/도감** **/소수** **/업적** **/대표**` },
      { name: '소개되고 싶지 않다면', value: '성좌 이상을 뽑으면 채널에 소개돼요. **설정**에서 언제든 끌 수 있어요.' },
    ],
  }],
  components: [row(link(SITE, '사이트 열기'), button('roles', '내 역할 받기', 1), button('prefs', '설정'))],
});

const fail = (m) => Object.assign(new Error(m), { plain: true });

export async function setup({ i, user, bot, ctx, options }, edit) {
  const { db, discord } = ctx;
  bot = await ctx.boot(true);
  if (!bot.owner_id || user.id !== bot.owner_id) return say('봇의 주인만 쓸 수 있어요.');
  const lacking = BOT_PERMS & ~BigInt(i.app_permissions || 0);
  if (lacking && !(BigInt(i.app_permissions || 0) & perm('admin'))) return say('봇의 권한이 모자라요. 아래 단추로 이 서버에 봇을 다시 추가하고, 권한을 모두 켠 채로 승인해 주세요.', { components: [row(link(`https://discord.com/oauth2/authorize?client_id=${bot.app_id}&scope=bot+applications.commands&permissions=${BOT_PERMS}&guild_id=${i.guild_id}`, '봇 다시 추가하기'))] });
  bot = await db.call('bind', { guild: i.guild_id, move: !!options['옮기기'] });
  const made = [], kept = [], skipped = [];
  const G = `/guilds/${i.guild_id}`;
  const why = { reason: '소수 가챠 /설치' };
  const keep = async (kind, name, id) => { (bot[kind] ??= {})[name] = id; await db.call('keep', { kind, name, id }); };
  try {
    await edit(say('채널과 역할을 만들고 있어요. 1분쯤 걸릴 수 있어요.'));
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
        if (has(channels, bot.channels[c.key])) { kept.push(c.name); continue; }
        await keep('channels', c.key, (await discord.call('POST', `${G}/channels`, { name: c.name, type: 0, topic: c.topic, parent_id: bot.channels[a.key], permission_overwrites: open(c.kind || a.kind), ...(c.slow && { rate_limit_per_user: c.slow }) }, why)).id);
        made.push(c.name);
      }
    }

    // 도배와 지나친 부르기는 디스코드의 자동 관리가 막습니다. 이미 만들어 둔 규칙이 있으면 그대로 둡니다.
    const rules = await discord.call('GET', `${G}/auto-moderation/rules`).catch(() => []);
    const block = [{ type: 1, metadata: {} }, { type: 2, metadata: { channel_id: bot.channels.log } }];
    for (const [key, name, trigger_type, trigger_metadata] of [['spam', '도배 막기', 3], ['mention', '지나친 부르기 막기', 5, { mention_total_limit: 6, mention_raid_protection_enabled: true }]]) {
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

    await discord.call('PUT', `${G}/members/${user.id}/roles/${bot.roles.staff}`, undefined, why).catch((e) => { console.error('운영자 역할:', e.message); skipped.push('운영자 역할 주기'); });
    try {
      const g = await discord.call('GET', G);
      if (!g.icon) { const r = await discord.fetch(`${SITE}assets/icon-512.png`, { signal: AbortSignal.timeout(8000) }); if (r.ok) { const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (const b of u) s += String.fromCharCode(b); await discord.call('PATCH', G, { icon: `data:image/png;base64,${btoa(s)}` }, why); } }
    } catch (e) { console.error('서버 그림:', e.message); }
    await ctx.boot(true);
    return say(`**${made.length ? '다 만들었어요' : '이미 모두 있어요'}**\n새로 만든 것 ${made.length}개, 그대로 둔 것 ${kept.length}개예요.${skipped.length ? `\n하지 못한 것: ${skipped.join(', ')}` : ''}\n\n${invite ? '사이트 설정에 이 서버로 오는 단추가 생겼어요.' : '사이트에는 이 서버로 오는 단추를 보이지 않아요.'}\n운영 명령은 <#${bot.channels.desk}>에서 **/운영**으로 쓸 수 있어요. 먼저 **/운영 현황**으로 상태를 확인해 보세요.`);
  } catch (e) {
    console.error('설치:', e.message);
    throw fail(`${made.length}개까지 만들고 멈췄어요. /설치를 다시 부르면 남은 것부터 이어서 만들어요.\n까닭: ${e.message}`);
  } finally {
    await db.call('configure', { setup_at: 0 }).catch(() => {});
  }
}
