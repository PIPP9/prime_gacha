// 화면 전환: 막이 지나가기 전에는 다음 화면이 보이지 않고, 지나간 뒤에는 지금 화면이 남지 않는지 셈합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Anim, pass, reel, time } from './fakes.mjs';

class El {
  constructor() { this.kids = []; this.cls = new Set(); this.style = { setProperty() {} }; this.inert = false; const c = this.cls; this.classList = { add: (x) => c.add(x), remove: (...x) => x.forEach((y) => c.delete(y)), toggle: (x, on) => (on ? c.add(x) : c.delete(x)) }; Object.assign(this, { offsetWidth: 412, offsetHeight: 760, offsetLeft: 0, offsetTop: 0 }); }
  append(...a) { for (const x of a) if (x instanceof El) { x.up = this; this.kids.push(x); } }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((x) => x !== this); this.up = null; }
  replaceChildren(...a) { for (const x of [...this.kids]) x.remove(); this.append(...a); }
  after(x) { x.remove(); this.up.append(x); }
  setAttribute() {} addEventListener() {}
  get firstElementChild() { return this.kids[0]; }
  animate(f, o) { return (this.anim = new Anim(f, o)); }
}
globalThis.Node = El;
globalThis.location = { search: '' };
globalThis.devicePixelRatio = 3;
globalThis.addEventListener = () => {};
globalThis.document = { createElement: () => new El(), createElementNS: () => new El(), timeline: { get currentTime() { return time.now; } } };
const { Shutter, measure, edges, shift, cut, dawn } = await import('../js/ui/common/shutter.js');
const { tick, clock } = await import('../js/ui/common/anim.js');

const K = Math.tan((18 * Math.PI) / 180);
const SIZES = [
  { w: 320, h: 568, y: 56, ph: 448 }, { w: 412, h: 760, y: 56, ph: 640 }, { w: 500, h: 992, y: 56, ph: 872 },
  { w: 800, h: 360, y: 56, ph: 240 }, { w: 1154, h: 768 }, { w: 1708, h: 1080 }, { w: 3228, h: 1440 },
];

test('처음에는 지금 화면만, 끝에는 다음 화면만 온전히 보인다', () => {
  for (const s of SIZES) {
    const m = measure(s), a = edges(0, m), z = edges(1, m);
    assert.ok(a.a <= 0, '지금 화면이 다 보인다');                       // 윗변의 날이 왼쪽 끝이면 그 아래는 더 왼쪽
    assert.ok(a.b + m.blade <= 0, '뒷날의 막대도 밖에 있다');
    assert.ok(z.b - m.slant >= m.w - 1e-6, '다음 화면이 다 보인다');
    assert.ok(z.a - m.blade - m.slant >= m.w - 1e-6, '앞날의 막대도 나갔다');
  }
});

test('앞날이 늘 먼저 가고, 두 화면은 한 번도 맞닿지 않으며, 비어 있는 때가 있다', () => {
  for (const s of SIZES) {
    const m = measure(s);
    let empty = 0, was = edges(0, m);
    for (let p = 0; p <= 1.0001; p += 0.01) {
      const e = edges(p, m);
      assert.ok(e.a >= e.b + m.blade - 1e-6, `${s.w}×${s.h} ${p.toFixed(2)}`);
      assert.ok(e.a >= was.a && e.b >= was.b, '뒤로 가지 않는다');
      if (e.a - m.slant >= m.w && e.b <= 0) empty++;
      was = e;
    }
    assert.ok(empty > 0, `${s.w}×${s.h} 로고만 남는 때`);
  }
});

test('자르는 상자의 기운 변이 날과 겹치고, 상자는 남길 쪽을 다 덮는다', () => {
  for (const s of SIZES) {
    const m = measure(s), top = m.y - 60, low = m.y + m.ph + 60;
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const { a, b } = edges(p, m);
      const old = shift(a, m, 1) + m.x, next = shift(b, m, -1) + m.x; // 상자 윗변의 왼쪽 끝, 막에서 잰 자리
      assert.ok(Math.abs(old - (a - top * K)) < 1e-6);
      assert.ok(Math.abs(next + m.reach - (b - top * K)) < 1e-6);
      if (a < 1) assert.ok(old - (low - top) * K + m.reach >= m.x + m.pw, '지금 화면의 오른쪽 아래까지');
      if (p >= 1) assert.ok(next <= m.x, '다음 화면의 왼쪽 위까지');
    }
    assert.ok(edges(dawn(m), m).b > 0 && edges(dawn(m) - 0.011, m).b <= 0);
  }
});

test('clip-path로 자르는 선도 같은 자리, 같은 기울기다', () => {
  const m = measure({ w: 412, h: 760, y: 56, ph: 640 });
  for (const side of [1, -1]) {
    const [x1, y1, x2, y2] = cut(300, m, side).match(/-?[\d.]+px/g).map(parseFloat).slice(2, 6);
    assert.ok(Math.abs((x1 - x2) / (y2 - y1) - K) < 0.001 && Math.abs(x1 + (y1 + 56) * K - 300) < 0.2);
  }
});

const rig = () => {
  const root = new El(), main = new El(), log = [];
  root.append(main);
  const s = new Shutter(main, 760);
  const pane = (n) => { const e = new El(); e.n = n; e.append(new El()); return e; };
  const P = Object.fromEntries(['a', 'b', 'c', 'd'].map((n) => [n, pane(n)]));
  const go = (n, first) => s.go(P[n], () => log.push(n), first);
  go('a', true);
  const on = () => main.kids.map((x) => x.n).join('');
  const clean = () => { for (const x of Object.values(P)) assert.deepEqual([x.inert, x.cls.has('cut') || x.cls.has('box'), !!x.film], [false, false, false]); assert.equal(root.kids.length, 1); assert.equal(reel.size, 0, '남은 움직임이 없다'); };
  return { s, go, on, log, P, clean, run: (ms) => { for (let t = 0; t < ms; t += 16) { pass(16); tick(16); } } };
};

test('한 번 누르면 한 번 지나가고 흔적이 남지 않는다', () => {
  const r = rig();
  assert.equal(r.go('b'), true);
  assert.equal(r.on(), 'a', '누른 순간에는 막만 출발한다');
  assert.equal(r.log.length, 1);
  r.run(32);
  assert.equal(r.on(), 'ab');
  assert.equal(r.P.a.inert, true);
  assert.equal(r.P.b.inert, true, '드러나기 전에는 눌리지 않는다');
  r.run(500);
  assert.equal(r.P.b.inert, false, '드러난 곳은 바로 눌린다');
  r.run(400);
  assert.equal(r.on(), 'b');
  r.clean();
  assert.equal(r.go('b'), false);
});

for (const dpr of [1, 3]) test(`빠르게 여러 번 누르면 마지막 것만 남는다 (점 밀도 ${dpr})`, () => {
  globalThis.devicePixelRatio = dpr;
  const r = rig();
  r.go('b'); r.run(60); r.go('c'); r.run(60); r.go('d');
  assert.equal(r.on(), 'ad', '아직 안 보인 화면은 갈아 끼운다');
  r.run(900);
  assert.equal(r.on(), 'd');
  r.clean();
});

for (const dpr of [1, 3]) test(`이미 드러나기 시작했으면 마저 지나간 뒤 마지막 화면으로 간다 (점 밀도 ${dpr})`, () => {
  globalThis.devicePixelRatio = dpr;
  const r = rig();
  r.go('b'); r.run(560); r.go('c'); r.go('d'); r.go('a');
  assert.equal(r.on(), 'ab');
  r.run(260);
  assert.equal(r.on(), 'ba');
  r.run(900);
  assert.equal(r.on(), 'a');
  r.clean();
});

for (const dpr of [1, 3]) test(`떠나온 화면으로 바로 되돌아가도 멈추지 않는다 (점 밀도 ${dpr})`, () => {
  globalThis.devicePixelRatio = dpr;
  const r = rig();
  r.go('b'); r.run(40); r.go('a'); r.run(2000);
  assert.equal(r.on(), 'a');
  r.clean();
});

for (const dpr of [1, 3]) test(`뽑기가 시작되면 지나가던 막을 바로 끝낸다 (점 밀도 ${dpr})`, () => {
  globalThis.devicePixelRatio = dpr;
  const r = rig();
  r.go('b'); r.run(560); r.go('c');
  r.s.finish();
  assert.equal(r.on(), 'c');
  r.clean();
});

test('지나가는 내내 화면의 내용은 제자리에 있고, 모든 움직임의 시각이 같다', () => {
  const r = rig();
  const look = () => {
    const ts = [...reel].filter((x) => x.duration === 760).map((x) => x.currentTime);
    assert.ok(Math.max(...ts) - Math.min(...ts) < 1e-6);
    for (const x of r.s.main.kids) {
      const [t, k] = x.anim.pose, [k2, t2] = x.kids[0].anim.pose; // 바깥: 옮기고 기울이기, 안: 반대로 기울이고 되돌리기
      assert.ok(Math.abs(t + t2) < 0.02 && Math.abs(k + k2) < 1e-9);
    }
  };
  r.go('b');
  for (let k = 0; k < 20; k++) { r.run(16); look(); }
  r.go('c'); look(); r.run(160); look();
  r.go('d'); look(); r.run(48); look();   // 남은 길을 서두르는 동안
  r.run(2000);
  assert.equal(r.on(), 'd');
  r.clean();
});

test('새 화면을 만들기 전에 뽑기가 시작돼도 내용이 채워진다', () => {
  const r = rig();
  r.go('b'); r.s.finish();
  assert.deepEqual(r.log, ['a', 'b']);
  assert.equal(r.on(), 'b');
  r.clean();
});

test('움직임 줄이기에서는 막 없이 바꾼다', () => {
  clock.reduced = true;
  const r = rig();
  r.go('b');
  assert.equal(r.on(), 'b');
  r.run(160);
  r.clean();
  clock.reduced = false;
});
