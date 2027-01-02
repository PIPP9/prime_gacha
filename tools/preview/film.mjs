// 시작 연출이나 한 턴의 연출을 시간에 따라 여러 장으로 그립니다.  실행: node tools/preview/film.mjs /tmp/out [크기 번호] [intro|turn] [가로] [세로] [간격 ms]
import { openSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { recorder } from './record.mjs';
import { Pool } from '../../js/core/pool.js';
import { createMatch, place, resolve } from '../../js/battle/rules/match.js';
import { View, intro, report } from '../../js/battle/rules/view.js';
import { deploy, plan } from '../../js/battle/rules/ai.js';
import { Gfx } from '../../js/battle/view/gfx.js';
import { Board } from '../../js/battle/view/board.js';
import { opening } from '../../js/battle/view/intro.js';
import { playTurn } from '../../js/battle/view/play.js';
import { tick } from '../../js/ui/common/anim.js';

const [out = '/tmp/film', k = '0', what = 'intro', W = '412', H = '883', gap = '900'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pool = new Pool(JSON.parse(readFileSync(new URL('../../data/primes.json', import.meta.url))));
const rec = recorder(openSync(`${out}/log.jsonl`, 'w'));
const names = [['7', '97', '65537', '1009', '31337'], ['2', '101', '8675309', '3511', '49999']];
const M = createMatch({ pool, k: +k, seed: 4242, decks: names.map((l) => l.map((n) => [pool.index.get(n), 5, 1]).filter(([i]) => i !== undefined)) });
const V = [0, 1].map((s) => new View(pool, intro(M, s)));
const gfx = new Gfx(rec.canvas, { makeCanvas: rec.makeCanvas });
const view = V[1];
const board = new Board(gfx, view);
gfx.resize(+W, +H, 1);
let n = 0, busy = true;
const run = async () => {
  if (what === 'intro') { await opening(board); return; }
  place(M, V.map((v) => deploy(v, 3))); V.forEach((v, s) => v.apply(report(M, s)));
  for (let t = 0; t < 12; t++) { const ev = resolve(M, V.map((v) => plan(v))); if (t < 11) V.forEach((v, s) => v.apply(report(M, s, ev))); else { board.sync(true); const u = view.team.find((x) => ev.hits.some((h) => h.to === x.id || h.from === x.id)) || view.team[0]; const p = board.cam.spot(u.at); Object.assign(board.cam, { x: p[0], z: p[2], dist: 12, pitch: 0.8 }); const d = JSON.parse(JSON.stringify(report(M, 1, ev))); await playTurn(board, d); } }
};
run().then(() => { busy = false; }, (e) => { console.error(e); process.exit(1); });
for (let t = 0; busy && t < 60000; t += 50) { tick(50); await new Promise((r) => setImmediate(r)); if (t % +gap === 0) { board.frame(0.05); rec.shot(`f${String(n++).padStart(2, '0')}.png`); } else { const r = gfx.render; gfx.render = (dt) => { gfx.time += dt; }; board.cam.update(+W, +H); board.frame(0.05); gfx.render = r; } }
console.log(`${n}장`);
execFileSync('xvfb-run', ['-a', 'python3', new URL('./paint.py', import.meta.url).pathname, `${out}/log.jsonl`, out], { stdio: 'inherit' });
