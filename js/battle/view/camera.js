// 필드를 보는 카메라. 바라보는 점을 가운데 두고 도는 방식이라, 손가락으로 돌리고 벌리고 끌기 쉽습니다.
import { perspective, lookAt, mul, lerp, clamp } from '../../stage/math.js';

export const STEP = 0.42;       // 한 단의 높이

export class Camera {
  constructor(F) {
    this.F = F;
    this.x = 0; this.z = 0; this.y = 0;
    this.yaw = 0; this.pitch = 0.95; this.dist = 14; this.fx = 0; this.fy = 0;
    this.near = 7; this.roll = 0;
  }
  get far() { return Math.max(26, this.F.n * 1.5); }
  ground(x, z) { const { n, h, hole } = this.F; const a = Math.floor(x + n / 2), b = Math.floor(z + n / 2); if (a < 0 || b < 0 || a >= n || b >= n) return 0; const i = b * n + a; return hole[i] ? 0 : h[i] * STEP; }
  /** 칸의 가운데가 놓인 곳 */
  spot(i) { const { n, h, hole } = this.F; const a = i % n; return [a - n / 2 + 0.5, hole[i] ? 0 : h[i] * STEP, (i - a) / n - n / 2 + 0.5]; }
  clamp() {
    const m = this.F.n / 2;
    this.x = clamp(this.x, -m, m); this.z = clamp(this.z, -m, m);
    this.pitch = clamp(this.pitch, 0.32, 1.5); this.dist = clamp(this.dist, 4.5, this.far);
  }
  /** 화면 크기에 따른 초점 거리. 거리 d에서 칸 하나는 lens / d 만큼 넓게 보입니다. */
  static fov(w, h) { return w < h ? 0.92 : 0.72; }
  static lens(w, h) { return h / 2 / Math.tan(Camera.fov(w, h) / 2); }
  update(w, h) {
    const aspect = w / h;
    const fov = Camera.fov(w, h);
    this.size = [w, h];
    const c = Math.cos(this.pitch);
    const T = [this.x, this.y, this.z];
    this.eye = [T[0] + Math.sin(this.yaw) * c * this.dist, T[1] + Math.sin(this.pitch) * this.dist, T[2] + Math.cos(this.yaw) * c * this.dist];
    const up = this.pitch > 1.45 ? [-Math.sin(this.yaw), 0.001, -Math.cos(this.yaw)] : [0, 1, 0];
    const view = lookAt(this.eye, T, up);
    const proj = perspective(fov, aspect, Math.max(0.3, this.dist * 0.04), this.dist * 3 + this.F.n * 1.6);
    proj[8] -= this.fx; proj[9] -= this.fy;
    this.view = view; this.proj = proj; this.vp = mul(proj, view);
    this.focal = h / 2 / Math.tan(fov / 2);
  }
  /** 화면의 점에서 나가는 빛살 */
  ray(px, py) {
    const [w, h] = this.size;
    const nx = (px / w) * 2 - 1, ny = 1 - (py / h) * 2;
    const p = this.proj, v = this.view;
    const d = [(nx + p[8]) / p[0], (ny + p[9]) / p[5], -1];
    return [0, 1, 2].map((k) => v[k * 4] * d[0] + v[k * 4 + 1] * d[1] + v[k * 4 + 2] * d[2]);
  }
  /** 화면의 점이 가리키는 칸. 높낮이를 따라가며 찾고, 없으면 -1 */
  pick(px, py) {
    const d = this.ray(px, py), e = this.eye, { n, N, h, hole } = this.F;
    if (d[1] >= -1e-4) return -1;
    const top = 8 * STEP + 0.05, low = -4 * STEP - 0.05;
    let t = Math.max(0, (top - e[1]) / d[1]);
    const end = (low - e[1]) / d[1];
    const step = Math.max(0.06, 0.28 / Math.max(0.35, Math.hypot(d[0], d[2])) * 0.35);
    for (; t <= end + step; t += step) {
      const a = Math.floor(e[0] + d[0] * t + n / 2), b = Math.floor(e[2] + d[2] * t + n / 2);
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const i = b * n + a;
      if (i < N && !hole[i] && e[1] + d[1] * t <= h[i] * STEP) return i;
    }
    return -1;
  }
  /** 땅 위의 점을 화면 좌표로. 뒤쪽이면 null */
  project([x, y, z]) {
    const m = this.vp, [w, h] = this.size;
    const k = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (k <= 0.01) return null;
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / k * 0.5 + 0.5) * w, (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / k * 0.5) * h, k];
  }
  get(keys = ['x', 'z', 'y', 'yaw', 'pitch', 'dist', 'fx', 'fy']) { return Object.fromEntries(keys.map((k) => [k, this[k]])); }
  mix(a, b, t) { for (const k in b) this[k] = lerp(a[k], b[k], t); }
}
