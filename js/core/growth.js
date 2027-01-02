// 소수를 유닛으로 키우는 규칙: 강화, 겹침, 합성, 덱. 로그인한 계정에서만 쓰고, 계산은 서버(backend/battle.src.sql)가 합니다.
// 여기에는 화면에 미리 보여 줄 계산과, 서버에 부탁하는 일만 있습니다.
export const LEVEL_COST = [200, 300, 500, 700, 1100, 1300, 1700, 1900, 2300, 2900];   // 다음 레벨까지 드는 광자: 소수 × 100
export const LEVEL_MAX = LEVEL_COST.length + 1;
export const STACK_MAX = 5;
export const DECKS = 3;
export const DECK_MAX = 23;
// 강화와 겹침은 능력치가 아니라 모습을 바꿉니다(A, 2027-01-02). 모습은 js/ui/common/look.js에 있습니다.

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
  thirds(a, b, limit = Infinity) {
    const need = (i) => 1 + (i === a) + (i === b);
    return this.units.filter((i) => this.spare(i) >= need(i)).map((c) => ({ c, ...fusion(this.pool, [a, b, c]) })).filter((x) => !x.why)
      .sort((x, y) => this.pool.score[y.i] - this.pool.score[x.i] || this.pool.score[x.c] - this.pool.score[y.c]).slice(0, limit);
  }

  /** 목표 소수를 만들 수 있는 재료 셋을, 아까운 것이 적은 순서로 찾습니다. 한 번에 끝까지 셉니다. */
  recipes(goal, limit = 12) { const S = this.#search(goal, limit); let r; do r = S.next(); while (!r.done); return r.value; }
  /** 같은 일을 화면이 멈추지 않도록 몇 밀리초씩 나누어 합니다. alive가 거짓이 되면 그만두고 null을 돌려줍니다. */
  async seek(goal, limit, alive = () => true) {
    const S = this.#search(goal, limit);
    for (let t = performance.now(); ;) {
      const r = S.next();
      if (r.done) return r.value;
      if (performance.now() - t < 7) continue;
      await new Promise((ok) => setTimeout(ok));
      if (!alive()) return null;
      t = performance.now();
    }
  }
  /** 희소성 값이 낮은 재료부터 봅니다. a ≤ b ≤ c이므로 남은 셋의 합은 a + 2b보다 작을 수 없고, 이미 찾은 것보다 나을 수 없으면 거기서 멈춥니다. */
  *#search(goal, limit) {
    const { pool } = this;
    if (pool.nums[goal].length > 15) return [];
    const want = +pool.nums[goal], least = pool.score[goal] * 2;
    const have = this.units.filter((i) => pool.nums[i].length <= 15 && +pool.nums[i] < want && this.spare(i) > 0).sort((x, y) => pool.score[x] - pool.score[y] || x - y);
    const num = have.map((i) => +pool.nums[i]), sc = have.map((i) => pool.score[i]), at = new Map(num.map((v, k) => [v, k]));
    const lack = have.map((i) => (this.free(i) > 1 ? 0 : 20)), spare = have.map((i) => this.spare(i));
    const out = [];
    let worst = Infinity, n = 0;
    for (let x = 0; x < have.length && sc[x] * 3 < worst; x++) for (let y = x; y < have.length && sc[x] + sc[y] * 2 < worst; y++) {
      if (!(++n & 4095)) yield;
      const z = at.get(want - num[x] - num[y]);
      if (z === undefined || z < y || sc[x] + sc[y] + sc[z] < least) continue;
      if ((x === y && spare[x] < 2) || (y === z && spare[y] < (x === y ? 3 : 2))) continue;
      const waste = sc[x] + sc[y] + sc[z] + lack[x] + lack[y] + lack[z];
      if (waste >= worst) continue;
      let k = out.length;
      while (k && out[k - 1].waste > waste) k--;
      out.splice(k, 0, { list: [have[x], have[y], have[z]], waste });
      if (out.length > limit) out.pop();
      if (out.length === limit) worst = out[limit - 1].waste;
    }
    return out;
  }
}
