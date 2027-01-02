// 대전의 시작 연출. 순서는 기획 그대로입니다 (docs/BATTLE.md 3장).
//   위에서 내려다보며 내려오기 → 필드를 한 바퀴 돌기, 도중에 느려지며 수가 떠오르기 → 멀어지며 칸이 무너지기
//   → 카메라만 빨라지며 지형이 솟고 꺼지기 → 내 진영으로 가서 멈추기
// 시계는 사이트의 다른 연출과 함께 씁니다(js/ui/common/anim.js). 그래서 건너뛰기와 움직임 줄이기가 그대로 통합니다.
import { tween, ease, clock } from '../../ui/common/anim.js';
import { lerp } from '../../stage/math.js';

const TURN = Math.PI * 2;
/** 도는 빠르기: 가운데에서 느려졌다가 다시 빨라집니다. 0에서 1까지의 시간을 돈 만큼으로 바꿉니다. */
const LULL = (() => {
  const N = 200, speed = (t) => 1 - 0.80 * Math.exp(-(((t - 0.52) / 0.2) ** 2));
  const sum = [0];
  for (let i = 0; i < N; i++) sum.push(sum[i] + speed((i + 0.5) / N));
  return (t) => { const a = t * N, i = Math.min(N - 1, Math.floor(a)); return lerp(sum[i], sum[i + 1], a - i) / sum[N]; };
})();
const SMOOTH = (t) => t * t * (3 - 2 * t);

export async function opening(board, { sound, say = () => {} } = {}) {
  const { cam, gfx, F } = board;
  const v = gfx.v;
  const hush = () => { Object.assign(v, { rise: 1, fall: 1, numT: 1, seen: 1, flash: 0, ca: 0 }); board.home(); };
  if (clock.reduced) { hush(); return; }
  const { n } = F;
  const home = (() => { const keep = cam.get(); board.home(); const h = cam.get(); cam.mix(keep, keep, 1); return h; })();
  const near = 15, wide = Math.min(118, Math.max(38, n * 0.86));
  Object.assign(v, { rise: 0, fall: 0, numT: 0, seen: 0, flash: 0.9 });

  // 1. 위에서 똑바로 내려다보며 내려옵니다.
  const a = { x: 0, z: 0, y: 0, yaw: home.yaw - 0.5, pitch: 1.5, dist: Math.min(190, n * 1.9), fx: 0, fy: 0 };
  Object.assign(cam, a);
  sound?.hiss?.({ dur: 2.4, gain: 0.05, from: 2400, to: 300 });
  tween(700, (t) => { v.flash = 0.9 * (1 - t); });
  const b = { ...a, yaw: a.yaw + 0.5, pitch: 1.18, dist: near * 1.25 };
  await tween(2500, (t) => cam.mix(a, b, t), ease.inOut);

  // 2. 필드를 한 바퀴 돕니다. 느려지는 동안 살짝 다가가고, 수가 하나씩 떠오릅니다.
  const c = { ...b };
  let last = 0;
  await tween(6400, (t) => {
    const k = LULL(t);
    const slow = Math.exp(-(((t - 0.52) / 0.22) ** 2));
    cam.yaw = c.yaw + TURN * k;
    cam.pitch = lerp(lerp(c.pitch, 0.60, SMOOTH(Math.min(1, t * 2.6))), 0.50, slow);
    cam.dist = lerp(c.dist, near, SMOOTH(Math.min(1, t * 2))) * (1 - 0.22 * slow);
    const r = Math.min(n * 0.16, 9) * SMOOTH(Math.min(1, t * 2.5)) * SMOOTH(Math.min(1, (1 - t) * 3));
    cam.x = Math.sin(cam.yaw) * r; cam.z = Math.cos(cam.yaw) * r;
    v.numT = SMOOTH(Math.min(1, Math.max(0, (t - 0.24) / 0.56)));
    v.ca = slow * 0.25;
    const tick = Math.floor(v.numT * 24);
    if (tick !== last) { last = tick; sound?.tone?.(76 + [0, 2, 4, 7, 9, 12][tick % 6], { dur: 0.5, gain: 0.03, type: 'sine', pan: Math.sin(tick) * 0.6 }); }
  }, ease.linear);

  // 3. 멀어지며 일부 칸이 뚫리고 무너져 내립니다.
  say('field');
  const d = cam.get();
  const e = { ...d, x: 0, z: 0, yaw: d.yaw + 0.55, pitch: 0.80, dist: wide, fy: 0.04 };
  sound?.hiss?.({ dur: 1.9, gain: 0.09, from: 500, to: 90, q: 0.7 });
  await tween(2100, (t, k) => { cam.mix(d, e, t); v.fall = Math.max(0, (k - 0.22) / 0.78); }, ease.inOut);
  v.fall = 1;

  // 4. 카메라만 빨라지고, 여러 곳의 칸이 솟거나 내려앉습니다.
  const f = cam.get();
  const g = { ...f, yaw: f.yaw + Math.PI * 0.86, pitch: 0.58, dist: wide * 0.74 };
  for (let i = 0; i < 5; i++) sound?.tone?.(40 + i * 3, { t: i * 0.34, dur: 0.9, gain: 0.07, type: 'triangle', to: 46 + i * 3 });
  await tween(2500, (t, k) => {
    cam.mix(f, g, t);
    v.rise = k;
    const shake = Math.sin(k * 90) * 0.05 * Math.sin(k * Math.PI);
    cam.y = shake;
  }, (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 3 / 2));
  v.rise = 1; cam.y = 0;

  // 5. 속도가 돌아오고, 내 진영 쪽으로 가다 느려지며 멈춥니다.
  const h = cam.get();
  const yaw = home.yaw + Math.round((h.yaw - home.yaw) / TURN) * TURN;
  await tween(2300, (t) => cam.mix(h, { ...home, yaw }, t), ease.out5);
  v.seen = 1; v.ca = 0;
  cam.yaw = home.yaw;
}
