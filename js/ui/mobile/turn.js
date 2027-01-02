// 휴대폰을 세워 들었는지 눕혀 들었는지 정하고, 바뀌면 알립니다. <html data-turn="tall|wide">로 적어 CSS가 배치를 고릅니다. (docs/DESIGN.md 3절)
// orientation 미디어 쿼리를 쓰지 않는 까닭: 자판이 올라오며 창이 낮아지는 브라우저에서는, 세워 든 휴대폰도 잠깐 가로로 잡힙니다.
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && !/^(checkbox|radio|range|button)$/.test(document.activeElement.type);

/** 글을 쓰는 동안 너비가 그대로면 자판 때문에 낮아진 것이므로 방향을 바꾸지 않습니다. */
export function turnOf({ w, h, was = '', lastW = w, typing: busy = false }) {
  if (was && busy && w === lastW) return was;
  return w > h ? 'wide' : 'tall';
}

export function watchTurn(changed) {
  const root = document.documentElement;
  let lastW = innerWidth;
  const look = () => {
    const was = root.dataset.turn || '', now = turnOf({ w: innerWidth, h: innerHeight, was, lastW, typing: typing() });
    const moved = innerWidth !== lastW;
    lastW = innerWidth;
    root.dataset.turn = now;
    if (was && (was !== now || moved)) changed(now);
  };
  look();
  addEventListener('resize', look);
  addEventListener('focusout', () => setTimeout(look, 350));     // 자판이 내려간 뒤에 다시 봅니다.
}
export const wide = () => document.documentElement.dataset.turn === 'wide';
/** 카메라 구멍과 둥근 모서리를 피하는 여백(px). 'l', 'r', 't', 'b' */
export const safe = (side) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--safe-${side}`)) || 0;
