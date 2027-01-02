// 두 레이아웃이 내용만 함께 쓰는 화면들: 결과 공개, 11연 결과판, 보상, 기록, 설정.
// 어디에 어떻게 놓을지는 css/mobile.css와 css/pc.css가 완전히 따로 정합니다.
import { h, ko, ago } from './dom.js';
import { clock, tween, wait, ease, play, stagger } from './anim.js';
import { emblem, icon, number, featureRow, meter, gradeChip, photon, short, rates, dossier } from './parts.js';
import { priced, reprice } from './price.js';
import { GRADES } from '../../core/grades.js';
import { COST, MULTI, MULTI_COST, PITY } from '../../core/gacha.js';
import { CHARGE, fresh } from '../../core/store.js';
import { josa } from './josa.js';
import { spot, best } from '../../core/spot.js';
import { hit, progress } from '../../core/goal.js';

const SLICES = 7;

/** 결과 화면에서 이어 뽑기. 모자라면 결과를 그대로 두고 까닭을 알립니다. */
const again = (app, n, go) => { if (app.store.can(n)) go(); else { app.sound.deny(); app.layout.shortage(n); } };

/** 수를 비스듬한 조각으로 나눠, 조각들이 미끄러져 들어와 하나로 맞물리게 합니다. */
function slicedNumber(s, width, max) {
  const base = number(s, width, max);
  const box = h('div.sliced', { 'aria-label': s });
  const parts = Array.from({ length: SLICES }, (_, k) => {
    const c = base.cloneNode(true);
    const a = (k / SLICES) * 124 - 12, b = ((k + 1) / SLICES) * 124 - 12 + 0.25, d = 12;
    c.style.clipPath = `polygon(${a + d}% -10%, ${b + d}% -10%, ${b - d}% 110%, ${a - d}% 110%)`;
    c.setAttribute('aria-hidden', 'true');
    return c;
  });
  box.append(...parts);
  box.enter = async () => {
    if (clock.reduced) { box.replaceChildren(base); return; }
    parts.forEach((p, k) => play(p, [
      { opacity: 0, transform: `translate3d(${(k % 2 ? 1 : -1) * 34}px, ${(k % 2 ? -1 : 1) * 70}px, 0)` },
      { opacity: 1, offset: 0.55 },
      { opacity: 1, transform: 'none' }], { duration: 760, delay: k * 34 }));
    await wait(760 + SLICES * 34);
    base.refit?.();
    box.replaceChildren(base);
  };
  return box;
}

/** 소수 한 개를 크게 공개합니다. */
export function revealView(app, item, { single, width, max }) {
  const { pool, store } = app;
  const G = GRADES[item.g];
  const s = pool.nums[item.i];
  const tags = pool.tags[item.i].map((k) => pool.features[k]);
  const score = pool.score[item.i];
  let finish;
  const result = new Promise((r) => { finish = r; });
  const num = slicedNumber(s, width, max);
  const val = h('b', '0');
  const mt = meter(score);
  const met = !item.demo || store.has(item.i); // 미리 보기에서는 아직 발견하지 못한 이야기를 가려 둡니다.
  const rows = tags.map((f) => featureRow(pool, f, item.i, { locked: f.story && !met }));
  const ord = pool.ordinal(item.i);
  const buttons = item.demo ? [h('button.btn.main', { type: 'button', onclick: () => done(0) }, '확인')] : single
    ? [h('button.btn.ghost', { type: 'button', onclick: () => done(0) }, '확인'), priced(app, h('button.btn.main', { type: 'button', onclick: () => again(app, 1, () => done(1)) }, h('span', '한 번 더'), photon(COST)), COST)]
    : [h('button.btn.main', { type: 'button', onclick: () => done(0) }, '계속')];
  const done = (v) => { app.sound.tap(); leave(); finish(v); };
  const leave = app.layers.open(() => done(0), () => done(0));
  const el = h(`section.reveal.g${item.g}`, { role: 'dialog', 'aria-label': `${G.name} 등급 소수 ${s}` },
    h('div.rv-main',
      h('div.rv-grade', emblem(item.g), h('span', h('small', G.en), h('strong', G.name)), item.demo ? h('em', item.demo) : item.isNew ? h('em.new', hit(pool, app.goal, [item]) ? '목표 획득' : '첫 획득') : h('em', `${item.copies}번째 획득`, photon(item.refund, '.plus'))),
      num,
      h('p.rv-sub', [ord && `${ko(ord)}번째 소수`, s.length > 5 && `${s.length}자리`].filter(Boolean).join(' · '))),
    h('div.rv-info',
      h('div.rv-score', h('span', '희소성 값'), val, h('small', `특징 ${tags.length}가지`, h('i', '의 가중치 합'))),
      mt, h('div.feats.scroll', rows)),
    h('div.rv-foot', buttons));
  return {
    el, result,
    enter() {
      num.enter();
      play(el.querySelector('.rv-grade'), [{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 260 });
      play(el.querySelector('.rv-sub'), [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 700 });
      play(el.querySelector('.rv-info'), [{ opacity: 0, transform: 'translate3d(0,40px,0)' }, { opacity: 1, transform: 'none' }], { duration: 720, delay: 620 });
      play(el.querySelector('.rv-foot'), [{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 760 });
      stagger(rows.slice(0, 9), { delay: 860, step: 62, y: 14 });
      const pin = mt.querySelector('u');
      const end = pin.style.transform;
      pin.style.transform = 'translateX(0)';
      wait(820).then(() => { pin.style.transform = end; return tween(900, (t) => { val.textContent = ko(Math.round(score * t)); }, ease.out); });
    },
  };
}

/** 11연 결과판. 판이 차례로 열리고, 성좌 이상은 따로 크게 공개합니다. */
export function summaryView(app, r, { spotlight, open }) {
  const { pool, sound } = app;
  let finish;
  const result = new Promise((res) => { finish = res; });
  let fast = false;
  const foot = h('div.sm-foot',
    h('button.btn.ghost', { type: 'button', onclick: () => end(0) }, '확인'),
    priced(app, h('button.btn.main', { type: 'button', onclick: () => again(app, MULTI, () => end(MULTI)) }, h('span', `${MULTI}연 더 뽑기`), photon(MULTI_COST)), MULTI_COST));
  const end = (v) => { sound.tap(); leave(); finish(v); };
  const next = () => { if (foot.classList.contains('on')) end(0); else fast = true; };
  const leave = app.layers.open(next, next);
  const plates = r.items.map((item) => {
    const s = pool.nums[item.i];
    const el = h(`button.plate.g${item.g}`, { type: 'button', 'aria-label': `${GRADES[item.g].name} ${s}, ${item.isNew ? `첫 획득, ${best(pool, item.i).name}` : `${item.copies}번째 획득`}`, onclick: () => { if (foot.classList.contains('on')) { sound.tap(); open(item.i); } else fast = true; } },
      h('span.pl-in', h('span.pl-back', icon('draw')),
        h('span.pl-face', emblem(item.g), h(`b${s.length > 6 ? '.s' : ''}`, short(s)), item.isNew ? h('small.new', best(pool, item.i).name) : h('small', `×${item.copies}`))));
    return el;
  });
  const news = r.items.filter((x) => x.isNew).length;
  const S = spot(pool, app.store.summary.feat, r.items, app.goal);
  const star = h(`button.sm-spot.g${pool.grade[S.i]}`, { type: 'button', onclick: () => { sound.tap(); open(S.i); } },
    emblem(pool.grade[S.i]), h('span.sp-t', h('small', S.label), h('strong', h('b', short(pool.nums[S.i], 12)), S.title && h('i', S.title))), h('p', S.line), icon('right'));
  const el = h('section.summary', { role: 'dialog', 'aria-label': `${MULTI}연 뽑기 결과`, onclick: (e) => { if (e.target === el) fast = true; } },
    h('header', h('h2', `${MULTI}연 뽑기 결과`), h('p', `새로운 소수 ${news}개`, r.refund > 0 && [' · 돌려받은 광자 ', h('b', ko(r.refund))])),
    star, h('div.plates', plates), foot);
  return {
    el, result, over: () => { leave(); finish(0); },
    async enter() {
      play(el.querySelector('header'), [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], 460);
      stagger(plates, { step: 42, y: 46, ms: 620 });
      await wait(clock.reduced ? 50 : 620);
      for (let k = 0; k < plates.length; k++) {
        const g = r.items[k].g;
        if (!fast && !clock.reduced) await wait(g >= 3 ? 420 : 130);
        if (g >= 3) plates[k].classList.add('charge');
        if (g >= 3 && !fast && !clock.reduced) { sound.step(g); await wait(380); }
        if (g >= 4 || (S.label === '목표 달성' && S.i === r.items[k].i && r.items[k].isNew)) await spotlight(r.items[k]);        // 목표를 이룬 소수는 등급이 낮아도 크게 공개합니다.
        plates[k].classList.add('open');
        if (!fast) sound.flip(k, g);
      }
      foot.classList.add('on');
      star.classList.add('on');
      play(star, [{ opacity: 0, transform: 'translateX(-22px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 120 });
      play(foot, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 420);
    },
  };
}

/** 뽑기 버튼 두 개 */
export function drawButtons(app, keys = false) {
  const mk = (n, label, sub) => priced(app, h(`button.btn.draw${n > 1 ? '.main' : ''}`, { type: 'button', 'data-n': n, onclick: () => app.director.run(n) },
    h('span.draw-l', h('strong', label), h('small', sub)), photon(app.store.cost(n)), keys && h('kbd', n > 1 ? 'W' : 'Q')), app.store.cost(n));
  return h('div.draws', mk(1, '1회 뽑기', '소수 1개'), mk(MULTI, `${MULTI}연 뽑기`, '프리즘 이상 1개 보장'));
}

/** 천장까지 남은 횟수. 아직 한 번도 뽑지 않았다면 그 자리에서 놀이 방법을 짧게 알려 줍니다. */
export function pityView(app) {
  const row = (g) => { const i = h('i'); const b = h('b'); return { g, i, b, el: h(`div.pity.g${g}`, h('span', emblem(g), GRADES[g].name, GRADES[g + 1] && ' 이상', h('em', ' 확정')), b, h('div.bar', i)) }; };
  const rows = Object.keys(PITY).map((g) => row(+g));
  const hello = h('div.hello', h('strong', '처음 오셨네요'), h('ol',
    h('li', '뽑기 버튼을 누르면 수많은 수 가운데 소수만 걸러져 하나가 나와요.'),
    h('li', '희귀한 특징이 많은 소수일수록 등급이 높아요.'),
    h('li', `시작 선물은 광자 ${ko(fresh().photon)}개예요. 11연 뽑기를 다섯 번 할 수 있어요.`)));
  const join = h('button.pill', { type: 'button', onclick: () => app.login() }, icon('user'), 'Discord로 로그인하고 시작');
  hello.append(join);
  const el = h('div', rows.map((r) => r.el));
  el.update = () => {
    const first = !app.store.s.pulls;
    join.hidden = app.cloud.state === 'off' || app.cloud.state === 'in';
    if (first !== (el.className === 'greet')) { el.className = first ? 'greet' : 'pities'; el.replaceChildren(...(first ? [hello] : rows.map((r) => r.el))); }
    const max = app.store.limits;
    rows.forEach(({ g, i, b, el: r }) => { r.hidden = !max[g]; if (r.hidden) return; const n = app.store.s.pity[g] || 0; i.style.transform = `scaleX(${n / max[g]})`; b.textContent = `${max[g] - n}회 남음`; });
  };
  el.className = 'pities';
  return el;
}

/** 첫 화면에 보이는 대표 소수의 이름표 */
export function faceView(app) {
  const el = h('button.face', { type: 'button', onclick: () => { app.sound.tap(); app.layout.openPrime(app.store.face); } });
  el.update = () => {
    const i = app.store.face;
    el.hidden = i < 0;
    if (i < 0) return;
    const g = app.pool.grade[i];
    el.className = `face g${g}`;
    el.replaceChildren(emblem(g), h('b', short(app.pool.nums[i], 12)), h('small', '대표 소수'));
  };
  el.update();
  return el;
}

/** 첫 화면에 보이는 목표. 누르면 그 소수나 특징이 열리고, 다 모은 목표는 그때 거둡니다. */
export function goalView(app) {
  const el = h('button.face.aim', { type: 'button', onclick: () => {
    const { goal } = app;
    app.sound.tap();
    if (progress(app.store, goal).done) app.setGoal(null);
    if (goal.f) app.layout.openTrait(goal.f); else app.layout.openPrime(goal.i);
  } });
  el.update = () => {
    const { goal } = app;
    el.hidden = !goal;
    if (!goal) return;
    const { have, all, done } = progress(app.store, goal);
    el.className = `face aim${goal.f ? '' : ` g${app.pool.grade[goal.i]}`}${done ? ' done' : ''}`;
    el.replaceChildren(icon('aim'), h(`b${goal.f ? '.t' : ''}`, goal.f ? goal.f.name : short(app.pool.nums[goal.i], 7)), h('small', done ? '달성' : goal.f ? `${ko(have)} / ${ko(all)}` : '목표'));
  };
  return el;
}

/** 첫 화면의 대표 소수와 목표를 한 줄에 놓습니다. */
export function facesView(app) {
  const face = faceView(app), goal = goalView(app);
  const el = h('div.faces', face, goal);
  el.update = () => { face.update(); goal.update(); el.hidden = face.hidden && goal.hidden; el.classList.toggle('two', !face.hidden && !goal.hidden); };
  return el;
}

/** 소수 달력: 월과 일을 이어 읽은 수가 소수인 날을 한눈에 보여 줍니다. */
export function calendarView(app) {
  const { pool, store } = app;
  const now = new Date();
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let all = 0, met = 0;
  const months = days.map((len, m) => {
    const lead = new Date(now.getFullYear(), m, 1).getDay();
    const cells = Array.from({ length: len }, (_, k) => {
      const d = k + 1;
      const today = now.getMonth() === m && now.getDate() === d;
      const i = pool.index.get(String((m + 1) * 100 + d));
      if (i === undefined) return h(`span${today ? '.today' : ''}`, d);
      const own = store.has(i);
      const story = pool.tags[i].some((t) => pool.features[t].story && pool.features[t].cat === 'day');
      all++; met += own;
      return h(`button.g${pool.grade[i]}${own ? '.own' : ''}${today ? '.today' : ''}${story ? '.story' : ''}`, { type: 'button', 'aria-label': `${m + 1}월 ${d}일, 소수 ${pool.nums[i]}${story ? ', 기념일' : ''}, ${own ? '획득' : '미획득'}`, onclick: () => { app.sound.tap(); app.layout.openPrime(i); } }, d);
    });
    return h('section.cal-m', h('h3', `${m + 1}월`), h('div.cal-g', Array.from({ length: lead }, () => h('i')), cells));
  });
  return h('div.cal', h('p.set-note', `10월 9일은 1009처럼, 월과 일을 이어 쓰면 소수가 되는 날이 1년에 ${all}일 있어요. 지금까지 ${met}일을 모았어요. 모서리에 점이 있는 날은 기념일이에요.`), h('div.cal-y', months));
}

/** 광자 표시: 초마다 갱신됩니다. */
export function photonView(app) {
  const b = h('b'), t = h('small'), i = h('i');
  const el = h('div.wallet', icon('photon'), h('div.w-t', b, t), h('div.bar', i));
  let shown = app.store.photons();
  el.update = () => {
    reprice(app);
    const n = app.store.photons();
    if (Math.abs(n - shown) > 20) { const from = shown; tween(600, (k) => { b.textContent = ko(Math.round(from + (n - from) * k)); }); } else b.textContent = ko(n);
    shown = n;
    i.style.transform = `scaleX(${Math.min(1, n / CHARGE.cap)})`;
    t.textContent = app.store.s.at === Infinity ? '뽑으면 충전 시작' : n >= CHARGE.cap ? '가득 참' : `1초에 ${CHARGE.perSecond}씩 충전`;
  };
  return el;
}

/** 보상: 출석과 업적 */
export function rewardView(app) {
  const el = h('div.rewards');
  // 오늘의 월일이 소수라면 바로 가 볼 수 있게 합니다.
  const todayNumber = (day) => { const i = app.pool.index.get(String(Number(day.slice(4)))); return i === undefined ? null : h('button.pill', { type: 'button', onclick: () => { app.sound.tap(); app.layout.openPrime(i); } }, emblem(app.pool.grade[i]), `오늘의 소수 ${app.pool.nums[i]}`); };
  const got = async (ask, at) => { at.disabled = true; let n = 0; try { n = await app.place.take() && await ask(); } catch (e) { app.toast(e.message); } if (!n) { el.update(); return; } app.sound.coin(); app.toast(`광자 ${ko(n)}개를 받았어요`); play(at, [{ transform: 'scale(.97)' }, { transform: 'none' }], 420); };
  el.update = () => {
    const t = app.store.today();
    const day = `${t.day.slice(0, 4)}.${t.day.slice(4, 6)}.${t.day.slice(6)}`;
    const list = app.store.achievements().sort((a, b) => b.ready - a.ready || a.done - b.done || b.now / b.goal - a.now / a.goal);
    el.replaceChildren(
      h(`section.daily.panel${t.prime ? '.prime' : ''}`, h('div', h('small', day), h('h3', t.prime ? '오늘은 소수의 날' : '오늘의 출석'),
        h('p', t.prime ? `${josa(t.day, '은')} 소수예요. 오늘은 출석 보상이 두 배예요.` : `${t.day} = ${t.factors.join(' × ')}. 날짜 여덟 자리가 소수인 날에는 보상이 두 배예요.`),
        h('div.daily-b', h('button.pill', { type: 'button', onclick: () => app.layout.pop('소수 달력', calendarView(app)) }, icon('log'), '소수 달력'), todayNumber(t.day))),
      h('button.btn.main', { type: 'button', disabled: t.claimed, onclick: (e) => got(() => app.store.claimDaily(), e.currentTarget) }, t.claimed ? '받기 완료' : [h('span', '받기'), photon(t.amount)])),
      h('div.sec-head', h('h3', '업적'), h('small', `${list.filter((a) => a.done).length} / ${list.length}`)),
      h('div.achs', list.map((a) => h(`div.ach.panel${a.done ? '.done' : ''}${a.ready ? '.ready' : ''}`,
        h('div', h('strong', a.name), h('p', a.desc)),
        h('div.ach-r', h('small', `${ko(a.now)} / ${ko(a.goal)}`), a.ready ? h('button.btn.main.sm', { type: 'button', onclick: (e) => got(() => app.store.claim(a.id), e.currentTarget) }, photon(a.reward)) : h('span.ach-p', a.done ? '받음' : photon(a.reward))),
        h('div.bar', h('i', { style: { transform: `scaleX(${a.now / a.goal})` } }))))));
  };
  return el;
}

const GUEST = '데이터는 서버에 저장되지만 이 브라우저에서만 불러올 수 있어요. 방문 기록과 쿠키를 지우면 다시 찾을 수 없어요. Discord로 로그인하면 지금 데이터 그대로 어느 기기에서나 할 수 있어요.';
const FLEETING = '이 브라우저에서는 사이트 데이터 저장이 막혀 있어서, 창을 닫으면 게스트 데이터가 사라져요. 브라우저 설정에서 쿠키와 사이트 데이터를 허용하면 계속 이어서 할 수 있어요.';
const guestText = (app) => (app.cloud.fleeting ? FLEETING : GUEST);
const TRIAL = '체험 데이터는 이 기기에만 저장되고 계정으로 옮길 수 없어요. Discord로 로그인하면 계정에서 새로 시작하고, 어느 기기에서나 이어서 할 수 있어요.';

/** 체험과 게스트 표시. Discord로 로그인하기 전까지 늘 떠 있고, 누르면 설정의 계정 칸이 열립니다. */
export function trialTag(app, open) {
  const el = h('button.trial', { type: 'button', hidden: true, onclick: open });
  el.update = () => { const t = app.place.adrift ? '연결 안 됨' : app.trial ? '체험' : '게스트'; el.hidden = !app.trial && !app.guest; if (el.textContent !== t) { el.textContent = t; el.setAttribute('aria-label', app.place.adrift ? '서버에 연결되지 않음. 안내 열기' : `${t} 중. 로그인 안내 열기`); } };
  return el;
}
/** 어디에 저장할지 모르는 동안의 안내와, 체험에서 서버로 돌아가는 버튼 */
const ADRIFT = '서버에 연결하지 못해 데이터를 불러오지 못했어요. 지금은 이 기기의 체험 데이터가 보여요.';
const rejoin = (app, t = '다시 연결') => h('button.btn.main.sm', { type: 'button', onclick: (e) => { e.currentTarget.disabled = true; app.place.rejoin(); } }, t);
/** 기록 화면의 안내 줄. 로그인하면 사라집니다. */
const trialNote = (app) => app.place.adrift ? h('div.account.panel.trial-note', h('b.trial', '연결 안 됨'), h('div', h('p', ADRIFT)), rejoin(app)) : (app.trial || app.guest) && h('div.account.panel.trial-note', h('b.trial', app.trial ? '체험' : '게스트'), h('div', h('p', app.trial ? TRIAL : guestText(app))), app.cloud.state !== 'off' && h('button.btn.main.sm', { type: 'button', onclick: () => app.login() }, '로그인'));

/** 기록: 통계와 최근 뽑기 */
export function logView(app, { onopen }) {
  const el = h('div.logs');
  el.update = () => {
    const { s } = app.store;
    const max = Math.max(0.01, ...s.tally.map((n) => n / (s.pulls || 1)), ...GRADES.map((G) => G.rate / 100));
    const sum = app.store.summary;
    el.replaceChildren(
      ...[trialNote(app)].filter(Boolean),
      h('div.log-a', h('div.stats', [['뽑기 횟수', ko(s.pulls)], ['획득한 소수', `${ko(sum.own)} / ${ko(app.pool.size)}`], ['발견한 특징', `${sum.seen} / ${app.pool.features.length}`], ['최고 희소성 값', ko(sum.best)]].map(([k, v]) => h('div.stat.panel', h('small', k), h('b', v)))),
      h('section.dist.panel', h('div.sec-head', h('h3', '등급 분포'), h('small', '막대는 내 결과, 세로선은 기본 확률')),
        GRADES.map((G, g) => { const p = s.pulls ? s.tally[g] / s.pulls : 0; return h(`div.dist-row.g${g}`, h('span', emblem(g), G.name), h('div.bar', h('i', { style: { transform: `scaleX(${p / max})` } }), h('u', { style: { left: `${(G.rate / 100 / max) * 100}%` } })), h('b', `${(p * 100).toFixed(1)}%`), h('small', `${ko(s.tally[g])}개`)); }))),
      h('div.log-b', h('div.sec-head', h('h3', '최근 뽑기'), h('small', '최근 120개까지')),
      s.log.length ? h('div.history', [...s.log].reverse().slice(0, 120).filter(([n]) => app.pool.index.has(n)).map(([n, t, isNew]) => { const i = app.pool.index.get(n); return h(`button.hist.g${app.pool.grade[i]}`, { type: 'button', onclick: () => onopen(i) }, emblem(app.pool.grade[i]), h('b', short(n, 14)), isNew ? h('em', '첫 획득') : h('span'), h('small', ago(t))); }))
        : h('div.empty', h('p', '아직 뽑은 소수가 없어요.'), h('button.pill', { type: 'button', onclick: () => app.go('draw') }, icon('draw'), '첫 소수 뽑으러 가기'))));
  };
  return el;
}

/** 희소성 값 계산 방법 */
export function howView(app) {
  const ex = app.pool.index.get('1031');
  return h('div.how',
    h('p', '소수마다 여러 특징이 있고, 특징마다 가중치가 정해져 있어요. 같은 특징을 가진 소수가 적을수록 가중치가 커요. 가중치를 모두 더한 값이 희소성 값이고, 이 값에 따라 등급이 정해져요.'),
    h('div.formula', h('span', '가중치 = 10 × log₂('), h('b', '전체 소수 수'), h('span', ' ÷ '), h('b', '특징을 가진 소수 수'), h('span', ')')),
    h('div.how-ex', h('p', '예를 들어 핼러윈 날짜인 1031의 희소성 값은 이렇게 계산해요.'), app.pool.tags[ex].slice(0, 4).map((k) => { const f = app.pool.features[k]; return h('div', h('span', f.name), h('small', `${ko(f.n)}개`), h('b', `+${f.w}`)); }), h('div', h('span', '나머지 특징'), h('small', ''), h('b', `+${app.pool.tags[ex].slice(4).reduce((a, k) => a + app.pool.features[k].w, 0)}`)), h('div.total', h('span', '희소성 값'), gradeChip(app.pool.grade[ex]), h('b', app.pool.score[ex]))));
}

/** 확률과 규칙 */
export const ratesView = (app) => h('div.rules', rates(app.pool, !app.store.dated),
  h('div.demo', h('p', '등급마다 뽑기 연출이 달라요. 등급을 누르면 미리 볼 수 있고, 실제로 획득하지는 않아요.'), h('div.demo-b', GRADES.map((G, g) => h(`button.g${g}`, { type: 'button', onclick: () => app.director.demo(g) }, emblem(g), G.name)))),
  h('ul',
  h('li', '같은 등급 안에서는 모든 소수가 같은 확률로 나와요.'),
  h('li', `성좌 이상은 ${PITY[4]}회, 특이점 이상은 ${PITY[5]}회, 무한은 ${PITY[6]}회 안에 반드시 나와요.`),
  app.store.dated && h('li', '서버를 업데이트하고 있어요. 끝날 때까지는 이전 확률과 천장으로 뽑아요.'),
  h('li', `${MULTI}연 뽑기는 ${MULTI - 1}회 값으로 ${MULTI}개를 뽑고, 그중 1개 이상은 프리즘 이상이에요.`),
  !app.store.dated && h('li', `확정 포함은 ${MULTI}연 뽑기를 계속할 때 확정과 보장까지 더해 실제로 나오는 비율이에요.`),
  h('li', '이미 획득한 소수가 또 나오면 표에 적힌 만큼 광자를 돌려받아요.'),
  h('li', '광자는 돈으로 살 수 없어요. 시간이 지나면 충전되고, 출석과 업적 보상으로도 받을 수 있어요.')), howView(app));

/** 설정 */
export function settingsView(app) {
  const el = h('div.settings');
  const sw = (label, desc, key) => h('label.set-row', h('span', h('strong', label), h('small', desc)), h('input', { type: 'checkbox', role: 'switch', checked: app.prefs[key], onchange: (e) => app.setPref(key, e.target.checked) }));
  const seg = (label, key, opts) => h('div.set-row', h('span', h('strong', label)), h('div.seg', { role: 'group', 'aria-label': label }, opts.map(([v, t]) => h(`button${app.prefs[key] === v ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(app.prefs[key] === v), onclick: () => { app.setPref(key, v); el.update(); } }, t))));
  const msg = h('p.set-msg', { role: 'status' });
  let arm = false;
  // 화면이 이상할 때 이 줄만 보내 주면 어떤 화면이 어떻게 도는지 알 수 있습니다.
  const stat = h('small');
  const look = () => {
    const { name, w, h: tall, gpu, note } = app.stage.info;
    stat.textContent = [name, w && `${w}×${tall}`, `${Math.round(1000 / (app.pace || 16.7))} FPS`, gpu, note].filter(Boolean).join(' · ');
  };
  const beat = setInterval(() => { if (el.isConnected) look(); else if (stat.textContent) clearInterval(beat); }, 1000);
  el.update = () => {
    look();
    const { cloud } = app;
    const u = cloud.user;
    const account = cloud.state === 'off'
      ? h('div.account.panel', icon('user'), h('div', h('strong', '체험 중'), h('p', 'Discord 로그인은 준비 중이에요. 준비가 끝나면 여기에서 로그인할 수 있어요.')))
      : app.guest
        ? h('div.account.panel', icon('user'), h('div', h('strong', '게스트로 플레이 중'), h('p', cloud.error || guestText(app))), h('button.btn.main.sm', { type: 'button', onclick: () => app.login() }, 'Discord로 로그인'))
      : cloud.state === 'out'
        ? app.place.adrift
          ? h('div.account.panel', icon('user'), h('div', h('strong', '연결 안 됨'), h('p', cloud.error || ADRIFT)), rejoin(app))
          : h('div.account.panel', icon('user'), h('div', h('strong', '체험 중'), h('p', cloud.error || TRIAL)), app.place.local && rejoin(app, '게스트로 시작'), h(`button.btn${app.place.local ? '.ghost' : '.main'}.sm`, { type: 'button', onclick: () => app.login() }, 'Discord로 로그인'))
        : h('div.account.panel', u?.avatar ? h('img', { src: u.avatar, alt: '', width: 40, height: 40, referrerpolicy: 'no-referrer' }) : icon('user'), h('div', h('strong', u?.name || 'Discord 사용자'), h('p', app.store.server ? '계정에 자동으로 저장돼요. 어느 기기에서나 이어서 할 수 있어요.' : app.place.local ? '지금은 이 기기에서 체험으로 플레이 중이에요. 다시 연결하면 계정 데이터를 불러와요.' : ADRIFT)), !app.store.server && rejoin(app), cloud.state === 'in' && h('button.btn.ghost.sm', { type: 'button', onclick: () => app.logout() }, '로그아웃'));
    el.replaceChildren(
      h('h3', '계정'), account,
      ...app.news.rows(),
      h('h3', '화면과 소리'),
      sw('효과음', '뽑기와 버튼 소리', 'sound'),
      seg('화질', 'quality', [['auto', '자동'], ['high', '높음'], ['low', '낮음']]),
      seg('움직임', 'motion', [['auto', '기기 설정대로'], ['full', '켜기'], ['less', '줄이기']]),
      seg('화면 배치', 'layout', [['auto', '자동'], ['mobile', '모바일'], ['pc', 'PC']]),
      h('div.set-row', h('span', h('strong', '그래픽 상태'), stat)),
      ...(app.store.server ? [] : [h('h3', '체험 데이터'),
      h('p.set-note', '삭제하면 처음부터 다시 시작해요. 계정 데이터에는 영향이 없어요.'),
      h('div.set-btns',
        h('button.btn.ghost.sm.danger', { type: 'button', onclick: (e) => { if (!arm) { arm = true; e.currentTarget.textContent = '정말 삭제할까요?'; msg.textContent = '한 번 더 누르면 이 기기의 체험 데이터가 모두 삭제돼요. 되돌릴 수 없어요.'; return; } arm = false; app.wipe(); msg.textContent = '체험 데이터를 삭제했어요.'; e.currentTarget.textContent = '체험 데이터 삭제'; } }, '체험 데이터 삭제')),
      msg]),
      h('p.set-note.credits', '글꼴: Chakra Petch, IBM Plex Sans KR (SIL Open Font License). 무료 게임이고, 결제 기능은 없어요.'));
  };
  return el;
}

export { dossier };
