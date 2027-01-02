// 파일 내용으로 버전 표시를 만들어 index.html에 적습니다.  실행: node tools/stamp.mjs
// 사이트를 고쳐 올린 직후에 옛 파일과 새 파일이 섞여 보이는 일을 막아 줍니다. 커밋하기 전에 한 번 돌리세요.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const walk = (d) => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
const rev = (f) => createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 8);
const js = walk('js').filter((f) => f.endsWith('.js')).sort();
const map = { imports: Object.fromEntries(js.map((f) => [`./${f}`, `./${f}?v=${rev(f)}`])) };
const files = Object.fromEntries(['css/mobile.css', 'css/mobile-wide.css', 'css/pc.css', 'css/battle.css', 'css/battle-mobile.css', 'css/battle-pc.css', 'data/primes.json'].map((f) => [f, `${f}?v=${rev(f)}`]));
const block = `<!-- 버전: tools/stamp.mjs가 씁니다 -->
<link rel="stylesheet" href="css/base.css?v=${rev('css/base.css')}">
<link rel="preload" href="${files['data/primes.json']}" as="fetch" crossorigin>
<script type="importmap">${JSON.stringify(map)}</script>
<script type="application/json" id="files">${JSON.stringify(files)}</script>
<!-- 버전 끝 -->`;
const p = join(root, 'index.html');
const html = readFileSync(p, 'utf8');
const next = html.replace(/<!-- 버전: [\s\S]*?<!-- 버전 끝 -->/, () => block).replace(/src="js\/app\.js[^"]*"/, `src="js/app.js?v=${rev('js/app.js')}"`);
if (!next.includes('<!-- 버전 끝 -->')) throw new Error('index.html에서 버전 자리를 찾지 못했습니다.');
writeFileSync(p, next);
console.log(next === html ? '바뀐 파일이 없습니다.' : 'index.html의 버전을 고쳤습니다.');
