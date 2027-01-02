// 소수를 유닛으로 키우는 규칙: 강화, 겹침, 합성, 덱. 로그인한 계정에서만 쓰고, 계산은 서버(backend/battle.src.sql)가 합니다.
// 여기에는 화면에 미리 보여 줄 계산과, 서버에 부탁하는 일만 있습니다.
export const LEVEL_COST = [200, 300, 500, 700, 1100, 1300, 1700, 1900, 2300, 2900];   // 다음 레벨까지 드는 광자: 소수 × 100
export const LEVEL_MAX = LEVEL_COST.length + 1;
export const STACK_MAX = 5;
export const DECKS = 3;
export const DECK_MAX = 23;
const LEVEL_UP = 0.02, STACK_UP = 0.04;

/** 강화와 겹침이 위력, 공격, 체력에 곱하는 값 */
export const growth = (lv = 1, st = 0) => (1 + LEVEL_UP * (lv - 1)) * (1 + STACK_UP * st);

/** 재료 셋으로 만들어지는 소수. 안 되면 까닭을 돌려줍니다. */
export function fusion(pool, list) {
  if (list.length !== 3) return { why: 'few' };
  const sum = String(list.reduce((t, i) => t + BigInt(pool.nums[i]), 0n));
  const worth = Math.floor(list.reduce((t, i) => t + pool.score[i], 0) / 2);
  const i = pool.index.get(sum);
  if (i === undefined) return { sum, worth, why: 'sum' };
  return worth >= pool.score[i] ? { sum, worth, i } : { sum, worth, i, why: 'worth' };
}

/** 로그인한 계정의 유닛과 덱 */
export class Growth {
  constructor(store) { this.store = store; }
  get pool() { return this.store.pool; }
  /** 서버가 유닛 기록을 돌려주는지. 데이터베이스가 옛 판이면 아직 쓸 수 없습니다. */
  get on() { return !!this.store.server && !!this.store.s.units; }

  #row(i) { return this.store.s.units?.[this.pool.nums[i]] || [1, 0, 0]; }
  level(i) { return this.#row(i)[0]; }
  stack(i) { return this.#row(i)[1]; }
  /** 유닛이나 재료로 쓸 수 있는 개수 */
  free(i) { return this.store.copies(i) - this.#row(i)[2]; }
  get decks() { return this.store.s.decks || Array.from({ length: DECKS }, () => []); }
  deck(k) { return (this.decks[k] || []).map((n) => this.pool.index.get(n)).filter((i) => i !== undefined && this.free(i) > 0); }
  inDeck(i) { const n = this.pool.nums[i]; return this.decks.some((d) => d.includes(n)); }
  /** 재료로 쓸 수 있는 개수. 키웠거나 덱에 든 소수는 하나를 남깁니다. */
  spare(i) { return Math.max(0, this.free(i) - (this.level(i) > 1 || this.stack(i) > 0 || this.inDeck(i) ? 1 : 0)); }
  get units() { return this.store.owned.filter((i) => this.free(i) > 0); }

  #merge(s, r) { Object.assign(s.units, r.units); }
  enhance(i) { return this.store.ask('game_enhance', { p_n: this.pool.nums[i], p_lv: this.level(i) }, 'grow', (r, s) => { this.#merge(s, r); return this.level(i); }); }
  pile(i) { return this.store.ask('game_stack', { p_n: this.pool.nums[i], p_st: this.stack(i) }, 'grow', (r, s) => { this.#merge(s, r); return this.stack(i); }); }
  save(k, list) { return this.store.ask('game_deck', { p_k: k, p_list: list.map((i) => this.pool.nums[i]) }, 'grow', (r, s) => { s.decks[r.k] = r.deck; }); }
  fuse(list) {
    return this.store.ask('game_fuse', { p_from: list.map((i) => this.pool.nums[i]), p_key: crypto.randomUUID() }, 'grow', (r, s) => {
      this.#merge(s, r);
      s.own[r.n] = [r.copies, r.isNew ? r.time : s.own[r.n]?.[1] || r.time];
      return { i: this.pool.index.get(r.n), g: r.g, isNew: r.isNew, copies: r.copies };
    });
  }

  /** 두 재료에 더하면 소수가 되는 세 번째 재료를 좋은 결과부터 찾습니다. */
  thirds(a, b, limit = 60) {
    const need = (i) => 1 + (i === a) + (i === b);
    return this.units.filter((i) => this.spare(i) >= need(i)).map((c) => ({ c, ...fusion(this.pool, [a, b, c]) })).filter((x) => !x.why)
      .sort((x, y) => this.pool.score[y.i] - this.pool.score[x.i] || this.pool.score[x.c] - this.pool.score[y.c]).slice(0, limit);
  }

  /** 목표 소수를 만들 수 있는 재료 셋을, 아까운 것이 적은 순서로 찾습니다. */
  recipes(goal, limit = 12) {
    const { pool } = this;
    if (pool.nums[goal].length > 15) return [];
    const want = +pool.nums[goal];
    const have = this.units.filter((i) => this.spare(i) > 0 && pool.nums[i].length <= 15 && +pool.nums[i] < want).sort((x, y) => pool.score[x] - pool.score[y]);
    const at = new Map(have.map((i) => [+pool.nums[i], i]));
    const out = [];
    const waste = (l) => l.reduce((t, i) => t + pool.score[i], 0) + l.reduce((t, i) => t + (this.free(i) > 1 ? 0 : 20), 0);
    for (let x = 0; x < have.length; x++) for (let y = x; y < have.length; y++) {
      const a = have[x], b = have[y];
      const c = at.get(want - +pool.nums[a] - +pool.nums[b]);
      if (c === undefined || pool.score[c] < pool.score[b] || (pool.score[c] === pool.score[b] && c < b)) continue;
      const l = [a, b, c];
      if (l.some((i) => this.spare(i) < l.filter((j) => j === i).length) || fusion(pool, l).why) continue;
      out.push({ list: l, waste: waste(l) });
      if (out.length > 4000) { out.sort((p, q) => p.waste - q.waste); out.length = 200; }
    }
    return out.sort((p, q) => p.waste - q.waste).slice(0, limit);
  }
}
