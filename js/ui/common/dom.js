/** h('button.primary', { onclick }, '글자', 자식...) 처럼 요소를 만듭니다. 글자는 항상 텍스트로만 들어갑니다. */
export function h(sel, ...rest) {
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const x of rest.flat(3)) {
    if (x === null || x === undefined || x === false) continue;
    if (x instanceof Node) el.append(x);
    else if (typeof x === 'object') for (const [k, v] of Object.entries(x)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style') for (const [p, q] of Object.entries(v)) el.style.setProperty(p, q);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    else el.append(String(x));
  }
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids.flat());
  return el;
}

export const ko = (n) => Number(n).toLocaleString('ko-KR');

/** 1.5일 전 같은 지난 시간 표시 */
export const ago = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
};
export const date = (t) => { const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
