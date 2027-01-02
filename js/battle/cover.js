// 보호막: 영역이 그 소수를 대신해 받아 줄 수 있는 피해. 규칙(match.js의 wound)이 깎는 내구도를 그대로 더한 값입니다.
// 상대의 것은 내가 본 영역만 더하므로, 숨겨진 땅이 얼마나 되는지는 드러나지 않습니다.
export const LAYER = 100;         // 막대 한 겹. 한 번 맞으면 절반쯤 줄어들어 눈에 띕니다.

/** 유닛마다의 보호막. 봉인된 칸은 맞지 않으므로 세지 않습니다. Map(유닛 → 값) */
export function covers(V) {
  const out = new Map();
  for (let i = 0; i < V.F.N; i++) { const o = V.own[i]; if (o > 0 && !V.seals.has(i)) out.set(o - 1, (out.get(o - 1) || 0) + V.dur[i]); }
  return out;
}
/** 막대에 그릴 모양: 맨 위 겹이 찬 정도와, 그 아래에 남은 겹의 수 */
export function layers(s) {
  if (s <= 0) return { fill: 0, under: 0 };
  const under = Math.ceil(s / LAYER) - 1;
  return { fill: (s - under * LAYER) / LAYER, under };
}
