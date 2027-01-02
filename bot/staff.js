// 운영자가 쓰는 명령. 여기에 오기 전에 app.js가 운영자인지 확인합니다.
import { ACHIEVEMENTS } from '../js/core/achievements.js';
import { guard } from './guard.js';
import { desk } from './ask.js';
import { rulebook } from './rulebook.js';
import { BLUE, ko, num, safe, when, grade, color, button, row, say, field } from './text.js';

const OPS = { photon: '광자 지급', gift: '전체 선물', block: '이용 제한', unblock: '제한 해제', notice: '공지 올림', notice_off: '공지 내림' };
const sign = (n) => `${n > 0 ? '+' : ''}${ko(n)}`;
const auditLine = (x, target = true) => `${when(Date.parse(x.at))} **${x.op === 'photon' && Number(x.amount) < 0 ? '광자 회수' : OPS[x.op] || x.op}**${['photon', 'gift'].includes(x.op) ? ` ${sign(Number(x.amount))}` : ''}${target && x.target_name ? ` · ${safe(x.target_name)}` : ''} · ${safe(x.actor_name)}${x.reason ? `\n  ${safe(x.reason)}` : ''}`;

const AMBER = 0xe0a030;
/** 글자 수를 넘기면 줄을 통째로 빼고, 몇 줄을 뺐는지 적습니다. */
export const fit = (lines, max) => {
  const out = [];
  let n = 0;
  for (const l of lines) { if (n + l.length + 1 > max - 16) { out.push(`외 ${lines.length - out.length}줄`); break; } out.push(l); n += l.length + 1; }
  return out.join('\n');
};

/** 내역에 적힌 이유(backend의 game.why)를 읽기 좋게 바꿉니다. 모르는 이유는 적힌 그대로 보여 줍니다. */
export function because(why, amount = 0) {
  const [what, a, b] = String(why).split(':');
  if (what === 'draw') return `${a}회 뽑기${Number(b) ? ` (광자 ${ko(b)}개 돌려받음)` : ''}`;
  if (what === 'claim') return `업적 '${ACHIEVEMENTS.find((x) => x.id === a)?.name || safe(a)}'`;
  if (what === 'enhance') return `소수 ${ko(b)} 강화`;
  return { start: '처음 시작', open: '내역 기록 시작', daily: '출석 보상', grant: amount < 0 ? '운영자 회수' : '운영자 지급', gift: '전체 선물', '?': '**이유 없음**' }[what] || safe(why);
}
const ledgerLine = (x) => `${when(x.at)} ${because(x.why, x.amount)}  ${sign(x.amount)} → ${ko(x.after)}`;
const verdict = (check) => (check.length ? check.map((t) => `⚠ ${safe(t)}`) : ['이상 없음']);
const LATER = '데이터베이스를 업데이트해야 쓸 수 있어요. 봇 연결 안내의 1번 SQL을 한 번 실행해 주세요.';
/** 봇이 데이터베이스보다 먼저 새로워졌을 때, 아직 없는 일을 시키면 까닭을 알려 줍니다. */
const maybe = async (ctx, op, p) => { try { return await ctx.db.call(op, p); } catch (e) { if (e.code === '22023' && e.message.startsWith('모르는 일')) return null; throw e; } };

async function ledger({ ctx, options }) {
  const r = await maybe(ctx, 'ledger', { target: options['유저'], size: 40 });
  if (!r) return say(LATER);
  return { embeds: [{ color: r.check.length ? AMBER : BLUE, title: `${safe(r.name || '이름 없음')}님의 광자 내역`, description: fit(r.ledger.map(ledgerLine), 3500) || '아직 내역이 없어요.', fields: [field('점검 결과', fit(verdict(r.check), 1000), false)], footer: { text: '시간이 지나 충전된 광자는 내역에 나오지 않아요.' } }] };
}

async function inspect({ ctx }) {
  const list = await maybe(ctx, 'suspects');
  if (!list) return say(LATER);
  if (!list.length) return { embeds: [{ color: BLUE, title: '계정 점검', description: '데이터가 이상한 계정이 없어요.', footer: { text: '최근에 활동한 1,000명까지 점검해요.' } }] };
  return { embeds: [{ color: AMBER, title: `확인이 필요한 계정 ${list.length}개${list.length >= 20 ? ' 이상' : ''}`, description: `${fit(list.map((x) => `<@${x.discord}> ${safe(x.name || '이름 없음')}\n${x.check.map((t) => `  ${safe(t)}`).join('\n')}`), 3400)}\n\n자동으로 제한되지는 않아요. **/운영 내역**에서 확인하고, 필요하면 **/운영 제한**을 써 주세요.`, footer: { text: '최근에 활동한 1,000명까지 점검해요.' } }] };
}

/** 한 일은 데이터베이스에 먼저 적히고, 운영 기록 채널에는 읽기 좋게 한 번 더 올립니다. */
async function log({ ctx, bot, user }, key, title, lines) {
  if (!bot.channels?.log) return;
  await ctx.discord.call('POST', `/channels/${bot.channels.log}/messages`, { allowed_mentions: { parse: [] }, nonce: `lg-${key}`.slice(0, 25), enforce_nonce: true, embeds: [{ color: BLUE, title, description: [`운영자: <@${user.id}>`, ...lines].join('\n'), timestamp: new Date(ctx.now()).toISOString() }] })
    .catch((e) => console.error('기록 채널:', e.message));
}

async function stats({ ctx }) {
  const bot = await ctx.boot(true);
  const s = await ctx.db.call('stats');
  const mb = Number(s.bytes) / 1048576;
  const sick = [s.job?.status === 'failed' && `예약 작업 오류: ${safe(s.job.error || '알 수 없음')}`,
    s.reply && !(s.reply.status >= 200 && s.reply.status < 300) && `봇을 깨우지 못했어요 (${s.reply.status || (s.reply.late ? '시간 초과' : safe(s.reply.error || '응답 없음'))})${s.reply.status === 401 ? '. Edge Functions의 bot에서 JWT 스위치를 꺼 주세요.' : ''}`].filter(Boolean);
  const news = bot.news && `최근 획득 소식: ${when(bot.news.at)} ${{ sent: `올림 (${{ site: '사이트가 바로 알림', command: '명령어', tick: '예약 작업' }[bot.news.via] || '자동'}, ${(bot.news.took / 1000).toFixed(1)}초)`, left: '서버에 없는 유저라서 건너뜀', gone: '빛난-순간 채널이 없어서 건너뜀' }[bot.news.state] || ''}`;
  const live = s.tick ? `마지막 실행 ${when(s.tick)}` : '아직 실행된 적이 없어요';
  return { embeds: [{ color: s.cron && !s.failed && !sick.length ? BLUE : AMBER, title: '사이트와 봇 현황', fields: [
    field('유저', `전체 ${ko(s.people)}명${s.guests === undefined ? '' : `\n그중 게스트 ${ko(s.guests)}명`}\n오늘 가입 ${ko(s.fresh)}명`), field('활동한 유저', `오늘 ${ko(s.today)}명\n최근 7일 ${ko(s.week)}명`), field('뽑기', `누적 ${ko(s.pulls)}회\n오늘 ${ko(s.drawn)}회`),
    field('오늘 나온 특이점 이상', `${ko(s.rare)}개`), field('이용 제한', `${ko(s.blocked)}명`), field('사이트 공지', `${ko(s.notices)}개`),
    field('저장 공간', `${mb.toFixed(0)}MB / 500MB`),
    field('자동 소식', [s.cron ? `켜짐 · ${live}` : '꺼짐: 데이터베이스의 예약 작업이 꺼져 있어요. 봇 연결 안내의 1번 SQL을 다시 실행해 주세요.', s.waiting && `보낼 소식 ${ko(s.waiting)}개`, s.failed && `보내지 못한 소식 ${ko(s.failed)}개`, s.error && `마지막 오류: ${safe(s.error)}`, ...sick, news].filter(Boolean).join('\n'), false),
  ], footer: { text: '오늘 뽑기는 한 명당 최근 300회까지만 집계돼요. 소식의 초는 봇이 신호를 받고 올리기까지 걸린 시간이에요.' } }] };
}

async function person({ ctx, bot, options }) {
  const c = await ctx.db.call('find', { target: options['유저'] });
  const odd = c.check?.length;
  return { embeds: [{ color: odd ? AMBER : c.best >= 0 ? color(c.best) : BLUE, title: safe(c.name || '이름 없음'), description: `<@${c.discord}>${c.blocked ? `\n**이용 제한 중:** ${safe(c.blocked)}` : ''}`, fields: [
    field('광자', `${ko(c.photon)}개`), field('뽑은 횟수', `${ko(c.pulls)}회`), field('보유 소수', `${ko(c.own)}개`),
    field('최고 등급', c.best >= 0 ? grade(bot, c.best) : '없음'), field('시작한 날', when(c.created, 'D')), field('마지막 활동', when(c.updated)),
    field('최근 뽑기', c.last.map((x) => `${num(x.n)} ${when(x.at)}`).join('\n') || '없음', false),
    ...(c.check ? [field('점검 결과', fit(verdict(c.check), 1000), false)] : []),
    ...(c.ledger?.length ? [field('최근 광자 내역', fit(c.ledger.map(ledgerLine), 1000), false)] : []),
    field('운영 기록', fit(c.audit.map((x) => auditLine(x, false)), 1000) || '없음', false),
  ] }] };
}

const modal = (id, site) => ({ custom_id: id, title: '공지 작성', components: [
  { type: 18, label: '제목', component: { type: 4, custom_id: 'title', style: 1, max_length: 80, required: true } },
  { type: 18, label: '내용', ...(site && { description: '사이트에도 똑같이 올라가요.' }), component: { type: 4, custom_id: 'body', style: 2, max_length: 1500, required: true } },
] });
/** 입력 창의 값들. 예전 모양(줄 안의 칸)으로 와도 읽습니다. */
export const inputs = (components = []) => Object.fromEntries(components.flatMap((c) => (c.component ? [c.component] : c.components || [])).filter((c) => c.custom_id).map((c) => [c.custom_id, String(c.value || '').trim()]));

async function notice(call, [site, days, ping]) {
  const { i, ctx, bot, by } = call;
  const { title, body } = inputs(i.data.components);
  const r = await ctx.db.call('notice', { ...by, key: i.id, title, body, site: site === '1', days: Number(days) });
  if (bot.channels?.notice) {
    const role = ping === '1' && bot.roles?.notice;
    await ctx.discord.call('POST', `/channels/${bot.channels.notice}/messages`, { content: role ? `<@&${role}>` : '', allowed_mentions: { roles: role ? [role] : [] }, nonce: `nt-${r.id}`, enforce_nonce: true, embeds: [{ color: BLUE, title, description: body, timestamp: new Date(ctx.now()).toISOString() }] });
  }
  await log(call, i.id, '공지를 올렸어요', [`제목: ${safe(title)}`, site === '1' ? `사이트에 ${days}일 동안 표시` : '사이트에는 표시하지 않음']);
  return say(`공지를 올렸어요.${bot.channels?.notice ? ` <#${bot.channels.notice}>` : ' 공지 채널이 없어서 Discord에는 올리지 못했어요.'}${site === '1' ? `\n사이트에도 ${days}일 동안 표시돼요. 내리려면 **/운영 공지내리기**를 써 주세요.` : ''}`);
}

async function drop(call, chosen) {
  const { i, ctx, by } = call;
  let done = '';
  if (chosen) {
    const r = await ctx.db.call('notice_off', { ...by, key: i.id, id: chosen });
    done = `**${safe(r.title)}** 공지를 사이트에서 내렸어요. Discord에 올린 글은 그대로 남아 있어요.`;
    await log(call, i.id, '공지를 내렸어요', [`제목: ${safe(r.title)}`]);
  }
  const list = await ctx.db.call('notices');
  if (!list.length) return say(done || '사이트에 올라가 있는 공지가 없어요.');
  return say(done || '어떤 공지를 내릴까요?', { components: [row({ type: 3, custom_id: 'staff:drop', placeholder: '내릴 공지 고르기', options: list.map((n) => ({ label: n.title.slice(0, 100), value: String(n.id) })) })] });
}

async function repair(call, stamp, keys) {
  const r = await guard(call, { stamp, keys });
  if (!r.out) return r;
  if (r.done.length) await log(call, call.i.id, '서버 설정을 맞췄어요', r.done.map((x) => `${safe(x.name)}: ${x.lines.join(', ')}`).join('\n').slice(0, 3500).split('\n'));
  return r.out;
}

async function photon(call) {
  const { i, ctx, by, options, user, bot } = call;
  if (options['유저'] === user.id && options['수량'] > 0 && user.id !== bot.owner_id) return say('자기 자신에게는 광자를 지급할 수 없어요. 봇 주인이나 다른 운영자에게 부탁해 주세요.');
  const r = await ctx.db.call('grant', { ...by, key: i.id, target: options['유저'], amount: options['수량'], reason: options['이유'] });
  await log(call, i.id, r.amount < 0 ? '광자를 회수했어요' : '광자를 지급했어요', [`대상: <@${options['유저']}>`, `광자: ${ko(r.was)}개 → ${ko(r.photon)}개 (${sign(r.amount)})`, `이유: ${safe(options['이유'])}`]);
  return say(`<@${options['유저']}>님${options['수량'] < 0 ? `의 광자 ${ko(-r.amount)}개를 회수했어요.` : `에게 광자 ${ko(r.amount)}개를 지급했어요.`} (${ko(r.was)}개 → ${ko(r.photon)}개)${r.amount !== options['수량'] ? '\n보유한 광자가 더 적어서 남은 만큼만 회수했어요.' : ''}`);
}

async function restrict(call, on) {
  const { i, ctx, by, options, bot } = call;
  if (on && options['유저'] === bot.owner_id) return say('봇 주인은 제한할 수 없어요.');
  await ctx.db.call(on ? 'block' : 'unblock', { ...by, key: i.id, target: options['유저'], reason: options['이유'] });
  await log(call, i.id, on ? '이용을 제한했어요' : '이용 제한을 풀었어요', [`대상: <@${options['유저']}>`, `이유: ${safe(options['이유'])}`]);
  return say(on ? `<@${options['유저']}>님의 이용을 제한했어요. 이제 뽑기를 하거나 출석, 업적 보상을 받을 수 없어요.\n지금까지의 데이터는 그대로 남고, 입력한 이유는 그 유저에게도 보여요.` : `<@${options['유저']}>님의 이용 제한을 풀었어요.`);
}

async function gift(call, [amount, key]) {
  const { i, ctx, by } = call;
  const reason = i.message?.embeds?.[0]?.fields?.find((f) => f.name === '이유')?.value || '';
  const r = await ctx.db.call('gift', { ...by, key, amount: Number(amount), reason });
  if (!r.again) await log(call, key, '모든 유저에게 광자를 지급했어요', [`${ko(r.people)}명에게 ${ko(r.amount)}개씩`, `이유: ${safe(reason)}`]);
  return say(`유저 ${ko(r.people)}명에게 광자를 ${ko(r.amount)}개씩 지급했어요.`);
}

/** modal: 입력 창을 엽니다(바로 답해야 함). update: 눌린 글을 고쳐 씁니다. */
export function staff(call) {
  const { sub, id, options, i, user } = call;
  call.by = { actor: user.id, name: i.member.nick || user.global_name || user.username };
  const [, what, ...rest] = id;
  if (what === 'notice') return { run: () => notice(call, rest) };
  if (what === 'drop') return { update: true, run: () => drop(call, i.data.values?.[0]) };
  if (what === 'gift') return { update: true, run: () => gift(call, rest) };
  if (what === 'ask') { const r = desk(call, rest); if (r) return r; }
  if (what === 'rule') return rulebook(call, rest[0]);
  if (what === 'fix' || what === 'pick') return { update: true, run: () => repair(call, rest[0], what === 'pick' ? i.data.values || [] : undefined) };
  if (what === 'no') return { update: true, run: async () => say('취소했어요. 바뀐 것은 없어요.') };
  switch (sub) {
    case '현황': return { run: () => stats(call) };
    case '유저': return { run: () => person(call) };
    case '내역': return { run: () => ledger(call) };
    case '규칙': return rulebook(call);
    case '서버점검': return { run: () => guard(call) };
    case '점검': return { run: () => inspect(call) };
    case '광자': return { run: () => photon(call) };
    case '선물': return { run: async () => ({ embeds: [{ color: BLUE, title: '모든 유저에게 광자를 지급할까요?', description: '게스트를 포함해 지금까지 시작한 모든 유저가 받아요. 지급한 뒤에는 한꺼번에 되돌릴 수 없어요.', fields: [field('한 명당', `${ko(options['수량'])}개`), field('이유', options['이유'], false)] }], components: [row(button(`staff:gift:${options['수량']}:${i.id}`, '지급하기', 3), button('staff:no', '취소'))] }) };
    case '제한': return { run: () => restrict(call, true) };
    case '제한해제': return { run: () => restrict(call, false) };
    case '공지': return { modal: modal(`staff:notice:${options['사이트'] === false ? 0 : 1}:${options['기간'] || 7}:${options['알림'] ? 1 : 0}`, options['사이트'] !== false) };
    case '공지내리기': return { run: () => drop(call) };
    case '기록': return { run: async () => { const l = await call.ctx.db.call('audit'); return { embeds: [{ color: BLUE, title: '운영 기록', description: fit(l.map((x) => auditLine(x)), 4000) || '아직 기록이 없어요.' }] }; } };
    default: return { run: async () => say('알 수 없는 명령어예요.') };
  }
}
