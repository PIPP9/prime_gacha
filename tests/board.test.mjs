// 11연에서 성좌 이상을 크게 보여 줄 때 결과판이 완전히 비켜나 있는지, 진짜 연출 코드를 가짜 화면 위에서 돌려 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';

class El {
  constructor() { this.kids = []; this.style = { setProperty() {} }; this.cls = new Set(); this.inert = false; const c = this.cls; this.classList = { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x), toggle: (x, on) => (on ? c.add(x) : c.delete(x)) }; }
  append(...a) { for (const x of a) if (x instanceof El) { x.up = this; this.kids.push(x); } }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((x) => x !== this); this.up = null; }
  get isConnected() { return !!this.up; }
  get firstElementChild() { return this.kids[0]; }
  setAttribute() {} addEventListener() {}
  animate() { return { finished: Promise.resolve({ cancel() {} }), playbackRate: 1 }; }
}
globalThis.Node = El;
globalThis.document = { createElement: () => new El(), createElementNS: () => new El() };
globalThis.innerWidth = 412; globalThis.innerHeight = 900;

const { Director } = await import('../js/ui/common/director.js');
const { clock, tick } = await import('../js/ui/common/anim.js');

const quiet = new Proxy({}, { get: () => () => {} });

function stage({ press, back }) {
  const root = new El(), board = new El(), log = [], order = [];
  const items = [{ i: 0, g: 0 }, { i: 1, g: 4 }, { i: 2, g: 1 }, { i: 3, g: 5 }, { i: 4, g: 4 }];
  const layers = [];
  const poses = Object.fromEntries(['draw', 'sieve', 'gather', 'reveal', 'summary'].map((k) => [k, { scale: 1, yaw: 0 }]));
  const seen = () => root.kids.filter((x) => (x === board ? !x.cls.has('aside') : x.big));
  const app = {
    root, place: { take: async () => true }, sound: quiet, tab: 'draw', pool: { grade: [0, 4, 1, 5, 4] }, toast() {},
    stage: { focus: [0, 0], v: { scale: 1, yaw: 0, tint: [1, 1, 1] } },
    layers: { open: (b) => { layers.push(b); return () => layers.splice(layers.indexOf(b), 1); } },
    store: { face: -1, can: () => true, server: null, draw: () => ({ items, best: 5 }) },
    layout: {
      poses, cinema() {}, update() {}, shortage() {},
      reveal(item) {
        const el = new El(); el.big = true;
        let done; const result = new Promise((r) => { done = r; });
        const leave = app.layers.open(() => { leave(); done(0); });
        return { el, result, enter() {
          log.push({ i: item.i, hidden: board.cls.has('aside'), inert: board.inert, seen: seen().length });
          (back ? Promise.resolve().then(() => layers.at(-1)()) : Promise.resolve().then(() => press(layers, el)));
        } };
      },
      summary(r, { spotlight }) {
        let done; const result = new Promise((x) => { done = x; });
        return { el: board, result, async enter() {
          for (const x of r.items) { if (x.g >= 4) { await spotlight(x); order.push({ i: x.i, back: !board.cls.has('aside') && !board.inert, seen: seen().length }); } }
          done(0);
        } };
      },
    },
  };
  return { app, board, root, log, order };
}

async function run(d) {
  let over = false;
  const p = d.run(11).then(() => { over = true; });
  for (let k = 0; k < 6000 && !over; k++) { tick(40); await new Promise((r) => setImmediate(r)); }
  await p;
}

for (const [name, opt, rate] of [['계속 버튼', { press: (l) => l.at(-1)() }, 1], ['뒤로 가기', { back: true }, 1], ['건너뛰며', { press: (l) => l.at(-1)() }, 40]]) {
  test(`성좌 이상을 크게 보여 주는 동안 결과판은 비켜나 있다 (${name})`, async () => {
    const s = stage(opt);
    clock.rate = rate;
    await run(new Director(s.app));
    assert.deepEqual(s.log.map((x) => x.i), [1, 3, 4], '성좌 이상 셋을 차례로 모두 보여 준다');
    for (const x of s.log) assert.deepEqual([x.hidden, x.inert, x.seen], [true, true, 1]);
    for (const x of s.order) assert.deepEqual([x.back, x.seen], [true, 1], '판이 돌아온 뒤에 다음 판을 연다');
    assert.equal(s.root.kids.filter((x) => x.big || x === s.board).length, 0, '끝나면 아무것도 남지 않는다');
  });
}

test('움직임 줄이기에서는 결과판만 보여 준다', async () => {
  const s = stage({ press() {} });
  clock.reduced = true;
  await run(new Director(s.app));
  clock.reduced = false;
  assert.equal(s.log.length, 0);
  assert.ok(s.order.every((x) => x.back));
});

test('무한의 연출이 끝까지 돌고, 공개할 때 ∞가 펼쳐졌다가 끝나면 걷힌다', async () => {
  const { initial } = await import('../js/stage/stage.js');
  for (const rate of [1, 40]) {
    let at = null, free = null;
    const s = stage({ press: (l) => { free = () => l.at(-1)(); } });
    Object.assign(s.app, { pool: { grade: [6], byGrade: [0, 0, 0, 0, 0, 0, [0]] } });
    s.app.stage.v = initial();
    clock.rate = rate;
    let over = false;
    const p = new Director(s.app).demo(6).then(() => { over = true; });
    let held = 0;
    for (let k = 0; k < 4000 && !over; k++) {
      tick(40); await new Promise((r) => setImmediate(r));
      if (free && ++held === 120) { at = { ...s.app.stage.v }; free(); free = null; }
    }
    await p;
    const num = (v) => Object.values(v).flat().every(Number.isFinite);
    assert.ok(at && num(at) && num(s.app.stage.v));
    assert.deepEqual([at.sides, at.shock, +at.loop.toFixed(2)], [17, 0, 1]);
    assert.ok(Math.abs(s.app.stage.v.loop) < 1e-9 && s.app.stage.v.star === 0);
    assert.equal(s.root.kids.length, 0, '봉인 그림까지 모두 걷힌다');
  }
  clock.rate = 1;
});
