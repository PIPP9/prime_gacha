// 봇의 주소를 브라우저로 열면 하는 일. 여러 번 열어도 결과는 같습니다.
// 명령 등록, 서명 키 적기, 명령을 받을 주소 등록, 등급 그림 올리기를 마치고 봇을 서버에 넣는 화면으로 보냅니다.
import { COMMANDS } from './commands.js';
import { BOT_PERMS, DiscordError } from './discord.js';
import { DbError } from './db.js';
import { GRADES } from '../js/core/grades.js';
import { art, SITE } from './text.js';

const b64 = async (r) => { const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return `data:image/png;base64,${btoa(s)}`; };
const picture = async (ctx, url) => { const r = await ctx.discord.fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`그림 응답 ${r.status}`); return b64(r); };

/** 사람에게 보여 줄 짧은 까닭. 우리가 만든 오류의 글만 쓰고, 토큰이나 긴 키처럼 보이는 것은 가립니다. */
export const reason = (e) => (e instanceof DbError || e instanceof DiscordError ? e.message : e.name || '알 수 없는 오류').replace(/[\w.-]{30,}/g, '…').slice(0, 200);

/** 어디에서 멈추든 빈 화면 대신 까닭을 보여 주고, 10초 뒤에 다시 해 볼 수 있게 합니다. */
export async function connect(ctx, req, plain) {
  try { return await run(ctx, req, plain); } catch (e) {
    console.error('연결:', e.message);
    await retry(ctx);
    return plain(`연결이 중간에 멈췄어요. 10초 뒤에 이 주소를 다시 열어 주세요.\n\n계속 안 되면 다음 내용을 알려 주세요: ${reason(e)}`, 502);
  }
}
const retry = (ctx) => ctx.db.call('configure', { connect_at: Math.floor(ctx.now() / 1000) - 50 }).catch(() => {});

async function run(ctx, req, plain) {
  const { db, discord } = ctx;
  if (!ctx.token) return plain('봇 토큰이 아직 없어요.\n\nSupabase의 Edge Functions > Secrets에 DISCORD_BOT_TOKEN을 넣고 이 주소를 다시 열어 주세요.', 503);
  let bot;
  try { bot = await ctx.boot(true); } catch (e) {
    console.error('데이터베이스:', e.message);
    return plain(`데이터베이스가 아직 준비되지 않았어요.\n\n봇 연결 안내의 1번 SQL을 실행한 다음 이 주소를 다시 열어 주세요.\n\n계속 안 되면 다음 내용을 알려 주세요: ${reason(e)}`, 503);
  }
  const invite = (id) => `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot+applications.commands&permissions=${BOT_PERMS}`;
  const go = () => new Response(null, { status: 302, headers: { Location: invite(bot.app_id), 'Cache-Control': 'no-store' } });
  const ready = () => plain(`봇이 잘 연결돼 있어요. 명령어 ${COMMANDS.length}개를 새로 등록했어요.\n\n이 창은 닫아도 돼요.`);
  // 누구나 열 수 있는 주소라, 1분에 한 번만 일하고 그 사이에는 안내만 합니다.
  if (!(await db.call('gate', { name: 'connect_at', gap: 60 }))) return bot.ready ? (bot.guild_id ? plain('봇이 잘 연결돼 있어요. 이 창은 닫아도 돼요.') : go()) : plain('아직 준비 중이에요. 1분 뒤에 이 주소를 다시 열어 주세요.', 429);

  let app;
  try { app = await discord.call('GET', '/applications/@me'); } catch (e) {
    console.error('애플리케이션:', e.message);
    await retry(ctx);
    return plain(e.status === 401 ? '봇 토큰이 올바르지 않아요.\n\nDiscord의 Bot 화면에서 Reset Token을 눌러 나온 새 값을 DISCORD_BOT_TOKEN에 다시 넣고, 1분쯤 뒤에 이 주소를 열어 주세요.' : `Discord에 연결하지 못했어요. 10초 뒤에 이 주소를 다시 열어 주세요.\n\n계속 안 되면 다음 내용을 알려 주세요: ${reason(e)}`, 502);
  }
  const slug = new URL(req.url).pathname.split('/').filter((x) => x && x !== 'functions' && x !== 'v1')[0] || 'bot';
  const url = `${ctx.supabaseUrl.replace(/\/+$/, '')}/functions/v1/${slug}`;
  // 주소를 등록하는 순간 디스코드가 서명한 요청을 보내 시험하므로, 서명 키를 먼저 적어 둡니다.
  await db.call('configure', { app_id: app.id, owner_id: app.team?.owner_user_id || app.owner?.id, verify_key: app.verify_key, url });
  await ctx.boot(true);
  try {
    await discord.call('PUT', `/applications/${app.id}/commands`, COMMANDS);
    await discord.call('PATCH', '/applications/@me', { interactions_endpoint_url: url });
  } catch (e) {
    console.error('등록:', e.message);
    await retry(ctx);
    return plain(`Discord에 명령어를 등록하지 못했어요. 10초 뒤에 이 주소를 다시 열어 주세요.\n\n계속 안 되면 다음 내용을 알려 주세요: ${reason(e)}`, 502);
  }
  // 꾸미는 일은 안 되어도 나머지를 막지 않습니다.
  try {
    const have = Object.fromEntries((await discord.call('GET', `/applications/${app.id}/emojis`)).items.map((x) => [x.name, x.id]));
    const emojis = {};
    for (const g of GRADES.keys()) {
      const id = GRADES[g].id;
      emojis[id] = have[`pg_${id}`] || (await discord.call('POST', `/applications/${app.id}/emojis`, { name: `pg_${id}`, image: await picture(ctx, art(g)) })).id;
    }
    await db.call('configure', { emojis });
    const me = await discord.call('GET', '/users/@me');
    if (!me.avatar) await discord.call('PATCH', '/users/@me', { avatar: await picture(ctx, `${SITE}assets/icon-512.png`) });
  } catch (e) { console.error('그림:', e.message); }
  await db.call('configure', { ready: true });
  bot = await ctx.boot(true);
  return bot.guild_id ? ready() : go();
}
