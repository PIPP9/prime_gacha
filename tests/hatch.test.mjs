// 사이트 쪽의 게스트: 언제 생기고, 갱신 열쇠를 어떻게 지키고, Discord로 어떻게 이어지는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { Cloud } from '../js/storage/cloud.js';
import { json, erase } from '../js/storage/local.js';
import { GoTrue } from './gotrue.mjs';

const cfg = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
const KEYS = ['pg.session', 'pg.pkce', 'pg.guest', 'pg.guests'];
const clear = () => KEYS.forEach(erase);
const nav = (search = '', hash = '') => ({ origin: 'https://site', pathname: '/p/', search, hash, to: '', assign(u) { this.to = u; } });
const open = async (s, search = '') => { const c = new Cloud(cfg, { fetch: s.fetch, nav: nav(...search.split(/(?=#)/)) }); await c.start(); return c; };
const guest = async (s) => { const c = await open(s); assert.equal(await c.open(), true); await c.hatch(); assert.equal(c.state, 'guest'); return c; };
const expire = (c) => { c.session.expires_at = 0; json.set('pg.session', c.session); };

test('서버와 로그인 설정이 모두 준비되어야 게스트를 연다', async () => {
  for (const [k, v] of [['guest', false], ['anonymous', false], ['down', true]]) { clear(); const s = new GoTrue(); s[k] = v; const c = await open(s); assert.equal(await c.open(), k === 'down' ? null : false, k); assert.equal(c.state, 'out'); }
  clear();
  const s = new GoTrue();
  assert.equal(await new Cloud({ ...cfg, guests: false }, { fetch: s.fetch, nav: nav() }).open(), false);
  const c = await open(s);
  assert.equal(await c.open(), true);
  assert.equal(s.users.size, 0);                       // 들르기만 한 사람은 계정을 만들지 않습니다.
  s.log.length = 0;
  assert.equal(await (await open(s)).open(), true);
  assert.deepEqual(s.log, []);                         // 한 번 확인한 뒤에는 묻지 않고 시작합니다.
});

test('다시 열어도 같은 게스트이고, 두 탭이 함께 시작해도 게스트는 하나다', async () => {
  clear();
  const s = new GoTrue();
  const a = await open(s), b = await open(s);
  await a.open(); await b.open();
  await a.hatch(); await b.hatch();
  assert.equal(s.users.size, 1);
  assert.equal(b.user.id, a.user.id);
  assert.equal((await open(s)).state, 'guest');
  assert.equal(a.user.name, '게스트');
});

test('두 탭이 번갈아 갱신해도 게스트를 잃지 않는다', async () => {
  clear();
  const s = new GoTrue();
  const a = await guest(s), b = await open(s);
  s.db = { transaction: async () => 1 };
  for (let i = 0; i < 4; i++) { expire(a); await a.call('x'); }
  b.session.expires_at = 0;
  await b.call('x');                                    // b의 열쇠는 네 번 전 것이지만, 저장된 새 열쇠를 씁니다.
  assert.equal(b.state, 'guest');
  assert.equal(s.sessions.size, 1);
  expire(b); await b.call('x'); a.session.expires_at = 0; await a.call('x');
  assert.equal(a.session.refresh_token, b.session.refresh_token);
});

test('끊긴 것과 없어진 것을 구별한다', async () => {
  clear();
  const s = new GoTrue();
  const a = await guest(s);
  expire(a); s.down = true;
  const b = await open(s);
  assert.equal(b.state, 'guest');                       // 서버에 닿지 않을 뿐이면 열쇠를 버리지 않습니다.
  assert.ok(json.get('pg.session'));
  s.down = false; s.sessions.clear();
  const c = await open(s);
  assert.equal(c.state, 'out'); assert.equal(c.lost, 'guest'); assert.equal(json.get('pg.session'), null);
});

test('게스트로 하다가 Discord로 로그인하면 같은 사람으로 이어진다', async () => {
  clear();
  const s = new GoTrue();
  const a = await guest(s);
  await a.signIn(true);
  const c = await open(s, await s.approve(a.nav.to, '1'));
  assert.equal(c.state, 'in'); assert.equal(c.joined, true); assert.equal(c.user.id, a.user.id); assert.equal(c.user.name, '이름1');
  assert.equal(json.get('pg.guest'), null);
});

test('이미 기록이 있는 계정이면 알리기만 하고, 고르면 바꾸고, 로그아웃하면 게스트로 돌아온다', async () => {
  clear();
  const s = new GoTrue();
  const old = await open(s); await old.signIn(); const first = await open(s, await s.approve(old.nav.to, '1')); await first.signOut();
  const g = await guest(s);
  await g.signIn(true);
  const back = await s.approve(g.nav.to, '1');
  for (const way of [back, back.slice(back.indexOf('#'))]) {
    const c = await open(s, way);
    assert.deepEqual([c.state, c.taken, c.error, c.user.id], ['guest', true, '', g.user.id]);
  }
  const c = await open(s);
  await c.signIn();
  const d = await open(s, await s.approve(c.nav.to, '1'));
  assert.deepEqual([d.state, d.joined, d.user.id], ['in', undefined, first.user?.id ?? [...s.users.keys()][0]]);
  await d.signOut();
  assert.deepEqual([d.state, d.user.id], ['guest', g.user.id]);
  assert.equal((await open(s)).user.id, g.user.id);
});

test('로그인 화면에서 그만두거나 붙이기가 꺼져 있어도 게스트는 그대로다', async () => {
  clear();
  const s = new GoTrue();
  const g = await guest(s);
  const c = await open(s, '?error=access_denied&error_description=x');
  assert.equal(c.state, 'guest'); assert.match(c.error, /취소/); assert.equal(c.user.id, g.user.id);
  const d = await open(s, '?code=틀린코드'); assert.equal(d.user.id, g.user.id);
  s.linking = false;
  await assert.rejects(c.signIn(true), /연동할 수 없어요/);
  assert.equal(c.state, 'guest');
});

test('게스트를 만들 수 없으면 까닭을 알리고, 꺼졌으면 다음에는 묻고 시작한다', async () => {
  clear();
  const s = new GoTrue();
  const c = await open(s); await c.open();
  s.limited = true; await assert.rejects(c.hatch(), /게스트를 너무 많이/);
  assert.equal(json.get('pg.guests'), 1);
  s.limited = false; s.anonymous = false;
  await assert.rejects(c.hatch());
  assert.equal(await c.open(), false);
});
