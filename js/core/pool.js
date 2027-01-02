import { GRADES, gradeOf } from './grades.js';

/** data/primes.json을 읽어 소수, 특징, 희소성 값, 등급을 한데 묶습니다. */
export class Pool {
  constructor(data) {
    const s = new Uint8Array(data.limit);
    this.nums = [];
    for (let i = 2; i < data.limit; i++) {
      if (s[i]) continue;
      this.nums.push(String(i));
      for (let j = i * i; j < data.limit; j += i) s[j] = 1;
    }
    this.small = this.nums.length;
    this.nums.push(...data.big);
    this.size = this.nums.length;
    this.index = new Map(this.nums.map((n, i) => [n, i]));
    this.categories = data.categories;
    this.order = data.order;

    this.score = new Int32Array(this.size);
    this.tags = Array.from({ length: this.size }, () => []);
    this.features = data.features.map((f, k) => {
      const members = [];
      let at = 0;
      for (const d of f.m.split(' ')) { at += parseInt(d, 36); members.push(at); }
      for (const i of members) { this.score[i] += f.w; this.tags[i].push(k); }
      return { k, id: f.id, cat: f.cat, name: f.name, desc: f.desc, n: f.n, w: f.w, notes: f.notes || {}, members, story: f.id.startsWith('s:') };
    });
    for (const t of this.tags) t.sort((a, b) => this.features[b].w - this.features[a].w);
    this.grade = Uint8Array.from(this.score, gradeOf);
    this.byGrade = GRADES.map(() => []);
    this.grade.forEach((g, i) => this.byGrade[g].push(i));
    this.featureById = new Map(this.features.map((f) => [f.id, f]));
  }

  /** 몇 번째 소수인지. 모르면 0 */
  ordinal(i) { return i < this.small ? i + 1 : this.order[i - this.small]; }

  /** 그 소수에게 해당하는 특징 설명 */
  note(f, i) {
    if (f.notes[i]) return f.notes[i];
    const n = Number(this.nums[i]);
    if (f.id === 'date') return `${Math.floor(n / 100)}월 ${n % 100}일`;
    if (f.id === 'clock') return `${Math.floor(n / 100)}시 ${String(n % 100).padStart(2, '0')}분`;
    if (f.id === 'year') return `서기 ${n}년`;
    if (f.id === 'milestone') return `${this.ordinal(i).toLocaleString('ko-KR')}번째 소수`;
    return '';
  }
}

export const loadPool = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`데이터를 불러오지 못했습니다 (${r.status})`);
  return new Pool(await r.json());
};

/** 세 자리마다 쉼표. 아주 긴 수도 그대로 처리합니다. */
export const comma = (s) => String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** 작은 수의 소인수분해 (오늘 날짜 풀이에 씁니다) */
export const factor = (n) => {
  const out = [];
  for (let d = 2; d * d <= n; d++) while (n % d === 0) { out.push(d); n /= d; }
  if (n > 1) out.push(n);
  return out;
};
