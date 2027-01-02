// 특수 능력. 성좌는 하나, 특이점부터는 단발 능력과 지속 능력을 하나씩 가집니다.
// 화면에 적는 이름과 설명은 js/battle/words.js에 있습니다.
//   투영 cast, 봉인 seal, 거르기 sieve, 가림막 veil, 분해 burst, 복원 mend / 메아리 echo, 뿌리 root, 활공 glide, 천리안 eye, 공명체 choir, 반사 mirror
// reach와 wide는 미니 필드 기준이고, 큰 필드에서는 시야 배율을 곱합니다.
export const SKILLS = {
  cast: { kind: 'active', reach: 7, wide: 1, wait: 3, fade: 0.05 },
  seal: { kind: 'active', reach: 6, wide: 2, wait: 5, turns: 3 },
  sieve: { kind: 'active', reach: 6, wide: 3, wait: 5, turns: 3 },
  veil: { kind: 'active', reach: 7, wide: 4, wait: 6, turns: 2 },
  burst: { kind: 'active', reach: 5, wide: 1, wait: 4, rate: 0.7 },
  mend: { kind: 'active', reach: 6, wide: 1, wait: 5 },
  echo: { kind: 'passive', rate: 0.8 },
  root: { kind: 'passive', rate: 1.5 },
  glide: { kind: 'passive' },
  eye: { kind: 'passive', plus: 2 },
  choir: { kind: 'passive', rate: 1.6 },
  mirror: { kind: 'passive', rate: 0.35 },
};
// 가장 드문 특징 하나가 능력을 정합니다. [단발, 지속]
const BY = {
  // 이야기
  only: ['seal', 'choir'], day: ['mend', 'glide'], year: ['veil', 'root'], sign: ['cast', 'eye'], record: ['seal', 'root'],
  // 무리 특징의 갈래
  form: ['burst', 'mirror'], near: ['cast', 'echo'], theory: ['sieve', 'choir'], life: ['veil', 'eye'],
  // 숫자의 생김새 가운데 결이 다른 것
  wave: ['cast', 'echo'], asc: ['cast', 'glide'], desc: ['cast', 'glide'], consec: ['cast', 'glide'], gate: ['seal', 'root'],
  rtrunc: ['sieve', 'echo'], ltrunc: ['sieve', 'echo'], substr: ['sieve', 'echo'], circular: ['mend', 'echo'], permut: ['mend', 'echo'], minimal: ['sieve', 'eye'],
};
export const SKILL_GRADE = 4;
const PLAIN = /^(len|end)\d$/;

/** 능력을 정하는 특징의 번호 */
export const sourceOf = (pool, i) => pool.tags[i].find((k) => !PLAIN.test(pool.features[k].id)) ?? pool.tags[i][0];
export function skillsOf(pool, i) {
  const g = pool.grade[i];
  if (g < SKILL_GRADE) return [];
  const f = pool.features[sourceOf(pool, i)];
  const pair = BY[f.id] || BY[f.cat];
  return g > SKILL_GRADE ? pair : [pair[i % 2]];
}
