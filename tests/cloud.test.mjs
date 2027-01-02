// Discord 로그인과 서버 함수 부르기를 가짜 서버로 끝까지 시험합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Cloud } from '../js/storage/cloud.js';
import { erase } from '../js/storage/local.js';

const cfg = { supabaseUrl: 'https://x.supabase.co/', supabaseKey: 'sb_publishable_test' };
function server() {
  const s = { down: 0, challenge: '', calls: [], expired: false };
  const res = (d, status = 200) => ({ ok: status < 400, status, text: async () => (d === null ? '' : JSON.stringify(d)) });
  s.fetch = async (url, o) => {
    const u = new URL(url); s.calls.push(u.pathname + u.search);
    assert.equal(o.headers.apikey, cfg.supabaseKey);
    const b = o.body && JSON.parse(o.body);
    if (u.pathname === '/auth/v1/token') {
      if (u.search.includes('pkce')) { const h = createHash('sha256').update(b.code_verifier).digest('base64url'); if (h !== s.challenge || b.auth_code !== 'CODE') return res({ msg: 'bad' }, 400); }
      else if (b.refresh_token !== 'R1') return res({ msg: 'bad refresh' }, 400);
      return res({ access_token: 'A', refresh_token: 'R1', expires_in: 3600, user: { id: 'u', user_metadata: { full_name: 'a', custom_claims: { global_name: '에이' }, avatar_url: 'https://cdn.discordapp.com/x.png' } } });
    }
    if (u.pathname === '/rest/v1/rpc/site_info') { assert.equal(o.headers.Authorization, undefined); return res({ invite: '', notices: [] }); }
    assert.equal(o.headers.Authorization, 'Bearer A');
    if (u.pathname === '/auth/v1/logout') return res(null, 204);
    if (s.down > 0) { s.down--; if (s.down % 2) return res({ message: '쉬는 중' }, 503); throw new TypeError('끊김'); }
    if (u.pathname === '/rest/v1/rpc/game_echo') return res(b);
    if (u.pathname === '/rest/v1/rpc/game_no') return res({ message: '광자가 모자라요.' }, 400);
    return res({ message: 'no' }, 404);
  };
  return s;
}
const nav = (search = '') => ({ origin: 'https://site', pathname: '/prime_gacha/', search, to: '', assign(u) { this.to = u; } });
const reset = () => ['pg.session', 'pg.pkce', 'pg.save.v1'].forEach(erase);
async function login(s) {
  const a = new Cloud(cfg, { fetch: s.fetch, nav: nav() });
  await a.signIn();
  const u = new URL(a.nav.to);
  assert.equal(u.origin + u.pathname, 'https://x.supabase.co/auth/v1/authorize');
  assert.equal(u.searchParams.get('provider'), 'discord');
  assert.equal(u.searchParams.get('redirect_to'), 'https://site/prime_gacha/');
  s.challenge = u.searchParams.get('code_challenge');
  const c = new Cloud(cfg, { fetch: s.fetch, nav: nav('?code=CODE') });
  assert.equal(await c.start(), true);
  return c;
}
test('설정이 비어 있으면 꺼져 있다', async () => { const c = new Cloud({ supabaseUrl: '', supabaseKey: '' }, { nav: nav() }); assert.equal(c.state, 'off'); assert.equal(await c.start(), false); await assert.rejects(c.signIn()); });
test('로그인하고 이름을 읽는다', async () => { reset(); const c = await login(server()); assert.equal(c.state, 'in'); assert.equal(c.user.name, '에이'); });
test('새로 열어도 로그인이 이어지고, 로그아웃하면 지워진다', async () => {
  reset(); const s = server(); await login(s);
  const c = new Cloud(cfg, { fetch: s.fetch, nav: nav() }); assert.equal(await c.start(), true);
  await c.signOut(); assert.equal(c.state, 'out');
  const d = new Cloud(cfg, { fetch: s.fetch, nav: nav() }); assert.equal(await d.start(), false);
});
test('잘못된 코드로는 로그인되지 않는다', async () => { reset(); const s = server(); const a = new Cloud(cfg, { fetch: s.fetch, nav: nav() }); await a.signIn(); const c = new Cloud(cfg, { fetch: s.fetch, nav: nav('?code=CODE') }); assert.equal(await c.start(), false); assert.equal(c.state, 'out'); });
test('서버 함수를 부르고, 끊기면 다시 묻고, 거절은 그대로 전한다', async () => {
  reset(); const s = server(); const c = await login(s); c.pace = 0;
  assert.deepEqual(await c.call('game_echo', { p: 1 }), { p: 1 });
  s.down = 2; assert.deepEqual(await c.call('game_echo', { p: 2 }), { p: 2 });
  s.down = 9; await assert.rejects(c.call('game_echo', {}), /연결하지 못했어요/);
  s.down = 0; await assert.rejects(c.call('game_no', {}), (e) => e.status === 400 && e.message === '광자가 모자라요.');
});
test('로그인 화면에서 그냥 돌아오면 까닭을 구별해 알려 준다', async () => {
  const s = server();
  const back = async (q) => { reset(); const c = new Cloud(cfg, { fetch: s.fetch, nav: nav(q) }); assert.equal(await c.start(), false); assert.equal(c.state, 'out'); return c; };
  let c = await back(''); assert.equal(c.back, false); assert.equal(c.error, '');
  c = await back('?error=access_denied&error_description=The+user+denied'); assert.equal(c.back, true); assert.match(c.error, /취소/);
  c = await back('?error=server_error&error_description=Unable+to+exchange+external+code'); assert.match(c.error, /못했어요.*Unable to exchange external code/);
  c = await back('?code=CODE'); assert.match(c.error, /시작한 브라우저/);
});

test('로그인하지 않아도 공지를 읽고, 디스코드가 아닌 초대 주소는 버린다', async () => {
  reset(); const c = new Cloud(cfg, { fetch: server().fetch, nav: nav() });
  assert.deepEqual(await c.info(), { invite: '', notices: [] });
  const { tidy } = await import('../js/ui/common/news.js');
  assert.equal(tidy({ invite: 'https://discord.gg/abc-12' }).invite, 'https://discord.gg/abc-12');
  for (const invite of ['javascript:alert(1)', 'https://discord.gg.evil.com/a', 'https://evil.com/discord.gg/a', 'https://discord.gg/a b', null]) assert.equal(tidy({ invite }).invite, '');
  const n = { id: 1, title: '가', body: '나', at: 1 };
  assert.deepEqual(tidy({ notices: [n, { id: '2' }, null] }).notices, [n]);
  assert.deepEqual(tidy(null), { notices: [], invite: '' });
});
