// 매끄러움 재기. 주소 끝에 ?meter를 붙이면 켜집니다. 어떤 연출에서 프레임이 밀리는지 이 기기에서 바로 잽니다.
// 간격은 화면이 새로 그려진 사이의 시간, 일은 한 프레임을 준비하느라 쓴 시간입니다. 모두 1000분의 1초 단위입니다.
import { h } from './dom.js';

const KINDS = [['sweep', '화면 전환'], ['cine', '체 거르기'], ['reveal', '크게 공개'], ['board', '11연 결과판'], ['scroll', '도감 넘기기'], ['rest', '가만히']];
const pick = (a, q) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** 잰 값을 한 줄로 줄입니다. step은 이 화면의 정상 간격입니다. */
export function digest({ gap, work }, step) {
  return { n: gap.length, mean: mean(gap), p95: pick(gap, 0.95), max: pick(gap, 1), late: gap.length ? gap.filter((x) => x > step * 1.5).length / gap.length : 0, work: mean(work) };
}

export function meter(app) {
  const log = Object.fromEntries(KINDS.map(([k]) => [k, { gap: [], work: [] }]));
  const all = [];
  let scrolled = 0, seen = null, since = 0, last = 0, busy = false;
  addEventListener('scroll', () => { scrolled = performance.now(); }, { capture: true, passive: true });
  const kind = (now) => {
    if (app.layout.shutter.busy) return 'sweep';
    const big = document.querySelector('.reveal');
    if (big !== seen) { seen = big; since = now; }
    if (big) return now - since < 1800 ? 'reveal' : 'rest';
    if (document.querySelector('.cine')) return 'cine';
    if (document.querySelector('.summary') && !document.querySelector('.sm-foot.on')) return 'board';
    return now - scrolled < 120 ? 'scroll' : 'rest';
  };
  const table = h('div.mt-t');
  const turn = h('button.btn.sm', { type: 'button', onclick: () => run(async () => { const t = app.tab; for (const x of ['codex', 'traits', 'log', 'reward', 'draw', 'traits', 'codex', 'reward', 'log', t]) { app.go(x); await nap(1300); } }) }, '화면 10번 바꾸기');
  const roll = h('button.btn.sm', { type: 'button', onclick: () => run(async () => { app.go('codex'); await nap(1300); const s = document.querySelector('.s-codex .vgrid')?.parentElement; for (let y = 0; s && y < 260; y++) { s.scrollTop += 26; await new Promise(requestAnimationFrame); } }) }, '도감 넘기기');
  const zero = h('button.btn.sm', { type: 'button', onclick: () => { for (const x of Object.values(log)) x.gap = [], x.work = []; paint(); } }, '비우기');
  const el = h('aside.meter-box', { 'aria-label': '매끄러움 재기' }, table, h('div.mt-b', turn, roll, zero));
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const run = async (fn) => { if (busy || app.director.busy) return; busy = true; try { await fn(); } finally { busy = false; paint(); } };
  const paint = () => {
    const step = pick(all, 0.5) || 16.7;
    table.replaceChildren(h('p', `정상 간격 ${step.toFixed(1)} · ${app.stage.info.name} ${app.stage.info.w}×${app.stage.info.h}${app.stage.scale < 1 ? ` (${Math.round(app.stage.scale * 100)}%)` : ''}`),
      ...KINDS.filter(([k]) => log[k].gap.length).map(([k, t]) => { const d = digest(log[k], step); return h('p', h('b', t), ` ${d.n}장 · 간격 평균 ${d.mean.toFixed(1)} 느린 5% ${d.p95.toFixed(1)} 최대 ${d.max.toFixed(1)} · 밀림 ${(d.late * 100).toFixed(1)}% · 일 ${d.work.toFixed(1)}`); }));
  };
  const line = new MessageChannel();
  let began = 0, into = null;
  line.port1.onmessage = () => { into?.work.push(performance.now() - began); };
  const frame = (t) => {
    requestAnimationFrame(frame);
    const k = log[kind(t)];
    if (last && t - last < 1000) { k.gap.push(t - last); if (k.work.length > 6000) k.gap.shift(), k.work.shift(); all.push(t - last); if (all.length > 600) all.shift(); }
    last = t; began = app.mark; into = k;
    line.port2.postMessage(0);
  };
  app.root.append(el);
  requestAnimationFrame(frame);
  setInterval(() => { if (!app.layout.shutter.busy && !app.director.busy) paint(); }, 1000);
}
