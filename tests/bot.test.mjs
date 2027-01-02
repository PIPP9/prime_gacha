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
import { RARE } from '../js/core/rare.js';
import { GRADES } from '../js/core/grades.js';
import { pick, todayPost, rarePost } from '../bot/feed.js';
import { sure } from '../bot/play.js';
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
let seq = BigInt(Date.now() - 1420070400000) << 22n;       // 디스코드의 번호에는 만든 시각이 들어 있습니다.
const aged = (ms) => String((BigInt(Date.now() - ms - 1420070400000) << 22n) + 1n);
const sid = () => String(++seq);
const d = { commands: null, endpoint: null, emojis: [], avatar: null, me: 0, guild: null, fail: null, calls: [], replies: new Map(), limited: 0, whispers: [], dms: [], closed: new Set() };
const BOT_ROLE = sid();
// 새로 만든 서버의 기본값: 모두에게 초대, 전체 멘션, 비공개 스레드 만들기가 켜져 있습니다.
const LAX = perm('invite', 'view', 'send', 'everyone', 'threads', 'secretThreads', 'threadSend', 'react', 'embed', 'attach', 'history');
const newGuild = () => ({ icon: null, verification_level: 0, explicit_content_filter: 0, default_message_notifications: 0, roles: [{ id: GUILD, name: '@everyone', position: 0, permissions: String(LAX) }, { id: sid(), name: '내가 만든 역할', position: 1, permissions: '0' }, { id: BOT_ROLE, name: '소수 가챠', position: 2, permissions: String(BOT_PERMS), managed: true }], channels: [{ id: sid(), name: '일반', type: 0 }], rules: [], invites: [], members: new Map([[OWNER, []], [APP, [BOT_ROLE]]]), messages: [] });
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
const top = () => Math.max(...d.guild.members.get(APP).map((id) => d.guild.roles.find((r) => r.id === id).position));
const need = (overwrites) => { for (const o of overwrites || []) if ((BigInt(o.allow) | BigInt(o.deny)) & ~BOT_PERMS) bad('봇에게 없는 권한'); };

async function discord(method, path, body, headers) {
  const G = d.guild;
  d.calls.push(`${method} ${path}`);
  const hook = path.match(/^\/webhooks\/(\d+)\/([^/]+)\/messages\/@original$/);
  if (hook) { assert.equal(headers.Authorization, undefined); if (d.early-- > 0) return 404; checkMessage(body); const l = d.replies.get(hook[2]) || []; l.push(body); d.replies.set(hook[2], l); return {}; }
  if (/^\/webhooks\/\d+\/[^/]+$/.test(path)) { assert.equal(headers.Authorization, undefined); checkMessage(body); assert.equal(body.flags, 64); d.whispers.push(body.content); return {}; }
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
  if (path === `/guilds/${GUILD}`) { if (method === 'PATCH') Object.assign(G, body); const { icon, verification_level, explicit_content_filter, default_message_notifications } = G; return { id: GUILD, icon, verification_level, explicit_content_filter, default_message_notifications }; }
  if ((m = path.match(/^\/guilds\/\d+\/roles\/(\d+)$/)) && method === 'PATCH') { const r = G.roles.find((x) => x.id === m[1]); if (!r) return 404; if (r.position >= top()) return 403; if (body.permissions && (BigInt(body.permissions) ^ BigInt(r.permissions || 0)) & ~BOT_PERMS) return 403; return Object.assign(r, body); }
  if (path === `/guilds/${GUILD}/roles` && method === 'PATCH') { for (const x of body) { const r = G.roles.find((y) => y.id === x.id); if (r.position >= top() || x.position >= top()) return 403; } for (const x of body) G.roles.find((y) => y.id === x.id).position = x.position; return G.roles; }
  if ((m = path.match(/^\/channels\/(\d+)\/permissions\/(\d+)$/)) && method === 'PUT') {
    const c = G.channels.find((x) => x.id === m[1]); if (!c) return 404;
    assert.ok(body.type === 0 ? G.roles.some((r) => r.id === m[2]) : G.members.has(m[2]), '없는 역할이나 유저');
    need([body]); assert.equal(BigInt(body.allow) & BigInt(body.deny), 0n);
    c.permission_overwrites = [...(c.permission_overwrites || []).filter((o) => o.id !== m[2]), { id: m[2], ...body }]; return null;
  }
  if (path === `/guilds/${GUILD}/roles`) { if (method === 'GET') return G.roles; if (BigInt(body.permissions) & ~BOT_PERMS) bad('봇에게 없는 권한'); for (const x of G.roles) if (x.position >= 1) x.position++; const r = { id: sid(), position: 1, ...body }; G.roles.push(r); return r; }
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
  if (path === '/users/@me/channels') return { id: `9${body.recipient_id.padStart(18, '0')}` };
  if ((m = path.match(/^\/channels\/9(\d{18})\/messages$/))) { if (d.closed.has(m[1])) return 403; checkMessage(body); d.dms.push({ to: m[1], ...body }); return { id: sid() }; }
  if ((m = path.match(/^\/channels\/(\d+)\/messages$/))) {
    if (method === 'GET') return G.messages.filter((x) => x.channel === m[1]).reverse().slice(0, Number(new URLSearchParams(d.query).get('limit')) || 50);
    if (!G.channels.some((c) => c.id === m[1])) return 404;
    checkMessage(body); assert.ok(body.allowed_mentions, '부르기를 막지 않은 글');
    const same = body.enforce_nonce && G.messages.find((x) => x.nonce === body.nonce);
    if (same) return same;
    const x = { id: sid(), channel: m[1], ...body }; G.messages.push(x); return x;
  }
  if ((m = path.match(/^\/channels\/(\d+)\/messages\/(\d+)$/))) { const x = G.messages.find((y) => y.id === m[2]); if (!x) return 404; if (method === 'GET') return x; checkMessage(body); Object.assign(x, body); return x; }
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
  d.query = u.search;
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
  assert.equal(d.emojis.length, GRADES.length);
  assert.ok(d.avatar);
  const n = d.calls.length;
  assert.equal((await open()).status, 302);          // 바로 다시 열면 디스코드를 부르지 않습니다.
  assert.equal(d.calls.length, n);
  await pass(); await open();
  assert.equal(d.emojis.length, GRADES.length);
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
  assert.equal(d.guild.roles.length, 3);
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
  assert.equal(d.guild.roles.length, ROLES.length + 3);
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
  assert.ok(d.guild.members.get('500').some((x) => [...GRADES.keys()].some((g) => x === role(`g${g}`))));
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
  assert.match(await ask('999999999961'), /소수지만 아직 이 게임에는/);
  for (const [n, w] of [['1', '1은'], ['0', '0은'], ['4', '**4**는'], ['10', '**10**은'], ['999999999961', '**999,999,999,961**은']]) assert.ok((await ask(n)).includes(w), w);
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
  const clean = async () => { await q(`delete from public.draws`); await q(`delete from public.collection`); await q(`update public.players set pulls = 0, tally = '{0,0,0,0,0,0,0}', photon = 5900, at = now()`); await q('delete from game.ledger'); await q(`insert into game.ledger (user_id, at, why, amount, before, after, pulls) select user_id, at, 'open', 0, photon, photon, pulls from public.players`); };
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
it('특이점 이상은 서버에 있는 사람만, 숨기지 않았을 때만, 한 번만 소개하고 역할을 바꿔 준다', async () => {
  await q('delete from game.outbox'); await q('update public.players set photon = 9000'); await q(`update public.players set quiet = false`);
  const was = await q('select g, rate from game.grades');
  await force(RARE);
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
  assert.equal(now.length, 1); assert.match(JSON.stringify(now), /<@500>님이.*특이점/);
  const best = (await q('select game.card($1) c', [u['500']]))[0].c.best;
  assert.ok(d.guild.members.get('500').includes(role(`g${best}`)), `가장 높은 등급 ${best}, 역할 ${d.guild.members.get('500').map((x) => d.guild.roles.find((r) => r.id === x).name)}`);
  assert.equal(d.guild.members.get('500').filter((x) => [...GRADES.keys()].some((g) => x === role(`g${g}`))).length, 1);
  assert.equal((await q('select count(*)::int c from game.outbox'))[0].c, 0);
  for (const x of was) await q('update game.grades set rate = $2 where g = $1', [x.g, x.rate]);
});

it('예약 작업이 멈춰 있어도 사이트에서 뽑은 특이점이 바로 올라가고, 한꺼번에 나오면 글 하나로 모은다', async () => {
  await q('delete from game.outbox'); await q('update public.players set photon = 90000, quiet = false');
  const was = await q('select g, rate from game.grades');
  const u = (await q(`select user_id u from public.profiles where discord_id = '500'`))[0].u;
  assert.equal((await bot(new Request('https://ref.supabase.co/bot', { method: 'POST', body: 'warm' }))).status, 202);
  const wake = async () => { const r = await bot(new Request('https://ref.supabase.co/bot', { method: 'POST', body: 'wake' })); await idle(); return r; };
  await force(RARE - 1);
  await q('select game.draw($1, 1, gen_random_uuid())', [u]);
  assert.equal((await q(`select count(*)::int c from game.outbox where kind = 'rare'`))[0].c, 0);           // 성좌는 알리지 않습니다.
  await force(RARE);
  await q('select game.draw($1, 11, gen_random_uuid())', [u]);
  const n = posts('rare').length;
  assert.equal((await wake()).status, 202);
  assert.equal(posts('rare').length, n + 1);
  const e = posts('rare').at(-1).embeds[0];
  assert.match(e.title, /특이점 이상 11개 획득/); assert.match(e.description, /<@500>님이/); assert.equal(e.description.match(/희소성 값/g).length, 11);
  assert.equal((await q('select count(*)::int c from game.outbox'))[0].c, 0);
  await wake(); assert.equal(posts('rare').length, n + 1);
  assert.match((await press('501', ops('현황'))).text, /최근 획득 소식.*올림 \(사이트가 바로 알림, \d+\.\d초\)/);

  // 명령으로 뽑아도 예약 작업 없이 바로 올라갑니다.
  await press('500', cmd('뽑기')); assert.equal(posts('rare').length, n + 2);
  assert.match(posts('rare').at(-1).embeds[0].description, /<@500>님이.*획득했어요!/);
  // 서버에 없는 유저면 올리지 않고, 그 까닭이 현황에 남습니다.
  const w = (await q(`select user_id u from public.profiles where discord_id = '502'`))[0].u;
  await q('select game.draw($1, 1, gen_random_uuid())', [w]); await q(`update game.bot set data = data - 'wake_at' where id`); await wake();
  assert.equal(posts('rare').length, n + 2);
  assert.match((await press('501', ops('현황'))).text, /서버에 없는 유저/);
  for (const x of was) await q('update game.grades set rate = $2 where g = $1', [x.g, x.rate]);
});

it('예약 작업이나 봇을 깨우는 일이 막혀 있으면 현황에 까닭이 나온다', async () => {
  // pg_cron과 pg_net의 표를 문서에 적힌 모양대로 잠깐 만들어 봅니다.
  await db.exec(`create schema cron; create table cron.job (jobid bigint, jobname text, active boolean); create table cron.job_run_details (jobid bigint, runid bigint, status text, return_message text, start_time timestamptz, end_time timestamptz);
    create table net._http_response (id bigint, status_code integer, content_type text, headers jsonb, content text, timed_out boolean, error_msg text, created timestamptz default now());
    insert into cron.job values (1, 'prime-gacha-bot', true); insert into cron.job_run_details values (1, 1, 'failed', 'old', now(), now()), (1, 2, 'succeeded', '1 row', now(), now()), (1, 3, 'running', null, now(), null);
    insert into net._http_response values (1, 200, null, null, null, false, null), (2, null, null, null, null, true, 'Timeout of 10000 ms reached');`);
  const real = (await press('501', ops('현황'))).text;
  assert.match(real, /켜짐/); assert.doesNotMatch(real, /예약 작업 오류/); assert.match(real, /깨우지 못했어요 \(시간 초과\)/);
  await db.exec('drop schema cron cascade; drop table net._http_response');
  older = (op, r) => { if (op === 'stats') Object.assign(r, { cron: true, job: { status: 'failed', at: 1, error: 'permission denied' }, reply: { status: 401, at: 1, late: false, error: '' } }); return r; };
  const t = (await press('501', ops('현황'))).text;
  assert.match(t, /예약 작업 오류: permission denied/); assert.match(t, /깨우지 못했어요 \(401\).*JWT/);
  older = (op, r) => { if (op === 'stats') Object.assign(r, { cron: true, job: { status: 'succeeded' }, reply: { status: 200 } }); return r; };
  assert.doesNotMatch((await press('501', ops('현황'))).text, /예약 작업 오류|깨우지 못했어요/);
  older = null;
});

it('서버 점검은 다른 곳을 먼저 보여 주고, 봇 주인이 눌렀을 때 보여 준 것만 바꾼다', async () => {
  const keep = structuredClone({ roles: d.guild.roles, channels: d.guild.channels });
  const state = () => JSON.stringify([d.guild.roles, d.guild.channels, d.guild.verification_level, d.guild.default_message_notifications]);
  const ch = (k) => d.guild.channels.find((c) => c.id === channel(k));
  // 예전 봇이 만든 모습: 운영자도 쓸 수 있고, 스레드에 쓰는 것은 막지 않음
  const o = (k, id) => ch(k).permission_overwrites.find((x) => x.id === id);
  o('rare', GUILD).deny = String(perm('send', 'threads')); ch('rare').permission_overwrites.push({ id: role('staff'), type: 0, allow: String(perm('send', 'react')), deny: '0' });
  ch('desk').permission_overwrites.push({ id: role('g0'), type: 0, allow: String(perm('view')), deny: '0' });      // A가 직접 허용한 것
  const g5 = d.guild.roles.find((r) => r.id === role('g5')); const low = d.guild.roles.find((r) => r.id === role('notice'));
  [g5.position, low.position] = [low.position, g5.position];
  const before = state();
  const seen = await press(OWNER, ops('서버점검'));
  for (const t of ['#빛난-순간', '모든 유저의 기본 권한', '전체 멘션', '비공개 스레드 만들기', '역할 순서', '가입 보안', '직접 확인해 주세요', '파편 (채널 보기)']) assert.ok(seen.text.includes(t), t);
  assert.equal(state(), before);
  assert.equal(seen.first.data.flags, 64);
  assert.equal((await press('501', ops('서버점검'))).last.components.length, 0);      // 운영자는 볼 수만 있습니다.
  const fix = seen.last.components[0].components[0].custom_id, pick = seen.last.components[1].components[0];
  assert.match((await press('501', { custom_id: fix })).text, /봇 주인만/); assert.equal(state(), before);
  assert.match((await press('500', { custom_id: fix })).text, /운영자만/); assert.equal(state(), before);
  // 고른 것만
  const one = await press(OWNER, { custom_id: pick.custom_id, values: ['ch-rare'] });
  assert.match(one.text, /1군데를 적용했어요/);
  assert.equal(d.guild.verification_level, 0);
  assert.equal(BigInt(o('rare', GUILD).deny) & perm('send', 'threads', 'secretThreads', 'threadSend'), perm('send', 'threads', 'secretThreads', 'threadSend'));
  assert.equal(o('rare', role('staff')).allow, String(perm('react')));                   // 우리가 정하지 않은 권한은 그대로
  // 보여 준 뒤에 바뀌었으면 적용하지 않음
  const stale = state();
  assert.match((await press(OWNER, { custom_id: fix })).text, /그사이에/); assert.equal(state(), stale);
  const again = await press(OWNER, ops('서버점검'));
  d.fail = (m, p) => m === 'PATCH' && p === `/guilds/${GUILD}`;
  const most = await press(OWNER, { custom_id: again.last.components[0].components[0].custom_id });
  assert.match(most.text, /적용하지 못한 곳: .*가입 보안/);
  d.fail = null;
  const rest = await press(OWNER, { custom_id: most.last.components[0].components[0].custom_id });
  assert.match(rest.text, /모두 권장 설정과 같아요/); assert.match(rest.text, /파편 \(채널 보기\)/);
  assert.equal(d.guild.verification_level, 1); assert.equal(d.guild.default_message_notifications, 1);
  const everyone = BigInt(d.guild.roles.find((r) => r.id === GUILD).permissions);
  assert.equal(everyone & perm('everyone', 'secretThreads'), 0n); assert.ok(everyone & perm('invite', 'react'));
  const at = ROLES.map((r) => d.guild.roles.find((x) => x.id === role(r.key)).position);
  assert.deepEqual(at, [...at].sort((a, b) => b - a));
  assert.ok(BigInt(o('log', role('staff')).deny) & perm('send', 'messages'));
  assert.equal(ch('chat').permission_overwrites.length, 0);
  assert.match(JSON.stringify(posts('log').at(-1)), /서버 설정을 맞췄어요/);
  // 봇 역할이 낮으면 직접 올리라고 알려 줍니다.
  const b = d.guild.roles.find((r) => r.id === BOT_ROLE), p = b.position; b.position = 1;
  assert.match((await press(OWNER, ops('서버점검'))).text, /봇 역할을 맨 위로/);
  b.position = p; Object.assign(d.guild, { channels: keep.channels });
});

it('명령을 쓰는 채널 밖에서는 부른 사람에게만 답하고, 운영자는 자기에게 광자를 줄 수 없다', async () => {
  const at = async (k, more = {}) => (await press('500', cmd('기록'), { channel_id: channel(k), ...more })).first.data?.flags;
  assert.equal(await at('chat'), 64); assert.equal(await at('play'), undefined);
  assert.equal(await at('idea', { channel: { parent_id: channel('play') } }), undefined);       // 뽑기 채널의 스레드
  assert.match((await press('501', ops('광자', { 유저: '501', 수량: 100, 이유: 'x' }))).text, /자기 자신에게는/);
  assert.match((await press('501', ops('광자', { 유저: '501', 수량: -1, 이유: 'x' }))).text, /회수했어요/);
});

const modal = (m) => { assert.equal(m.type, 9); assert.ok(m.data.title.length <= 45 && m.data.components.length <= 5); for (const c of m.data.components) { assert.ok(c.label.length <= 45 && (c.description || '').length <= 100); assert.ok((c.component.value || '').length <= c.component.max_length && c.component.max_length <= 4000); } return m.data; };
const fill = (id, body, message) => [{ custom_id: id, components: [{ type: 18, component: { type: 4, custom_id: 'body', value: body } }] }, message && { message }];
const act = (user, id, body, message) => press(user, ...fill(id, body, message).filter(Boolean));
const drawnOn = (r, m) => Object.assign(m, r.last);      // 버튼을 누른 글이 그 자리에서 고쳐집니다.

it('문의는 운영자 채널에만 가고, 답은 DM으로 간다', async () => {
  const form = modal((await press('500', cmd('문의', { 종류: 1 }))).first);
  const n = d.guild.messages.length;
  const sent = await act('500', form.custom_id, '이 유저가 [여기](https://evil.example)에서 @everyone 도배해요');
  assert.match(sent.text, /운영자에게 보냈어요/); assert.equal(sent.first.data.flags, 64);
  assert.equal(d.guild.messages.length, n + 1);
  const m = posts('ask').at(-1);
  assert.match(m.embeds[0].title, /새 문의 · 유저 신고/); assert.ok(m.embeds[0].description.includes('\\[여기\\]\\(')); assert.deepEqual(m.allowed_mentions, { roles: [role('staff')] });
  assert.ok(BigInt(d.guild.channels.find((c) => c.id === channel('ask')).permission_overwrites.find((o) => o.id === GUILD).deny) & perm('view'));
  // 운영자가 아니면 답할 수 없습니다.
  const reply = m.components[0].components[0].custom_id;
  assert.match((await press('500', { custom_id: reply }, { message: m })).text, /운영자만/);
  const r = modal((await press('501', { custom_id: reply }, { message: m })).first);
  drawnOn(await act('501', r.custom_id, '확인하고 조치했어요', m), m);
  assert.equal(d.dms.length, 1); assert.equal(d.dms[0].to, '500'.padStart(18, '0')); assert.match(JSON.stringify(d.dms[0]), /확인하고 조치했어요/);
  assert.match(JSON.stringify(m.embeds), /답변/);
  drawnOn(await press('501', { custom_id: m.components[0].components[1].custom_id }, { message: m }), m);
  assert.match(m.embeds[0].title, /^처리한 문의 · 유저 신고/); assert.match(JSON.stringify(m.components), /다시 열기/);
  drawnOn(await press('501', { custom_id: m.components[0].components[1].custom_id }, { message: m }), m);
  assert.match(m.embeds[0].title, /^새 문의/);
  // DM을 막아 둔 유저, 그리고 도배
  d.closed.add('500'.padStart(18, '0'));
  assert.match((await act('501', r.custom_id, '또 답해요', m)).text, /DM을 받지 않아서/);
  for (let k = 0; k < 2; k++) await act('500', form.custom_id, '문의');
  assert.match((await act('500', form.custom_id, '문의')).text, /잇달아/);
  assert.equal(modal((await press('500', { custom_id: 'ask' })).first).custom_id, 'ask:send:3');
});

it('대전 모집은 알림을 켠 사람만 부르고, 한 명이 참가하면 끝난다', async () => {
  assert.ok(!d.guild.members.get('501').includes(role('match')));
  const pref = await press('501', { custom_id: 'bell:match:1' });
  assert.ok(d.guild.members.get('501').includes(role('match'))); assert.match(pref.text, /대전 알림 끄기/); assert.match(pref.text, /공지 알림 켜기/);
  const r = await press('500', cmd('대전모집', { 크기: '미디움' }));
  assert.equal(r.first.data.flags, 64); assert.match(r.text, /모집 글을 올렸어요/);
  const m = posts('match').at(-1);
  assert.deepEqual(m.allowed_mentions, { roles: [role('match')] }); assert.match(m.embeds[0].title, /^미디움 대전/);
  assert.match((await press('500', cmd('대전모집'))).text, /이미 모집하고/);
  assert.match((await press('501', cmd('대전모집'))).text, /이번에는 알림 없이/);
  assert.equal(posts('match').at(-1).content, '');
  assert.match((await press('777', cmd('대전모집'))).text, /로그인하면/);          // 사이트에 로그인한 적이 없는 사람
  const [join, , end] = m.components[0].components.map((c) => c.custom_id);
  await press('500', { custom_id: join }, { message: m }); assert.match(d.whispers.at(-1), /직접 올린 모집/);
  await press('502', { custom_id: end }, { message: m }); assert.match(d.whispers.at(-1), /모집한 사람만/);
  drawnOn(await press('501', { custom_id: join }, { message: m }), m);
  assert.match(m.embeds[0].title, /상대를 찾았어요/); assert.equal(m.components.length, 0);
  const call = posts('match').at(-1); assert.deepEqual(call.allowed_mentions, { users: ['500'] }); assert.match(call.content, /<@501>님이 참가했어요! 지금 \*\*미디움\*\*으로/);
  const old = posts('match').find((x) => x.components?.[0]?.components?.some((c) => c.custom_id === 'match:end:501'));
  assert.match((await press('500', { custom_id: 'match:join:501' }, { message: { ...old, id: aged(2 * 3600000) } })).text, /한 시간이 지나서/);
});

it('규칙은 봇 주인이 미리 보고 눌러야 올라가고, 다시 올리면 같은 글을 고친다', async () => {
  const n = posts('guide').length;
  assert.match((await press('501', ops('규칙'))).text, /봇 주인만/);
  const see = await press(OWNER, ops('규칙'));
  assert.match(see.text, /아직 올리지 않은/); assert.match(see.text, /서로 존중해/); assert.equal(posts('guide').length, n);
  const [post, edit] = see.last.components[0].components.map((c) => c.custom_id);
  const f = modal((await press(OWNER, { custom_id: edit }, { message: see.last })).first);
  assert.equal(f.components[0].component.value, see.last.embeds[0].description);
  const draft = await act(OWNER, f.custom_id, `${f.components[0].component.value}\n\n**7. 추가한 규칙**`, see.last);
  assert.match(draft.text, /추가한 규칙/); assert.equal(posts('guide').length, n);
  assert.match((await press('501', { custom_id: post }, { message: draft.last })).text, /봇 주인만/); assert.equal(posts('guide').length, n);
  await press(OWNER, { custom_id: post }, { message: draft.last });
  assert.equal(posts('guide').length, n + 1); assert.match(posts('guide').at(-1).embeds[0].description, /추가한 규칙/);
  const again = await press(OWNER, ops('규칙'));
  assert.match(again.text, /지금 올라가 있는/); assert.match(again.text, /추가한 규칙/);
  await press(OWNER, { custom_id: post }, { message: again.last }); assert.equal(posts('guide').length, n + 1);
  await press(OWNER, cmd('설치')); assert.equal(posts('guide').length, n + 1);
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

test('무한 등급: 예전 데이터베이스와 새 데이터베이스에서 확정 횟수를 맞게 보여 주고, 이름과 그림이 나온다', () => {
  const text = (p) => sure(p).map((f) => `${f.name} ${f.value}`);
  assert.deepEqual(text({ 4: 1, 5: 11 }), ['성좌 이상 확정까지 60회', '특이점 이상 확정까지 200회'], '예전 데이터베이스');
  assert.deepEqual(text({ 4: 0, 5: 107, 6: 11 }), ['성좌 이상 확정까지 61회', '특이점 이상 확정까지 200회', '무한 확정까지 986회']);
  const g = GRADES.findIndex((x) => x.id === 'infinite'), n = pool.nums[pool.byGrade[g][0]];
  const [e] = rarePost(pool, {}, '1', [{ n, g, new: true }]).embeds;
  assert.match(e.description, /∞ 무한 등급 소수를 처음으로 획득했어요!/);
  for (const x of GRADES) assert.ok(readdirSync(new URL('../assets/bot/', import.meta.url)).includes(`${x.id}.png`), `${x.name} 그림`);
});
