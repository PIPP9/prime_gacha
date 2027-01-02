// 사이트 무대의 결정과 연출을 브라우저 없이 그려 봅니다.  실행: node tools/preview/stage.mjs /tmp/out [가로] [세로]
import { openSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { recorder } from './record.mjs';
import { GRADES } from '../../js/core/grades.js';
import { Stage } from '../../js/stage/stage.js';

const [out = '/tmp/stage', W = '412', H = '860', painter = new URL('./paint.py', import.meta.url).pathname] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const rec = recorder(openSync(`${out}/log.jsonl`, 'w'));
const s = new Stage(rec.canvas, { makeCanvas: rec.makeCanvas });
s.samples = 4;
s.resize(+W, +H, 1);
const pose = +W < +H ? { fy: 0.46, dist: 8.8, pitch: 0.22, height: 0, scale: 0.62, floorA: 0.3, ring: 0.9 } : { fx: -0.36, fy: 0.42, dist: 7.6, pitch: 0.24, height: 0, scale: 0.66, floorA: 0.36 };   // 두 레이아웃의 reveal 구도
for (const g of [4, 5, 6]) {
  const G = GRADES[g];
  const look = { sides: G.sides, tint: [...G.tint], iri: G.iri, tintAmt: 0.55 + g * 0.06 };
  Object.assign(s.v, { ...pose, ...look, rays: 0.3, star: g === 6 ? 0.3 : 0, loop: g === 6 ? pose.scale : 0, charge: 0.16, burst: 0, shock: 0, flash: 0, dim: 0 });
  s.time = 3; s.angle = 0.5; s.render(0.016); rec.shot(`g${g}-rest.png`);
  Object.assign(s.v, { burst: 0.55, shock: 0.32, flash: 0.1, scale: 0.2, rays: 0.5, star: 0.6, dim: 0.3 });
  s.render(0.016); rec.shot(`g${g}-burst.png`);
}
execFileSync('xvfb-run', ['-a', 'python3', painter, `${out}/log.jsonl`, out], { stdio: 'inherit' });
