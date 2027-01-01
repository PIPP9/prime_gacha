// 위에 떠 있는 화면들의 순서. Esc와 휴대폰의 뒤로 가기는 늘 맨 위의 하나에만 닿습니다.
//
// 방문 기록에는 언제나 바닥({ at: 0 })과 그 위의 디딤칸({ at: 1 })까지만 둡니다. 뒤로 가면
// 디딤칸에서 바닥으로 내려오는데, 떠 있는 화면이 있으면 그것을 닫고, 없으면 정말로 나갑니다.

export class Layers {
  /** keep: 지금 탭의 주소를 바닥에 다시 적습니다. */
  constructor(keep = () => location.hash) {
    this.list = [];
    this.keep = keep;
    if (history.state?.at === undefined) history.replaceState({ at: 0 }, '');
    this.at = history.state.at;
    addEventListener('popstate', () => this.#pop());
    addEventListener('keydown', (e) => this.#key(e));
  }

  /** 화면 하나를 맨 위에 올립니다. 돌려주는 함수를 부르면 내려갑니다. */
  open(back, enter) {
    const one = { back, enter };
    this.list.push(one);
    this.#step();
    return () => { const k = this.list.indexOf(one); if (k >= 0) this.list.splice(k, 1); };
  }

  #step() { if (this.at === 1) return; history.pushState({ at: 1 }, '', this.keep()); this.at = 1; }

  #pop() {
    const was = this.at;
    if (history.state?.at === undefined) history.replaceState({ at: 0 }, ''); // 주소를 직접 고친 경우
    this.at = history.state.at;
    if (this.at === 1 || was === 0) return;
    const top = this.list.at(-1);
    if (!top) { history.back(); return; }
    history.replaceState({ at: 0 }, '', this.keep());
    top.back();
    if (this.list.length) this.#step();
  }

  #key(e) {
    const top = this.list.at(-1);
    if (!top || e.defaultPrevented || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); top.back(); }
    else if (e.key === 'Enter' && top.enter && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); top.enter(); }
  }
}
