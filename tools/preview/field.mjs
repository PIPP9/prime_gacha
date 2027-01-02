// 대전 필드를 몇 장면 그려 봅니다.  실행: node tools/preview/field.mjs /tmp/out [크기 번호] [가로] [세로]
import { openSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { recorder } from './record.mjs';
import { Pool } from '../../js/core/pool.js';
import { createMatch, place, resolve } from '../../js/battle/rules/match.js';
import { View, intro, report } from '../../js/battle/rules/view.js';
import { deploy, plan } from '../../js/battle/rules/ai.js';
import { Gfx } from '../../js/battle/view/gfx.js';
import { Board } from '../../js/battle/view/board.js';
import { look } from '../../js/ui/common/look.js';

const [out = '/tmp/out', k = '0', W = '412', H = '883', only = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pool = new Pool(JSON.parse(readFileSync(new URL('../../data/primes.json', import.meta.url))));
const rec = recorder(openSync(`${out}/log.jsonl`, 'w'));
const names = [['7', '97', '65537', '1009', '31337', '2147483647', '131', '443', '1129', '9973', '17', '23', '29'], ['2', '101', '8675309', '3511', '49999', '1093', '163', '1453', '911', '313', '37', '41', '43']];
const M = createMatch({ pool, k: +k, seed: 4242, decks: names.map((l) => l.map((n, j) => [pool.index.get(n), [11, 7, 5, 3, 9][j % 5], j % 6]).filter(([i]) => i !== undefined)) });
const V = [0, 1].map((s) => new View(pool, intro(M, s)));
place(M, V.map((v) => deploy(v, 3)));
V.forEach((v, s) => v.apply(report(M, s)));
const turns = +k ? 9 : 12;
for (let t = 0; t < turns; t++) { const ev = resolve(M, V.map((v) => plan(v))); V.forEach((v, s) => v.apply(report(M, s, ev))); }
const view = V[1];
const gfx = new Gfx(rec.canvas, { makeCanvas: rec.makeCanvas });
const board = new Board(gfx, view);
gfx.resize(+W, +H, +W > +H ? 1 : 1.75);
const shot = (name, set = {}) => { if (only && !name.includes(only)) return; rec.clock('준비'); Object.assign(board.cam, set.cam); Object.assign(gfx.v, { rise: 1, fall: 1, numT: 1, seen: 1, flash: 0 }, set.v); set.do?.(); board.sync(true); board.frame(0.9); rec.shot(name); rec.clock(`${name} 묶음 ${gfx.calls}, 삼각형 ${gfx.tris}`); };
const u = view.team[0];
const [x, y, z] = board.cam.spot(u.at);
shot('1-over.png', { cam: { x: 0, z: 0, yaw: 0, pitch: 1.0, dist: view.F.n * 1.15 } });
shot('2-unit.png', { cam: { x, y, z: z - 2, yaw: 0.35, pitch: 0.82, dist: 13 }, do: () => board.choose(u.id) });
shot('3-low.png', { cam: { x: 0, z: 0, yaw: 0.6, pitch: 0.42, dist: 15 }, do: () => board.choose(-1) });
shot('4-numbers.png', { cam: { x: 0, z: 4, yaw: -0.5, pitch: 0.7, dist: 13 }, v: { rise: 0, fall: 0, numT: 0.5, seen: 0 } });
shot('7-home.png', { do: () => { Object.assign(board, { lift: 0.05, cell: 46, pitch: 1.06, size: [+W, +H] }); board.home(); } });
shot('8-zoom.png', { do: () => { board.home(); Object.assign(board.cam, { x, z, dist: board.reach() / 1.32 }); board.choose(u.id); } });
shot('5-rise.png', { cam: { x: 0, z: 0, yaw: 0.5, pitch: 0.6, dist: 26 }, v: { rise: 0.55, fall: 0.6, numT: 1, seen: 0 } });
shot('6-top.png', { cam: { x: 0, z: 0, yaw: 0, pitch: 1.5, dist: 20 } });
// 강화와 겹침의 모습: 뒷줄은 레벨 1, 3, 5, 7, 9, 앞줄은 레벨 11에 겹침 1~5
shot('9-looks.png', { cam: { x: 0, z: 0, yaw: 0, pitch: 0.78, dist: 8.4 }, do: () => {
  view.F.h.fill(0); view.F.hole.fill(0); gfx.field(view.F); Object.assign(gfx.v, { rise: 1, fall: 1, numT: 1, seen: 1 });
  const c = (view.F.N - 1) / 2; view.own.fill(0); view.seals.clear();
  for (const x of view.units) if (x) { const k = x.id % 5, mine = x.side === view.side; Object.assign(x, { alive: true, hp: x.full, at: c - 2 + k + (mine ? view.F.n : -view.F.n), lv: mine ? 11 : 1 + k * 2, st: mine ? k + 1 : 0 }); const f = board.fig(x.id); f.look = look(x.lv, x.st); }
  board.choose(-1);
} });
execFileSync('xvfb-run', ['-a', 'python3', new URL('./paint.py', import.meta.url).pathname, `${out}/log.jsonl`, out], { stdio: 'inherit' });
