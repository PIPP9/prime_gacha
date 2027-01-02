// battle.html이 보고 싶은 장면까지 가게 합니다. 사이트에서는 쓰지 않습니다.
import { app } from '../../js/app.js';
import { clock } from '../../js/ui/common/anim.js';

const q = new URL(import.meta.url).searchParams, at = q.get('at'), k = +q.get('k') || 0;
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const till = async (f) => { for (let n = 0; n < 600; n++) { const v = f(); if (v) return v; await nap(100); } throw new Error('기다리던 장면이 오지 않았어요'); };
const all = (s) => [...document.querySelectorAll(s)];
const named = (s, t) => all(s).find((x) => x.textContent.trim().startsWith(t));

/** 서버 없이 화면만 볼 수 있는 견본 계정. 이 창 안에서만 삽니다. */
async function mine() {
  const now = Date.now();
  const list = ['3', '5', '7', '11', '13', '17', '19', '23', '29', '31', '97', '101', '127', '257', '641', '997', '1009', '3571', '8191', '65537'].slice(-(+q.get('few') || 99));
  const S = {
    v: 1, rev: 1, now, at: now, photon: q.has('rich') ? 90000 : 120, pulls: 40, pity: {}, own: Object.fromEntries(list.map((n, i) => [n, [1 + (i % 3), now]])),
    log: [['97', now - 9e5, 0], ['1009', now, 1], ['65537', now, 0], ['3571', now, 1]], tally: [0, 0, 0, 0, 0, 0], done: {}, daily: { day: '', streak: 0, total: 0 }, face: '', units: { 8191: [6, 1, 1], 65537: [+q.get('lv') || 11, 5, 0], 1009: [8, 0, 0], 3571: [10, 3, 0], 97: [3, 0, 0], 127: [1, 2, 0] },
    decks: [['8191', '65537', '1009', '3571', '97', '127'].filter((n) => list.includes(n)), [], []], battle: { win: 3, lose: 1, draw: 0 },
  };
  app.cloud.state = 'in';
  await app.store.link(async (name) => { if (name !== 'game_state') throw new Error('견본 계정은 저장하지 않아요'); return structuredClone(S); });
}

const start = async () => { all('.bt-sizes button')[k].click(); await nap(200); named('.bt-go .btn', '연습 대전').click(); };
const place = async () => {
  await start();
  await till(() => app.field?.phase === 'intro');
  clock.rate = 30;
  await till(() => app.field?.phase === 'place');
  await nap(700);
  return app.field;
};
const turn = async (n = 1) => {
  const b = await place();
  b.ready();
  await till(() => b.phase === 'plan');
  for (let t = 1; t < n && b.phase !== 'over'; t++) {
    b.auto(); b.done();
    clock.rate = 30;
    await till(() => b.phase === 'plan' || b.phase === 'over');
    clock.rate = 1;
  }
  await nap(900);
  return b;
};
const scene = {
  unit: async () => { (await till(() => all('.bt-slots .bt-slot')[1])).click(); },
  fuse: async () => { named('.s-battle .pill', '합성').click(); await nap(500); all('.bt-pick')[0].click(); await nap(100); all('.bt-pick')[1].click(); },
  // 한 턴 퍼즐. n은 몇 번째 문제, do는 눌러 볼 칸의 수들(쉼표로), end를 붙이면 턴까지 끝냅니다.
  puzzles: async () => (await till(() => all('.bt-quiz')[0] || named('.s-battle .pill', '한 턴 퍼즐'))).click(),
  puzzle: async () => {
    await scene.puzzles(); await nap(400);
    all('.bt-puzzle')[(+q.get('n') || 1) - 1].click();
    const b = await till(() => app.field?.phase === 'plan' && app.field);
    await nap(1500);
    if (!q.get('do')) return;
    b.select(b.view.team[0].id, true); await nap(600);
    for (const v of q.get('do').split(',')) { b.tap(b.view.F.num.findIndex((x, i) => x === +v && !b.view.F.hole[i])); await nap(150); }
    if (q.has('end')) b.done();
  },
  goal: async () => { named('.s-battle .pill', '합성').click(); await nap(500); const i = all('.bt-find input')[0]; i.value = q.get('do') || '5209'; i.dispatchEvent(new Event('input', { bubbles: true })); },
  how: async () => named('.s-battle .pill', '대전 방법').click(),
  find: start, place, turn,
  vs: async () => { await start(); await till(() => app.field?.phase === 'intro'); clock.rate = 30; await till(() => document.querySelector('.b-vs')); clock.rate = 0.02; },
  // 능력이 둘인 유닛을 고르고 칸의 정보까지 띄운, 가장 붐비는 장면
  busy: async () => {
    const b = await turn(3), u = b.view.team.find((x) => x.skills.length > 1) || b.view.team[0];
    b.select(u.id, true);
    await nap(800);
    b.peek(b.view.enemies[0]?.at ?? u.at);
    b.tell('시야와 능력의 범위 안에 있는 칸을 골라 주세요.');
  },
  // 지금 위력으로는 모자라지만 가는 길에 올라서 얻는 칸(없으면 한 걸음 모자란 칸)까지 길을 정한 모습
  gain: async () => {
    const b = await turn(+q.get('n') || 2), V = b.view, hit = [];
    for (const u of V.team) for (const [i, r] of b.orders.reach(u)) if (V.worth(i) > V.power(u) && !V.mine(i)) hit.push([r.take ? 0 : V.worth(i), u, i]);
    const [, u, i] = hit.sort((a, c) => a[0] - c[0])[0];
    b.select(u.id, true);
    await nap(700);
    b.tap(i);
  },
  // 맞아서 막대가 줄어드는 순간
  hit: async () => {
    const b = await turn(5);
    for (let t = 0; t < 15 && b.phase === 'plan'; t++) {
      b.auto(); b.done();
      await till(() => document.querySelector('.b-off') || b.phase === 'plan' || b.phase === 'over');
      if (document.querySelector('.b-off')) { await nap(250); clock.rate = 0.01; return; }
    }
  },
  over: () => turn(99),
  ask: async () => (await turn()).menu(),
};

await till(() => app.layout);
await nap(900);
if (q.has('mine')) await mine();
if (at) { app.go('battle'); await nap(1600); await scene[at]?.(); }
