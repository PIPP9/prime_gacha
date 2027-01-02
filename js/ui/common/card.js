// 소수 카드: 획득한 소수 하나를 한 장의 그림으로 그립니다. 기기 안에서만 그리고, 어디에도 올리지 않습니다.
import { h, ko } from './dom.js';
import { GRADES } from '../../core/grades.js';
import { comma } from '../../core/pool.js';
import { FlatStage } from '../../stage/flat.js';
import { levels, paint } from './look.js';

const [W, H] = [1080, 1350];
const SITE = 'pipp9.github.io/prime_gacha';
const num = (w, s) => `${w} ${s}px "PG Num", "PG Text", sans-serif`;
const text = (w, s) => `${w} ${s}px "PG Text", "SamsungOneKorean", sans-serif`;

/** 한 줄에 들어가지 않는 글은 끝을 줄입니다. */
const fit = (x, s, max) => { if (x.measureText(s).width <= max) return s; while (s && x.measureText(`${s}…`).width > max) s = s.slice(0, -1); return `${s}…`; };

/** 등급 문양. 화면의 emblem과 같은 모양입니다. */
function gem(x, cx, cy, r, n, color) {
  const at = (k, q) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; };
  const thin = [[[0, -1], [0.5, 0]], [[0.5, 0], [0, 1]], [[0, 1], [-0.5, 0]], [[-0.5, 0], [0, -1]]];
  const faces = n === 2
    ? thin.map((e, k) => [[[cx, cy], ...e.map(([a, b]) => [cx + a * r, cy + b * r])], [0.95, 0.55, 0.35, 0.7][k]])
    : Array.from({ length: n }, (_, k) => [[at(k, r), at(k + 1, r), at(k + 1, r * 0.5), at(k, r * 0.5)], 0.28 + 0.62 * (0.5 + 0.5 * Math.cos((k / n) * Math.PI * 2 + 0.9))]);
  x.fillStyle = color;
  for (const [pts, a] of faces) {
    x.globalAlpha = a;
    x.beginPath(); pts.forEach((v, j) => (j ? x.lineTo(...v) : x.moveTo(...v))); x.fill();
  }
  x.globalAlpha = 1;
}

export function drawCard(app, i, canvas = document.createElement('canvas')) {
  const { pool } = app;
  const g = pool.grade[i];
  const G = GRADES[g];
  const s = pool.nums[i];

  const stage = new FlatStage(canvas);
  stage.angle = 0.42;
  Object.assign(stage.v, { sides: G.sides, tint: [...G.tint], tintAmt: 0.75, iri: G.iri, scale: 1, pitch: 0.3, dist: 9, fy: 0.42, ring: 1, rays: 0.3, floorA: 0.5, loop: G.iri > 1 ? 0.86 : 0 });
  stage.resize(W, H, 1);
  stage.render(0);
  const x = canvas.getContext('2d');
  // 강화와 겹침으로 더해진 꾸밈
  const [lv, st] = levels(app, i);
  for (const part of ['back', 'top']) paint(x, { cx: (stage.focus[0] + 1) * W / 2, cy: (1 - stage.focus[1]) * H / 2, r: 172, sides: G.sides, color: G.color, lv, st, t: 0.5, part });

  // 아래쪽 글이 잘 읽히도록 비스듬한 유리판을 얹습니다.
  x.fillStyle = 'rgba(250,253,255,.9)';
  x.beginPath(); x.moveTo(0, 690); x.lineTo(W, 600); x.lineTo(W, H); x.lineTo(0, H); x.fill();
  x.fillStyle = G.color; x.globalAlpha = 0.9;
  x.beginPath(); x.moveTo(0, 690); x.lineTo(W, 600); x.lineTo(W, 606); x.lineTo(0, 696); x.fill();
  x.globalAlpha = 1;

  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.fillStyle = '#0a2342'; x.font = num(700, 38); x.fillText('PRIME', 64, 92);
  x.fillStyle = '#0f4fd6'; x.font = num(600, 24); x.fillText('G A C H A', 64, 124);
  if (app.trial) { // 기기에 적힌 기록으로 만든 카드
    x.fillStyle = 'rgba(250,253,255,.92)'; x.beginPath(); x.moveTo(W - 178, 58); x.lineTo(W - 64, 58); x.lineTo(W - 64, 104); x.lineTo(W - 78, 118); x.lineTo(W - 178, 118); x.fill();
    x.textAlign = 'center'; x.fillStyle = '#0f4fd6'; x.font = text(600, 32); x.fillText('체험', W - 121, 99); x.textAlign = 'left';
  }

  gem(x, 104, 752, 44, G.sides, G.color);
  x.fillStyle = '#3c5c81'; x.font = num(600, 22); x.fillText(G.en, 168, 738);
  x.fillStyle = G.ink; x.font = text(600, 44); x.fillText(G.name, 168, 786);
  x.textAlign = 'right';
  x.fillStyle = '#3c5c81'; x.font = text(400, 24); x.fillText('희소성 값', W - 64, 738);
  x.fillStyle = G.ink; x.font = num(700, 56); x.fillText(ko(pool.score[i]), W - 64, 790);
  x.textAlign = 'left';

  // 큰 수: 한 줄에 들어가지 않으면 여러 줄로 나눕니다.
  const ink = x.createLinearGradient(64, 840, W - 64, 1010);
  [[0, '#0a2342'], [0.3, '#0a2342'], [0.302, G.ink], [0.62, G.ink], [0.622, G.color], [1, G.color]].forEach(([at, c]) => ink.addColorStop(at, c));
  x.fillStyle = ink;
  const max = W - 128;
  const rows = [];
  if (s.length <= 13) rows.push(comma(s));
  else { const per = Math.max(12, Math.ceil(Math.sqrt(s.length * 7))); for (let k = 0; k < s.length; k += per) rows.push(s.slice(k, k + per)); }
  let size = 168;
  x.font = num(700, size);
  size = Math.floor(Math.min(size, (size * max) / Math.max(...rows.map((r) => x.measureText(r).width)), 158 / rows.length));
  x.font = num(700, size);
  const top = 905 - ((rows.length - 1) * size * 1.08) / 2;
  rows.forEach((r, k) => x.fillText(r, 60, top + k * size * 1.08 + size * 0.36));
  const ord = pool.ordinal(i);
  x.fillStyle = '#3c5c81'; x.font = text(400, 27);
  x.fillText([ord && `${ko(ord)}번째 소수`, s.length > 5 && `${s.length}자리`].filter(Boolean).join(' · '), 64, 1030);

  pool.tags[i].slice(0, 3).map((k) => pool.features[k]).forEach((f, k) => {
    const y = 1078 + k * 66;
    x.fillStyle = 'rgba(214,232,251,.62)';
    x.beginPath(); x.moveTo(64, y); x.lineTo(W - 64, y); x.lineTo(W - 64, y + 42); x.lineTo(W - 78, y + 56); x.lineTo(64, y + 56); x.fill();
    x.fillStyle = G.color; x.fillRect(64, y, 5, 56);
    x.fillStyle = '#0a2342'; x.font = text(600, 27); x.fillText(fit(x, f.name, 740), 90, y + 38);
    x.textAlign = 'right'; x.fillStyle = G.ink; x.font = num(700, 29); x.fillText(`+${f.w}`, W - 90, y + 39); x.textAlign = 'left';
  });
  x.fillStyle = '#5b7899'; x.font = num(600, 23); x.fillText(SITE, 64, 1312);
  return canvas;
}

export function cardView(app, i) {
  const name = `prime-${app.pool.nums[i].slice(0, 24)}.png`;
  const img = h('img', { alt: `소수 ${app.pool.nums[i]} 카드`, width: W, height: H });
  const btns = h('div.set-btns');
  const el = h('div.cardview', img, btns);
  (async () => {
    await Promise.all(['700 40px "PG Num"', '600 40px "PG Num"', '600 40px "PG Text"', '400 40px "PG Text"'].map((f) => document.fonts?.load(f, '소수 1')?.catch(() => {})));
    const blob = await new Promise((ok) => drawCard(app, i).toBlob(ok, 'image/png'));
    if (!blob) { btns.append(h('p', '이 브라우저에서는 카드를 만들 수 없어요.')); return; }
    const url = URL.createObjectURL(blob);
    img.src = url;
    const file = new File([blob], name, { type: 'image/png' });
    const save = () => { h('a', { href: url, download: name }).click(); app.toast('카드를 저장했어요'); };
    btns.append(h('button.btn.ghost', { type: 'button', onclick: save }, '이미지로 저장'));
    if (navigator.canShare?.({ files: [file] })) btns.append(h('button.btn.main', { type: 'button', onclick: () => navigator.share({ files: [file] }).catch(() => {}) }, '공유하기'));
  })();
  return el;
}
