import { GRADES } from './grades.js';
import { pull, COST, MULTI, MULTI_COST, PITY, PITY_OLD } from './gacha.js';
import { ACHIEVEMENTS } from './achievements.js';
import { factor } from './pool.js';

export const CHARGE = { perSecond: 1, cap: 6000 };
export const DAILY = 3000;
export const LOG_MAX = 300;

/** 새 저장 데이터. 소수는 번호가 아니라 수 자체로 적어, 목록이 바뀌어도 기록이 유지됩니다. */
export const fresh = (now = Date.now()) => ({
  v: 1, rev: 0, created: now, updated: now,
  photon: 5000, at: now,
  own: {},                 // { "7": [획득한 횟수, 처음 획득한 시각] }
  pity: { 4: 0, 5: 0, 6: 0 }, // 그 등급 이상이 마지막으로 나온 뒤 뽑은 횟수
  pulls: 0, tally: GRADES.map(() => 0),
  log: [],                 // [[수, 시각, 새로 얻었는지]]
  daily: { day: '', streak: 0, total: 0 },
  done: {},                // { 업적 id: 달성 시각 }
  face: '',                // 첫 화면에 보이는 대표 소수
});

/**
 * 무한 등급이 생기기 전(pity에 6이 없음)의 기록은, 특이점까지 남은 횟수가 그대로이도록 옮깁니다.
 * 그동안 특이점 이상이 나오지 않은 횟수만큼은 무한의 횟수로도 쳐 줍니다.
 */
const pityOf = (p = {}) => {
  const n = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);
  return Number.isFinite(p?.[6]) ? { 4: n(p[4]), 5: n(p[5]), 6: n(p[6]) } : { 4: n(p?.[4]), 5: n(p?.[5]) + PITY[5] - PITY_OLD[5], 6: n(p?.[5]) };
};

/** 오래되거나 손상된 저장 데이터를 안전하게 고쳐 씁니다. */
export function repair(raw) {
  const f = fresh();
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  const num = (x, d) => (Number.isFinite(x) && x >= 0 ? x : d);
  const own = {};
  for (const [k, v] of Object.entries(raw.own || {})) if (/^\d{1,200}$/.test(k) && Array.isArray(v) && v[0] > 0) own[k] = [Math.floor(v[0]), num(v[1], f.created)];
  return {
    ...f, rev: num(raw.rev, 0), created: num(raw.created, f.created), updated: num(raw.updated, f.updated),
    photon: Math.floor(num(raw.photon, 0)), at: Math.min(num(raw.at, f.at), Date.now()), own,
    pity: pityOf(raw.pity),
    pulls: num(raw.pulls, 0), tally: f.tally.map((_, i) => num(raw.tally?.[i], 0)),
    log: (Array.isArray(raw.log) ? raw.log : []).filter((l) => Array.isArray(l) && /^\d+$/.test(l[0])).slice(-LOG_MAX),
    daily: { day: String(raw.daily?.day || ''), streak: num(raw.daily?.streak, 0), total: num(raw.daily?.total, 0) },
    face: own[raw.face] ? String(raw.face) : '',
    ...(raw.units && raw.decks ? { units: raw.units, decks: raw.decks, battle: raw.battle } : {}),   // 계정에만 있습니다.
    done: Object.fromEntries(Object.entries(raw.done || {}).filter(([, t]) => Number.isFinite(t))),
  };
}

/** 여덟 자리 날짜. zone(분)을 주면 그 시간대의 날짜이고, 없으면 기기의 날짜입니다. */
export const dayKey = (t = Date.now(), zone = -new Date(t).getTimezoneOffset()) => new Date(t + zone * 60000).toISOString().slice(0, 10).replaceAll('-', '');

const SEOUL = 540;   // 서버의 하루는 한국 시각으로 바뀝니다.

/**
 * 게임 상태를 들고 있는 곳. 바뀔 때마다 화면에 알립니다.
 * 체험일 때는 여기서 계산해 기기에 저장하고, 게스트이거나 로그인하면(link) 뽑기와 광자를 서버가 계산한 대로 받아 적습니다.
 * 그래서 draw, claimDaily, claim은 로그인 뒤에 Promise를 돌려줍니다. 부르는 쪽은 늘 await 하면 됩니다.
 */
export class Store extends EventTarget {
  constructor(pool, data, save) { super(); this.pool = pool; this.s = data; this.save = save; this.server = null; this.skew = 0; this.line = Promise.resolve(); }

  now() { return Date.now() + this.skew; }
  #tell(what) { this.cache = null; this.dispatchEvent(new CustomEvent('change', { detail: what })); }
  changed(what = 'change') {
    if (!this.server) { this.s.rev++; this.s.updated = Date.now(); this.save(this.s); }
    this.#tell(what);
  }

  replace(data) { this.s = data; this.changed('replace'); }

  /** 계정으로 바꿉니다. call(이름, 값들)은 서버의 함수를 부릅니다. 기다리는 사이 still()이 거짓이 되면 바꾸지 않습니다. 기기의 기록은 그대로 두었다가 로그아웃하면 다시 씁니다. */
  async link(call, still = () => true) {
    const d = await call('game_state');
    if (!still()) return;
    const s = this.#account(d);
    this.device ??= this.s;
    this.server = call;
    this.s = s;
    this.#tell('replace');
  }
  /** 아직 서버에 없는 새 게스트. 처음 무언가를 할 때 call이 게스트를 만듭니다. 그 전에는 광자도 차지 않습니다. */
  begin(call) {
    this.device ??= this.s;
    this.server = call;
    this.synced = 0;
    this.s = { ...fresh(), rev: 1, at: Infinity, units: {}, decks: Array.from({ length: 3 }, () => []), battle: { win: 0, lose: 0, draw: 0 } };
    this.#tell('replace');
  }
  /** 이 기기의 체험 데이터에 뽑거나 받은 것이 있는지 */
  get tried() { const d = this.server ? this.device : this.s; return d.pulls > 0 || d.daily.total > 0; }
  unlink() {
    if (!this.server) return;
    this.server = null; this.skew = 0; this.open = null; this.s = this.device; this.device = null;
    this.#tell('replace');
  }
  /** 다른 기기에서 한 일까지 다시 받아 옵니다. */
  refresh() { if (!this.synced) return Promise.resolve(); return this.#turn(async () => { const s = this.#account(await this.server('game_state')); const same = s.rev === this.s.rev; this.s = s; this.#tell(same ? 'sync' : 'replace'); }); }

  // 서버가 아직 옛 규칙이면 받은 횟수를 그대로 둡니다. 옮기는 일은 서버가 바뀔 때 서버가 합니다.
  #account(d) { const s = repair(d); if (!s) throw new Error('계정 데이터를 불러오지 못했어요.'); s.pity = d.pity; this.#clock(d); s.at = d.at; return s; }
  #clock(d) { this.skew = d.now - Date.now(); this.synced = Date.now(); }

  /** 서버에 부탁하는 일은 한 줄로 세워, 답이 뒤섞이지 않게 합니다. */
  #turn(job) {
    const mine = this.server;
    const next = this.line.then(() => { if (!mine || this.server !== mine) throw new Error('로그인한 계정이 바뀌었어요.'); return job(); });
    this.line = next.catch(() => {});
    return next;
  }
  /** 서버 함수 하나를 부르고, 받은 답을 기록에 옮겨 적습니다. (js/core/growth.js) */
  ask(...a) { return this.#ask(...a); }
  #ask(name, args, what, take) {
    return this.#turn(async () => {
      const r = await this.server(name, args).catch((e) => { if (e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)) this.open = null; throw e; });
      const { s } = this;
      const skipped = r.rev !== s.rev && r.rev !== s.rev + 1;     // 그사이 다른 기기에서도 무언가를 했습니다.
      this.#clock(r);
      Object.assign(s, { rev: r.rev, photon: r.photon, at: r.at });
      const out = take(r, s);
      if (skipped) this.s = this.#account(await this.server('game_state'));
      this.#tell(what);
      return out;
    });
  }

  /** 서버가 아직 무한 등급이 없는 규칙으로 뽑는지 */
  get dated() { return !!this.server && this.s.pity[6] === undefined; }
  /** 지금 뽑기에 쓰이는 천장 */
  get limits() { return this.dated ? PITY_OLD : PITY; }

  has(i) { return !!this.s.own[this.pool.nums[i]]; }
  /** 대표 소수의 번호. 정하지 않았으면 -1 */
  get face() { const i = this.pool.index.get(this.s.face); return i !== undefined && this.has(i) ? i : -1; }
  setFace(i) {
    if (!this.has(i)) return;
    const n = this.pool.nums[i];
    const was = this.s.face;
    this.s.face = was === n ? '' : n;
    this.changed('face');
    if (this.server) this.#ask('game_face', { p_n: this.s.face }, 'sync', (r, s) => { s.face = r.face; }).catch(() => { this.s.face = was; this.#tell('face'); });
  }
  copies(i) { return this.s.own[this.pool.nums[i]]?.[0] || 0; }
  get owned() { return Object.keys(this.s.own).filter((n) => this.pool.index.has(n)).map((n) => this.pool.index.get(n)); }

  /** 지난 시간만큼 광자가 차오릅니다. 가득 차면 멈춥니다. */
  photons(now = this.now()) {
    const { photon, at } = this.s;
    if (photon >= CHARGE.cap) return photon;
    return Math.min(CHARGE.cap, photon + Math.floor((Math.max(0, now - at) / 1000) * CHARGE.perSecond));
  }

  #settle() { this.s.photon = this.photons(); this.s.at = Date.now(); }
  gain(n) { this.#settle(); this.s.photon += n; }
  cost(n) { return n >= MULTI ? MULTI_COST : COST * n; }
  can(n) { return this.photons() >= this.cost(n); }

  /**
   * 서버가 고른 결과를 받아 적습니다. 열쇠(p_key)가 같으면 서버는 다시 뽑지 않고 그 결과를 돌려줍니다.
   * 그래서 답을 못 받고 끊겼다면 열쇠를 간직했다가, 다음에 같은 뽑기를 할 때 못 본 결과부터 이어서 봅니다.
   */
  #drawn(n) {
    const key = this.open?.n === n ? this.open.key : crypto.randomUUID();
    this.open = { n, key };
    return this.#ask('game_draw', { p_count: n, p_key: key }, 'draw', (r, s) => {
      this.open = null;
      s.pity = r.pity; s.pulls = r.pulls;
      for (const x of r.items) {
        if (x.isNew) s.own[x.n] = [1, r.time]; else s.own[x.n] = [x.copies, s.own[x.n]?.[1] || r.time];
        s.tally[x.g]++;
        s.log.push([x.n, r.time, x.isNew ? 1 : 0]);
      }
      if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
      const items = r.items.map(({ n: k, ...x }) => ({ ...x, i: this.pool.index.get(k) }));
      if (items.some((x) => x.i === undefined)) throw new Error('새로 추가된 소수가 나왔어요. 새로고침하면 기록에서 볼 수 있어요.');
      for (const x of items) x.g = this.pool.grade[x.i];   // 서버와 화면의 데이터가 잠시 다를 때에도 도감과 같은 등급으로 보여 줍니다.
      return { items, refund: r.refund, best: Math.max(...items.map((x) => x.g)) };
    });
  }

  draw(n) {
    if (!this.can(n)) return null;
    if (this.server) return this.#drawn(n);
    this.#settle();
    const { s, pool } = this;
    s.photon -= this.cost(n);
    const r = pull(pool, s.pity, n);
    s.pity = r.pity;
    s.pulls += n;
    const now = Date.now();
    let refund = 0;
    const items = r.primes.map((i) => {
      const k = pool.nums[i];
      const g = pool.grade[i];
      const isNew = !s.own[k];
      if (isNew) s.own[k] = [1, now]; else { s.own[k][0]++; refund += GRADES[g].refund; }
      s.tally[g]++;
      s.log.push([k, now, isNew ? 1 : 0]);
      return { i, g, isNew, copies: s.own[k][0], refund: isNew ? 0 : GRADES[g].refund };
    });
    s.photon += refund;
    if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
    this.changed('draw');
    return { items, refund, best: Math.max(...items.map((x) => x.g)) };
  }

  /** 오늘의 출석. 날짜 여덟 자리가 소수인 날에는 두 배입니다. */
  today(now = this.now()) {
    const day = this.server ? dayKey(now, SEOUL) : dayKey(now);
    const f = factor(Number(day));
    return { day, factors: f, prime: f.length === 1, claimed: this.s.daily.day === day, amount: DAILY * (f.length === 1 ? 2 : 1) };
  }

  claimDaily() {
    const t = this.today();
    if (t.claimed) return 0;
    if (this.server) return this.#ask('game_daily', {}, 'daily', (r, s) => { s.daily = r.daily; return r.amount; });
    const yesterday = dayKey(Date.now() - 86400000);
    const d = this.s.daily;
    d.streak = d.day === yesterday ? d.streak + 1 : 1;
    d.day = t.day;
    d.total++;
    this.gain(t.amount);
    this.changed('daily');
    return t.amount;
  }

  /** 달성했지만 아직 받지 않은 업적까지 포함한 목록 */
  achievements() {
    const c = this.#context();
    return ACHIEVEMENTS.map((a) => {
      const now = Math.min(a.goal, a.value(c));
      return { ...a, now, ready: now >= a.goal && !this.s.done[a.id], done: !!this.s.done[a.id] };
    });
  }

  claim(id) {
    const a = this.achievements().find((x) => x.id === id);
    if (!a?.ready) return 0;
    if (this.server) return this.#ask('game_claim', { p_id: id }, 'claim', (r, s) => { s.done = r.done; return r.amount; });
    this.s.done[id] = Date.now();
    this.gain(a.reward);
    this.changed('claim');
    return a.reward;
  }

  get pending() { return (this.today().claimed ? 0 : 1) + this.achievements().filter((a) => a.ready).length; }

  #context() {
    if (this.cache?.s === this.s && this.cache.rev === this.s.rev) return this.cache.c;
    const own = this.owned;
    const { pool } = this;
    const grades = GRADES.map(() => 0);
    const feat = new Map();
    for (const i of own) { grades[pool.grade[i]]++; for (const k of pool.tags[i]) feat.set(pool.features[k].id, (feat.get(pool.features[k].id) || 0) + 1); }
    const c = { s: this.s, own: own.length, grades, feat, stories: [...feat.keys()].filter((id) => id.startsWith('s:')).length, seen: feat.size, has: (n) => !!this.s.own[n], best: own.reduce((m, i) => Math.max(m, pool.score[i]), 0) };
    this.cache = { s: this.s, rev: this.s.rev, c };
    return c;
  }
  get summary() { return this.#context(); }
}
