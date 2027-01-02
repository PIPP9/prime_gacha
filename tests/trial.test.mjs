// 체험 기록은 기기에만 남고, 어떤 길로도 계정에 들어가지 않습니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Pool } from '../js/core/pool.js';
import { Store, fresh } from '../js/core/store.js';

const root = new URL('../', import.meta.url);
const pool = new Pool(JSON.parse(readFileSync(new URL('data/primes.json', root))));
const files = readdirSync(new URL('js/', root), { recursive: true }).filter((f) => f.endsWith('.js'));

test('기록을 글자로 내보내거나 불러오는 길이 없다', () => {
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`js/${f}`, root), 'utf8'), /exportCode|importCode|PG1\.|저장 코드/, f);
});

test('고친 체험 기록은 로그인해도 서버에 가지 않고, 계정의 기록을 바꾸지 못한다', async () => {
  const cheat = { ...fresh(), photon: 65e12, pulls: 211, tally: [0, 0, 0, 0, 0, 211], own: Object.fromEntries(pool.nums.map((n) => [n, [1, 1]])) };
  const s = new Store(pool, cheat, () => {});
  const sent = [];
  await s.link(async (name, args) => { sent.push([name, args]); return { ...fresh(), now: Date.now(), rev: 1 }; });
  assert.deepEqual(sent, [['game_state', undefined]]);
  assert.equal(s.owned.length, 0);
  assert.equal(s.photons(), 5000);
  s.unlink();
  assert.equal(s.owned.length, pool.size);
});

test('잠깐 막힌 뽑기는 열쇠를 간직했다가 이어서 보고, 거절된 뽑기는 새로 시작한다', async () => {
  const keys = [];
  let fail = null;
  const s = new Store(pool, fresh(), () => {});
  await s.link(async (name, args) => {
    if (name === 'game_state') return { ...fresh(), now: Date.now(), rev: 1 };
    keys.push(args.p_key);
    throw Object.assign(new Error('안 됨'), { status: fail });
  });
  for (fail of [undefined, 429, 401, 500, 400, 400]) await assert.rejects(s.draw(1));
  assert.equal(new Set(keys.slice(0, 5)).size, 1);
  assert.notEqual(keys[5], keys[4]);
});
