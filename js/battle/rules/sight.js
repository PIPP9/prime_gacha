// 시야. 유닛이 비추는 곳과 영역이 밝히는 곳을 셉니다. 화면도 서버도 이 계산을 씁니다.
import { clouds, cloudAt } from './field.js';

export const GLOW = 2;          // 영역이 밝히는 폭

/** 유닛 하나의 시야 거리 */
export function sightOf(F, u, sky) {
  const x = u.at % F.n, y = (u.at - x) / F.n;
  const s = F.size.sight;
  if (u.skills.includes('eye')) return Math.round((u.vision + 2) * s);
  let v = u.vision * s + Math.max(0, F.h[u.at] >> 1);
  const c = cloudAt(sky, x, y);
  if (c === 'fog') v *= 0.5; else if (c === 'rain') v -= 2 * s;
  return Math.max(2, Math.round(v));
}

/**
 * 한쪽이 볼 수 있는 칸. units는 그쪽의 살아 있는 유닛, mine(i)는 그 칸이 그쪽 영역인지.
 * veils는 상대가 친 가림막 [{x, y, r}] 입니다.
 */
export function look(F, turn, units, mine, veils, out = new Uint8Array(F.N)) {
  const { n, h } = F;
  out.fill(0);
  const sky = clouds(F, turn);
  for (let i = 0; i < F.N; i++) {
    if (!mine(i)) continue;
    const x = i % n, y = (i - x) / n;
    // 둘레가 모두 내 영역이면 이웃 칸이 대신 밝힙니다.
    if (x > 0 && x < n - 1 && y > 0 && y < n - 1 && mine(i - 1) && mine(i + 1) && mine(i - n) && mine(i + n)) { out[i] = 1; continue; }
    for (let b = Math.max(0, y - GLOW); b <= Math.min(n - 1, y + GLOW); b++) for (let a = Math.max(0, x - GLOW); a <= Math.min(n - 1, x + GLOW); a++) out[b * n + a] = 1;
  }
  const dark = (x, y) => veils.some((v) => (v.x - x) * (v.x - x) + (v.y - y) * (v.y - y) <= v.r * v.r);
  if (veils.length) for (const v of veils) for (let y = Math.max(0, v.y - v.r); y <= Math.min(n - 1, v.y + v.r); y++) for (let x = Math.max(0, v.x - v.r); x <= Math.min(n - 1, v.x + v.r); x++) if (dark(x, y)) out[y * n + x] = 0;
  for (const u of units) {
    const ux = u.at % n, uy = (u.at - ux) / n;
    const R = sightOf(F, u, sky);
    const all = u.skills.includes('eye');
    const eye = h[u.at] + 1.2;
    const veiled = veils.length && dark(ux, uy);
    for (let y = Math.max(0, uy - R); y <= Math.min(n - 1, uy + R); y++) for (let x = Math.max(0, ux - R); x <= Math.min(n - 1, ux + R); x++) {
      const i = y * n + x;
      const dx = x - ux, dy = y - uy;
      const near = dx * dx + dy * dy;
      if (near > R * R + R || (out[i] && near > 2)) continue;
      if (near > 2 && (veiled || (veils.length && dark(x, y)))) continue;       // 가림막 안에서는 바로 옆만 보입니다.
      if (!all && near > 2) {
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        const to = h[i] + 0.4;
        let hid = false;
        for (let s = 1; s < steps; s++) { const f = s / steps; if (h[Math.round(uy + dy * f) * n + Math.round(ux + dx * f)] > eye + (to - eye) * f + 0.01) { hid = true; break; } }
        if (hid) continue;
      }
      out[i] = 1;
    }
  }
  return out;
}
