// 한 턴 퍼즐의 필드를 진짜 WebGL로 그려 봅니다.  실행: node tools/preview/puzzle.mjs /tmp/out
import { openSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { recorder } from './record.mjs';
import { Pool } from '../../js/core/pool.js';
import { Gfx } from '../../js/battle/view/gfx.js';
import { Board } from '../../js/battle/view/board.js';
import { PUZZLES } from '../../js/battle/puzzle/list.js';
import { PuzzleMatch } from '../../js/battle/puzzle/match.js';

const out = process.argv[2] || '/tmp/out';
mkdirSync(out, { recursive: true });
const pool = new Pool(JSON.parse(readFileSync(new URL('../../data/primes.json', import.meta.url))));
const rec = recorder(openSync(`${out}/log.jsonl`, 'w'));
for (const k of [2, 5]) {
  const m = new PuzzleMatch(pool, PUZZLES[k]), V = m.view();
  V.meet(m.resume); V.apply(m.resume);
  const gfx = new Gfx(rec.canvas, { makeCanvas: rec.makeCanvas }), board = new Board(gfx, V);
  gfx.resize(412, 500, 1.75);
  Object.assign(board, { cell: 50, pitch: 1.2, lift: 0, mid: [0, 0], size: [412, 500] });
  board.home(); Object.assign(gfx.v, { rise: 1, fall: 1, numT: 1, seen: 1, flash: 0 });
  board.sync(true); board.frame(0.9); rec.shot(`puzzle-${k + 1}.png`);
}
execFileSync('xvfb-run', ['-a', 'python3', new URL('./paint.py', import.meta.url).pathname, `${out}/log.jsonl`, out], { stdio: 'inherit' });
