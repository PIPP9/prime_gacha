import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { Store, fresh } from '../js/core/store.js';
import { read, write, progress, chance, percent, hit } from '../js/core/goal.js';
import { spot } from '../js/core/spot.js';
import { GRADES } from '../js/core/grades.js';
import { PITY, MULTI } from '../js/core/gacha.js';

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
  assert.equal(chance(pool, b, { f: twin }, 11), 0);
  const i = at(1009), g = pool.grade[i];
  const one = GRADES[g].rate / 100 / pool.byGrade[g].length;
  assert.ok(Math.abs(chance(pool, a, { i }, 1) - one) < 1e-12);
  const normal = 1 - (1 - one) ** 11;
  const low = 0.78 - (g < 2 ? one : 0);
  const guaranteed = g < 2 ? 0 : one / 0.22;
  assert.ok(Math.abs(chance(pool, a, { i }) - (normal + low ** 10 * (guaranteed - one))) < 1e-12);
  assert.ok(Math.abs(chance(pool, a, { f: { n: pool.size, members: pool.nums.map((_, k) => k) } }, 1) - 1) < 1e-9);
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

test('모든 등급의 11연 마지막 보장과 천장 초기화를 반영한다', () => {
  const a = make();
  assert.ok(Math.min(...Object.values(PITY)) > MULTI);
  for (const g of [0, 1, 2, 3, 4, 5, 6]) {
    const goal = { f: { members: pool.byGrade[g] } }, p = GRADES[g].rate / 100;
    const low = 0.78 - (g < 2 ? p : 0);
    const expected = 1 - (1 - p) ** 11 + low ** 10 * ((g < 2 ? 0 : p / 0.22) - p);
    assert.ok(Math.abs(chance(pool, a, goal) - expected) < 1e-12);
  }
  const inf = { f: { members: pool.byGrade[6] } };
  a.s.pity = { 4: 60, 5: 306, 6: 996 };
  assert.equal(chance(pool, a, inf, 1), 1);
  assert.equal(chance(pool, a, { i: pool.byGrade[5][0] }, 1), 0);
  // 첫 칸이 무한이면 세 천장과 프리즘 보장을 모두 채워 나머지 열 칸은 일반 뽑기입니다.
  const p = chance(pool, a, { f: { members: pool.byGrade[0] } });
  assert.ok(Math.abs(p - (1 - 0.53 ** 10)) < 1e-12);
  a.s.pity = { 4: 50, 5: 296, 6: 986 };
  assert.ok(Math.abs(chance(pool, a, inf) - 1) < 1e-12);
  assert.deepEqual(a.s.pity, { 4: 50, 5: 296, 6: 986 });
});
