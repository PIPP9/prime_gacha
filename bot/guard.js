// /운영 서버점검: 서버의 권한을 우리가 바라는 것과 견주어 보여 주고, 봇 주인이 누르면 고른 것만 맞춥니다.
// 보여 주지 않은 것은 바꾸지 않습니다. 이 봇이 만들지 않은 채널과 역할은 건드리지 않습니다.
import { josa } from '../js/ui/common/josa.js';
import { P, perm } from './discord.js';
import { AREAS, ROLES, SPEC } from './guild.js';
import { BLUE, button, row, safe, say } from './text.js';

const AMBER = 0xe0a030;
const KO = { view: '채널 보기', send: '메시지 쓰기', threads: '공개 스레드 만들기', secretThreads: '비공개 스레드 만들기', threadSend: '스레드에 쓰기', embed: '링크 미리 보기', messages: '메시지 관리', everyone: '전체 멘션', channels: '채널 관리', roles: '역할 관리', guild: '서버 관리', moderate: '타임아웃', admin: '관리자', kick: '추방', ban: '차단', webhooks: '웹후크 관리', manageThreads: '스레드 관리', nicknames: '별명 관리' };
const names = (bits) => Object.keys(KO).filter((k) => P[k] !== undefined && bits & perm(k)).map((k) => KO[k]).join(', ');
const big = (x) => BigInt(x || 0);

// 모두에게 있으면 위험한 서버 권한. 봇에게 있는 권한만 봇이 거둘 수 있습니다.
const LOOSE = perm('everyone', 'channels', 'guild', 'messages', 'roles', 'moderate', 'secretThreads');
const DANGER = perm('admin', 'kick', 'ban', 'webhooks', 'manageThreads', 'nicknames');

/** 짧은 지문. 보여 준 뒤에 서버가 바뀌었는지 알아봅니다. */
const print = (x) => { let h = 2166136261; for (const c of JSON.stringify(x)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(36); };

/** 서버를 읽어 다른 점(items)과 사람이 직접 봐야 할 점(notes)을 모읍니다. 아무것도 바꾸지 않습니다. */
export async function inspectGuild({ discord }, bot) {
  const G = `/guilds/${bot.guild_id}`;
  const [guild, roles, channels] = [await discord.call('GET', G), await discord.call('GET', `${G}/roles`), await discord.call('GET', `${G}/channels`)];
  const self = (await discord.call('GET', '/users/@me')).id;
  const me = await discord.call('GET', `${G}/members/${self}`);
  const items = [], notes = [], missing = [];
  const role = (id) => roles.find((r) => r.id === id);
  const all = role(bot.guild_id), staff = bot.roles?.staff;
  const top = Math.max(0, ...me.roles.map((id) => role(id)?.position ?? 0));

  // 서버 전체
  const loose = big(all?.permissions) & LOOSE;
  if (loose) items.push({ key: 'everyone', name: '모든 유저의 기본 권한', lines: [`${josa(names(loose), '을')} 꺼요`], calls: [['PATCH', `${G}/roles/${all.id}`, { permissions: String(big(all.permissions) & ~loose) }]] });
  const danger = big(all?.permissions) & DANGER;
  if (danger) notes.push(`모든 유저(@everyone)에게 ${names(danger)} 권한이 있어요. 서버 설정의 역할에서 직접 꺼 주세요.`);
  const settings = [['verification_level', 1, '가입 보안', '이메일을 인증한 계정만 글을 쓸 수 있게 해요'], ['explicit_content_filter', 2, '유해 이미지 검사', '모든 멤버가 올린 이미지를 검사해요']];
  for (const [k, v, name, line] of settings) if ((guild[k] ?? v) < v) items.push({ key: k, name, lines: [line], calls: [['PATCH', G, { [k]: v }]] });
  if (guild.default_message_notifications === 0) items.push({ key: 'notify', name: '기본 알림', lines: ['새로 들어온 멤버는 멘션될 때만 알림을 받게 해요'], calls: [['PATCH', G, { default_message_notifications: 1 }]] });

  // 역할
  const ours = ROLES.map((r) => ({ ...r, now: role(bot.roles?.[r.key]) }));
  for (const r of ours) {
    if (!r.now) { missing.push(`역할 ${r.name}`); continue; }
    if (r.key === 'staff') { if (big(r.now.permissions) & perm('admin')) notes.push('운영자 역할에 관리자 권한이 있어서 아래의 채널 제한이 통하지 않아요. 일부러 주신 것이 아니라면 직접 꺼 주세요.'); continue; }
    const lines = [big(r.now.permissions) && '따로 붙은 서버 권한을 모두 꺼요', r.now.mentionable && '누구나 멘션할 수 있는 설정을 꺼요'].filter(Boolean);
    if (lines.length) items.push({ key: `role-${r.key}`, name: `역할 ${r.now.name}`, lines, calls: [['PATCH', `${G}/roles/${r.now.id}`, { permissions: '0', mentionable: false }]] });
  }
  const placed = ours.filter((r) => r.now);
  const above = placed.filter((r) => r.now.position >= top);
  if (above.length) notes.push(`봇 역할이 ${above.length === placed.length ? '우리가 만든 역할들' : above.map((r) => r.now.name).join(', ')}보다 아래에 있어서 봇이 역할을 줄 수 없어요. 서버 설정의 역할 목록에서 봇 역할을 맨 위로 끌어 올려 주세요.`);
  else {
    const spots = placed.map((r) => r.now.position).sort((a, b) => b - a);
    const same = placed.every((r, i) => i === 0 || placed[i - 1].now.position > r.now.position);
    if (!same) items.push({ key: 'order', name: '역할 순서', lines: ['운영자, 높은 등급, 낮은 등급, 보유 수 순서로 맞춰요. 이름 색은 가장 높은 역할을 따라가요'], calls: [['PATCH', `${G}/roles`, placed.map((r, i) => ({ id: r.now.id, position: spots[i] }))]] });
  }

  // 채널
  for (const area of AREAS) for (const c of [area, ...area.channels]) {
    const now = channels.find((x) => x.id === bot.channels?.[c.key]);
    if (!now) { missing.push(c === area ? `카테고리 ${c.name}` : `#${c.name}`); continue; }
    const who = { me: [self, 1, '봇'], staff: [staff, 0, '운영자'], everyone: [bot.guild_id, 0, '모든 유저'] };
    const spec = SPEC[c.kind || area.kind], lines = [], calls = [];
    for (const [k, [id, type, label]] of Object.entries(who)) {            // 봇부터 허용해야, 모두를 막은 뒤에도 봇이 그 채널을 볼 수 있습니다.
      if (!spec[k] || !id) continue;
      const { allow = 0n, deny = 0n, clear = 0n } = spec[k];
      const o = (now.permission_overwrites || []).find((x) => x.id === id);
      const a = big(o?.allow), d = big(o?.deny), mask = allow | deny | clear;
      const give = allow & ~a, stop = deny & ~d, reset = (a | d) & clear;
      if (!give && !stop && !reset) continue;
      if (give) lines.push(`${label}: ${josa(names(give), '을')} 허용해요`);
      if (stop) lines.push(`${label}: ${josa(names(stop), '을')} 막아요`);
      if (reset) lines.push(`${label}: 따로 정해 둔 ${josa(names(reset), '을')} 기본값으로 되돌려요`);
      calls.push(['PUT', `/channels/${now.id}/permissions/${id}`, { type, allow: String((a & ~mask) | allow), deny: String((d & ~mask) | deny) }]);
    }
    if (calls.length) items.push({ key: `ch-${c.key}`, name: c === area ? `카테고리 ${now.name}` : `#${now.name}`, lines, calls });
    const shut = spec.everyone?.deny || 0n;
    const extra = (now.permission_overwrites || []).filter((x) => !Object.values(who).some(([id]) => id === x.id) && big(x.allow) & shut);
    if (extra.length) notes.push(`${c === area ? `카테고리 ${safe(now.name)}` : `<#${now.id}>`}에 따로 허용된 역할이나 유저가 있어요: ${extra.map((x) => `${x.type === 1 ? `<@${x.id}>` : safe(role(x.id)?.name || '지워진 역할')} (${names(big(x.allow) & shut)})`).join(', ')}`);
  }
  if (missing.length) notes.push(`지워졌거나 아직 없는 것: ${missing.join(', ')}. **/설치**를 쓰면 다시 만들어요.`);
  return { items, notes, stamp: print(items.map((x) => [x.key, x.calls.map((c) => c[2])])) };
}

const view = ({ items, notes, stamp }, owner, head = '') => {
  const text = items.map((x) => `**${safe(x.name)}**\n${x.lines.map((l) => `- ${l}`).join('\n')}`).join('\n');
  return {
    content: head,
    embeds: [{
      color: items.length || notes.length ? AMBER : BLUE, title: '서버 점검',
      description: items.length ? `권장 설정과 다른 곳이 ${items.length}군데 있어요. 적용하면 이렇게 바뀌어요.\n\n${text}`.slice(0, 3900) : '채널과 역할의 권한이 모두 권장 설정과 같아요.',
      fields: notes.length ? [{ name: '직접 확인해 주세요', value: notes.map((n) => `- ${n}`).join('\n').slice(0, 1020), inline: false }] : [],
      footer: { text: owner || !items.length ? '이 봇이 만든 채널과 역할, 서버 기본 설정만 살펴요.' : '적용은 봇 주인만 할 수 있어요.' },
    }],
    components: items.length && owner ? [row(button(`staff:fix:${stamp}`, `${items.length}군데 모두 적용하기`, 3)), row({ type: 3, custom_id: `staff:pick:${stamp}`, placeholder: '골라서 적용하기', min_values: 1, max_values: Math.min(25, items.length), options: items.slice(0, 25).map((x) => ({ label: x.name.slice(0, 100), value: x.key, description: x.lines.join(', ').slice(0, 100) })) })] : [],
  };
};

export async function guard(call, { stamp, keys } = {}) {
  const { ctx, user } = call;
  const bot = await ctx.boot(true);
  const owner = user.id === bot.owner_id;
  const now = await inspectGuild(ctx, bot);
  if (!stamp) return view(now, owner);
  if (!owner) return say('적용은 봇 주인만 할 수 있어요.');
  if (now.stamp !== stamp) return view(now, owner, '그사이에 서버 설정이 바뀌어서 아무것도 적용하지 않았어요. 아래 내용을 다시 확인해 주세요.');
  const done = [], failed = [];
  for (const x of now.items) {
    if (keys && !keys.includes(x.key)) continue;
    try { for (const [m, path, body] of x.calls) await ctx.discord.call(m, path, body, { reason: '소수 가챠 서버 점검' }); done.push(x); } catch (e) { console.error('서버 점검:', x.key, e.message); failed.push([x, e]); }
  }
  const head = [done.length && `${done.length}군데를 적용했어요.`, failed.length && `적용하지 못한 곳: ${failed.map(([x, e]) => `${safe(x.name)} (${e.status === 403 ? '봇 권한 부족' : e.message.slice(0, 80)})`).join(', ')}`].filter(Boolean).join('\n');
  return { done, out: view(await inspectGuild(ctx, bot), owner, head.slice(0, 1900)) };
}
