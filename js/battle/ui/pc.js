// PC 대전 화면: 왼쪽에 유닛 목록, 오른쪽에 고른 유닛과 칸의 정보를 늘 펼쳐 두고, 키보드로도 둘 수 있게 합니다.
import { h } from '../../ui/common/dom.js';
import { play } from '../../ui/common/anim.js';
import { board, chip, unitHead, unitActs, statRow, cellInfo, leaps, Map2, icon } from './parts.js';

export default class PcBattle {
  static frame() { return { lift: 0.06 }; }

  constructor(b) { this.b = b; }

  mount(host) {
    const { b } = this;
    this.score = board(b);
    this.map = new Map2(b);
    this.line = h('p.b-tell', { role: 'status' });
    this.list = h('div.b-list');
    this.unit = h('div.b-unit.panel');
    this.cell = h('div.b-info.panel');
    this.foot = h('div.b-foot');
    this.left = h('aside.b-left', h('h3', '내 소수'), this.list);
    this.right = h('aside.b-right', this.unit, this.cell);
    this.corner = h('div.b-corner', this.map.el, h('div.b-tools', h('button.b-tool', { type: 'button', onclick: () => b.arena.home() }, '기본 시점', h('kbd', 'H')), h('button.b-tool', { type: 'button', onclick: () => b.menu() }, '나가기', h('kbd', 'Esc'))));
    this.keys = h('p.b-keys', [['드래그', '회전'], ['우클릭 드래그', '이동'], ['휠', '확대·축소'], ['Tab', '다음 소수']].map(([k, t]) => h('span', h('kbd', k), t)));
    this.el = h(`div.b-ui${b.match.puzzle ? '.puz' : ''}`, this.score.el, this.left, this.right, this.corner, h('div.b-base', this.line, this.foot, this.keys));
    host.append(this.el);
    play(this.score.el, [{ transform: 'translate(-50%, -110%)' }, { transform: 'translate(-50%, 0)' }], 560);
    play(this.left, [{ transform: 'translateX(-105%)' }, { transform: 'none' }], 620);
    for (const x of [this.right, this.corner]) play(x, [{ transform: 'translateX(105%)' }, { transform: 'none' }], 620);
    play(this.foot, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], 620);
  }

  update() {
    const { b } = this, { view: V } = b;
    this.score.update();
    this.map.update();
    const list = V.units.filter((u) => u && u.side === V.side);
    this.list.replaceChildren(...list.map((u, k) => chip(b, u, { key: k < 9 ? String(k + 1) : '' })));
    const placing = b.phase === 'place', planning = b.phase === 'plan';
    const u = placing ? V.units[b.sel] : b.unit;
    this.unit.hidden = !u;
    if (u) this.unit.replaceChildren(unitHead(u), statRow(V.F, u, planning ? b.cover(u) : undefined), leaps(V.F, u).length ? h('p.b-leap', leaps(V.F, u).join(' · ')) : '', placing ? '' : unitActs(b, u));
    this.hover(b.focus);
    if (placing) {
      const left = list.filter((x) => x.at < 0).length;
      this.foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => b.scatter() }, '무작위 배치', h('kbd', 'F')), h('button.btn.main', { type: 'button', onclick: () => b.ready() }, '준비 완료', h('small', left ? `${left}개 무작위 배치` : '배치 완료'), h('kbd', 'Enter')));
    } else if (b.phase !== 'over') {
      const n = b.orders.all.size, all = V.team.length;
      this.foot.replaceChildren(...(b.match.puzzle ? [] : [h('button.btn', { type: 'button', disabled: !planning || n >= all, onclick: () => b.auto() }, '나머지 자동', h('kbd', 'F'))]), h('button.btn.main', { type: 'button', disabled: !planning, onclick: () => b.done() }, planning ? '행동 완료' : b.phase === 'wait' ? '상대 대기 중' : '턴 진행 중', planning && h('small', `${n} / ${all}`), planning && h('kbd', 'Enter')));
    } else if (!this.ended) this.foot.replaceChildren();
    if (!this.said) this.guide();
  }
  hover(i) { const { b } = this; const x = b.phase !== 'place' ? cellInfo(b, i) || cellInfo(b, b.focus) : null; this.cell.hidden = !x; if (x) this.cell.replaceChildren(x); }
  guide() {
    const { b } = this;
    const t = b.match.goal && b.phase !== 'over' ? b.match.goal : b.phase === 'place' ? '파랗게 빛나는 칸을 눌러 소수를 배치하세요.' : b.phase === 'plan' && !b.mode && b.view.turn <= 3 ? !b.unit ? '행동할 소수를 고르세요. 빈 곳을 누르면 원래 시점으로 돌아가요.' : '밝은 칸을 누르면 이동하고, 적을 누르면 공격 대상으로 정해요. 공격은 이동보다 먼저 진행돼요.' : '';
    this.line.textContent = t;
    this.line.hidden = !t;
  }
  tell(t) {
    clearTimeout(this.timer);
    this.said = true;
    this.line.hidden = false;
    this.line.textContent = t;
    play(this.line, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 240);
    this.timer = setTimeout(() => { this.said = false; this.guide(); }, 4200);
  }
  time(f, sec) { const t = this.score.time.parentElement; t.hidden = f < 0; this.score.time.style.transform = `scaleX(${Math.max(0, f)})`; t.classList.toggle('late', f >= 0 && sec <= 10); }
  looking(leave) { this.ended = true; this.foot.replaceChildren(h('button.btn.main', { type: 'button', onclick: leave }, '나가기')); this.update(); }
}
