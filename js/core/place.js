// 데이터를 어디에 저장할지 정합니다. 서버(계정이나 게스트)와 이 기기(체험) 가운데 하나로 정해져야 뽑거나 받을 수 있고,
// 한번 정해지면 사람이 고르기 전에는 바뀌지 않습니다. 화면은 모르며, 물을 일이 있으면 받은 함수(ask, toast, paint)를 부릅니다.
import { json, erase } from '../storage/local.js';

const STAY = 'pg.trial', TOLD = 'pg.told';      // 계속 체험하기로 고름, 체험 데이터는 옮겨지지 않는다는 안내를 보고 게스트를 고름
const LOST = '서버에 연결하지 못했어요';

export class Place {
  /**
   * ask(제목, 글, [[이름, 버튼 글]], until): 고른 이름을 돌려줍니다. 그냥 닫으면 빈 글자이고, until이 참으로 끝나면 스스로 닫힙니다.
   * idle(): 뽑기 연출이 끝나면 풀립니다. paint(): 저장할 곳이 바뀌었으니 화면을 다시 그립니다. wait: 기다리는 시간(밀리초)
   */
  constructor({ store, cloud, ask, toast, idle, paint, busy = () => {}, wait = [500, 4000, 9000] }) {
    Object.assign(this, { store, cloud, ask, toast, idle, paint, busy, wait });
    this.local = !!json.get(STAY);      // 이 기기에서 체험하기로 고름
    this.closed = false;                // 서버가 게스트를 받지 않아 체험뿐임
    this.unborn = false;                // 게스트로 할 것이지만 서버에 아직 만들지 않음
    this.settled = false;
    this.ready = new Promise((ok) => { this.open = ok; });      // 처음으로 정하기를 마치면 풀립니다.
  }

  /** 정해졌는지 */
  get sure() { return this.store.server ? !this.unborn : this.local || (this.closed && !this.cloud.session); }
  /** 서버에 닿지 못해 아직 정하지 못했는지 */
  get adrift() { return this.settled && !this.store.server && !this.sure; }

  /** 이 기기에서 체험할지. keep이면 다음에 열 때도 묻지 않습니다. */
  stay(on, keep = false) { this.local = on; if (on && keep) json.set(STAY, 1); else erase(STAY); }

  /** 누구의 데이터로 할지 정합니다. 한 번에 하나씩만 하고, 하는 도중에 또 부르면 끝난 뒤 한 번 더 합니다. */
  enter() {
    this.more = true;
    return this.entering ??= (async () => { while (this.more) { this.more = false; await this.#settle(); } })().finally(() => { this.entering = null; });
  }
  async #settle() {
    const { cloud, store } = this;
    if (!store.server && !this.local) {
      if (cloud.session) await this.#link();
      else {
        const open = await cloud.open();
        if (open !== null) this.closed = !open;
        if (open && !this.local && !cloud.session) {
          await this.idle();
          const { lost } = cloud;
          cloud.lost = '';
          if (lost) this.toast(lost === 'guest' ? '이전 게스트 데이터를 불러올 수 없어 새로 시작해요' : '로그인이 만료됐어요. 다시 로그인하면 데이터를 불러와요');
          if (!lost && store.tried && !json.get(TOLD)) this.#offer(); else this.#begin();
        }
      }
    }
    this.settled = true;
    this.open();
    this.paint();
  }

  /** 로그인한 계정이나 게스트의 데이터로 바꿉니다. 뽑는 도중이면 끝난 뒤에 바꿉니다. */
  async #link() {
    const { cloud, store } = this;
    this.why = '';
    try {
      await this.idle();
      const had = store.s.pulls;
      await store.link((name, args) => cloud.call(name, args), () => !this.local);
      if (!store.server) return;
      this.unborn = false;
      if (store.s.pulls || store.s.daily.total) return;
      if (cloud.state === 'guest') { if (store.tried && !json.get(TOLD)) { store.unlink(); this.#offer(); } }       // 서버의 답이 늦어 체험으로 시작했던 사람
      else if (had) this.toast('계정에서는 새로 시작해요. 체험 데이터는 옮겨지지 않아요');
    } catch (e) {
      if (!cloud.session) return;       // 로그인이 풀렸습니다. cloud가 알려 주어 처음부터 다시 정합니다.
      this.why = e.status && e.status < 500 ? e.message : '';
      if (!this.placing) this.toast(this.why || '계정 데이터를 불러오지 못했어요. 연결되면 다시 시도할게요');
    }
  }

  #begin() { this.unborn = true; this.birth = null; this.store.begin(async (name, args) => { await this.#born(); return this.cloud.call(name, args); }); }

  /** 게스트를 서버에 만듭니다. 처음 무언가를 할 때 부릅니다. 구경만 하고 간 사람은 서버에 남지 않습니다. */
  async #born() {
    if (!this.unborn) return;
    const { cloud, store } = this;
    const mine = this.birth ??= (async () => { await cloud.hatch(); await cloud.call('game_state'); })();
    try { await mine; if (this.birth === mine) this.unborn = false; } catch (e) {
      if (this.birth === mine) {
        this.birth = null;
        if (e.code === 'anonymous_provider_disabled' || e.code === 'signup_disabled') { this.unborn = false; this.closed = true; store.unlink(); this.paint(); }
      }
      throw e.status ? e : new Error(`${LOST}. 잠시 후 다시 시도해 주세요.`);
    }
  }

  /** 체험하던 사람에게 게스트를 권합니다. 고르기 전에는 하던 체험이 그대로 남습니다. */
  #offer() {
    this.stay(true);
    this.offering = this.ask('이제 데이터를 서버에 저장할 수 있어요', '게스트로 시작하면 로그인하지 않아도 데이터가 서버에 안전하게 저장되고, 나중에 Discord로 로그인하면 그대로 이어서 할 수 있어요. 지금까지의 체험 데이터는 옮길 수 없어서, 처음부터 새로 시작해요.', [['guest', '게스트로 시작하기'], ['local', '체험 계속하기']])
      .then((pick) => { this.offering = null; if (pick === 'guest') return this.rejoin(); if (pick) this.stay(true, true); });
  }

  /**
   * 뽑기, 출석, 업적처럼 데이터를 남기는 일 앞에서 부릅니다. 저장할 곳이 정해지면 true를 돌려줍니다.
   * 서버의 답이 늦으면 다시 연결할지, 이 기기에서 체험할지 고르게 합니다. 고르지 않고 닫으면 false이고, 아무 일도 일어나지 않습니다.
   */
  async take() {
    if (!this.sure || this.offering) { if (!await (this.placing ??= this.#take().finally(() => { this.placing = null; this.busy(false); }))) return false; }
    if (!this.store.server) erase(TOLD);      // 이 기기의 체험 데이터가 늘어나니, 서버로 바꿀 때 다시 묻습니다.
    return true;
  }
  async #take() {
    for (let ms = this.wait[1]; ; ms = this.wait[2]) {
      const slow = setTimeout(() => { this.busy(true); this.toast('저장할 곳을 확인하고 있어요'); }, this.wait[0]);
      let why = '';
      const reach = this.#reach().catch((e) => { why = e.message; });
      await Promise.race([reach, new Promise((r) => setTimeout(r, ms))]);
      clearTimeout(slow);
      this.busy(false);
      let pick = '';
      if (!this.sure && !this.offering) {
        why ||= this.why || '';
        pick = await this.ask(LOST, `${why && !why.startsWith(LOST) ? `${why} ` : ''}다시 연결하거나, 이 기기에서 체험으로 먼저 할 수 있어요. 체험 데이터는 이 기기에만 저장되고, 나중에 게스트나 계정으로 옮길 수 없어요.`, [['again', '다시 연결'], ['local', '이 기기에서 체험']], reach.then(() => this.sure || !!this.offering));
      }
      if (this.offering) { await this.offering; if (this.sure) return true; continue; }
      if (this.sure) return true;
      if (pick === 'local') { this.stay(true); this.picked = true; this.unborn = false; this.birth = null; erase(TOLD); this.store.unlink(); this.paint(); return true; }
      if (!pick) return false;
    }
  }
  /** 정해지는 데 필요한 일을 차례로 합니다. */
  async #reach() {
    await this.ready;
    if (!this.sure && !this.store.server) await this.enter();
    if (this.store.server) await this.#born();
  }

  /** 체험을 그만두고 서버로 돌아가거나, 끊긴 연결을 다시 해 봅니다. */
  async rejoin() {
    this.stay(false);
    if (this.store.tried) json.set(TOLD, 1);
    await this.enter();
    if (this.adrift) this.toast('아직 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요');
  }
}
