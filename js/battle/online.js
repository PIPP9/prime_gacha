// 온라인 대전. 여기서는 뜻만 보내고, 심판(battle/)이 푼 결과 가운데 내게 보이는 것만 받습니다.
// 상대를 기다리는 동안에는 가벼운 함수(battle_peek)로 달라졌는지만 묻습니다.
import { RULES } from './rules/match.js';
import { SIZES } from './rules/field.js';

/** 이 화면이 함께 풀 수 있는 심판의 판. 소수나 특징이 늘어 능력치가 달라지면 옛 심판과 화면의 계산이 어긋나므로 지금 판만 받습니다. */
export const READS = [RULES];
export const ONLINE = 3;      // 미니, 미디움, 레귤러
const PEEK = 1700;
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const fatal = (msg) => Object.assign(new Error(msg), { fatal: true });

export class OnlineMatch {
  /** 상대를 찾습니다. 그만두면(gone) null. 하던 대전이 남아 있으면 그리로 돌아갑니다. */
  static async find(app, { k, deck, players = 2, rules = RULES }, gone, say = () => {}) {
    const { cloud } = app;
    let r = await cloud.judge({ op: 'find', size: k, deck, players, rules });
    for (let n = 0; !r.match; n++) {
      say(`상대를 찾고 있어요 · ${r.waiting || 1} / ${players}명`);
      await nap(n < 30 ? 2000 : 3500);
      if (gone()) { await cloud.judge({ op: 'leave' }).catch(() => {}); return null; }
      try { r = await cloud.call('battle_peek', {}); } catch (e) { if (e.status === 401) throw e; r = {}; continue; }
      if (!r.match && !r.queued) r = await cloud.judge({ op: 'find', size: k, deck, players, rules });
    }
    return new OnlineMatch(app, await cloud.judge({ op: 'open', match: r.match }));
  }

  constructor(app, d) {
    Object.assign(this, { app, id: d.match, intro: d.intro, names: d.names, foe: { name: d.intro.players > 2 ? `상대 ${d.intro.players - 1}명` : d.name }, practice: false });
    this.size = SIZES[d.intro.k];
    this.#note(d);
    /** 이미 시작한 대전에 돌아왔으면 지금의 모습 */
    this.resume = d.phase === 'place' ? null : d.report;
  }
  #note(d) { this.sent = d.done; this.ver = d.ver; this.phase = d.phase; this.turn = d.turn; this.end = Date.now() + d.left * 1000; }
  /** 이번에 남은 시간(초). 보내는 데 걸리는 시간만큼 조금 일찍 끝냅니다. */
  get sec() { return Math.max(3, (this.end - Date.now()) / 1000 - 1); }

  ready(spots) { return this.#go('place', 0, spots); }
  send(orders) { return this.#go('play', this.turn, orders); }
  async #go(phase, turn, orders) {
    const { cloud } = this.app;
    let d = this.sent ? await cloud.judge({ op: 'pull', match: this.id, ver: this.ver }) :
      await cloud.judge({ op: 'send', match: this.id, ver: this.ver, phase, turn, orders });
    for (let miss = 0; !d.report;) {
      await nap(PEEK);
      if (this.closed) return null;
      let p;
      try { p = await cloud.call('battle_peek', { p_match: this.id }); miss = 0; } catch (e) { if (e.status === 401 || ++miss > 12) throw e; continue; }
      if (!p) throw fatal('종료된 대전이에요.');
      if (p.ver !== this.ver || p.done.every(Boolean) || p.left <= 0) d = await cloud.judge({ op: 'pull', match: this.id, ver: this.ver });
    }
    this.#note(d);
    return d.report;
  }
  async give() { await this.app.cloud.judge({ op: 'give', match: this.id, ver: this.ver }); }
  close() { this.closed = true; this.app.store.refresh?.().catch(() => {}); }
}
