// Discord 로그인과 계정 저장을 가짜 서버로 끝까지 시험합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Cloud } from '../js/storage/cloud.js';
import { Keeper } from '../js/storage/keeper.js';
import { Store, fresh } from '../js/core/store.js';
import { erase } from '../js/storage/local.js';

const cfg = { supabaseUrl: 'https://x.supabase.co/', supabaseKey: 'sb_publishable_test' };
function server() {
  const s = { row: null, rev: 0, challenge: '', calls: [], expired: false };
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
    assert.equal(o.headers.Authorization, 'Bearer A');
    if (u.pathname === '/auth/v1/logout') return res(null, 204);
    if (u.pathname === '/rest/v1/saves') return res(s.row ? [{ data: s.row, rev: s.rev }] : []);
    if (u.pathname === '/rest/v1/rpc/push_save') { if (s.row && b.p_base !== s.rev) return res({ ok: false, rev: s.rev, data: s.row }); s.row = b.p_data; s.rev++; return res({ ok: true, rev: s.rev }); }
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
const pool = { nums: ['2', '3'], index: new Map([['2', 0], ['3', 1]]) };
const mem = () => ({ d: null, load() { return this.d; }, save(x) { this.d = x; } });

test('설정이 비어 있으면 꺼져 있다', async () => { const c = new Cloud({ supabaseUrl: '', supabaseKey: '' }, { nav: nav() }); assert.equal(c.state, 'off'); assert.equal(await c.start(), false); await assert.rejects(c.signIn()); });
test('로그인하고 이름을 읽는다', async () => { reset(); const c = await login(server()); assert.equal(c.state, 'in'); assert.equal(c.user.name, '에이'); });
test('새로 열어도 로그인이 이어지고, 로그아웃하면 지워진다', async () => {
  reset(); const s = server(); await login(s);
  const c = new Cloud(cfg, { fetch: s.fetch, nav: nav() }); assert.equal(await c.start(), true);
  await c.signOut(); assert.equal(c.state, 'out');
  const d = new Cloud(cfg, { fetch: s.fetch, nav: nav() }); assert.equal(await d.start(), false);
});
test('잘못된 코드로는 로그인되지 않는다', async () => { reset(); const s = server(); const a = new Cloud(cfg, { fetch: s.fetch, nav: nav() }); await a.signIn(); const c = new Cloud(cfg, { fetch: s.fetch, nav: nav('?code=CODE') }); assert.equal(await c.start(), false); assert.equal(c.state, 'out'); });
test('첫 로그인에서 기기 기록이 계정으로 올라간다', async () => {
  reset(); const s = server(); const c = await login(s);
  const k = new Keeper(c, { local: mem() }); const st = new Store(pool, { ...fresh(), pulls: 3 }, (d) => k.save(d));
  await k.link(st); assert.equal(s.row.pulls, 3); k.unlink();
});
test('빈 기기에서는 계정 기록을 내려받는다', async () => {
  reset(); const s = server(); s.row = { ...fresh(1), pulls: 77, rev: 9 }; s.rev = 4; const c = await login(s);
  const k = new Keeper(c, { local: mem() }); const st = new Store(pool, fresh(), (d) => k.save(d));
  await k.link(st); assert.equal(st.s.pulls, 77); await k.flush(); assert.equal(s.rev, 5); k.unlink();
});
test('서로 다른 기록은 물어보고, 다른 기기가 먼저 저장했으면 덮어쓰지 않는다', async () => {
  reset(); const s = server(); s.row = { ...fresh(1), pulls: 50, rev: 9 }; s.rev = 2; const c = await login(s);
  let asked = 0; const k = new Keeper(c, { local: mem(), onconflict: async ({ account }) => { asked++; assert.ok(account.pulls >= 50); return 'account'; } });
  const st = new Store(pool, { ...fresh(2), pulls: 5 }, (d) => k.save(d));
  await k.link(st); assert.equal(asked, 1); assert.equal(st.s.pulls, 50);
  await k.flush(); s.row = { ...s.row, pulls: 60 }; s.rev++;
  st.s.pulls = 51; st.changed(); await k.flush();
  assert.equal(asked, 2); assert.equal(st.s.pulls, 60); k.unlink();
});
