import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { Store, fresh } from '../js/core/store.js';
import { read, write, progress, chance, percent, hit } from '../js/core/goal.js';
import { spot } from '../js/core/spot.js';
import { REAL } from '../js/core/odds.js';

const pool = new Pool(JSON.parse(readFileSync(new URL('../data/primes.json', import.meta.url))));
const at = (n) => pool.index.get(String(n));
const make = (...own) => { const d = fresh(); for (const n of own) d.own[n] = [1, 1]; return new Store(pool, d, () => {}); };
const twin = pool.featureById.get('twin');

test('목표는 적어 두었다가 그대로 읽고, 모르는 것은 목표가 아니다', () => {
  for (const g of [{ i: at(1009) }, { f: twin }]) assert.deepEqual(read(pool, JSON.parse(JSON.stringify(write(pool, g)))), g);
  for (const raw of [null, {}, { n: '4' }, { n: 7 }, { f: 'nope' }, { f: pool.features.find((f) => f.story).id }, 'x']) assert.equal(read(pool, raw), null);
  assert.equal(write(pool, null), null);
});

test('모은 만큼만 세고, 이미 모은 소수는 확률에서 뺀다', () => {
  const a = make(), b = make(...twin.members.map((i) => pool.nums[i]));
  assert.deepEqual(progress(a, { f: twin }), { have: 0, all: twin.n, done: false });
  assert.deepEqual(progress(b, { f: twin }), { have: twin.n, all: twin.n, done: true });
  assert.equal(chance(pool, b, { f: twin }, REAL, 11), 0);
  const i = at(1009), g = pool.grade[i];
  const one = REAL[g] / 100 / pool.byGrade[g].length;
  assert.ok(Math.abs(chance(pool, a, { i }, REAL, 1) - one) < 1e-12);
  assert.ok(Math.abs(chance(pool, a, { i }, REAL, 11) - one * 11) < one * 11 * 0.01);
  assert.ok(Math.abs(chance(pool, a, { f: { n: pool.size, members: pool.nums.map((_, k) => k) } }, REAL, 1) - 1) < 1e-9);
});

test('확률은 읽을 수 있는 자리까지만 적는다', () => {
  assert.deepEqual([0.314159, 0.0421, 0.0011234, 0.000719, 1].map(percent), ['31%', '4.2%', '0.11%', '0.072%', '100%']);
});

test('목표 소수를 뽑으면 이야기보다 먼저 짚고, 중복이면 짚지 않는다', () => {
  const story = pool.features.find((f) => f.story).members[0], i = pool.byGrade[0][5];
  const items = [{ i: story, g: pool.grade[story], isNew: true, copies: 1 }, { i, g: 0, isNew: true, copies: 1 }];
  const s = make(pool.nums[story], pool.nums[i]);
  assert.equal(spot(pool, s.summary.feat, items, { i }).i, i);
  assert.equal(spot(pool, s.summary.feat, items, { i }).label, '목표 달성');
  assert.equal(spot(pool, s.summary.feat, items).kind, 'story');
  assert.equal(hit(pool, { i }, [{ i, g: 0, isNew: false, copies: 2 }]), null);
  const t = twin.members.find((k) => k !== story && !pool.tags[k].some((x) => pool.features[x].story));
  const r = spot(pool, make(pool.nums[t]).summary.feat, [{ i: t, g: pool.grade[t], isNew: true, copies: 1 }], { f: twin });
  assert.deepEqual([r.i, r.label, r.line], [t, '목표 특징', `${twin.n}개 가운데 1개를 모았어요.`]);
});
