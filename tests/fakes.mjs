// 시험용 가짜 움직임. 브라우저의 element.animate처럼 시계를 따라가고, 끝나면 onfinish를 부릅니다.
export const time = { now: 0 };
export const reel = new Set();

export class Anim {
  constructor(frames, { duration = 0, fill } = {}) { Object.assign(this, { frames, duration, fill, startTime: time.now, rate: 1, over: false, onfinish: null, finished: Promise.resolve({ cancel() {} }) }); reel.add(this); }
  get currentTime() { return Math.min(this.duration, (time.now - this.startTime) * this.rate); }
  get playbackRate() { return this.rate; }
  set playbackRate(r) { const t = this.currentTime; this.rate = r; this.startTime = time.now - t / r; }
  cancel() { reel.delete(this); }
  /** 지금 시각의 transform. 이웃한 두 자세 사이를 곧게 잇습니다. */
  get pose() {
    const f = this.frames, x = (this.currentTime / this.duration) * (f.length - 1), i = Math.min(f.length - 2, Math.floor(x));
    const [a, b] = [f[i], f[i + 1]].map((q) => q.transform.match(/-?[\d.]+(?=px|deg|%)/g).map(Number));
    return a.map((v, k) => v + (b[k] - v) * (x - i));
  }
}
export function pass(ms) {
  time.now += ms;
  for (const a of [...reel]) if (!a.over && a.currentTime >= a.duration) { a.over = true; if (a.fill !== 'both') reel.delete(a); a.onfinish?.(); }
}
