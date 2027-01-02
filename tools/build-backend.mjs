// 게임 규칙(js/core)과 소수 목록(data/primes.json)을 넣어 backend/schema.sql을 만듭니다.
// 실행: node tools/build-backend.mjs   규칙이나 특징을 고친 뒤에 돌리고 main에 올린 다음, backend/setup.sql을 SQL Editor에서 다시 실행하면 됩니다.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { GRADES } from '../js/core/grades.js';
import { COST, MULTI, MULTI_COST, MULTI_FLOOR, PITY, PITY_OLD } from '../js/core/gacha.js';
import { ACHIEVEMENTS } from '../js/core/achievements.js';
import { CHARGE, DAILY, LOG_MAX, fresh } from '../js/core/store.js';
import { LEVEL_COST, LEVEL_MAX, STACK_MAX, DECKS, DECK_MAX } from '../js/core/growth.js';
import { COLLECT, RARE, TODAY_HOUR } from '../bot/rules.js';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

/** 번호 목록을 간격이나 비트 지도 가운데 짧은 쪽으로 적습니다. */
const pack = (m, size) => {
  const gaps = m.split(' ').map((d) => parseInt(d, 36));
  const bits = Buffer.alloc(Math.ceil(size / 8));
  let at = 0;
  for (const d of gaps) { at += d; bits[at >> 3] |= 1 << (at & 7); }
  const a = gaps.join(','), b = bits.toString('base64');
  return a.length <= b.length ? `d ${a}` : `b ${b}`;
};

export function build() {
  const d = JSON.parse(read('data/primes.json'));
  const q = (s) => { if (s.includes("'")) throw new Error('따옴표가 들어 있습니다.'); return s.match(/[^]{1,120}/g).map((x) => `'${x}'`).join('\n'); }; // 줄을 나눠 적은 문자열은 SQL이 하나로 잇습니다. 긴 줄은 휴대폰 편집기를 멈추게 합니다.
  const catalog = `select game.load(${d.limit}, ${q(d.big.join(' '))},
${q(d.features.map((f) => `${f.id} ${f.w} ${pack(f.m, d.size)}`).join('|'))},
${q(GRADES.map((g, i) => `${i} ${g.min} ${g.rate} ${g.refund}`).join('|'))},
${q(ACHIEVEMENTS.map((a) => `${a.id} ${a.goal} ${a.reward}`).join('|'))});`;
  const rules = { PER_SECOND: CHARGE.perSecond, CAP: CHARGE.cap, COST, MULTI, MULTI_COST, MULTI_FLOOR, PITY4: PITY[4], PITY5: PITY[5], PITY6: PITY[6], PITY_MOVED: PITY[5] - PITY_OLD[5], DAILY, LOG_MAX, LEDGER_MAX: 500, START: fresh().photon, COLLECT, RARE, TODAY_HOUR, LEVEL_COST, LEVEL_MAX, STACK_MAX, DECKS, DECK_MAX };
  const [tables, functions] = read('backend/battle.src.sql').split(/^--@@.*$/m).map((x) => x.trim());
  const out = read('backend/schema.src.sql').replace('/*@CATALOG@*/', () => catalog).replace('/*@BATTLE_TABLES@*/', () => tables).replace('/*@BATTLE@*/', () => functions).replace(/@([A-Z_0-9]+)@/g, (_, k) => { if (!(k in rules)) throw new Error(`모르는 규칙 ${k}`); return rules[k]; });
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const sql = build();
  writeFileSync(new URL('backend/schema.sql', root), sql);
  console.log(`backend/schema.sql ${(Buffer.byteLength(sql) / 1024).toFixed(0)}KB`);
}
