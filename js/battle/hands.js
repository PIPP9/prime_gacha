// 필드 위의 손짓을 알아봅니다. 무엇을 움직일지는 부른 쪽(arena.js)이 정합니다.
//   손가락: 하나로 밀면 이동, 둘로 함께 밀면 기울이기와 돌리기, 둘을 벌리거나 오므리면 확대와 축소(비틀면 돌리기)
//   마우스: 왼쪽으로 끌면 돌리기, 오른쪽으로 끌면 이동
// 두 손가락은 처음 움직인 모양으로 '함께 밀기'와 '벌리기' 가운데 하나를 정하고, 손을 뗄 때까지 바꾸지 않습니다. 그래서 둘이 섞이지 않습니다.
const TAP = 10;          // 이만큼 벗어나기 전에는 누른 것으로 봅니다.
const PAIR = 9;          // 두 손가락의 손짓을 정하는 데 필요한 움직임
const ALONE = 30;        // 한 손가락만 이만큼 움직였으면 나머지는 짚고 있는 것으로 봅니다.

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turn = (t) => Math.atan2(Math.sin(t), Math.cos(t));

export class Hands {
  /** on: { tap(p), move(from, to, mouse), orbit(dx, dy, mouse), pinch(k, a, from, to), grab(), drop() } */
  constructor(on) { this.on = on; this.all = new Map(); this.clear(); }
  clear() { this.all.clear(); this.pair = null; this.still = false; this.kind = ''; }
  get count() { return this.all.size; }
  /** 아직 누르고만 있는지 */
  get resting() { return this.all.size === 1 && this.still; }
  /** 길게 누르기로 받아들여, 뗄 때까지 아무것도 하지 않습니다. */
  hush() { this.still = false; this.kind = 'hush'; }

  down(id, p, { mouse = false, right = false } = {}) {
    if (this.all.size >= 2 && !this.all.has(id)) return;          // 세 번째 손가락은 보지 않습니다.
    this.all.set(id, { at: p, from: p, mouse, right });
    this.on.grab?.();
    if (this.all.size === 1) { this.still = true; this.kind = ''; this.pair = null; } else { this.still = false; this.kind = ''; this.#begin(); }
  }
  #two() { const [a, b] = [...this.all.values()].map((f) => f.at); return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.max(24, far(a, b)), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }
  #begin() { for (const f of this.all.values()) f.from = f.at; this.pair = this.first = this.#two(); }

  move(id, p) {
    const f = this.all.get(id);
    if (!f) return false;
    const was = f.at;
    f.at = p;
    if (this.kind === 'hush') return true;
    if (this.all.size === 1) {
      if (!this.kind) {
        if (far(p, f.from) < TAP) return true;
        this.still = false;
        this.kind = f.mouse && !f.right ? 'orbit' : 'move';
        if (!f.mouse) return true;                                 // 문턱을 넘은 만큼은 건너뛰어, 땅이 튀지 않게 합니다.
      }
      if (this.kind === 'orbit') this.on.orbit(p[0] - was[0], p[1] - was[1], f.mouse); else this.on.move(was, p, f.mouse);
      return true;
    }
    const n = this.#two(), o = this.first;
    if (!this.kind) {
      const gone = [...this.all.values()].map((x) => far(x.at, x.from));
      // 손가락마다 따로 알려 오므로, 둘 다 움직이기 전에는 함께 미는지 벌리는지 알 수 없습니다.
      if (Math.min(...gone) < 2 && Math.max(...gone) < ALONE) return true;
      const slide = Math.hypot(n.x - o.x, n.y - o.y), open = Math.max(Math.abs(n.d - o.d), Math.abs(turn(n.a - o.a)) * o.d * 0.5);
      if (Math.max(slide, open) < PAIR) return true;
      this.kind = open > slide ? 'pinch' : 'tilt';
      this.pair = n;
      return true;
    }
    const q = this.pair;
    if (this.kind === 'pinch') this.on.pinch(q.d / n.d, turn(n.a - q.a), [q.x, q.y], [n.x, n.y]); else this.on.orbit(n.x - q.x, n.y - q.y, false);
    this.pair = n;
    return true;
  }

  /** ok: 제대로 뗀 것인지(취소된 것이 아닌지) */
  up(id, ok = true) {
    const f = this.all.get(id);
    if (!f) return;
    this.all.delete(id);
    if (this.all.size) {                                            // 한 손가락이 남으면 거기서부터 새로 밉니다. 누른 것으로는 치지 않습니다.
      for (const x of this.all.values()) x.from = x.at;
      this.kind = ''; this.pair = null; this.still = false;
      return;
    }
    if (this.still && ok && (!f.mouse || !f.right)) this.on.tap(f.from);
    else this.on.drop?.();
    this.kind = ''; this.still = false;
  }
}
