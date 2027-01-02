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

/** 낮은 화면(lo)과 높은 화면(hi) 사이를 잇습니다. 결과판 위의 결정이 낮은 화면에서 제목이나 판에 닿지 않게 합니다. */
export const between = (size, [s0, a], [s1, b]) => a + (b - a) * Math.min(1, Math.max(0, (size - s0) / (s1 - s0)));

/** 객체의 숫자(또는 숫자 배열) 값을 목표까지 부드럽게 옮깁니다. 같은 값을 둘이 옮기려 하면 나중에 부른 쪽이 이어받습니다. */
const owner = new WeakMap();
export function to(obj, target, ms, e = ease.inOut) {
  const from = {}, me = {};
  const own = owner.get(obj) ?? owner.set(obj, {}).get(obj);
  for (const k in target) { from[k] = Array.isArray(obj[k]) ? [...obj[k]] : obj[k]; own[k] = me; }
  return tween(ms, (t) => {
    for (const k in target) if (own[k] === me) obj[k] = Array.isArray(target[k]) ? target[k].map((v, i) => from[k][i] + (v - from[k][i]) * t) : from[k] + (target[k] - from[k]) * t;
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

/** 사라지는 요소. 사라지는 동안에는 눌리지 않습니다. */
export function fade(el, ms = 220) {
  el.inert = true;
  return el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: clock.reduced ? 1 : ms, easing: 'cubic-bezier(.4,0,.7,.4)', fill: 'forwards' }).finished;
}

/**
 * 전체 화면 하나(el)를 완전히 비운 뒤 다른 화면(show)을 띄우고, 끝나면 되돌립니다.
 * 비켜난 동안에는 보이지도, 눌리지도, 초점을 받지도 않습니다.
 */
export async function aside(el, show) {
  const out = await fade(el, 240);
  el.classList.add('aside');
  out?.cancel?.();
  try { await show(); } finally {
    el.classList.remove('aside');
    el.inert = false;
    play(el, [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], 420);
  }
}

/** 여러 요소가 차례로 떠오르며 나타납니다. */
export const stagger = (els, { y = 18, x = 0, step = 38, ms = 520, delay = 0 } = {}) =>
  [...els].forEach((el, i) => play(el, [{ opacity: 0, transform: `translate3d(${x}px,${y}px,0)` }, { opacity: 1, transform: 'none' }], { duration: ms, delay: delay + i * step }));

/**
 * 화면을 가로지르는 빗금의 길. 화면의 크기(px)를 받아, 기울어진 몫까지 셈해 모든 빗금이 왼쪽 바깥에서 들어와 오른쪽 바깥으로 나가게 합니다.
 * 굵기가 달라도 같은 길을 같은 빠르기로 가므로 사이가 벌어지거나 뒤처지지 않습니다.
 */
export function sweep(w, h) {
  const lean = 18, tall = h * 1.1;
  const wide = Math.round(Math.min(300, Math.max(96, w * 0.22))), thin = Math.round(wide * 0.36);
  const side = (tall / 2) * Math.tan((lean * Math.PI) / 180); // 빗금의 위아래 끝이 옆으로 밀려 나가는 길이
  const from = -Math.ceil(wide + side + 4), to = Math.ceil(w + side + 4 + w * 0.12);
  return { lean, tall, side, widths: [wide, thin, wide, thin, wide], from, to };
}
