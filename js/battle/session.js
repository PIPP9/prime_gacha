// 한 판의 상대편. 화면은 여기에 뜻(배치, 행동)만 건네고 보고를 받습니다. 연습이든 온라인이든 쓰는 법이 같습니다.
//   intro 처음 한 번 받는 것, ready(배치) → 첫 보고, send(행동) → 턴의 보고, give() 그만두기
import { createMatch, place, resolve, resign } from './rules/match.js';
import { View, intro, report } from './rules/view.js';
import { deploy, planAsync } from './rules/ai.js';
import { SIZES } from './rules/field.js';
import { rng } from './rules/num.js';

const ME = 1;      // 연습에서는 늘 아래쪽에서 시작합니다.

/** 견본 덱. 로그인하지 않은 사람이 연습할 때 씁니다. 역할과 이동이 고루 섞이게 골랐습니다. */
export const SAMPLE = ['8191', '31337', '233', '65537', '1009', '104729', '2', '97', '7919', '127', '1597', '4649', '10007', '99991', '257', '3571', '17', '919', '641', '37', '5039', '6997', '211'];
export const sample = (pool) => SAMPLE.map((n) => pool.index.get(n)).filter((i) => i !== undefined);

/** 대전에 나갈 소수를 정원만큼 채웁니다: 덱, 그다음 덱에 없는 내 소수를 위력이 높은 쪽부터, 그래도 모자라면 기본 소수를 빌립니다.
 *  빌린 소수(lent)는 연습에서만 쓰고 아무 데도 저장하지 않습니다. 온라인은 lent가 비어 있을 때만 할 수 있습니다. */
export function lineup(pool, { deck, units, count, power }) {
  const mine = deck.slice(0, count), auto = [], lent = [];
  if (mine.length < count) {
    const rest = units.filter((i) => !mine.includes(i)).map((i) => [i, power(i)]);
    for (const [i] of rest.sort((a, b) => b[1] - a[1]).slice(0, count - mine.length)) auto.push(i);
  }
  const used = new Set([...mine, ...auto]);
  for (const i of sample(pool)) { if (used.size >= count) break; if (!used.has(i)) { used.add(i); lent.push(i); } }
  return { mine, auto, lent, list: [...used] };
}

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
  constructor(pool, { k = 0, deck, level = 1, players = 2, seed = (Math.random() * 2 ** 31) >>> 0 }) {
    const size = SIZES[k];
    const mine = deck.slice(0, size.deck);
    this.level = level;
    this.seed = seed;
    const decks = Array.from({ length: players }, (_, s) => s === ME ? mine : rival(pool, mine, size.deck, seed + 997 * s));
    this.M = createMatch({ pool, k, seed, decks });
    this.bots = decks.map((_, side) => side === ME ? null : this.view(side));
    this.bot = this.bots[0];
    this.names = decks.map((_, s) => s === ME ? '나' : `상대 ${s < ME ? s + 1 : s}`);
    this.foe = { name: players === 2 ? '연습 상대' : `연습 상대 ${players - 1}명` };
    this.sec = 0;
    this.practice = true;
  }
  get intro() { return intro(this.M, ME); }
  // 필드만 공유합니다. 시야와 알려진 영역은 각 진영의 보고에서 별도로 갱신합니다.
  view(side = ME) { return new View(this.M.pool, intro(this.M, side), this.M.F); }
  #tell(ev) {
    this.bots.forEach((bot, s) => bot?.apply(report(this.M, s, ev)));
    return structuredClone(report(this.M, ME, ev));
  }
  async ready(spots) {
    place(this.M, this.bots.map((bot) => bot ? deploy(bot, this.seed) : spots));
    return this.#tell();
  }
  async send(orders) {
    const all = [];
    for (const bot of this.bots) {
      if (this.closed) return null;
      all.push(bot ? (bot.team.length ? await planAsync(bot, this.level, [], () => !this.closed) : []) : orders);
    }
    return this.closed ? null : this.#tell(resolve(this.M, all));
  }
  async give() { resign(this.M, ME); return this.#tell(); }
  close() { this.closed = true; }
}
