// 한 판의 상대편. 화면은 여기에 뜻(배치, 행동)만 건네고 보고를 받습니다. 연습이든 온라인이든 쓰는 법이 같습니다.
//   intro 처음 한 번 받는 것, ready(배치) → 첫 보고, send(행동) → 턴의 보고, give() 그만두기
import { createMatch, place, resolve, resign } from './rules/match.js';
import { View, intro, report } from './rules/view.js';
import { deploy, plan } from './rules/ai.js';
import { SIZES } from './rules/field.js';
import { rng } from './rules/num.js';

/** 한 판이 끝까지 되는지 확인하는 동안에는 주소에 ?battle을 붙였을 때만 대전 탭을 냅니다. */
export const SHOWN = new URLSearchParams(globalThis.location?.search).has('battle');

const ME = 1;      // 연습에서는 늘 아래쪽에서 시작합니다.

/** 견본 덱. 로그인하지 않은 사람이 연습할 때 씁니다. 역할과 이동이 고루 섞이게 골랐습니다. */
export const SAMPLE = ['8191', '31337', '233', '65537', '1009', '104729', '2', '97', '7919', '127', '1597', '4649', '10007', '99991', '257', '3571', '17', '919', '641', '37', '5039', '6997', '211'];
export const sample = (pool) => SAMPLE.map((n) => pool.index.get(n)).filter((i) => i !== undefined);

/** 내 덱과 비슷한 힘의 덱을 무작위로 짭니다. 같은 등급에서 고르고, 키운 만큼도 따라갑니다. */
export function rival(pool, deck, count, seed) {
  const r = rng(seed ^ 0x1f83d9ab);
  const used = new Set();
  return Array.from({ length: count }, (_, k) => {
    const [i, lv = 1, st = 0] = deck[k % deck.length];
    const list = pool.byGrade[pool.grade[i]];
    let j;
    do j = list[r.int(list.length)]; while (used.has(j) && used.size < list.length);
    used.add(j);
    return [j, Math.max(1, lv - r.int(2)), Math.max(0, st - r.int(2))];
  });
}

export class LocalMatch {
  /** deck: [[소수의 번호, 레벨, 겹침], ...] */
  constructor(pool, { k = 0, deck, level = 1, seed = (Math.random() * 2 ** 31) >>> 0 }) {
    const size = SIZES[k];
    const mine = deck.slice(0, size.deck);
    this.level = level;
    this.seed = seed;
    this.M = createMatch({ pool, k, seed, decks: [rival(pool, mine, size.deck, seed), mine] });
    this.bot = new View(pool, intro(this.M, 1 - ME));
    this.foe = { name: '연습 상대' };
    this.sec = 0;                 // 연습에는 시간 제한이 없습니다.
    this.practice = true;
  }
  get intro() { return intro(this.M, ME); }
  #tell(ev) { this.bot.apply(report(this.M, 1 - ME, ev)); return structuredClone(report(this.M, ME, ev)); }
  async ready(spots) { place(this.M, { [ME]: spots, [1 - ME]: deploy(this.bot, this.seed) }); return this.#tell(); }
  async send(orders) { return this.#tell(resolve(this.M, { [ME]: orders, [1 - ME]: plan(this.bot, this.level) })); }
  async give() { resign(this.M, ME); return this.#tell(); }
  close() {}
}
