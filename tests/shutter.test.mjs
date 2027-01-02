// 화면 전환: 막이 지나가기 전에는 다음 화면이 보이지 않고, 지나간 뒤에는 지금 화면이 남지 않는지 셈합니다.
import test from 'node:test';
import assert from 'node:assert/strict';

class El {
  constructor() { this.kids = []; this.cls = new Set(); this.style = { setProperty() {} }; this.inert = false; const c = this.cls; this.classList = { add: (x) => c.add(x), remove: (x) => c.delete(x) }; Object.assign(this, { offsetWidth: 412, offsetHeight: 760, offsetLeft: 0, offsetTop: 0 }); }
  append(...a) { for (const x of a) if (x instanceof El) { x.up = this; this.kids.push(x); } }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((x) => x !== this); this.up = null; }
  replaceChildren(...a) { for (const x of [...this.kids]) x.remove(); this.append(...a); }
  after(x) { x.remove(); this.up.append(x); }
  setAttribute() {} addEventListener() {}
  animate() { return { finished: Promise.resolve(), playbackRate: 1 }; }
}
globalThis.Node = El;
globalThis.addEventListener = () => {};
globalThis.document = { createElement: () => new El(), createElementNS: () => new El() };
const { Shutter, measure, edges, cut } = await import('../js/ui/common/shutter.js');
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

test('자르는 선은 날과 같은 기울기로, 내용 칸의 자리만큼 옮겨진다', () => {
  const m = measure({ w: 412, h: 760, y: 56, ph: 640 });
  for (const side of [1, -1]) {
    const q = cut(300, m, side).match(/-?[\d.]+px/g).map(parseFloat);
    const [x1, y1, x2, y2] = q.slice(2, 6);
    assert.ok(Math.abs((x1 - x2) / (y2 - y1) - K) < 0.001);
    assert.ok(Math.abs(x1 + (y1 + 56) * K - 300) < 0.2);
  }
});

const rig = () => {
  const root = new El(), main = new El(), log = [];
  root.append(main);
  const s = new Shutter(main, 760);
  const pane = (n) => { const e = new El(); e.n = n; return e; };
  const P = Object.fromEntries(['a', 'b', 'c', 'd'].map((n) => [n, pane(n)]));
  const go = (n, first) => s.go(P[n], () => log.push(n), first);
  go('a', true);
  const on = () => main.kids.map((x) => x.n).join('');
  const clean = () => { for (const x of Object.values(P)) assert.deepEqual([x.inert, x.cls.has('cut'), x.style.clipPath || ''], [false, false, '']); assert.equal(root.kids.length, 1); };
  return { s, go, on, log, P, clean, run: (ms) => { for (let t = 0; t < ms; t += 16) tick(16); } };
};

test('한 번 누르면 한 번 지나가고 흔적이 남지 않는다', () => {
  const r = rig();
  assert.equal(r.go('b'), true);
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

test('빠르게 여러 번 누르면 마지막 것만 남는다', () => {
  const r = rig();
  r.go('b'); r.run(60); r.go('c'); r.run(60); r.go('d');
  assert.equal(r.on(), 'ad', '아직 안 보인 화면은 갈아 끼운다');
  r.run(900);
  assert.equal(r.on(), 'd');
  r.clean();
});

test('이미 드러나기 시작했으면 마저 지나간 뒤 마지막 화면으로 간다', () => {
  const r = rig();
  r.go('b'); r.run(560); r.go('c'); r.go('d'); r.go('a');
  assert.equal(r.on(), 'ab');
  r.run(260);
  assert.equal(r.on(), 'ba');
  r.run(900);
  assert.equal(r.on(), 'a');
  r.clean();
});

test('떠나온 화면으로 바로 되돌아가도 멈추지 않는다', () => {
  const r = rig();
  r.go('b'); r.run(40); r.go('a'); r.run(2000);
  assert.equal(r.on(), 'a');
  r.clean();
});

test('뽑기가 시작되면 지나가던 막을 바로 끝낸다', () => {
  const r = rig();
  r.go('b'); r.run(560); r.go('c');
  r.s.finish();
  assert.equal(r.on(), 'c');
  r.clean();
});

test('새 화면을 채우느라 오래 걸린 첫 프레임은 건너뛰지 않는다', () => {
  const r = rig();
  r.go('b'); tick(100); assert.equal(r.s.p, 0);
  tick(100); assert.ok(r.s.p < 0.06);
});

test('움직임 줄이기에서는 막 없이 바꾼다', () => {
  clock.reduced = true;
  const r = rig();
  r.go('b');
  assert.equal(r.on(), 'b');
  r.clean();
  clock.reduced = false;
});
