// 디스코드에서 쓰는 등급 그림(assets/bot/*.png)을 만듭니다. 사이트의 등급 문양(js/ui/common/parts.js의 emblem)과 같은 모양입니다.
// 실행: npm install --no-save @resvg/resvg-js && node tools/build-bot-art.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { GRADES } from '../js/core/grades.js';
import { spectrum } from '../js/ui/common/parts.js';

const out = new URL('../assets/bot/', import.meta.url);
mkdirSync(out, { recursive: true });
const pt = (n, i, r) => { const a = ((-90 + (i * 360) / n) * Math.PI) / 180; return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]; };
const pts = (a) => a.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ');
// 어두운 화면에서도 보이도록 투명하게 두지 않고, 밝은 면은 흰색 쪽으로 어두운 면은 남색 쪽으로 섞습니다.
const mix = (hex, k) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); const to = k > 0 ? [255, 255, 255] : [16, 34, 92]; return `rgb(${c.map((v, i) => Math.round(v + (to[i] - v) * Math.abs(k))).join()})`; };

const hex = (rgb) => `#${rgb.match(/\d+/g).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
/** 무한의 ∞ 모양 */
const KNOT = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, d = 1 + Math.sin(a) ** 2; return [50 + (20 * Math.cos(a)) / d, 50 + (25 * Math.sin(a) * Math.cos(a)) / d]; });

for (const G of GRADES) {
  const n = G.sides;
  let body = '';
  if (n === 2) body = [[[50, 4], [74, 50], [50, 50]], [[74, 50], [50, 96], [50, 50]], [[50, 96], [26, 50], [50, 50]], [[26, 50], [50, 4], [50, 50]]].map((t, i) => `<polygon points="${pts(t)}" fill="${mix(G.color, [0.55, 0.05, -0.28, 0.3][i])}"/>`).join('');
  else if (G.id === 'infinite') {
    // 면마다 하늘색에서 파랑, 보라로 이어지고, 밝은 가운데에 ∞가 있습니다.
    const m = Array.from({ length: n }, (_, i) => pt(n, i, 27));
    for (let i = 0; i < n; i++) body += `<polygon points="${pts([pt(n, i, 47), pt(n, i + 1, 47), pt(n, i + 1, 27), pt(n, i, 27)])}" fill="${mix(hex(spectrum(i / n)), 0.3 * Math.cos((i / n) * Math.PI * 2 + 0.9) + 0.06)}"/>`;
    body += `<polygon points="${pts(m)}" fill="#eef7ff" stroke="#fff" stroke-width="1.6"/><polygon points="${pts(KNOT)}" fill="none" stroke="${G.ink}" stroke-width="5" stroke-linejoin="round"/>`;
  } else {
    for (let i = 0; i < n; i++) body += `<polygon points="${pts([pt(n, i, 47), pt(n, i + 1, 47), pt(n, i + 1, 25), pt(n, i, 25)])}" fill="${mix(G.color, 0.55 * Math.cos((i / n) * Math.PI * 2 + 0.9) + 0.12)}"/>`;
    const m = Array.from({ length: n }, (_, i) => pt(n, i, 25));
    body += `<polygon points="${pts(m)}" fill="${mix(G.color, 0.72)}"/><polygon points="${pts([...m.slice(0, Math.ceil(n / 2) + 1), [50, 50]])}" fill="${mix(G.color, 0.48)}"/><polygon points="${pts(m)}" fill="none" stroke="#fff" stroke-width="1.6"/>`;
    if (G.iri) body += `<polygon points="${pts(Array.from({ length: n }, (_, i) => pt(n, i, 47)))}" fill="url(#i)" opacity="${0.25 + G.iri * 0.3}"/>`;
    if (G.iri === 1) body += `<polygon points="${pts(Array.from({ length: n }, (_, i) => pt(n, i * 5, 25)))}" fill="none" stroke="#fff" stroke-width="1" opacity=".95"/>`; // {13/5} 별
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" shape-rendering="geometricPrecision"><defs><linearGradient id="i" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ef0ff"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#ff8be8"/></linearGradient></defs>${body}</svg>`;
  writeFileSync(new URL(`${G.id}.png`, out), new Resvg(svg, { fitTo: { mode: 'width', value: 128 } }).render().asPng());
}
console.log('assets/bot에 등급 그림을 만들었습니다.');
