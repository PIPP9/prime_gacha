// 저장할 곳: 서버의 답이 늦거나 끊겨도, 뽑은 것이 사라져 보이거나 두 번 뽑히지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cloud } from '../js/storage/cloud.js';
import { json, erase } from '../js/storage/local.js';
import { Store, fresh } from '../js/core/store.js';
import { Place } from '../js/core/place.js';
import { Pool } from '../js/core/pool.js';
import { GoTrue } from './gotrue.mjs';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const KEYS = ['pg.session', 'pg.pkce', 'pg.guest', 'pg.guests', 'pg.trial', 'pg.told'];
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const nav = { origin: 'https://site', pathname: '/p/', search: '', hash: '', assign() {} };

/** 서버 흉내: 계정마다 데이터를 갖고, 같은 열쇠로는 한 번만 뽑습니다. late는 답이 늦는 시간, dead는 끊긴 함수들 */
class Server extends GoTrue {
  constructor() { super(); Object.assign(this, { rows: new Map(), done: new Map(), late: {}, dead: new Set(), drawn: 0 }); }
  api = this.fetch;
  fetch = async (url, o = {}) => {
    const at = new URL(url).pathname, f = at.split('/').at(-1), b = o.body ? JSON.parse(o.body) : {};
    await nap(this.late[f] || this.late.all || 0);
    if (this.dead.has(f) || this.down) throw new TypeError('끊김');
    if (!f.startsWith('game_')) return this.api(url, o);
    const res = (d, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(d) });
    const who = [...this.sessions.values()].find((t) => t.access.has(o.headers.Authorization?.slice(7)))?.user.id;
    if (!who) return res({ message: 'JWT expired' }, 401);
    if (!this.rows.has(who)) this.rows.set(who, { ...fresh(), at: Date.now(), rev: 1 });
    const p = this.rows.get(who), now = Date.now();
    if (f === 'game_state') return res({ ...p, now });
    if (f === 'game_draw') {
      if (!this.done.has(b.p_key)) {
        this.drawn++;
        p.photon -= b.p_count === 11 ? 1000 : 100; p.pulls += b.p_count; p.rev++;
        const items = Array.from({ length: b.p_count }, (_, k) => { const n = pool.nums[pool.nums.length - 200 - p.pulls - k]; p.own[n] = [1, now]; return { n, g: 0, isNew: true, copies: 1, refund: 0 }; });
        this.done.set(b.p_key, { rev: p.rev, photon: p.photon, at: now, now, time: now, pity: p.pity, pulls: p.pulls, items, refund: 0 });
      }
      return res({ ...this.done.get(b.p_key), now });
    }
    if (f === 'game_daily') { p.daily = { day: 'x', streak: 1, total: p.daily.total + 1 }; p.photon += 3000; p.rev++; return res({ rev: p.rev, photon: p.photon, at: now, now, daily: p.daily, amount: 3000 }); }
  };
}

/** 페이지 하나. answers는 물을 때마다 고를 것, 함수를 주면 기다렸다가 고릅니다. */
function page(server, { answers = [], device = fresh(), wait = [5, 40, 90] } = {}) {
  const saved = [], said = [], asked = [];
  const cloud = new Cloud({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' }, { fetch: server.fetch, nav });
  cloud.pace = 0;
  const store = new Store(pool, device, (d) => saved.push(d));
  const place = new Place({
    store, cloud, wait, toast: (t) => said.push(t), idle: async () => {}, paint() {},
    ask: (title, text, buttons, until) => new Promise((ok) => { asked.push(title); const a = answers.shift(); until?.then((y) => y && ok('')); if (typeof a === 'function') a().then(ok); else if (a !== 'wait') ok(a ?? ''); }),
  });
  cloud.addEventListener('change', () => { if (cloud.state === 'out') { store.unlink(); if (place.settled || place.entering) queueMicrotask(() => place.enter()); } });
  const start = cloud.start().then(() => place.enter());
  const draw = async (n = 11) => (await place.take() ? store.draw(n) : null);
  return { cloud, store, place, start, draw, asked, said, device };
}
const clear = () => KEYS.forEach(erase);
const tried = () => ({ ...fresh(), pulls: 11, photon: 4000, own: { 7: [1, 1] } });

test('바로 답하면 묻지 않고 게스트로 뽑고, 결과가 그대로 남는다', async () => {
  clear();
  const s = new Server(), a = page(s);
  const r = await a.draw(); await a.start; await nap(20);
  assert.equal(r.items.length, 11);
  assert.deepEqual(a.asked, []);
  assert.ok(a.store.server);
  assert.deepEqual([a.store.s.pulls, a.store.s.photon, Object.keys(a.store.s.own).length, a.device.pulls, s.drawn, s.users.size], [11, 4000, 11, 0, 1, 1]);
});

test('답이 늦으면 고르게 하고, 체험을 고른 뒤에는 늦은 답이 와도 바뀌지 않는다', async () => {
  for (const f of ['site_info', 'settings', 'signup', 'game_state']) {
    clear();
    const s = new Server(); s.late = { [f]: 130 };
    const a = page(s, { answers: ['local'] });
    const r = await a.draw();
    assert.deepEqual(a.asked, ['서버에 연결하지 못했어요'], f);
    assert.equal(r.items.length, 11);
    await a.start; await nap(200); await a.place.enter();
    assert.deepEqual([a.store.server, a.store.s.pulls, a.store.s.photon, s.drawn, a.asked.length], [null, 11, 4000 + r.refund, 0, 1], f);       // 이 기기에서 한 번만 뽑고, 그대로 보입니다.
    await a.draw(1); assert.equal(a.store.s.pulls, 12); assert.equal(s.drawn, 0);
  }
});

test('고르는 사이에 답이 오면 창이 닫히고 게스트로 한 번만 뽑는다', async () => {
  clear();
  const s = new Server(); s.late = { site_info: 70 };
  const a = page(s, { answers: ['wait'] });
  const r = await a.draw(); await nap(50);
  assert.deepEqual([a.asked.length, r.items.length, s.drawn, a.device.pulls, a.store.s.pulls, a.place.sure], [1, 11, 1, 0, 11, true]);
});

test('끊겼다가 다시 연결하면 게스트로 이어지고, 그냥 닫으면 아무 일도 없다', async () => {
  clear();
  const s = new Server(); s.down = true;
  const a = page(s, { answers: ['', async () => { s.down = false; return 'again'; }] });
  assert.equal(await a.draw(), null);
  assert.ok(a.place.adrift);
  assert.deepEqual([a.store.s.pulls, a.store.s.photon, s.users.size], [0, 5000, 0]);
  const r = await a.draw();
  assert.deepEqual([r.items.length, s.drawn, a.store.s.pulls, a.device.pulls, a.asked.length], [11, 1, 11, 0, 2]);
});

test('거듭 눌러도 한 곳에서 기다리고, 뽑기와 출석이 같은 곳에 남는다', async () => {
  clear();
  const s = new Server(); s.late = { all: 8 };
  const a = page(s);
  const go = [a.place.take(), a.place.take(), a.place.take()];
  assert.deepEqual(await Promise.all(go), [true, true, true]);
  const [r, n] = await Promise.all([a.store.draw(11), a.store.claimDaily()]);
  assert.deepEqual([r.items.length, n, s.drawn, s.users.size, a.device.pulls, a.device.daily.total], [11, 3000, 1, 1, 0, 0]);
});

test('뽑기의 답만 끊기면 게스트로 남아 있고, 다시 누르면 같은 결과가 나온다', async () => {
  clear();
  const s = new Server(), a = page(s);
  await a.start;
  assert.equal(await a.place.take(), true);
  s.dead.add('game_draw');
  await assert.rejects(a.draw(), /연결하지 못했어요/);
  assert.ok(a.store.server); assert.equal(a.device.pulls, 0);
  s.dead.clear();
  await a.draw(); assert.deepEqual([s.drawn, a.store.s.pulls], [1, 11]);
});

test('서버가 게스트를 받지 않으면 묻지 않고 체험으로 뽑는다', async () => {
  for (const k of ['guest', 'anonymous']) {
    clear();
    const s = new Server(); s[k] = false;
    const a = page(s); await a.draw(); await a.start;
    assert.deepEqual([a.asked, a.store.s.pulls, a.store.server, s.users.size], [[], 11, null, 0]);
    // 하던 중에 게스트가 켜져도 저절로 바뀌지 않고, 먼저 묻습니다. 그냥 닫으면 이번에는 체험으로 남습니다.
    s[k] = true; await a.place.enter(); await nap(5);
    assert.deepEqual([a.asked, a.store.s.pulls, a.store.server], [['이제 데이터를 서버에 저장할 수 있어요'], 11, null]);
    await a.place.enter(); assert.equal(a.asked.length, 1);
  }
});

test('게스트가 켜져 있다고 알았는데 꺼졌으면 체험으로 이어 간다', async () => {
  clear(); json.set('pg.guests', 1);
  const s = new Server(); s.anonymous = false;
  const a = page(s); const r = await a.draw();
  assert.deepEqual([r.items.length, a.store.server, a.asked], [11, null, []]);
});

test('게스트를 고른 적이 있어도, 그 뒤에 체험으로 더 뽑았으면 바꾸기 전에 다시 묻는다', async () => {
  clear(); json.set('pg.told', 1);
  const s = new Server(); s.anonymous = false;
  const a = page(s, { device: tried() }); await a.draw(1);
  s.anonymous = true; await a.place.enter(); await nap(5);
  assert.deepEqual([a.asked.length, a.store.server, a.store.s.pulls], [1, null, 12]);
});

test('체험하던 사람은 고른 대로 되고, 고른 것을 기억한다', async () => {
  clear();
  const s = new Server();
  const a = page(s, { device: tried(), answers: ['local'] }); await a.start; await nap(5);
  assert.deepEqual([a.asked.length, a.store.s.pulls, a.store.server], [1, 11, null]);
  const b = page(s, { device: tried() }); await b.start; await b.draw(1);
  assert.deepEqual([b.asked.length, b.store.s.pulls, b.store.server], [0, 12, null]);      // 계속 체험하기로 했으니 다시 묻지 않습니다.
  await b.place.rejoin(); assert.equal(b.store.s.pulls, 0); await b.draw(1); assert.equal(s.drawn, 1);
  const c = page(s, { device: tried() }); await c.start;
  assert.deepEqual([c.asked.length, c.store.s.pulls, !!c.store.server], [0, 1, true]);
});

test('묻는 창이 떠 있을 때 뽑기를 눌러도 고른 곳에서 뽑는다', async () => {
  for (const [pick, drawn] of [['guest', 1], ['local', 0], ['', 0]]) {
    clear();
    const s = new Server(), a = page(s, { device: tried(), answers: [async () => { await nap(20); return pick; }] });
    const r = await a.draw(1);
    assert.deepEqual([r.items.length, s.drawn, a.asked.length, a.device.pulls], [1, drawn, 1, drawn ? 11 : 12], pick);
  }
});

test('늦은 답 때문에 체험을 골랐어도, 다음에 열면 비어 있는 게스트로 몰래 바뀌지 않는다', async () => {
  clear();
  const s = new Server(); s.late = { signup: 130 };
  const a = page(s, { answers: ['local'] }); await a.draw(); await a.start; await nap(200);
  assert.ok(json.get('pg.session'));                    // 늦게 만들어진 게스트가 기기에 남아 있습니다.
  s.late = {};
  const b = page(s, { device: a.store.s }); await b.start; await nap(5);
  assert.deepEqual([b.asked, b.store.server, b.store.s.pulls], [['이제 데이터를 서버에 저장할 수 있어요'], null, 11]);
});

test('로그인한 사람은 서버에 닿지 않으면 먼저 묻고, 체험을 골랐으면 그대로 둔다', async () => {
  clear();
  const s = new Server();
  let to = ''; const first = new Cloud({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' }, { fetch: s.fetch, nav: { ...nav, assign: (u) => { to = u; } } });
  await first.start(); await first.signIn();
  const back = new Cloud({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' }, { fetch: s.fetch, nav: { ...nav, search: await s.approve(to, '1') } });
  await back.start(); assert.equal(back.state, 'in');
  s.dead.add('game_state');
  const a = page(s, { answers: ['local'] }); await a.start;
  assert.ok(a.place.adrift);
  await a.draw(1);
  s.dead.clear(); await a.place.enter();
  assert.deepEqual([a.asked, a.store.server, a.store.s.pulls, s.drawn], [['서버에 연결하지 못했어요'], null, 1, 0]);
  await a.place.rejoin(); await a.draw(1);
  assert.deepEqual([!!a.store.server, s.drawn, a.device.pulls], [true, 1, 1]);
});
