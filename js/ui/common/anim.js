// 모든 연출이 함께 쓰는 시계. 건너뛰기는 이 시계를 빨리 돌려서 처리하므로 중간 상태가 어긋나지 않습니다.
export const ease = {
  linear: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  out5: (t) => 1 - (1 - t) ** 5,
  in: (t) => t ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
};

export const clock = { rate: 1, reduced: false };
const live = new Set();

export function tick(ms) {
  const d = ms * clock.rate;
  for (const a of [...live]) {
    a.t += d;
    const k = Math.min(1, a.t / a.ms);
    a.fn(a.e(k), k);
    if (k >= 1) { live.delete(a); a.done(); }
  }
}

export const tween = (ms, fn, e = ease.out) => new Promise((done) => {
  if (ms <= 0) { fn(1, 1); done(); return; }
  live.add({ t: 0, ms, fn, e, done });
});
export const wait = (ms) => tween(ms, () => {});

/** 객체의 숫자(또는 숫자 배열) 값을 목표까지 부드럽게 옮깁니다. */
export function to(obj, target, ms, e = ease.inOut) {
  const from = {};
  for (const k in target) from[k] = Array.isArray(obj[k]) ? [...obj[k]] : obj[k];
  return tween(ms, (t) => {
    for (const k in target) obj[k] = Array.isArray(target[k]) ? target[k].map((v, i) => from[k][i] + (v - from[k][i]) * t) : from[k] + (target[k] - from[k]) * t;
  }, e);
}

/** 요소 애니메이션. 움직임 줄이기가 켜져 있으면 짧은 페이드만 남깁니다. */
export function play(el, frames, opt) {
  const o = typeof opt === 'number' ? { duration: opt } : { ...opt };
  if (clock.reduced) { frames = [{ opacity: 0 }, { opacity: 1 }]; o.duration = 120; o.delay = 0; }
  const a = el.animate(frames, { easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards', ...o });
  a.playbackRate = Math.min(8, clock.rate);
  return a;
}

/** 여러 요소가 차례로 떠오르며 나타납니다. */
export const stagger = (els, { y = 18, x = 0, step = 38, ms = 520, delay = 0 } = {}) =>
  [...els].forEach((el, i) => play(el, [{ opacity: 0, transform: `translate3d(${x}px,${y}px,0)` }, { opacity: 1, transform: 'none' }], { duration: ms, delay: delay + i * step }));
