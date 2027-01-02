// 특수 능력. 성좌는 하나, 특이점부터는 단발 능력과 지속 능력을 하나씩 가집니다.
// reach와 wide는 미니 필드 기준이고, 큰 필드에서는 시야 배율을 곱합니다.
export const SKILLS = {
  cast: { name: '투영', kind: 'active', reach: 7, wide: 1, wait: 3, desc: '멀리 있는 칸과 그 네 이웃을 얻으려 해요. 한 칸 멀어질 때마다 위력이 5%씩 줄어요.', fade: 0.05 },
  seal: { name: '봉인', kind: 'active', reach: 6, wide: 2, wait: 5, turns: 3, desc: '고른 곳 둘레의 내 영역을 세 턴 잠가요. 그동안 공명은 받지 못하지만, 적이 들어오거나 빼앗거나 부술 수 없어요.' },
  sieve: { name: '체질', kind: 'active', reach: 6, wide: 3, wait: 5, turns: 3, desc: '고른 수의 가장 작은 소인수를 골라, 둘레에 있는 그 배수의 단단함을 세 턴 동안 반으로 줄여요.' },
  veil: { name: '가림막', kind: 'active', reach: 7, wide: 4, wait: 6, turns: 2, desc: '고른 곳 둘레에서 적의 시야와 영역의 빛을 두 턴 동안 꺼요.' },
  burst: { name: '분해', kind: 'active', reach: 5, wide: 1, wait: 4, desc: '고른 칸과 둘레에 있는 모든 적을 공격의 70%로 한꺼번에 쳐요.', rate: 0.7 },
  mend: { name: '복원', kind: 'active', reach: 6, wide: 1, wait: 5, desc: '대전 중에 파괴된 칸을 둘레까지 원래 수로 되돌려요.' },
  echo: { name: '메아리', kind: 'passive', desc: '멈춘 칸의 네 이웃도 위력의 80%로 얻으려 해요.', rate: 0.8 },
  root: { name: '뿌리', kind: 'passive', desc: '얻은 칸의 저항이 1.5배예요.', rate: 1.5 },
  glide: { name: '활공', kind: 'passive', desc: '높이를 무시하고 움직여요.' },
  eye: { name: '천리안', kind: 'passive', desc: '지형과 날씨에 가리지 않고, 시야가 2칸 넓어요.', plus: 2 },
  choir: { name: '공명체', kind: 'passive', desc: '공명을 1.6배로 받아요.', rate: 1.6 },
  mirror: { name: '반사', kind: 'passive', desc: '받은 피해의 35%를 돌려줘요.', rate: 0.35 },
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
