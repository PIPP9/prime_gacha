// 값이 드는 버튼. 자원이 모자라면 불이 꺼지고 잠긴 모습이 되고, 채워지면 저절로 돌아옵니다. 쓰는 법은 docs/DESIGN.md 3절.
import { h, ko } from './dom.js';
import { icon } from './parts.js';
import { play } from './anim.js';

/**
 * 버튼을 잠긴 모습으로 바꾸고 무엇이 모자란지 적습니다. 빈 글자를 주면 되돌립니다.
 * disabled는 쓰지 않습니다. 눌렀을 때 까닭을 알려 줄 수 있어야 하기 때문입니다.
 * @param {string} text '광자 120개 부족'
 * @param {number} [part] 지금까지 모인 비율(0~1). 주면 아래쪽에 차오르는 선이 보입니다.
 */
export function lack(btn, text = '', part) {
  const was = btn.classList.contains('short');
  let note = btn.querySelector('.lack');
  if (!text) {
    if (!was) return btn;
    btn.classList.remove('short');
    btn.removeAttribute('aria-disabled');
    note?.remove();
    if (btn.isConnected) play(btn, [{ filter: 'brightness(1.5)', transform: 'scale(1.03)' }, { filter: 'brightness(1)', transform: 'none' }], 620);
    return btn;
  }
  btn.classList.add('short');
  btn.setAttribute('aria-disabled', 'true');
  if (!note) (btn.querySelector('.draw-l') || btn).append(note = h('span.lack', icon('lock'), h('b')));
  if (note.lastChild.textContent !== text) note.lastChild.textContent = text;
  if (part !== undefined) btn.style.setProperty('--part', Math.min(1, Math.max(0, part)).toFixed(3));
  return btn;
}

const look = (app, btn) => { const cost = +btn.dataset.cost, have = app.store.photons(); lack(btn, have < cost ? `광자 ${ko(cost - have)}개 부족` : '', have / cost); };

/** 광자가 드는 버튼. 만들 때 한 번 감싸면, 그 뒤로는 초마다 스스로 맞춰집니다. */
export function priced(app, btn, cost) { btn.dataset.cost = cost; look(app, btn); return btn; }

/** 화면에 있는 값이 드는 버튼을 모두 지금 가진 광자에 맞춥니다. */
export function reprice(app, within = '') { for (const btn of document.querySelectorAll(`${within} [data-cost]`)) look(app, btn); }
