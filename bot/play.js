// 유저가 쓰는 명령과 단추
import { GRADES } from '../js/core/grades.js';
import { MULTI, PITY, PITY_OLD } from '../js/core/gacha.js';
import { ACHIEVEMENTS } from '../js/core/achievements.js';
import { factor } from '../js/core/pool.js';
import { SITE, BLUE, ko, num, safe, when, mark, grade, art, color, bar, button, link, row, say, field, todayKey } from './text.js';
import { josa } from '../js/ui/common/josa.js';
import { syncRoles } from './roles.js';
import { askModal, send, KINDS } from './ask.js';
import { gather, answer, SIZES } from './match.js';
import { COLLECT, RARE } from './rules.js';

const PAGE = 15;
const uuid = (id) => BigInt(id).toString(16).padStart(32, '0').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const again = () => row(button('draw:1', '1회 뽑기'), button('draw:11', '11연 뽑기', 1), button('daily', '출석'));
const digits = (s) => String(s || '').replace(/[,\s_]/g, '').replace(/^0+(?=\d)/, '');

/** 이야기는 사이트처럼 이름을 가려 두고 몇 가지인지만 알려 줍니다. */
export function traits(pool, i, { open = false, max = 6 } = {}) {
  const all = pool.tags[i].map((k) => pool.features[k]);
  const show = all.filter((f) => open || !f.story);
  const lines = show.slice(0, max).map((f) => `**${f.name}** +${f.w}${open && f.story ? `\n${pool.note(f, i) ? `${pool.note(f, i)} · ` : ''}${f.desc}` : ''}`);
  if (show.length > max) lines.push(`외 ${show.length - max}가지`);
  const hidden = all.length - show.length;
  if (hidden) lines.push(`숨은 이야기 ${hidden}가지는 획득하면 볼 수 있어요.`);
  return lines.join('\n').slice(0, 1000);
}

/** 확정까지 남은 횟수. 데이터베이스를 아직 새로 고치지 않았으면 무한의 횟수(6)가 없고, 예전 규칙을 따릅니다. */
export function sure(pity) {
  const limits = pity[6] === undefined ? PITY_OLD : PITY;
  return Object.keys(limits).map((g) => field(`${GRADES[g].name}${GRADES[+g + 1] ? ' 이상' : ''} 확정까지`, `${ko(limits[g] - pity[g])}회`));
}

async function draw({ i, user, bot, ctx }, count, edit) {
  const r = await ctx.db.call('draw', { user: user.id, count, key: uuid(i.id) });
  const best = Math.max(...r.items.map((x) => x.g));
  await edit({ embeds: [{ color: BLUE, title: '체로 소수를 거르고 있어요', description: r.items.map(() => '◇').join(' ') }], components: [] }).catch(() => {});
  await ctx.sleep((best >= 4 ? 2200 : 1200) * ctx.pace);
  const line = (x) => `${mark(bot, x.g)} **${num(x.n)}**  ${GRADES[x.g].name}${x.isNew ? ' · 첫 획득' : ` · ${x.copies}번째 획득 · 광자 +${ko(x.refund)}`}`;
  const one = r.items.length === 1 ? r.items[0] : null;
  const out = {
    embeds: [{
      color: color(best), thumbnail: { url: art(best) },
      title: one ? num(one.n) : best >= 4 ? `${GRADES[best].name} 등급이 나왔어요!` : `${MULTI}연 결과`,
      description: (one ? [line(one)] : [...r.items].sort((a, b) => b.g - a.g).map(line)).join('\n'),
      fields: [field('남은 광자', `${ko(r.photon)}개`), ...sure(r.pity)],
      footer: { text: `${user.global_name || user.username}님의 뽑기 · 누적 ${ko(r.pulls)}회` },
    }],
    components: [again()],
  };
  await edit(out);
  await roles(ctx, bot, user.id, i.member.roles);
  if (best >= RARE) await ctx.deliver('command').catch((e) => console.error('전하지 못함:', e.message));     // 예약 작업을 기다리지 않고 바로 올립니다.
}
/** 답을 보낸 뒤에 역할을 맞춥니다. 실패해도 답은 그대로 둡니다. */
async function roles(ctx, bot, user, have, card) {
  try { return await syncRoles(ctx, bot, user, have || [], card || await ctx.db.call('card', { user })); } catch (e) { console.error('역할을 맞추지 못함:', e.message); return -1; }
}

async function record({ i, user, bot, ctx, options, d }) {
  const id = options['유저'] || user.id;
  const mine = id === user.id;
  const c = await ctx.db.call('card', { user: id });
  if (!mine && c.quiet) return say('기록을 비공개로 설정한 유저예요.');
  const shown = d.resolved?.members?.[id]?.nick || d.resolved?.users?.[id]?.global_name || (mine && (i.member.nick || user.global_name)) || c.name;
  const next = COLLECT.find((n) => n > c.own);
  const body = {
    embeds: [{
      color: c.best >= 0 ? color(c.best) : BLUE, title: `${safe(shown)}님의 기록`, ...(c.best >= 0 && { thumbnail: { url: art(c.best) } }),
      description: `소수 **${ko(c.own)}개**를 보유하고 있어요. (전체의 ${(100 * c.own / c.total).toFixed(1)}%)\n${bar(c.own, next || c.total)} ${next ? `다음 역할까지 ${ko(next - c.own)}개` : ''}`,
      fields: [field('뽑은 횟수', `${ko(c.pulls)}회`), field('출석', `${ko(c.days)}일${c.streak > 1 ? ` · ${c.streak}일 연속` : ''}`), ...(mine ? [field('광자', `${ko(c.photon)}개`)] : [field('시작한 날', when(c.created, 'D'))]),
        field('등급별 소수', c.grades.map((n, g) => `${grade(bot, g)} ${ko(n)}`).join('  '), false), ...(c.face ? [field('대표 소수', num(c.face), false)] : [])],
    }],
    components: mine ? [again()] : [],
  };
  return [body, c, mine];
}

async function daily({ i, user, ctx }) {
  const r = await ctx.db.call('daily', { user: user.id });
  const key = todayKey(ctx.now()), f = factor(Number(key));
  const why = f.length === 1 ? `오늘 날짜 ${josa(key, '은')} 소수라서 보상이 두 배예요!` : `오늘 날짜 ${key} = ${f.join(' × ')}`;
  return { embeds: [{ color: BLUE, title: r.amount ? `광자 ${ko(r.amount)}개를 받았어요` : '오늘은 이미 출석했어요', description: `${why}\n연속 출석 ${r.daily.streak}일째예요. 지금 광자는 ${ko(r.photon)}개예요.` }], components: [again()] };
}

async function codex({ user, bot, ctx }, g, page) {
  const r = await ctx.db.call('codex', { user: user.id, grade: g === '' || g === undefined ? null : String(g), skip: page * PAGE, size: PAGE });
  const name = g === '' || g === undefined ? '모든 등급' : GRADES[g].name;
  if (!r.total) return say(g === '' || g === undefined ? '아직 보유한 소수가 없어요.' : `아직 보유한 ${name} 등급 소수가 없어요.`, { components: [again()] });
  const last = Math.ceil(r.total / PAGE) - 1;
  return {
    content: '', embeds: [{ color: r.items[0] ? color(r.items[0].g) : BLUE, title: `도감 · ${name}`, description: r.items.map((x) => `${mark(bot, x.g)} **${num(x.n)}**  희소성 값 ${ko(x.s)}${x.c > 1 ? ` · ${ko(x.c)}번 획득` : ''}`).join('\n') || '이 페이지에는 소수가 없어요.', footer: { text: `${page + 1} / ${last + 1}쪽 · 모두 ${ko(r.total)}개` } }],
    components: [row({ ...button(`codex:${g ?? ''}:${page - 1}`, '이전'), disabled: page <= 0 }, { ...button(`codex:${g ?? ''}:${page + 1}`, '다음'), disabled: page >= last }, link(`${SITE}#codex`, '사이트에서 보기'))],
  };
}

async function prime({ user, bot, ctx }, text) {
  const s = digits(text);
  if (!/^\d{1,220}$/.test(s)) return say('숫자만 입력해 주세요. 예: 1031');
  const pool = await ctx.pool();
  const i = pool.index.get(s);
  if (i === undefined) {
    if (s.length > 12) return say(`${josa(s, '은', num(s))} 이 게임에 나오지 않는 수예요.`);
    if (Number(s) < 2) return say(`${josa(s, '은')} 소수가 아니에요. 가장 작은 소수는 2예요.`);
    const f = factor(Number(s));
    return f.length === 1 ? say(`${josa(s, '은', `**${num(s)}**`)} 소수지만 아직 이 게임에는 나오지 않아요.`) : say(`${josa(s, '은', `**${num(s)}**`)} 소수가 아니에요.\n${num(s)} = ${f.join(' × ')}`);
  }
  const g = pool.grade[i], ord = pool.ordinal(i);
  const own = await ctx.db.call('own', { user: user.id, n: s });
  return {
    embeds: [{
      color: color(g), title: num(s, 60), thumbnail: { url: art(g) },
      description: own ? `${when(own.first, 'D')}에 처음 획득했${own.copies > 1 ? `고, 지금까지 ${ko(own.copies)}번 획득했어요.` : '어요.'}` : '아직 보유하지 않은 소수예요. 획득하면 특징을 모두 볼 수 있어요.',
      fields: [field('등급', grade(bot, g)), field('희소성 값', ko(pool.score[i])), ...(ord ? [field('순서', `${ko(ord)}번째 소수`)] : []), field(`특징 ${pool.tags[i].length}가지`, own ? traits(pool, i, { open: true }) : '획득하면 볼 수 있어요.', false)],
    }],
  };
}

async function achievements({ user, ctx }, claim) {
  const got = claim ? (await ctx.db.call('claim', { user: user.id })).got : [];
  const list = new Map((await ctx.db.call('achievements', { user: user.id })).map((x) => [x.id, x]));
  const all = ACHIEVEMENTS.filter((a) => list.has(a.id)).map((a) => ({ ...a, ...list.get(a.id) }));
  const ready = all.filter((a) => !a.done && a.now >= a.goal);
  const text = all.map((a) => `${a.done ? '◆' : a.now >= a.goal ? '◈' : '◇'} **${a.name}** · ${a.done ? '보상 받음' : `${ko(a.now)} / ${ko(a.goal)} · 광자 ${ko(a.reward)}개`}`).join('\n');
  const sum = got.reduce((n, x) => n + x.amount, 0);
  return { content: claim ? (sum ? `업적 ${got.length}개를 달성해서 광자 ${ko(sum)}개를 받았어요.` : '지금 받을 수 있는 보상이 없어요.') : '', embeds: [{ color: BLUE, title: `업적 ${all.filter((a) => a.done).length} / ${all.length}`, description: text.slice(0, 4000) }], components: ready.length ? [row(button('claim', `보상 ${ready.length}개 받기`, 3))] : [] };
}

const BELLS = { notice: ['공지 알림', '중요한 공지가 올라오면 알림이 와요.'], match: ['대전 알림', '누군가 /대전모집을 쓰면 알림이 와요.'] };
async function prefs({ i, user, bot, ctx }, quiet, bell, want) {
  const c = quiet === undefined ? await ctx.db.call('card', { user: user.id }) : await ctx.db.call('quiet', { user: user.id, on: quiet });
  const bells = Object.entries(BELLS).filter(([k]) => bot.roles?.[k]).map(([k, [name, text]]) => ({ k, name, text, on: k === bell ? want : i.member.roles.includes(bot.roles[k]) }));
  if (BELLS[bell] && bot.roles?.[bell]) await ctx.discord.call(want ? 'PUT' : 'DELETE', `/guilds/${bot.guild_id}/members/${user.id}/roles/${bot.roles[bell]}`);
  return {
    embeds: [{ color: BLUE, title: '설정', fields: [field('기록 공개', c.quiet ? '꺼짐: 특이점 이상을 획득해도 서버에 소개되지 않고, 다른 유저가 내 기록을 볼 수 없어요.' : '켜짐: 특이점 이상을 획득하면 서버에 소개되고, 다른 유저가 내 기록을 볼 수 있어요.', false), ...bells.map((b) => field(b.name, b.on ? `켜짐: ${b.text}` : '꺼짐: 알림이 오지 않아요.', false))] }],
    components: [row(button(`quiet:${c.quiet ? 0 : 1}`, c.quiet ? '기록 공개 켜기' : '기록 공개 끄기'), ...bells.map((b) => button(`bell:${b.k}:${b.on ? 0 : 1}`, `${b.name} ${b.on ? '끄기' : '켜기'}`)))],
  };
}

/** 명령이나 단추에 맞는 일을 고릅니다. update는 눌린 글을 고쳐 쓰는 것, hidden은 부른 사람에게만 보이는 것입니다. */
export function play(call) {
  const { name, id, options, ctx, bot, user, i } = call;
  const [what, a, b] = id;
  if (name === '뽑기' || what === 'draw') return { run: (edit) => draw(call, Number(options['횟수'] || a || 1) === MULTI ? MULTI : 1, edit) };
  if (name === '출석' || what === 'daily') return { hidden: true, run: () => daily(call) };
  if (name === '기록') return { run: async (edit) => { const r = await record(call); if (!Array.isArray(r)) return r; await edit(r[0]); if (r[2]) await roles(ctx, bot, user.id, i.member.roles, r[1]); } };
  if (name === '도감') return { run: () => codex(call, options['등급'], 0) };
  if (what === 'codex') return { update: true, run: () => codex(call, /^\d$/.test(a) && GRADES[a] ? Number(a) : '', Math.max(0, Math.min(9999, Number(b) || 0))) };
  if (name === '소수') return { run: () => prime(call, options['수']) };
  if (name === '업적') return { run: () => achievements(call) };
  if (what === 'claim') return { update: true, run: () => achievements(call, true) };
  if (name === '대표') return { run: async () => { const n = digits(options['수']); const r = await ctx.db.call('face', { user: user.id, n }); return say(n && r.face === n ? `대표 소수를 ${josa(n, '으로', `**${num(n)}**`)} 설정했어요. 사이트 첫 화면에도 나와요.` : '보유한 소수만 대표 소수로 설정할 수 있어요.'); } };
  if (name === '설정') return { run: () => prefs(call) };
  if (what === 'quiet') return { update: true, run: () => prefs(call, a === '1') };
  if (what === 'notice') return { update: true, run: () => prefs(call, undefined, 'notice', a === '1') };      // 예전 글에 남은 버튼
  if (what === 'bell') return { update: true, run: () => prefs(call, undefined, a, b === '1') };
  if (name === '문의') return { modal: askModal(KINDS[options['종류']] ? options['종류'] : KINDS.length - 1) };
  if (what === 'ask') return a === 'send' ? { hidden: true, run: () => send(call, Number(b)) } : { modal: askModal(KINDS.length - 1) };
  if (name === '대전모집') return { hidden: true, run: () => gather(call, SIZES.includes(options['크기']) ? options['크기'] : SIZES[0]) };
  if (what === 'match') return { update: true, run: () => answer(call, a, b) };
  // 안내 글에 붙은 단추. 안내 글은 그대로 두고 누른 사람에게만 답합니다.
  if (what === 'prefs') return { hidden: true, run: () => prefs(call) };
  if (what === 'roles') return { hidden: true, run: async () => { const c = await ctx.db.call('card', { user: user.id }); const n = await roles(ctx, bot, user.id, i.member.roles, c); return say(c.best < 0 ? '아직 뽑은 소수가 없어요. 한 번만 뽑으면 역할을 받을 수 있어요.' : n < 0 ? '역할을 드리지 못했어요. 운영자에게 서버 설정의 역할 목록에서 봇 역할을 등급 역할보다 위로 옮겨 달라고 말해 주세요.' : n ? '최고 등급과 보유한 소수에 맞는 역할을 드렸어요.' : '이미 알맞은 역할을 가지고 있어요.', c.best < 0 ? { components: [again()] } : {}); } };
  return null;
}
