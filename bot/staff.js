// 운영자가 쓰는 명령. 여기에 오기 전에 app.js가 운영자인지 확인합니다.
import { ACHIEVEMENTS } from '../js/core/achievements.js';
import { BLUE, ko, num, safe, when, grade, color, button, row, say, field } from './text.js';

const OPS = { photon: '광자', gift: '모두에게 선물', block: '이용 제한', unblock: '제한 해제', notice: '공지', notice_off: '공지 내리기' };
const sign = (n) => `${n > 0 ? '+' : ''}${ko(n)}`;
const auditLine = (x, target = true) => `${when(Date.parse(x.at))} **${OPS[x.op] || x.op}**${['photon', 'gift'].includes(x.op) ? ` ${sign(Number(x.amount))}` : ''}${target && x.target_name ? ` · ${safe(x.target_name)}` : ''} · ${safe(x.actor_name)}${x.reason ? `\n  ${safe(x.reason)}` : ''}`;

const AMBER = 0xe0a030;
/** 글자 수를 넘기면 줄을 통째로 빼고, 몇 줄을 뺐는지 적습니다. */
export const fit = (lines, max) => {
  const out = [];
  let n = 0;
  for (const l of lines) { if (n + l.length + 1 > max - 16) { out.push(`그 밖에 ${lines.length - out.length}줄`); break; } out.push(l); n += l.length + 1; }
  return out.join('\n');
};

/** 장부에 적힌 까닭(backend의 game.why)을 읽기 좋게 바꿉니다. 모르는 까닭은 적힌 그대로 보여 줍니다. */
export function because(why) {
  const [what, a, b] = String(why).split(':');
  if (what === 'draw') return `${a}회 뽑기${Number(b) ? ` (${ko(b)} 돌려받음)` : ''}`;
  if (what === 'claim') return `업적 ${ACHIEVEMENTS.find((x) => x.id === a)?.name || safe(a)}`;
  if (what === 'enhance') return `소수 ${ko(b)} 강화`;
  return { start: '첫 시작', open: '장부를 쓰기 시작함', daily: '출석', grant: '운영자가 바꿈', gift: '모두에게 선물', '?': '**까닭 없음**' }[what] || safe(why);
}
const ledgerLine = (x) => `${when(x.at)} ${because(x.why)}  ${sign(x.amount)} → ${ko(x.after)}`;
const verdict = (check) => (check.length ? check.map((t) => `⚠ ${safe(t)}`) : ['이상 없음']);
const LATER = '이 기능은 데이터베이스를 새로 고친 뒤에 쓸 수 있어요. 안내의 1번 SQL을 한 번 실행해 주세요.';
/** 봇이 데이터베이스보다 먼저 새로워졌을 때, 아직 없는 일을 시키면 까닭을 알려 줍니다. */
const maybe = async (ctx, op, p) => { try { return await ctx.db.call(op, p); } catch (e) { if (e.code === '22023' && e.message.startsWith('모르는 일')) return null; throw e; } };

async function ledger({ ctx, options }) {
  const r = await maybe(ctx, 'ledger', { target: options['사람'], size: 40 });
  if (!r) return say(LATER);
  return { embeds: [{ color: r.check.length ? AMBER : BLUE, title: `${safe(r.name || '이름 없음')}님의 광자 장부`, description: fit(r.ledger.map(ledgerLine), 3500) || '아직 적힌 것이 없어요.', fields: [field('기록 점검', fit(verdict(r.check), 1000), false)], footer: { text: '시간이 지나 차오른 광자는 따로 적지 않아요.' } }] };
}

async function inspect({ ctx }) {
  const list = await maybe(ctx, 'suspects');
  if (!list) return say(LATER);
  if (!list.length) return { embeds: [{ color: BLUE, title: '점검 결과', description: '기록의 앞뒤가 맞지 않는 계정이 없어요.', footer: { text: '최근에 활동한 1,000명까지 살펴요.' } }] };
  return { embeds: [{ color: AMBER, title: `살펴볼 계정 ${list.length}개${list.length >= 20 ? ' 이상' : ''}`, description: `${fit(list.map((x) => `<@${x.discord}> ${safe(x.name || '이름 없음')}\n${x.check.map((t) => `  ${safe(t)}`).join('\n')}`), 3400)}\n\n저절로 막지는 않아요. **/운영 장부**로 확인하고, 필요하면 **/운영 제한**을 쓰세요.`, footer: { text: '최근에 활동한 1,000명까지 살펴요.' } }] };
}

/** 한 일은 데이터베이스에 먼저 적히고, 운영 기록 채널에는 읽기 좋게 한 번 더 올립니다. */
async function log({ ctx, bot, user }, key, title, lines) {
  if (!bot.channels?.log) return;
  await ctx.discord.call('POST', `/channels/${bot.channels.log}/messages`, { allowed_mentions: { parse: [] }, nonce: `lg-${key}`.slice(0, 25), enforce_nonce: true, embeds: [{ color: BLUE, title, description: [`한 사람: <@${user.id}>`, ...lines].join('\n'), timestamp: new Date(ctx.now()).toISOString() }] })
    .catch((e) => console.error('기록 채널:', e.message));
}

async function stats({ ctx }) {
  const s = await ctx.db.call('stats');
  const mb = Number(s.bytes) / 1048576;
  const live = s.tick ? `마지막으로 일한 때 ${when(s.tick)}` : '아직 한 일이 없어요';
  return { embeds: [{ color: s.cron && !s.failed ? BLUE : AMBER, title: '현황', fields: [
    field('유저', `${ko(s.people)}명\n오늘 새로 ${ko(s.fresh)}명`), field('오늘 온 사람', `${ko(s.today)}명\n7일 동안 ${ko(s.week)}명`), field('뽑기', `모두 ${ko(s.pulls)}회\n오늘 ${ko(s.drawn)}회`),
    field('오늘 성좌 이상', `${ko(s.rare)}번`), field('이용 제한', `${ko(s.blocked)}명`), field('사이트 공지', `${ko(s.notices)}개`),
    field('저장 공간', `${mb.toFixed(0)}MB / 500MB`),
    field('자동 소식', [s.cron ? `켜짐 · ${live}` : '꺼짐: 데이터베이스의 예약 작업이 켜지지 않았어요. 안내의 짧은 SQL을 다시 실행해 주세요.', s.waiting && `전할 일 ${ko(s.waiting)}개`, s.failed && `전하지 못한 일 ${ko(s.failed)}개`, s.error && `마지막 오류: ${safe(s.error)}`].filter(Boolean).join('\n'), false),
  ], footer: { text: '오늘 뽑기는 한 사람에 최근 300회까지만 세요.' } }] };
}

async function person({ ctx, bot, options }) {
  const c = await ctx.db.call('find', { target: options['사람'] });
  const odd = c.check?.length;
  return { embeds: [{ color: odd ? AMBER : c.best >= 0 ? color(c.best) : BLUE, title: safe(c.name || '이름 없음'), description: `<@${c.discord}>${c.blocked ? `\n**이용 제한 중:** ${safe(c.blocked)}` : ''}`, fields: [
    field('광자', ko(c.photon)), field('뽑은 횟수', ko(c.pulls)), field('모은 소수', ko(c.own)),
    field('가장 높은 등급', c.best >= 0 ? grade(bot, c.best) : '없음'), field('시작한 날', when(c.created, 'D')), field('마지막 활동', when(c.updated)),
    field('최근 뽑기', c.last.map((x) => `${num(x.n)} ${when(x.at)}`).join('\n') || '없음', false),
    ...(c.check ? [field('기록 점검', fit(verdict(c.check), 1000), false)] : []),
    ...(c.ledger?.length ? [field('최근 광자', fit(c.ledger.map(ledgerLine), 1000), false)] : []),
    field('운영 기록', fit(c.audit.map((x) => auditLine(x, false)), 1000) || '없음', false),
  ] }] };
}

const modal = (id) => ({ custom_id: id, title: '공지 쓰기', components: [
  { type: 18, label: '제목', component: { type: 4, custom_id: 'title', style: 1, max_length: 80, required: true } },
  { type: 18, label: '내용', description: '사이트에도 이대로 보여요.', component: { type: 4, custom_id: 'body', style: 2, max_length: 1500, required: true } },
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
  await log(call, i.id, '공지를 올렸어요', [`제목: ${safe(title)}`, site === '1' ? `사이트에 ${days}일 동안 보여요` : '사이트에는 보이지 않아요']);
  return say(`공지를 올렸어요.${bot.channels?.notice ? ` <#${bot.channels.notice}>` : ' 공지 채널이 없어 디스코드에는 올리지 못했어요.'}${site === '1' ? `\n사이트에도 ${days}일 동안 보여요. 내리려면 **/운영 공지내리기**를 쓰세요.` : ''}`);
}

async function drop(call, chosen) {
  const { i, ctx, by } = call;
  let done = '';
  if (chosen) {
    const r = await ctx.db.call('notice_off', { ...by, key: i.id, id: chosen });
    done = `**${safe(r.title)}** 공지를 사이트에서 내렸어요. 디스코드의 글은 그대로 있어요.`;
    await log(call, i.id, '공지를 내렸어요', [`제목: ${safe(r.title)}`]);
  }
  const list = await ctx.db.call('notices');
  if (!list.length) return say(done || '사이트에 걸린 공지가 없어요.');
  return say(done || '어느 공지를 내릴까요?', { components: [row({ type: 3, custom_id: 'staff:drop', placeholder: '내릴 공지', options: list.map((n) => ({ label: n.title.slice(0, 100), value: String(n.id) })) })] });
}

async function photon(call) {
  const { i, ctx, by, options } = call;
  const r = await ctx.db.call('grant', { ...by, key: i.id, target: options['사람'], amount: options['양'], reason: options['이유'] });
  await log(call, i.id, r.amount < 0 ? '광자를 거뒀어요' : '광자를 줬어요', [`받은 사람: <@${options['사람']}>`, `${ko(r.was)} → ${ko(r.photon)} (${sign(r.amount)})`, `이유: ${safe(options['이유'])}`]);
  return say(`<@${options['사람']}>님의 광자가 ${ko(r.was)}에서 ${ko(r.photon)}이 됐어요. (${sign(r.amount)})${r.amount !== options['양'] ? '\n가진 것보다 많이 거둘 수 없어 0에서 멈췄어요.' : ''}`);
}

async function restrict(call, on) {
  const { i, ctx, by, options, bot } = call;
  if (on && options['사람'] === bot.owner_id) return say('봇의 주인은 제한할 수 없어요.');
  await ctx.db.call(on ? 'block' : 'unblock', { ...by, key: i.id, target: options['사람'], reason: options['이유'] });
  await log(call, i.id, on ? '이용을 제한했어요' : '제한을 풀었어요', [`대상: <@${options['사람']}>`, `이유: ${safe(options['이유'])}`]);
  return say(on ? `<@${options['사람']}>님은 이제 뽑기, 출석, 업적 보상을 쓸 수 없어요. 기록은 그대로 남고, 적은 이유는 그 사람에게도 보여요.` : `<@${options['사람']}>님이 다시 뽑을 수 있어요.`);
}

async function gift(call, [amount, key]) {
  const { i, ctx, by } = call;
  const reason = i.message?.embeds?.[0]?.fields?.find((f) => f.name === '이유')?.value || '';
  const r = await ctx.db.call('gift', { ...by, key, amount: Number(amount), reason });
  if (!r.again) await log(call, key, '모두에게 광자를 줬어요', [`${ko(r.people)}명에게 ${ko(r.amount)}씩`, `이유: ${safe(reason)}`]);
  return say(`${ko(r.people)}명에게 광자 ${ko(r.amount)}씩 줬어요.`);
}

/** modal: 입력 창을 엽니다(바로 답해야 함). update: 눌린 글을 고쳐 씁니다. */
export function staff(call) {
  const { sub, id, options, i, user } = call;
  call.by = { actor: user.id, name: i.member.nick || user.global_name || user.username };
  const [, what, ...rest] = id;
  if (what === 'notice') return { run: () => notice(call, rest) };
  if (what === 'drop') return { update: true, run: () => drop(call, i.data.values?.[0]) };
  if (what === 'gift') return { update: true, run: () => gift(call, rest) };
  if (what === 'no') return { update: true, run: async () => say('그만뒀어요. 아무것도 바뀌지 않았어요.') };
  switch (sub) {
    case '현황': return { run: () => stats(call) };
    case '유저': return { run: () => person(call) };
    case '장부': return { run: () => ledger(call) };
    case '점검': return { run: () => inspect(call) };
    case '광자': return { run: () => photon(call) };
    case '선물': return { run: async () => ({ embeds: [{ color: BLUE, title: '모두에게 광자를 줄까요?', description: '로그인한 적이 있는 모든 사람이 받고, 한꺼번에 되돌릴 수 없어요.', fields: [field('한 사람당', ko(options['양'])), field('이유', options['이유'], false)] }], components: [row(button(`staff:gift:${options['양']}:${i.id}`, '주기', 3), button('staff:no', '그만두기'))] }) };
    case '제한': return { run: () => restrict(call, true) };
    case '제한해제': return { run: () => restrict(call, false) };
    case '공지': return { modal: modal(`staff:notice:${options['사이트'] === false ? 0 : 1}:${options['기간'] || 7}:${options['알림'] ? 1 : 0}`) };
    case '공지내리기': return { run: () => drop(call) };
    case '기록': return { run: async () => { const l = await call.ctx.db.call('audit'); return { embeds: [{ color: BLUE, title: '운영자가 한 일', description: fit(l.map((x) => auditLine(x)), 4000) || '아직 없어요.' }] }; } };
    default: return { run: async () => say('모르는 명령이에요.') };
  }
}
