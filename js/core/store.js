import { GRADES } from './grades.js';
import { pull, COST, MULTI, MULTI_COST } from './gacha.js';
import { ACHIEVEMENTS } from './achievements.js';
import { factor } from './pool.js';

export const CHARGE = { perSecond: 1, cap: 6000 };
export const DAILY = 3000;
const LOG_MAX = 300;

/** 새 저장 데이터. 소수는 번호가 아니라 수 자체로 적어, 목록이 바뀌어도 기록이 유지됩니다. */
export const fresh = (now = Date.now()) => ({
  v: 1, rev: 0, created: now, updated: now,
  photon: 5000, at: now,
  own: {},                 // { "7": [뽑은 횟수, 처음 만난 시각] }
  pity: { 4: 0, 5: 0 },
  pulls: 0, tally: [0, 0, 0, 0, 0, 0],
  log: [],                 // [[수, 시각, 새로 만났는지]]
  daily: { day: '', streak: 0, total: 0 },
  done: {},                // { 업적 id: 달성 시각 }
  face: '',                // 첫 화면의 결정으로 세워 둔 대표 소수
});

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
    pity: { 4: num(raw.pity?.[4], 0), 5: num(raw.pity?.[5], 0) },
    pulls: num(raw.pulls, 0), tally: f.tally.map((_, i) => num(raw.tally?.[i], 0)),
    log: (Array.isArray(raw.log) ? raw.log : []).filter((l) => Array.isArray(l) && /^\d+$/.test(l[0])).slice(-LOG_MAX),
    daily: { day: String(raw.daily?.day || ''), streak: num(raw.daily?.streak, 0), total: num(raw.daily?.total, 0) },
    face: own[raw.face] ? String(raw.face) : '',
    done: Object.fromEntries(Object.entries(raw.done || {}).filter(([, t]) => Number.isFinite(t))),
  };
}

export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };

/** 게임 상태를 들고 있는 곳. 바뀔 때마다 저장을 부탁하고 화면에 알립니다. */
export class Store extends EventTarget {
  constructor(pool, data, save) { super(); this.pool = pool; this.s = data; this.save = save; }

  changed(what = 'change') {
    this.s.rev++;
    this.s.updated = Date.now();
    this.save(this.s);
    this.dispatchEvent(new CustomEvent('change', { detail: what }));
  }

  replace(data) { this.s = data; this.changed('replace'); }

  has(i) { return !!this.s.own[this.pool.nums[i]]; }
  /** 대표 소수의 번호. 정하지 않았으면 -1 */
  get face() { const i = this.pool.index.get(this.s.face); return i !== undefined && this.has(i) ? i : -1; }
  setFace(i) {
    if (!this.has(i)) return;
    const n = this.pool.nums[i];
    this.s.face = this.s.face === n ? '' : n;
    this.changed('face');
  }
  copies(i) { return this.s.own[this.pool.nums[i]]?.[0] || 0; }
  get owned() { return Object.keys(this.s.own).filter((n) => this.pool.index.has(n)).map((n) => this.pool.index.get(n)); }

  /** 지난 시간만큼 광자가 차오릅니다. 가득 차면 멈춥니다. */
  photons(now = Date.now()) {
    const { photon, at } = this.s;
    if (photon >= CHARGE.cap) return photon;
    return Math.min(CHARGE.cap, photon + Math.floor((Math.max(0, now - at) / 1000) * CHARGE.perSecond));
  }

  #settle() { this.s.photon = this.photons(); this.s.at = Date.now(); }
  gain(n) { this.#settle(); this.s.photon += n; }
  cost(n) { return n >= MULTI ? MULTI_COST : COST * n; }
  can(n) { return this.photons() >= this.cost(n); }

  draw(n) {
    if (!this.can(n)) return null;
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
  today(now = Date.now()) {
    const day = dayKey(now);
    const f = factor(Number(day));
    return { day, factors: f, prime: f.length === 1, claimed: this.s.daily.day === day, amount: DAILY * (f.length === 1 ? 2 : 1) };
  }

  claimDaily() {
    const t = this.today();
    if (t.claimed) return 0;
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
    this.s.done[id] = Date.now();
    this.gain(a.reward);
    this.changed('claim');
    return a.reward;
  }

  get pending() { return (this.today().claimed ? 0 : 1) + this.achievements().filter((a) => a.ready).length; }

  #context() {
    if (this.cache?.rev === this.s.rev) return this.cache.c;
    const own = this.owned;
    const { pool } = this;
    const grades = [0, 0, 0, 0, 0, 0];
    const feat = new Map();
    for (const i of own) { grades[pool.grade[i]]++; for (const k of pool.tags[i]) feat.set(pool.features[k].id, (feat.get(pool.features[k].id) || 0) + 1); }
    const c = { s: this.s, own: own.length, grades, feat, stories: [...feat.keys()].filter((id) => id.startsWith('s:')).length, seen: feat.size, has: (n) => !!this.s.own[n], best: own.reduce((m, i) => Math.max(m, pool.score[i]), 0) };
    this.cache = { rev: this.s.rev, c };
    return c;
  }
  get summary() { return this.#context(); }
}
