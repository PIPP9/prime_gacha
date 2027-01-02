// 모바일 대전 화면. 세로에서는 조작을 아래에, 가로에서는 양쪽 가장자리에 둡니다. 자리는 css/battle-mobile.css가 정합니다.
import { h } from '../../ui/common/dom.js';
import { wide } from '../../ui/mobile/turn.js';
import { play } from '../../ui/common/anim.js';
import { board, chip, unitHead, unitActs, statRow, cellInfo, leaps, Map2, icon } from './parts.js';

export default class MobileBattle {
  /** 판에 가리지 않은 곳의 가운데로 필드를 옮겨 봅니다. lean은 소수를 골라 정보판이 올라왔을 때의 높이, box는 가리지 않은 곳의 왼쪽, 위, 오른쪽, 아래(화면에 대한 비율) */
  static frame([w, hh], k) {
    const cell = [46, 42, 40, 38, 36, 34][k];         // 칸 하나의 폭(px). 평소에는 한 줄에 아홉 칸쯤 보입니다.
    if (!wide()) return { cell, pitch: 1.06, lift: 0.05, lean: 0.17, shift: 0, box: [0.1, 0.16, 0.9, 0.74] };
    const l = 108 / w, r = 1 - (Math.min(232, Math.max(184, w * 0.25)) + 24) / w;
    return { cell, pitch: 1.0, lift: 0.04, shift: l + r - 1, box: [l + 0.03, 60 / hh, r - 0.03, 1 - 70 / hh] };
  }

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
      h('button.b-tool', { type: 'button', 'aria-label': '기본 시점으로', onclick: () => { b.app.sound.tap(); b.arena.home(); } }, icon('down')),
      h('button.b-tool', { type: 'button', 'aria-label': '나가기', onclick: () => b.menu() }, icon('close')));
    this.el = h(`div.b-ui${b.match.puzzle ? '.puz' : ''}`, this.score.el, this.side, this.line, this.dock);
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
    if (show) this.unit.replaceChildren(unitHead(u), statRow(V.F, u, planning ? b.cover(u) : undefined), ...(planning ? [unitActs(b, u)] : leaps(V.F, u).length ? [h('p.b-leap', leaps(V.F, u).join(' · '))] : []));
    const info = !placing && b.focus >= 0 && (planning || b.phase === 'over') ? cellInfo(b, b.focus) : null;
    this.cell.hidden = !info;
    if (info) this.cell.replaceChildren(info);
    if (placing) {
      const left = list.filter((x) => x.at < 0).length;
      this.foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => b.scatter() }, '무작위 배치'), h('button.btn.main', { type: 'button', onclick: () => b.ready() }, '준비 완료', h('small', left ? `${left}개 무작위 배치` : '배치 완료')));
    } else if (b.phase !== 'over') {
      const n = b.orders.all.size, all = V.team.length;
      this.foot.replaceChildren(...(b.match.puzzle ? [] : [h('button.btn', { type: 'button', disabled: !planning || n >= all, onclick: () => b.auto() }, '나머지 자동')]), h('button.btn.main', { type: 'button', disabled: !planning, onclick: () => b.done() }, planning ? '행동 완료' : b.phase === 'wait' ? '상대 대기 중' : '턴 진행 중', planning && h('small', `${n} / ${all}`)));
    } else if (!this.ended) this.foot.replaceChildren();
    if (!this.said) this.guide();
  }
  /** 지금 할 일을 한 줄로 */
  guide() {
    const { b } = this;
    const t = b.match.goal && b.phase !== 'over' ? b.match.goal : b.phase === 'place' ? '파란 칸을 눌러 소수를 배치하세요.' : b.phase === 'plan' ? (b.mode ? '' : !b.unit ? '소수를 누르면 확대되고, 빈 곳을 누르면 원래 시점으로 돌아가요.' : b.view.turn <= 3 ? '밝은 칸을 눌러 이동하세요. 공격은 이동보다 먼저 진행돼요.' : '') : '';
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
