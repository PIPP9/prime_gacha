// 디스코드가 보낸 요청을 받아 알맞은 곳으로 보냅니다.
//   POST + 서명      : 명령, 단추, 입력 창
//   POST + x-bot-key : 1분마다 도는 예약 작업 (backend의 game.tick)
//   GET              : 연결하기. 명령을 등록하고 서버에 봇을 넣는 화면으로 보냅니다.
import { Db, DbError } from './db.js';
import { Discord, verify } from './discord.js';
import { Pool } from '../js/core/pool.js';
import { SITE, say, row, link } from './text.js';
import { play } from './play.js';
import { staff } from './staff.js';
import { setup } from './guild.js';
import { deliver } from './feed.js';
import { connect } from './connect.js';

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
const plain = (t, status = 200) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
const WAKE = 2;      // 사이트가 깨우는 것은 이만큼(초) 간격으로만 받습니다.
const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d; };
const HIDDEN = 64;
const FRESH = 60000;   // 봇의 상태를 이만큼은 다시 묻지 않습니다.
const SECRET = new Set(['출석', '도감', '업적', '설정', '운영', '설치', '대표']);   // 부른 사람에게만 보이는 답

const OLD = { 사람: '유저', 양: '수량' };   // 명령을 다시 등록하기 전에 남아 있는 예전 이름

export function createBot({ token, supabaseUrl, supabaseKey, later = (p) => p, fetch: f = (...a) => fetch(...a), now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pace = 1 }) {
  const ctx = { now, sleep, pace, supabaseUrl, token, site: SITE, db: new Db({ url: supabaseUrl, key: supabaseKey, fetch: f }), discord: new Discord({ token, fetch: f, sleep }) };
  let state = null, at = 0, pool = null;
  ctx.deliver = (via) => deliver(ctx, via);

  /** 봇의 상태 (이어진 서버, 채널과 역할의 번호, 서명을 확인할 공개 키) */
  ctx.boot = async (force) => {
    if (force || !state || now() - at > FRESH) { state = await ctx.db.call('boot'); at = now(); }
    return state;
  };
  /** 소수 목록. 사이트와 같은 파일을 한 번만 받아 둡니다. */
  ctx.pool = () => (pool ??= (async () => { const r = await f(`${SITE}data/primes.json`, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`소수 목록 응답 ${r.status}`); return new Pool(await r.json()); })().catch((e) => { pool = null; throw e; }));

  /** 시간이 걸리는 일은 먼저 '생각 중'이라고 답해 두고, 끝나면 그 답을 고쳐 씁니다. 디스코드는 3초 안에 답을 바라기 때문입니다. */
  const work = (i, job, self = true) => later((async () => {
    const edit = async (body) => {
      for (let k = 0; ; k++) {
        try { return await ctx.discord.call('PATCH', `/webhooks/${i.application_id}/${i.token}/messages/@original`, { allowed_mentions: { parse: [] }, ...body }, { auth: false }); } catch (e) {
          if (e.status !== 404 || k >= 4) throw e;
          await sleep(400 * (k + 1));     // '생각 중'이라는 답이 디스코드에 닿기 전이면 아직 고칠 글이 없습니다.
        }
      }
    };
    try {
      const out = await job(edit);
      if (out?.whisper) await ctx.discord.call('POST', `/webhooks/${i.application_id}/${i.token}`, { content: out.whisper, flags: HIDDEN, allowed_mentions: { parse: [] } }, { auth: false });     // 눌린 글은 두고 누른 사람에게만 말합니다.
      else if (out) await edit(out);
    } catch (e) {
      if (!(e instanceof DbError && e.plain)) console.error('일을 마치지 못함:', i.data?.name || i.data?.custom_id, e.message);
      const text = e instanceof DbError && e.detail === 'account' && self ? say('사이트에서 Discord로 한 번 로그인하면 바로 쓸 수 있어요.', { components: [row(link(SITE, '사이트 열기'))] })
        : say(e instanceof DbError && e.plain || e.plain ? e.message : '지금은 답할 수 없어요. 잠시 후 다시 시도해 주세요.');
      await edit(text).catch((x) => console.error('답을 고치지 못함:', x.message));
    }
  })());

  async function wake() {
    const from = now();
    ctx.pool().catch(() => {});
    const gate = () => ctx.db.call('gate', { name: 'wake_at', gap: WAKE });
    if (!(await gate())) { await sleep((WAKE + 1) * 1000); if (!(await gate())) return; }     // 방금 깨웠다면, 그 뒤에 쌓인 것까지 한 번에 전합니다.
    await deliver(ctx, 'site', from);
  }

  async function interaction(i) {
    if (i.type === 1) return json({ type: 1 });
    const d = i.data || {};
    const user = i.member?.user;
    if (!i.guild_id || !user) return json({ type: 4, data: { content: '서버에서만 쓸 수 있어요.', flags: HIDDEN } });
    let bot = await ctx.boot();
    if (i.guild_id !== bot.guild_id) bot = await ctx.boot(true);
    const call = { i, d, user, bot, ctx, options: Object.fromEntries((d.options?.[0]?.type === 1 ? d.options[0].options || [] : d.options || []).map((o) => [OLD[o.name] || o.name, o.value])), sub: d.options?.[0]?.type === 1 ? d.options[0].name : '' };
    call.name = i.type === 2 ? d.name : '';
    call.id = i.type === 2 ? [] : String(d.custom_id || '').split(':');

    if (call.name === '설치') { work(i, (edit) => setup(call, edit)); return json({ type: 5, data: { flags: HIDDEN } }); }
    // 다른 서버에 봇이 들어가 있어도 아무것도 해 주지 않습니다.
    if (!bot.guild_id || i.guild_id !== bot.guild_id) return json({ type: 4, data: { content: bot.guild_id ? '이 봇은 다른 서버 전용이에요.' : '아직 준비 중이에요. 봇 주인이 /설치를 한 번 써 주세요.', flags: HIDDEN } });

    if (call.name === '운영' || call.id[0] === 'staff') {
      // 명령이 보이는지와 상관없이, 부를 때마다 역할을 다시 확인합니다.
      if (user.id !== bot.owner_id && !(bot.roles?.staff && i.member.roles?.includes(bot.roles.staff))) return json({ type: 4, data: { content: '운영자만 쓸 수 있어요.', flags: HIDDEN } });
      const r = staff(call);
      if (r.modal) return json({ type: 9, data: r.modal });
      work(i, r.run, false);
      return json(r.update ? { type: 6 } : { type: 5, data: { flags: HIDDEN } });
    }
    const r = play(call);
    if (r?.modal) return json({ type: 9, data: r.modal });
    if (!r) return json({ type: 4, data: { content: '더 이상 쓰지 않는 버튼이에요.', flags: HIDDEN } });
    work(i, r.run, !call.options['유저'] || call.options['유저'] === user.id);
    // 명령을 쓰는 채널 밖에서는 부른 사람에게만 답해, 대화가 밀리지 않게 합니다.
    const desk = bot.channels?.play, away = !!desk && !!i.channel_id && i.channel_id !== desk && i.channel?.parent_id !== desk;
    return json(r.update ? { type: 6 } : { type: 5, data: r.hidden ?? (away || SECRET.has(call.name)) ? { flags: HIDDEN } : {} });
  }

  return async function handler(req) {
    try {
      if (req.method === 'GET') return await connect(ctx, req, plain);
      if (req.method !== 'POST') return plain('', 405);
      if (Number(req.headers.get('content-length') || 0) > 1e6) return plain('', 413);
      const body = await req.text();
      // 사이트에서 소개할 소수가 나오면 브라우저가 깨웁니다. 누구나 부를 수 있지만, 데이터베이스에 쌓인 일을 조금 일찍 전하는 것뿐이라 바꿀 수 있는 것이 없습니다.
      if (body === 'warm') { later(Promise.all([ctx.boot(), ctx.pool()]).catch((e) => console.error('준비하지 못함:', e.message))); return plain('', 202); }     // 연출이 나오는 동안 봇을 미리 깨워 둡니다.
      if (body === 'wake') { later(wake().catch((e) => console.error('전하지 못함:', e.message))); return plain('', 202); }
      let bot = await ctx.boot();
      if (!bot.verify_key) bot = await ctx.boot(true);     // 방금 다른 곳에서 연결했을 수 있습니다.
      if (req.headers.has('x-bot-key')) {
        if (!same(req.headers.get('x-bot-key'), bot.key)) return plain('', 401);
        later(deliver(ctx, 'tick').catch((e) => console.error('전하지 못함:', e.message)));
        return json({ ok: true });
      }
      if (!(await verify(bot.verify_key, req.headers.get('x-signature-ed25519'), req.headers.get('x-signature-timestamp'), body, now()))) return plain('invalid request signature', 401);
      return await interaction(JSON.parse(body));
    } catch (e) {
      console.error('요청을 처리하지 못함:', e.message);
      return plain('', 500);
    }
  };
}
