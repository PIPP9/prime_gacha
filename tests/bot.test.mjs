// 봇을 끝에서 끝까지 돌려 봅니다. 데이터베이스는 진짜 PostgreSQL(PGlite)이고, 디스코드는 아래의 흉내입니다.
// 디스코드 흉내는 공식 문서의 제한(이름 규칙, 글자 수, 단추 수)을 어기면 거절합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import { SUPABASE } from './supabase.mjs';
import { Pool } from '../js/core/pool.js';
import { createBot } from '../bot/app.js';
import { COMMANDS } from '../bot/commands.js';
import { BOT_PERMS, perm, verify } from '../bot/discord.js';
import { ROLES, AREAS } from '../bot/guild.js';
import { pick, todayPost } from '../bot/feed.js';
import { wanted } from '../bot/roles.js';
import { inputs, fit, because } from '../bot/staff.js';
import { num, safe } from '../bot/text.js';
import { reason } from '../bot/connect.js';
import { DiscordError } from '../bot/discord.js';

const { PGlite } = await import('@electric-sql/pglite').catch(() => ({}));
const it = (name, fn) => test(name, { skip: PGlite ? false : 'PGlite가 없습니다' }, fn);
const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const pool = new Pool(JSON.parse(file('data/primes.json')));

// ── 디스코드 흉내 ──
const OWNER = '100000000000000001', GUILD = '200000000000000001', APP = '300000000000000001';
const keys = generateKeyPairSync('ed25519');
const VERIFY = keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
let seq = 400000000000000000n;
const sid = () => String(++seq);
const d = { commands: null, endpoint: null, emojis: [], avatar: null, me: 0, guild: null, fail: null, calls: [], replies: new Map(), limited: 0 };
const newGuild = () => ({ icon: null, roles: [{ id: GUILD, name: '@everyone' }, { id: sid(), name: '내가 만든 역할' }], channels: [{ id: sid(), name: '일반', type: 0 }], rules: [], invites: [], members: new Map([[OWNER, []]]), messages: [] });
d.guild = newGuild();

const NAME = /^[-_\u02BC\p{L}\p{N}]{1,32}$/u;
const bad = (why) => { throw Object.assign(new Error(why), { bad: true }); };
function checkMessage(m) {
  if ((m.content || '').length > 2000) bad('content');
  let sum = 0;
  for (const e of m.embeds || []) {
    if ((e.title || '').length > 256 || (e.description || '').length > 4096 || (e.fields || []).length > 25 || (e.footer?.text || '').length > 2048) bad('embed');
    for (const f of e.fields || []) { if (!f.name || !f.value || f.name.length > 256 || f.value.length > 1024) bad(`field ${f.name}=${f.value}`); sum += f.name.length + f.value.length; }
    sum += (e.title || '').length + (e.description || '').length + (e.footer?.text || '').length;
    if (e.color !== undefined && !(e.color >= 0 && e.color <= 0xffffff)) bad('color');
  }
  if (sum > 6000) bad('embed sum');
  if (!m.content && !m.embeds?.length) bad('empty');
  if ((m.nonce || '').length > 25) bad('nonce');
  const ids = new Set();
  for (const r of m.components || []) {
    if (r.type !== 1 || !r.components.length || r.components.length > 5) bad('row');
    for (const c of r.components) {
      if (c.type === 2) { if (!c.label || c.label.length > 80) bad('label'); if (c.style === 5 ? !c.url || c.custom_id : !c.custom_id || c.custom_id.length > 100) bad('button'); }
      if (c.type === 3 && !(c.options.length >= 1 && c.options.length <= 25)) bad('select');
      if (c.custom_id) { if (ids.has(c.custom_id)) bad(`같은 단추 ${c.custom_id}`); ids.add(c.custom_id); }
    }
  }
}
const need = (overwrites) => { for (const o of overwrites || []) if ((BigInt(o.allow) | BigInt(o.deny)) & ~BOT_PERMS) bad('봇에게 없는 권한'); };

async function discord(method, path, body, headers) {
  const G = d.guild;
  d.calls.push(`${method} ${path}`);
  const hook = path.match(/^\/webhooks\/(\d+)\/([^/]+)\/messages\/@original$/);
  if (hook) { assert.equal(headers.Authorization, undefined); if (d.early-- > 0) return 404; checkMessage(body); const l = d.replies.get(hook[2]) || []; l.push(body); d.replies.set(hook[2], l); return {}; }
  if (path.startsWith('/invites/')) return G.invites.includes(path.slice(9)) ? { code: path.slice(9) } : 404;
  if (headers.Authorization !== 'Bot 진짜토큰') return 401;
  if (d.fail?.(method, path, body)) return 500;
  if (d.limited-- > 0) return [429, { retry_after: 0.01 }];
  let m;
  if (path === '/applications/@me' && method === 'GET') return { id: APP, verify_key: VERIFY, owner: { id: OWNER } };
  if (path === '/applications/@me') {
    // 디스코드는 주소를 받아들이기 전에 맞는 서명과 틀린 서명을 보내 봅니다.
    const ping = JSON.stringify({ type: 1 });
    const good = await send(ping), wrong = await send(ping, { forge: true });
    if (good.status !== 200 || (await good.json()).type !== 1 || wrong.status !== 401) bad('interactions_endpoint_url');
    d.endpoint = body.interactions_endpoint_url; return {};
  }
  if (path === `/applications/${APP}/commands`) { checkCommands(body); d.commands = body; return body; }
  if (path === `/applications/${APP}/emojis`) { if (method === 'GET') return { items: d.emojis }; assert.match(body.image, /^data:image\/png;base64,/); const e = { id: sid(), name: body.name }; d.emojis.push(e); return e; }
  if (path === '/users/@me') { if (method === 'PATCH') d.avatar = body.avatar; return { id: APP, avatar: d.avatar }; }
  if (path === `/guilds/${GUILD}`) { if (method === 'PATCH') G.icon = body.icon; return { id: GUILD, icon: G.icon }; }
  if (path === `/guilds/${GUILD}/roles`) { if (method === 'GET') return G.roles; if (BigInt(body.permissions) & ~BOT_PERMS) bad('봇에게 없는 권한'); const r = { id: sid(), ...body }; G.roles.push(r); return r; }
  if (path === `/guilds/${GUILD}/channels`) {
    if (method === 'GET') return G.channels;
    need(body.permission_overwrites); if (!body.name || (body.topic || '').length > 1024) bad('channel'); if (body.parent_id) assert.ok(G.channels.some((c) => c.id === body.parent_id && c.type === 4));
    const c = { id: sid(), ...body }; G.channels.push(c); return c;
  }
  if (path === `/guilds/${GUILD}/auto-moderation/rules`) { if (method === 'GET') return G.rules; assert.ok(body.name && body.event_type && body.trigger_type && body.actions.length); G.rules.push({ id: sid(), ...body }); return {}; }
  if ((m = path.match(/^\/guilds\/\d+\/members\/(\d+)$/))) return G.members.has(m[1]) ? { user: { id: m[1] }, roles: G.members.get(m[1]) } : 404;
  if ((m = path.match(/^\/guilds\/\d+\/members\/(\d+)\/roles\/(\d+)$/))) { const l = G.members.get(m[1]); if (!l) return 404; if (d.low) return 403; assert.ok(G.roles.some((r) => r.id === m[2])); const k = l.indexOf(m[2]); if (method === 'PUT' && k < 0) l.push(m[2]); if (method === 'DELETE' && k >= 0) l.splice(k, 1); return null; }
  if ((m = path.match(/^\/channels\/(\d+)$/)) && method === 'PATCH') { const c = G.channels.find((x) => x.id === m[1]); if (!c) return 404; assert.deepEqual(Object.keys(body), ['topic']); return Object.assign(c, body); }
  if ((m = path.match(/^\/channels\/(\d+)\/invites$/))) { const code = `c${sid()}`; G.invites.push(code); return { code }; }
  if ((m = path.match(/^\/channels\/(\d+)\/messages$/))) {
    if (!G.channels.some((c) => c.id === m[1])) return 404;
    checkMessage(body); assert.ok(body.allowed_mentions, '부르기를 막지 않은 글');
    const same = body.enforce_nonce && G.messages.find((x) => x.nonce === body.nonce);
    if (same) return same;
    const x = { id: sid(), channel: m[1], ...body }; G.messages.push(x); return x;
  }
  if ((m = path.match(/^\/channels\/(\d+)\/messages\/(\d+)$/))) { const x = G.messages.find((y) => y.id === m[2]); if (!x) return 404; checkMessage(body); Object.assign(x, body); return x; }
  throw new Error(`모르는 주소 ${method} ${path}`);
}
function checkCommands(list) {
  const option = (o) => { assert.match(o.name, NAME); assert.ok(o.description && o.description.length <= 100, o.name); let free = false; for (const x of o.options || []) { if (x.type > 2) { if (!x.required) free = true; else assert.ok(!free, `${o.name}: 꼭 필요한 것이 뒤에 있습니다`); } option(x); } assert.ok((o.options || []).length <= 25 && (o.choices || []).length <= 25); };
  assert.equal(new Set(list.map((c) => c.name)).size, list.length);
  list.forEach(option);
}

// ── 데이터베이스와 봇 ──
let db, dbDown = false, refuse = null, older = null;
const q = async (s, p) => (await db.query(s, p)).rows;
async function rpc(body, headers) {
  if (headers.apikey !== 'sb_secret_시험') return [401, { message: 'Invalid API key' }];
  if (dbDown) return [404, { message: 'Could not find the function', code: 'PGRST202' }];
  const no = refuse?.(body.p_op, body.p); if (no) return [400, no];
  try { const r = await db.transaction(async (t) => { await t.exec('set local role service_role'); return (await t.query('select public.bot_api($1, $2) r', [body.p_op, body.p])).rows[0].r; }); return [200, older ? older(body.p_op, r) : r]; } catch (e) { return [400, { message: e.message, code: e.code, details: e.detail }]; }
}
const res = (status, x) => new Response(status === 204 ? null : JSON.stringify(x), { status });
async function net(url, { method = 'GET', headers = {}, body } = {}) {
  const u = new URL(url), b = body ? JSON.parse(body) : undefined;
  if (u.pathname === '/rest/v1/rpc/bot_api') return res(...await rpc(b, headers));
  if (u.host === 'pipp9.github.io') return new Response(file(u.pathname.replace('/prime_gacha/', '')));
  assert.equal(u.origin, 'https://discord.com');
  try { const r = await discord(method, u.pathname.replace('/api/v10', ''), b, headers); return typeof r === 'number' ? res(r, { message: `${r}` }) : Array.isArray(r) && r[0] === 429 ? res(429, r[1]) : r === null ? res(204) : res(200, r); } catch (e) { if (e.bad) return res(400, { message: e.message }); throw e; }
}
let jobs = [], clock = 0;
const make = (token = '진짜토큰') => createBot({ token, supabaseUrl: 'https://ref.supabase.co', supabaseKey: 'sb_secret_시험', fetch: net, later: (p) => { jobs.push(p); }, now: () => Date.now() + clock, sleep: async () => {} });
let bot = make();
const idle = async () => { while (jobs.length) { const j = jobs; jobs = []; await Promise.all(j); } };
const signed = (body, { forge, at = Date.now() + clock } = {}) => { const t = String(Math.floor(at / 1000)); return { 'x-signature-ed25519': (forge ? Buffer.alloc(64, 1) : sign(null, Buffer.from(t + body), keys.privateKey)).toString('hex'), 'x-signature-timestamp': t }; };
function send(body, o) { return bot(new Request('https://ref.supabase.co/bot', { method: 'POST', body, headers: signed(body, o) })); }
const open = async () => { const r = await bot(new Request('https://ref.supabase.co/bot')); await idle(); return r; };

const USERS = new Map();
/** 명령이나 단추를 누르고, 바로 온 답과 마지막으로 고쳐진 글을 돌려줍니다. */
async function press(user, data, more = {}) {
  const id = more.id || sid(), token = `tok${sid()}`;
  const i = { id, token, application_id: APP, type: data.custom_id ? (data.components ? 5 : 3) : 2, guild_id: GUILD, app_permissions: String(BOT_PERMS), data, member: { user: { id: user, username: `u${user}`, global_name: USERS.get(user) || null }, nick: null, roles: [...(d.guild.members.get(user) || [])] }, ...more };
  const r = await send(JSON.stringify(i));
  assert.equal(r.status, 200);
  const first = await r.json();
  await idle();
  const all = d.replies.get(token) || [];
  return { first, all, last: all.at(-1), text: JSON.stringify(all.at(-1) || first) };
}
const cmd = (name, o = {}, sub) => { const options = Object.entries(o).map(([k, value]) => ({ name: k, value })); return { name, options: sub ? [{ type: 1, name: sub, options }] : options }; };
const ops = (sub, o) => cmd('운영', o, sub);
async function person(discordId, name, join = true) {
  const id = randomUUID();
  await q('insert into auth.users values ($1, $2)', [id, {}]);
  await q(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, 'discord')`, [discordId, id, { full_name: name, custom_claims: { global_name: name } }]);
  await q('select game.state($1)', [id]);
  USERS.set(discordId, name);
  if (join) d.guild.members.set(discordId, d.guild.members.get(discordId) || []);
  return id;
}
const role = (k) => d.guild.roles.find((r) => r.name === ROLES.find((x) => x.key === k).name).id;
const channel = (k) => d.guild.channels.find((c) => c.name === AREAS.flatMap((a) => [a, ...a.channels]).find((x) => x.key === k).name).id;
const posts = (k) => d.guild.messages.filter((m) => m.channel === channel(k));
const tick = async () => { const key = (await q('select key from game.bot'))[0].key; const r = await bot(new Request('https://ref.supabase.co/bot', { method: 'POST', body: '{}', headers: { 'x-bot-key': key } })); await idle(); return r; };

// ── 데이터베이스 없이 볼 수 있는 것 ──
test('명령 이름과 길이가 디스코드의 규칙에 맞는다', () => checkCommands(COMMANDS));

test('서명이 틀리거나, 내용이 바뀌었거나, 오래된 요청은 받지 않는다', async () => {
  const body = '{"type":1}', now = Date.now();
  const h = signed(body, { at: now });
  const v = (k, s, t, b, n = now) => verify(k, s, t, b, n);
  assert.equal(await v(VERIFY, h['x-signature-ed25519'], h['x-signature-timestamp'], body), true);
  assert.equal(await v(VERIFY, h['x-signature-ed25519'], h['x-signature-timestamp'], `${body} `), false);
  assert.equal(await v(VERIFY, h['x-signature-ed25519'], h['x-signature-timestamp'], body, now + 400000), false);
  for (const [k, s, t] of [['', '', ''], [VERIFY, null, null], [VERIFY, 'zz', '1'], [undefined, h['x-signature-ed25519'], h['x-signature-timestamp']]]) assert.equal(await v(k, s, t, body), false);
});

test('관리자 권한을 바라지 않고, 만들 역할의 권한은 봇이 가진 것뿐이다', () => {
  assert.equal(BOT_PERMS & perm('admin'), 0n);
  for (const r of ROLES) assert.equal(BigInt(r.permissions) & ~BOT_PERMS, 0n);
});

test('오늘의 소수는 날마다 바뀌고, 달력에 있는 날은 그 수가 나온다', () => {
  assert.equal(pool.nums[pick(pool, '20271031')], '1031');
  const seen = new Set();
  for (let t = Date.UTC(2027, 0, 1), n = 0; n < 900; n++, t += 86400000) { const day = new Date(t).toISOString().slice(0, 10).replaceAll('-', ''); const i = pick(pool, day); if (!pool.index.has(String(Number(day.slice(4))))) { assert.ok(!seen.has(i), day); seen.add(i); } checkMessage(todayPost(pool, {}, day)); }
});

test('꾸밈 문자가 든 이름과 아주 긴 수', () => {
  assert.equal(safe('**관리자** <@1>'), '\\*\\*관리자\\*\\* \\<\\@1\\>');
  assert.equal(reason(new DiscordError(`응답 401 ${'M'.repeat(24)}.${'a'.repeat(40)}`, 401)), '응답 401 …');
  assert.equal(reason(new TypeError('비밀이 섞였을 수 있는 글')), 'TypeError');
  assert.equal(num('1031'), '1,031');
  assert.equal(fit(['가', '나'], 100), '가\n나');
  assert.ok(fit(Array.from({ length: 99 }, () => '가'.repeat(30)), 1000).length <= 1000);
  assert.deepEqual(['draw:11:340', 'claim:tiny', 'enhance:3:1031', 'daily:20270102', 'grant:1', '?', '*새 이유*'].map((x) => because(x)), ['11회 뽑기 (광자 340개 돌려받음)', "업적 '한 자리 소수 사총사'", '소수 1,031 강화', '출석 보상', '운영자 지급', '**이유 없음**', '\\*새 이유\\*']);
  assert.ok(num('9'.repeat(200)).length < 40);
  assert.deepEqual(wanted({ best: -1, own: 0 }), []);
  assert.deepEqual(wanted({ best: 4, own: 997 }), ['g4', 'c997']);
  assert.deepEqual(inputs([{ type: 18, component: { custom_id: 'a', value: ' 가 ' } }, { type: 1, components: [{ custom_id: 'b', value: '나' }] }]), { a: '가', b: '나' });
});

test('안내의 SQL은 setup.sql과 같고, 안내가 가리키는 봇은 지금의 봇과 같다', () => {
  const doc = file('docs/DISCORD_BOT.md').toString();
  assert.equal(doc.match(/```sql\n([^]*?)```/)[1], file('backend/setup.sql').toString());
  const sha = doc.match(/prime_gacha\/([0-9a-f]{40})\/bot\/main\.js/)[1];
  const git = (...a) => execFileSync('git', a, { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try { git('cat-file', '-e', `${sha}^{commit}`); } catch { return; }      // 기록을 다 받지 않은 곳에서는 견줄 수 없습니다.
  const used = [...new Set(readdirSync(new URL('../bot/', import.meta.url)).filter((f) => f.endsWith('.js')).flatMap((f) => [...file(`bot/${f}`).toString().matchAll(/from '\.\.\/(js\/[\w./-]+)'/g)].map((m) => m[1])))];   // 봇이 함께 쓰는 사이트의 파일
  assert.ok(used.includes('js/core/pool.js'));
  assert.equal(git('diff', '--stat', sha, '--', 'bot', ...used), '', '봇을 고쳤으면 먼저 올리고, 안내의 주소를 그 커밋으로 바꿔 주세요');
});

// ── 연결 ──
it('주소를 열면 모자란 것을 알려 주고, 다 있으면 등록한 뒤 봇을 넣는 화면으로 보낸다', async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  await db.exec(`create schema net; create table net.sent (url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as 'insert into net.sent values ($1, $2, $4); select 1::bigint';`);
  await db.exec(file('backend/schema.sql').toString());

  bot = make('');
  assert.match(await (await open()).text(), /DISCORD_BOT_TOKEN/);
  bot = make(); dbDown = true;
  assert.match(await (await open()).text(), /1번 SQL/);
  dbDown = false;
  bot = make('틀린토큰');
  assert.match(await (await open()).text(), /토큰이 올바르지 않아요/);
  bot = make();
  assert.equal((await open()).status, 429);          // 실패한 뒤에는 10초를 기다립니다.
  // 데이터베이스나 디스코드가 도중에 거절해도 빈 화면이 아니라 까닭이 나오고, 10초 뒤에 다시 할 수 있습니다.
  const wait = () => q(`update game.bot set data = data || jsonb_build_object('connect_at', (data ->> 'connect_at')::bigint - 11) where id`);
  await wait(); refuse = (op, p) => op === 'configure' && p.verify_key && { message: 'UPDATE requires a WHERE clause', code: '21000' };
  const stopped = await open();
  assert.equal(stopped.status, 502); assert.match(await stopped.text(), /멈췄어요[^]*UPDATE requires a WHERE clause/);
  refuse = null; await wait(); d.fail = (m, p) => m === 'PUT' && p.endsWith('/commands');
  assert.match(await (await open()).text(), /등록하지 못했어요[^]*Discord 오류 500/);
  d.fail = null;
  const pass = () => q(`update game.bot set data = data - 'connect_at'`);
  await pass();
  let r = await open();
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), new RegExp(`client_id=${APP}&scope=bot\\+applications.commands&permissions=${BOT_PERMS}$`));
  assert.equal(d.endpoint, 'https://ref.supabase.co/functions/v1/bot');
  assert.equal(d.commands.length, COMMANDS.length);
  assert.equal(d.emojis.length, 6);
  assert.ok(d.avatar);
  const n = d.calls.length;
  assert.equal((await open()).status, 302);          // 바로 다시 열면 디스코드를 부르지 않습니다.
  assert.equal(d.calls.length, n);
  await pass(); await open();
  assert.equal(d.emojis.length, 6);
  assert.ok(!JSON.stringify(await q('select * from game.bot')).includes('토큰'));
});

it('서명 없는 요청과 틀린 암호는 거절한다', async () => {
  assert.equal((await send('{"type":1}', { forge: true })).status, 401);
  assert.equal((await bot(new Request('https://x/bot', { method: 'POST', body: '{"type":1}' }))).status, 401);
  assert.equal((await bot(new Request('https://x/bot', { method: 'POST', body: '{}', headers: { 'x-bot-key': randomUUID() } }))).status, 401);
  assert.equal((await bot(new Request('https://x/bot', { method: 'PUT', body: '{}' }))).status, 405);
});

// ── 서버 만들기 ──
it('주인만 설치할 수 있고, 그 전에는 아무 명령도 듣지 않는다', async () => {
  await person(OWNER, '주인'); await person('500', '가'); await person('501', '나'); await person('502', '밖', false);
  assert.match((await press('500', cmd('뽑기'))).text, /봇 주인이 \/설치/);
  assert.match((await press('500', cmd('설치'))).text, /주인만/);
  assert.match((await press(OWNER, cmd('설치'), { app_permissions: String(perm('view')) })).text, /권한이 부족해요/);
  assert.equal(d.guild.roles.length, 2);
});

it('도중에 끊겨도 다시 부르면 이어서 만들고, 직접 만든 것과 고친 것은 그대로 둔다', async () => {
  const mine = d.guild.channels[0];
  let n = 0;
  d.fail = (m, p) => m === 'POST' && p.endsWith('/channels') && ++n === 6;
  assert.match((await press(OWNER, cmd('설치'))).text, /멈췄어요/);
  d.fail = null; d.limited = 2;
  const r = await press(OWNER, cmd('설치'));
  assert.match(r.text, /설치가 끝났어요/);
  const total = AREAS.length + AREAS.flatMap((a) => a.channels).length;
  assert.equal(d.guild.channels.length, total + 1);
  assert.equal(d.guild.roles.length, ROLES.length + 2);
  assert.equal(d.guild.rules.length, 2);
  assert.equal(posts('guide').length, 1);
  assert.ok(d.guild.icon);
  assert.ok(d.guild.members.get(OWNER).includes(role('staff')));
  // 권한
  const over = (k) => d.guild.channels.find((c) => c.id === channel(k)).permission_overwrites;
  assert.ok(BigInt(over('desk').find((o) => o.id === GUILD).deny) & perm('view'));
  assert.ok(BigInt(over('notice').find((o) => o.id === GUILD).deny) & perm('send'));
  assert.deepEqual(over('chat'), []);
  // 이름을 바꾸고 하나를 지운 뒤 다시
  d.guild.channels.find((c) => c.id === channel('play')).topic = '내가 고침';
  const gone = channel('idea');
  d.guild.channels = d.guild.channels.filter((c) => c.id !== gone);
  const before = structuredClone(d.guild.channels);
  const today = AREAS[1].channels.find((c) => c.key === 'today');
  d.guild.channels.find((c) => c.id === channel('today')).topic = today.was;     // 예전 봇이 붙인 설명만 새 글로 바뀝니다.
  await press(OWNER, cmd('설치'));
  assert.deepEqual(d.guild.channels.filter((c) => c.id !== channel('idea')), before);
  assert.equal(d.guild.channels.length, total + 1);
  assert.ok(d.guild.channels.includes(mine) || d.guild.channels.some((c) => c.id === mine.id));
  assert.equal(posts('guide').length, 1);
  assert.equal(d.guild.invites.length, 1);
  assert.ok(!d.calls.some((c) => /^DELETE \/(channels|guilds\/\d+\/(roles|channels))/.test(c)));
  const info = (await q('select public.site_info() r'))[0].r;
  assert.match(info.invite, /^https:\/\/discord\.gg\/c\d+$/);
  await press(OWNER, cmd('설치', { 바로가기: false }));
  assert.equal((await q('select public.site_info() r'))[0].r.invite, '');
  await press(OWNER, cmd('설치'));
});

it('다른 서버에서는 아무것도 하지 않고, 옮기기를 켜야 옮긴다', async () => {
  const there = { guild_id: '999' };
  assert.match((await press('500', cmd('뽑기'), there)).text, /다른 서버/);
  assert.match((await press(OWNER, ops('현황'), there)).text, /다른 서버/);
  assert.match((await press(OWNER, cmd('설치'), there)).text, /이미 다른 서버에/);
  assert.equal((await q(`select data ->> 'guild_id' g from game.bot`))[0].g, GUILD);
});

// ── 유저 ──
it('뽑기는 사이트와 같은 계정과 규칙을 쓰고, 같은 요청이 두 번 와도 한 번만 뽑는다', async () => {
  const id = sid();
  const r = await press('500', cmd('뽑기', { 횟수: 11 }), { id });
  assert.deepEqual(r.first, { type: 5, data: {} });
  assert.equal(r.all.length, 2);                       // 체를 거르는 모습, 그리고 결과
  assert.equal(r.last.embeds[0].description.split('\n').length, 11);
  const s = async () => (await q(`select pulls, photon from public.players join public.profiles using (user_id) where discord_id = '500'`))[0];
  assert.equal((await s()).pulls, 11);
  assert.equal((await press('500', cmd('뽑기', { 횟수: 11 }), { id })).text, r.text);
  assert.equal((await s()).pulls, 11);
  d.early = 3;                                          // 답이 디스코드에 닿기 전에 고치려고 했을 때
  assert.match((await press('500', { custom_id: 'draw:1' })).text, /님의 뽑기/);
  assert.equal((await s()).pulls, 12);
  assert.ok(d.guild.members.get('500').some((x) => [0, 1, 2, 3, 4, 5].some((g) => x === role(`g${g}`))));
  await q(`update public.players set photon = 5, at = now() where pulls = 12`);
  assert.match((await press('500', cmd('뽑기'))).text, /광자가 부족해요/);
});

it('사이트에서 답을 못 받은 사이 디스코드에서 뽑아도, 사이트의 재시도는 처음 결과를 돌려준다', async () => {
  const a = (await q(`select user_id u from public.profiles where discord_id = '501'`))[0].u;
  const key = randomUUID();
  const draw = async () => (await q('select game.draw($1, 1, $2) r', [a, key]))[0].r;
  const first = await draw();
  await press('501', cmd('뽑기'));
  assert.deepEqual(await draw(), first);
  assert.equal((await q('select pulls from public.players where user_id = $1', [a]))[0].pulls, 2);
  for (let i = 0; i < 7; i++) await press('501', { custom_id: 'draw:1' });
  assert.equal((await q('select count(*)::int c from game.draw_keys where user_id = $1', [a]))[0].c, 5);
});

it('로그인한 적 없는 사람에게는 사이트로 가는 길을 알려 준다', async () => {
  for (const x of [cmd('뽑기'), cmd('출석'), cmd('기록'), cmd('도감'), cmd('업적'), cmd('설정')]) assert.match((await press('777', x)).text, /로그인하면.*사이트 열기/);
  for (const k of ['유저', '사람']) assert.match((await press('500', cmd('기록', { [k]: '777' }))).text, /아직 사이트에서 Discord로 로그인하지 않은/);
  assert.match((await press('777', cmd('소수', { 수: '7' }))).text, /아직 보유하지 않은/);
});

it('출석, 기록, 도감, 업적, 대표, 설정이 모두 답한다', async () => {
  const day = await press('500', cmd('출석'));
  assert.equal(day.first.data.flags, 64);
  assert.match(day.text, /받았어요/);
  assert.match((await press('500', { custom_id: 'daily' })).text, /이미 출석했어요/);
  const mine = (await press('500', cmd('기록'))).text, other = (await press('501', cmd('기록', { 유저: '500' }))).text;
  assert.match(mine, /"광자"/); assert.doesNotMatch(other, /"광자"/);
  const codex = await press('500', cmd('도감'));
  assert.match(codex.text, /희소성/);
  const page = await press('500', { custom_id: 'codex::1' });
  assert.equal(page.first.type, 6);
  assert.match((await press('500', { custom_id: 'codex:5:0' })).text, /특이점/);
  assert.match((await press('500', cmd('업적'))).text, /보상 \d+개 받기/);
  const claimed = await press('500', { custom_id: 'claim' });
  assert.match(claimed.text, /광자 [\d,]+개를 받았어요/);
  assert.match((await press('500', { custom_id: 'claim' })).text, /받을 수 있는 보상이 없어요/);
  const n = (await q(`select n from public.collection join public.profiles using (user_id) where discord_id = '500' limit 1`))[0].n;
  assert.match((await press('500', cmd('대표', { 수: n }))).text, /설정했어요/);
  assert.match((await press('500', cmd('대표', { 수: '4' }))).text, /보유한 소수만/);
  assert.match((await press('500', cmd('설정'))).text, /기록 공개 끄기/);
  assert.match((await press('500', { custom_id: 'quiet:1' })).text, /기록 공개 켜기/);
  assert.match((await press('501', cmd('기록', { 유저: '500' }))).text, /비공개로/);
  assert.match((await press('500', cmd('기록'))).text, /님의 기록/);
  await press('500', { custom_id: 'notice:1' }); assert.ok(d.guild.members.get('500').includes(role('notice')));
  await press('500', { custom_id: 'notice:0' }); assert.ok(!d.guild.members.get('500').includes(role('notice')));
  for (const x of ['prefs', 'roles']) assert.equal((await press('501', { custom_id: x })).first.data.flags, 64);
  assert.match((await press('500', { custom_id: '옛단추' })).text, /더 이상 쓰지 않는/);
});

it('소수 찾기는 안 만난 소수의 특징을 가리고, 소수가 아닌 수도 풀어 준다', async () => {
  const ask = async (s, who = '501') => (await press(who, cmd('소수', { 수: s }))).text;
  await q(`delete from public.collection where n in ('1031', '2')`);
  const closed = await ask('1,031');
  assert.match(closed, /획득하면 볼 수 있어요/); assert.doesNotMatch(closed, /핼러윈/);
  await q(`insert into public.collection (user_id, n) select user_id, '1031' from public.profiles where discord_id = '501'`);
  assert.match(await ask('1031'), /핼러윈/);
  assert.match(await ask('1000'), /2 × 2 × 2 × 5 × 5 × 5/);
  assert.match(await ask('999999999989'), /소수지만 아직 이 게임에는/);
  for (const [n, w] of [['1', '1은'], ['0', '0은'], ['4', '**4**는'], ['10', '**10**은'], ['999999999989', '**999,999,999,989**는']]) assert.ok((await ask(n)).includes(w), w);
  assert.match(await ask('1'), /소수가 아니에요/);
  assert.match(await ask('가나다'), /숫자만/);
  assert.match(await ask('9'.repeat(200)), /나오지 않는 수/);
  for (const i of [pool.size - 1, pool.grade.indexOf(5), pool.nums.reduce((a, s, k) => (s.length > pool.nums[a].length ? k : a), 0)]) { await q(`insert into public.collection (user_id, n) select user_id, $1 from public.profiles where discord_id = '501' on conflict do nothing`, [pool.nums[i]]); assert.match(await ask(pool.nums[i]), /희소성 값/); }
});

// ── 운영자 ──
it('운영 명령은 역할이 있어야만 듣고, 단추와 입력 창도 마찬가지다', async () => {
  const before = JSON.stringify(await q('select user_id, photon, blocked from public.players order by 1'));
  for (const x of [ops('현황'), ops('광자', { 유저: '501', 수량: 1000, 이유: '나' }), { custom_id: `staff:gift:100000:${sid()}` }, { custom_id: 'staff:notice:1:7:0', components: [{ type: 18, component: { custom_id: 'title', value: '가짜' } }, { type: 18, component: { custom_id: 'body', value: '가짜' } }] }, { custom_id: 'staff:drop', values: ['1'] }]) {
    const r = await press('501', x);
    assert.match(r.text, /운영자만/); assert.equal(r.all.length, 0);
  }
  assert.equal(JSON.stringify(await q('select user_id, photon, blocked from public.players order by 1')), before);
  assert.equal((await q('select count(*)::int c from game.audit'))[0].c, 0);
});

it('광자를 주고 거두면 누가 왜 했는지 남고, 같은 요청은 한 번만 처리한다', async () => {
  d.guild.members.get('501').push(role('staff'));
  const have = async (x) => (await q(`select game.card(user_id) c from public.profiles where discord_id = $1`, [x]))[0].c.photon;
  await q('update public.players set photon = 7000, at = now()');
  const id = sid();
  const grant = { 유저: '500', 수량: 1500, 이유: '오류 *보상*' };
  assert.match((await press('501', ops('광자', grant), { id })).text, /1,500개를 지급.*7,000개 → 8,500개/);
  await press('501', ops('광자', grant), { id });
  assert.equal(await have('500'), 8500);
  assert.match((await press('501', ops('광자', { ...grant, 수량: -999999 }))).text, /남은 만큼만 회수/);
  const rows = await q('select actor, actor_name, op, target_name, amount::int, reason from game.audit order by id');
  assert.deepEqual(rows, [{ actor: '501', actor_name: '나', op: 'photon', target_name: '가', amount: 1500, reason: '오류 *보상*' }, { actor: '501', actor_name: '나', op: 'photon', target_name: '가', amount: -8500, reason: '오류 *보상*' }]);
  assert.equal(posts('log').length, 2);
  assert.match((await press('501', ops('광자', { ...grant, 유저: '777' }))).text, /로그인하지 않은/);
  assert.match((await press('501', ops('유저', { 유저: '500' }))).text, /운영 기록/);
  assert.match((await press('501', ops('기록'))).text, /-8,500/);
});

it('봇으로 한 일은 모두 장부에 까닭이 남고, 몰래 고친 계정만 점검에 나온다', async () => {
  // 앞의 시험들이 데이터베이스를 직접 고쳤으니 장부를 새로 시작합니다.
  const clean = async () => { await q(`delete from public.draws`); await q(`delete from public.collection`); await q(`update public.players set pulls = 0, tally = '{0,0,0,0,0,0}', photon = 5900, at = now()`); await q('delete from game.ledger'); await q(`insert into game.ledger (user_id, at, why, amount, before, after, pulls) select user_id, at, 'open', 0, photon, photon, pulls from public.players`); };
  await clean();
  for (const x of [cmd('뽑기', { 횟수: 11 }), cmd('뽑기'), { custom_id: 'claim' }, cmd('출석')]) await press('500', x);
  await press('501', ops('광자', { 유저: '500', 수량: 700, 이유: '시험' }));
  await press('501', ops('광자', { 유저: '500', 수량: -300, 이유: '시험' }));
  const ask = await press('501', ops('선물', { 수량: 100, 이유: '시험' }));
  await press('501', { custom_id: ask.last.components[0].components[0].custom_id }, { message: { embeds: ask.last.embeds } });
  await press('501', ops('제한', { 유저: '500', 이유: '시험' })); await press('501', ops('제한해제', { 유저: '500', 이유: '시험' }));
  assert.match((await press('501', ops('점검'))).text, /이상한 계정이 없어요/);
  const book = (await press('501', ops('내역', { 유저: '500' }))).text;
  for (const t of ['11회 뽑기', '운영자 지급', '운영자 회수', '전체 선물', '이상 없음', '-300']) assert.ok(book.includes(t), t);
  assert.match((await press('501', ops('유저', { 유저: '500' }))).text, /이상 없음.*최근 광자 내역/);

  await q(`update public.players set photon = 65000000000000 where user_id = (select user_id from public.profiles where discord_id = '502')`);
  const found = (await press('501', ops('점검'))).text;
  assert.match(found, /확인이 필요한 계정 1개.*<@502>.*이유 없이 바뀐 광자/);
  assert.match((await press('501', ops('유저', { 유저: '502' }))).text, /⚠/);
  assert.match((await press('500', ops('점검'))).text, /운영자만/);

  // 데이터베이스가 아직 예전 판일 때
  refuse = (op) => ['ledger', 'suspects'].includes(op) && { message: `모르는 일이에요: ${op}`, code: '22023' };
  older = (op, r) => { if (op === 'find') { delete r.check; delete r.ledger; } return r; };
  for (const x of [ops('점검'), ops('내역', { 유저: '500' })]) assert.match((await press('501', x)).text, /1번 SQL/);
  assert.doesNotMatch((await press('501', ops('유저', { 유저: '500' }))).text, /점검 결과|최근 광자/);
  refuse = older = null;
  await clean();
});

it('모두에게 주는 선물은 한 번 더 묻고, 두 번 눌러도 한 번만 준다', async () => {
  await q(`update public.players set photon = 100, at = now() - interval '1000 seconds'`);
  const ask = await press('501', ops('선물', { 수량: 2000, 이유: '점검 보상' }));
  assert.match(ask.text, /되돌릴 수 없어요/);
  const b = ask.last.components[0].components[0].custom_id;
  const message = { embeds: ask.last.embeds };
  assert.match((await press('501', { custom_id: b }, { message })).text, /4명에게/);
  await press('501', { custom_id: b }, { message });
  for (const x of await q('select photon::int p from public.players')) assert.ok(x.p >= 3100 && x.p < 3110, x.p);   // 그동안 차오른 1,000도 그대로
  assert.deepEqual((await q(`select reason from game.audit where op = 'gift'`)).filter((x) => x.reason !== '시험'), [{ reason: '점검 보상' }]);
  assert.match((await press('501', { custom_id: 'staff:no' })).text, /취소했어요/);
});

it('제한한 사람은 사이트에서도 뽑거나 받을 수 없고, 풀면 다시 된다', async () => {
  const a = (await q(`select user_id u from public.profiles where discord_id = '500'`))[0].u;
  assert.match((await press('501', ops('제한', { 유저: OWNER, 이유: 'x' }))).text, /주인은/);
  await press('501', ops('제한', { 유저: '500', 이유: '시험' }));
  assert.match((await press('500', cmd('뽑기'))).text, /이용이 제한된 계정이에요. \(시험\)/);
  await q(`update public.players set day = '' where user_id = $1`, [a]);
  for (const s of ['select game.draw($1, 1, gen_random_uuid())', 'select game.daily($1)']) await assert.rejects(q(s, [a]), /제한된/);
  assert.ok((await q('select game.state($1) r', [a]))[0].r.own);
  await press('501', ops('제한해제', { 유저: '500', 이유: '끝' }));
  assert.match((await press('500', cmd('출석'))).text, /받았어요/);
});

it('공지는 디스코드와 사이트에 함께 올라가고, 내릴 수 있다', async () => {
  const site = async () => db.transaction(async (t) => { await t.exec('set local role anon'); return (await t.query('select public.site_info() r')).rows[0].r.notices; });
  const ask = await press('501', ops('공지', { 알림: true }));
  assert.equal(ask.first.type, 9);
  assert.ok(ask.first.data.title.length <= 45 && ask.first.data.custom_id.length <= 100);
  const form = (title, body) => ({ custom_id: ask.first.data.custom_id, components: [{ type: 18, component: { type: 4, custom_id: 'title', value: title } }, { type: 18, component: { type: 4, custom_id: 'body', value: body } }] });
  const id = sid();
  await press('501', form('점검 안내', '오늘 밤 11시에\n잠깐 쉬어요.'), { id });
  await press('501', form('점검 안내', '오늘 밤 11시에\n잠깐 쉬어요.'), { id });
  assert.deepEqual((await site()).map((n) => [n.title, n.body]), [['점검 안내', '오늘 밤 11시에\n잠깐 쉬어요.']]);
  assert.equal(posts('notice').length, 1);
  assert.deepEqual(posts('notice')[0].allowed_mentions, { roles: [role('notice')] });
  const off = await press('501', ops('공지', { 사이트: false }));
  await press('501', { ...form('서버 공지', '여기만'), custom_id: off.first.data.custom_id });
  assert.equal((await site()).length, 1);
  assert.equal(posts('notice').at(-1).content, '');
  const list = await press('501', ops('공지내리기'));
  assert.match((await press('501', { custom_id: 'staff:drop', values: [list.last.components[0].components[0].options[0].value] })).text, /내렸어요/);
  assert.equal((await site()).length, 0);
  assert.match((await press('501', ops('공지내리기'))).text, /공지가 없어요/);
});

// ── 자동 소식 ──
const force = (g) => q(`update game.grades set rate = case when g = $1 then 100 else 0 end`, [g]);
it('성좌 이상은 서버에 있는 사람만, 숨기지 않았을 때만, 한 번만 소개하고 역할을 바꿔 준다', async () => {
  await q('delete from game.outbox'); await q('update public.players set photon = 9000'); await q(`update public.players set quiet = false`);
  const was = await q('select g, rate from game.grades');
  await force(4);
  const u = Object.fromEntries((await q('select discord_id d, user_id u from public.profiles')).map((x) => [x.d, x.u]));
  const before = posts('rare').length;
  await q(`update public.players set quiet = true where user_id = $1`, [u['501']]);
  for (const x of ['500', '501', '502']) await q('select game.draw($1, 1, gen_random_uuid())', [u[x]]);   // 사이트에서 뽑은 것
  await q('select game.tick()');
  const sent = await q('select * from net.sent');
  assert.equal(sent.at(-1).url, d.endpoint);
  assert.equal(sent.at(-1).headers['x-bot-key'], (await q('select key from game.bot'))[0].key);
  assert.equal((await tick()).status, 200);
  const now = posts('rare').slice(before);
  assert.equal(now.length, 1); assert.match(JSON.stringify(now), /<@500>님이.*성좌/);
  const best = (await q('select game.card($1) c', [u['500']]))[0].c.best;
  assert.ok(d.guild.members.get('500').includes(role(`g${best}`)), `가장 높은 등급 ${best}, 역할 ${d.guild.members.get('500').map((x) => d.guild.roles.find((r) => r.id === x).name)}`);
  assert.equal(d.guild.members.get('500').filter((x) => [0, 1, 2, 3, 4, 5].some((g) => x === role(`g${g}`))).length, 1);
  assert.equal((await q('select count(*)::int c from game.outbox'))[0].c, 0);
  for (const x of was) await q('update game.grades set rate = $2 where g = $1', [x.g, x.rate]);
});

it('봇의 역할이 낮아 역할을 못 바꾸면 그 까닭이 남고, 지운 채널에는 올리지 않는다', async () => {
  await q('delete from game.outbox');
  const u = (await q(`select user_id u from public.profiles where discord_id = '500'`))[0].u;
  const had = [...d.guild.members.get('500')]; d.guild.members.set('500', []);
  await q(`insert into game.outbox (kind, user_id) values ('role', $1)`, [u]);
  d.low = true; await tick();
  assert.match((await q('select error from game.outbox'))[0].error, /봇 역할이/);
  assert.match((await press('500', { custom_id: 'roles' })).text, /위로 옮겨/);
  d.low = false; await q('update game.outbox set taken = null'); await tick();
  assert.equal((await q('select count(*)::int c from game.outbox'))[0].c, 0);
  assert.ok(d.guild.members.get('500').length); d.guild.members.set('500', had);
  const all = d.guild.channels; d.guild.channels = all.filter((c) => c.id !== channel('today'));
  await q(`insert into game.outbox (kind, data) values ('today', '{"day":"20270104"}')`); await tick();
  assert.equal((await q('select count(*)::int c from game.outbox'))[0].c, 0);
  d.guild.channels = all;
});

it('전하지 못한 일은 나중에 다시 하고, 네 번 안 되면 현황에 남는다', async () => {
  await q('delete from game.outbox');
  await q(`insert into game.outbox (kind, data) values ('today', '{"day":"20270103"}')`);
  const n = posts('today').length;
  d.fail = (m, p) => m === 'POST' && p.endsWith('/messages');
  for (let k = 0; k < 4; k++) { await tick(); await tick(); await q(`update game.outbox set taken = now() - interval '5 minutes'`); }
  d.fail = null;
  assert.equal((await q('select tries from game.outbox'))[0].tries, 4);
  await tick();
  assert.equal(posts('today').length, n);
  assert.match((await press('501', ops('현황'))).text, /보내지 못한 소식 1개/);
  await q('update game.outbox set tries = 1');
  await tick();
  assert.equal(posts('today').length, n + 1);
  const fresh = (await press('501', ops('현황'))).text;
  assert.match(fresh, /그중 게스트 \d+명/);
  older = (op, x) => { if (op === 'stats') delete x.guests; return x; };      // 데이터베이스가 아직 예전 판일 때
  assert.doesNotMatch((await press('501', ops('현황'))).text, /게스트|undefined/);
  older = null;
  assert.match(fresh, /예약 작업이 꺼져 있어요/);   // 시험용 데이터베이스에는 pg_cron이 없습니다.
});

it('할 일이 없으면 봇을 깨우지 않고, 오늘의 소수는 하루에 한 번만 올린다', async () => {
  await q('delete from game.outbox'); await q('delete from net.sent');
  await q(`update game.bot set data = data || jsonb_build_object('today', to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDD'))`);
  await q('select game.tick()');
  assert.equal((await q('select count(*)::int c from net.sent'))[0].c, 0);
  await q(`update game.bot set data = data - 'today'`);
  const ids = (await q(`select data -> 'channels' c from game.bot`))[0].c;
  await q(`update game.bot set data = data - 'channels' where id`);      // /설치가 아직 채널을 만드는 중일 때
  await q('select game.tick()');
  assert.equal((await q(`select count(*)::int c from game.outbox`))[0].c, 0);
  await q(`update game.bot set data = data || jsonb_build_object('channels', $1::jsonb) where id`, [ids]);
  await q('select game.tick()'); await q('select game.tick()');
  const hour = (await q(`select extract(hour from now() at time zone 'Asia/Seoul')::int h`))[0].h;
  assert.equal((await q(`select count(*)::int c from game.outbox where kind = 'today'`))[0].c, hour >= 9 ? 1 : 0);
});

it('봇의 함수는 비밀 키를 가진 쪽만 부를 수 있고, 다시 실행해도 연결과 기록이 남는다', async () => {
  for (const r of ['anon', 'authenticated']) await assert.rejects(db.transaction(async (t) => { await t.exec(`set local role ${r}`); await t.query(`select public.bot_api('boot')`); }), /permission denied/);
  for (const s of ['select * from game.bot', 'select * from game.audit', `select game.grant_photon('{}')`]) await assert.rejects(db.transaction(async (t) => { await t.exec('set local role service_role'); await t.query(s); }), /permission denied/);
  const snap = async () => JSON.stringify([await q('select * from game.bot'), await q('select id, reason from game.audit order by id'), await q('select user_id, pulls from public.players order by 1')]);
  const was = await snap();
  await db.exec(file('backend/schema.sql').toString());
  assert.equal(await snap(), was);
  await db.close();
});
