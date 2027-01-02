// 모바일 대전 화면: 세로 화면에서 필드를 넓게 쓰고, 조작은 모두 엄지가 닿는 아래쪽에 둡니다.
import { h } from '../../ui/common/dom.js';
import { play } from '../../ui/common/anim.js';
import { board, chip, unitHead, unitActs, statRow, cellInfo, leaps, Map2, icon } from './parts.js';

export default class MobileBattle {
  /** 아래쪽 판에 가리는 만큼 필드의 가운데를 위로 올려 봅니다. */
  static frame() { return innerHeight > innerWidth ? { lift: 0.2, wide: 1.45 } : { lift: 0.1, shift: -0.25 }; }

  constructor(b) { this.b = b; }

  mount(host) {
    const { b } = this;
    this.score = board(b);
    this.map = new Map2(b);
    this.line = h('p.b-tell', { role: 'status' });
    this.unit = h('div.b-unit');
    this.cell = h('div.b-info');
    this.strip = h('div.b-strip');
    this.foot = h('div.b-foot');
    this.dock = h('div.b-dock', this.cell, this.unit, this.strip, this.foot);
    this.side = h('div.b-side', this.map.el,
      h('button.b-tool', { type: 'button', 'aria-label': '처음 자리에서 보기', onclick: () => { b.app.sound.tap(); b.arena.home(); } }, icon('down')),
      h('button.b-tool', { type: 'button', 'aria-label': '그만두기', onclick: () => b.menu() }, icon('close')));
    this.el = h('div.b-ui', this.score.el, this.side, this.line, this.dock);
    host.append(this.el);
    play(this.score.el, [{ transform: 'translateY(-110%)' }, { transform: 'none' }], 560);
    play(this.dock, [{ transform: 'translateY(110%)' }, { transform: 'none' }], 620);
    play(this.side, [{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 120 });
  }

  update() {
    const { b } = this, { view: V } = b;
    this.score.update();
    this.map.update();
    const list = V.units.filter((u) => u && u.side === V.side);
    const was = this.strip.scrollLeft;
    this.strip.replaceChildren(...list.map((u) => chip(b, u)));
    this.strip.scrollLeft = was;
    this.strip.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const placing = b.phase === 'place', planning = b.phase === 'plan';
    const u = placing ? V.units[b.sel] : b.unit;
    this.dock.dataset.phase = b.phase;
    const show = u && (placing || planning);
    this.unit.hidden = !show;
    if (show) this.unit.replaceChildren(unitHead(u), statRow(V.F, u), ...(planning ? [unitActs(b, u)] : leaps(V.F, u).length ? [h('p.b-leap', leaps(V.F, u).join(' · '))] : []));
    const info = !placing && b.focus >= 0 && (planning || b.phase === 'over') ? cellInfo(b, b.focus) : null;
    this.cell.hidden = !info;
    if (info) this.cell.replaceChildren(info);
    if (placing) {
      const left = list.filter((x) => x.at < 0).length;
      this.foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => b.scatter() }, '무작위 배치'), h('button.btn.main', { type: 'button', onclick: () => b.ready() }, '준비 완료', h('small', left ? `${left}기는 무작위` : '모두 놓음')));
    } else if (b.phase !== 'over') {
      const n = b.orders.all.size, all = V.team.length;
      this.foot.replaceChildren(h('button.btn', { type: 'button', disabled: !planning || n >= all, onclick: () => b.auto() }, '나머지 자동'), h('button.btn.main', { type: 'button', disabled: !planning, onclick: () => b.done() }, planning ? '행동 완료' : b.phase === 'wait' ? '상대를 기다려요' : '턴 진행 중', planning && h('small', `${n} / ${all}`)));
    } else if (!this.ended) this.foot.replaceChildren();
    if (!this.said) this.guide();
  }
  /** 지금 할 일을 한 줄로 */
  guide() {
    const { b } = this;
    const t = b.phase === 'place' ? '푸른 칸을 눌러 소수를 놓으세요.' : b.phase === 'plan' ? (b.mode ? '' : b.view.turn <= 3 ? '밝은 칸을 눌러 이동하세요. 이어 누르면 길이 이어져요.' : '') : '';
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
  /** 결과를 닫고 필드를 둘러볼 때 */
  looking(leave) { this.ended = true; this.foot.replaceChildren(h('button.btn.main', { type: 'button', onclick: leave }, '나가기')); this.update(); }
}
