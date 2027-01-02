// 예약 작업이 깨우면, 데이터베이스에 쌓인 '전할 일'을 디스코드에 전합니다.
import { GRADES } from '../js/core/grades.js';
import { factor } from '../js/core/pool.js';
import { BLUE, SITE, ko, num, grade, art, color, button, link, row, field } from './text.js';
import { josa } from '../js/ui/common/josa.js';
import { syncRoles } from './roles.js';
import { traits } from './play.js';

const member = async (ctx, bot, user) => { try { return await ctx.discord.call('GET', `/guilds/${bot.guild_id}/members/${user}`); } catch (e) { if (e.status === 404) return null; throw e; } };

/** 같은 일을 두 번 받아도 글이 두 번 올라가지 않도록 번호를 붙입니다. */
const post = (ctx, channel, id, body) => ctx.discord.call('POST', `/channels/${channel}/messages`, { allowed_mentions: { parse: [] }, nonce: `pg-${id}`, enforce_nonce: true, ...body })
  .catch((e) => { if (e.status !== 404) throw e; });   // 운영자가 지운 채널에는 올리지 않습니다.

/** 날짜에서 하루에 하나를 고릅니다. 날짜가 소수면 그 수, 아니면 프리즘 이상에서 날마다 다른 수를 고릅니다. */
export function pick(pool, day) {
  const d = pool.index.get(String(Number(day.slice(4))));
  if (d !== undefined) return d;
  const list = pool.grade.reduce((a, g, i) => { if (g >= 2 && pool.nums[i].length <= 12) a.push(i); return a; }, []);
  const n = Math.floor(Date.UTC(day.slice(0, 4), day.slice(4, 6) - 1, day.slice(6)) / 86400000);
  return list[(n * 611) % list.length];   // 611은 목록의 길이와 서로소라서 한 바퀴를 돌 때까지 겹치지 않습니다.
}

export function todayPost(pool, bot, day) {
  const i = pick(pool, day), g = pool.grade[i];
  const f = factor(Number(day));
  return {
    embeds: [{
      color: color(g), title: `오늘의 소수 ${num(pool.nums[i])}`, thumbnail: { url: art(g) },
      description: `${Number(day.slice(0, 4))}년 ${Number(day.slice(4, 6))}월 ${Number(day.slice(6))}일\n${f.length === 1 ? `오늘 날짜 ${josa(day, '은', `**${day}**`)} 소수예요. 출석 보상이 두 배예요!` : `${day} = ${f.join(' × ')}`}`,
      fields: [field('등급', grade(bot, g)), field('희소성 값', ko(pool.score[i])), ...(pool.ordinal(i) ? [field('순서', `${ko(pool.ordinal(i))}번째 소수`)] : []), field(`특징 ${pool.tags[i].length}가지`, traits(pool, i, { max: 5 }), false)],
    }],
    components: [row(button('daily', '출석하기', 1), link(SITE, '사이트 열기'))],
  };
}

async function one(ctx, bot, x) {
  if (x.kind === 'today') { if (bot.channels?.today) await post(ctx, bot.channels.today, x.id, todayPost(await ctx.pool(), bot, x.data.day)); return; }
  if (!x.who?.discord) return;
  // 서버에 들어와 있는 사람만 소개하고 역할을 줍니다.
  const m = await member(ctx, bot, x.who.discord);
  if (!m) return;
  if (x.kind === 'role') { await syncRoles(ctx, bot, x.who.discord, m.roles, x.who); return; }
  if (x.kind === 'rare' && !x.who.quiet && bot.channels?.rare) {
    const pool = await ctx.pool();
    const i = pool.index.get(x.data.n), g = x.data.g;
    await post(ctx, bot.channels.rare, x.id, { embeds: [{
      color: color(g), title: num(x.data.n), thumbnail: { url: art(g) },
      description: `<@${x.who.discord}>님이 ${grade(bot, g)} 등급 소수를 ${x.data.new ? '처음으로' : '또'} 획득했어요!`,
      fields: i === undefined ? [] : [field('희소성 값', ko(pool.score[i])), field(`특징 ${pool.tags[i].length}가지`, traits(pool, i, { max: 3 }), false)],
      footer: { text: GRADES[g].en },
    }] });
  }
}

export async function deliver(ctx) {
  const bot = await ctx.boot(true);
  if (!bot.guild_id) return 0;
  let n = 0;
  for (let k = 0; k < 6; k++) {
    const list = await ctx.db.call('take');
    for (const x of list) {
      try { await one(ctx, bot, x); await ctx.db.call('done', { id: x.id }); n++; } catch (e) {
        console.error('전하지 못함:', x.kind, e.message);
        await ctx.db.call('fail', { id: x.id, error: `${x.kind}: ${e.message}` });
      }
    }
    if (list.length < 10) break;
  }
  return n;
}
