// 대전에서 화면에 보이는 이름과 설명. 말투와 낱말은 여기서만 고칩니다.
// 규칙 파일(js/battle/rules)은 온라인 심판도 쓰므로, 글만 고치려고 심판을 다시 올리는 일이 없게 여기에 따로 둡니다.
import { SKILLS as RULE } from './rules/skills.js';
import { KINDS, LANDMARKS } from './rules/num.js';

const TEXT = {
  cast: ['투영', '멀리 있는 칸과 그 상하좌우 칸에 획득을 시도해요. 한 칸 멀어질 때마다 위력이 5%씩 줄어요.'],
  seal: ['봉인', '고른 칸 주변의 내 영역을 3턴 동안 봉인해요. 그동안 공명 효과를 잃는 대신, 상대가 침범하거나 탈취하거나 파괴할 수 없어요.'],
  sieve: ['거르기', '고른 수의 가장 작은 소인수를 기준으로, 주변에 있는 그 배수 칸의 필요 위력을 3턴 동안 절반으로 줄여요. 영역의 저항은 줄지 않아요.'],
  veil: ['가림막', '고른 칸 주변에서 상대의 시야를 2턴 동안 차단해요. 상대의 영역이 밝히는 시야도 꺼져요.'],
  burst: ['분해', '고른 칸과 상하좌우 칸에 있는 모든 적에게 공격력의 70%만큼 피해를 줘요.'],
  mend: ['복원', '고른 칸과 상하좌우 칸 중 파괴된 칸을 원래대로 되돌려요.'],
  echo: ['메아리', '이동을 마친 칸의 상하좌우 칸에도 위력의 80%로 획득을 시도해요.'],
  root: ['뿌리', '획득한 칸의 저항이 1.5배가 돼요.'],
  glide: ['활공', '칸의 높낮이에 상관없이 이동해요.'],
  eye: ['천리안', '지형과 날씨에 시야가 가려지지 않고, 시야가 2칸 더 넓어요.'],
  choir: ['공명체', '공명 효과를 1.6배로 받아요.'],
  mirror: ['반사', '받은 피해의 35%를 공격한 상대에게 돌려줘요.'],
};
/** 규칙의 값에 화면의 글을 입힌 능력표 */
export const SKILLS = Object.fromEntries(Object.entries(RULE).map(([id, s]) => [id, { ...s, name: TEXT[id][0], desc: TEXT[id][1] }]));

/** 칸의 수와 소수 사이의 연관성 */
export const RELATIONS = { multiple: '배수', divisor: '앞뒤 수의 약수', digits: '같은 숫자 포함', blood: '같은 특징', sum: '같은 자릿수 합', end: '같은 끝자리' };

/** 수 도약으로 갈 수 있는 칸 */
export const kindName = (k) => KINDS[k].name;
/** 명소의 이름. 명소가 아니면 undefined */
export const landmark = (n) => LANDMARKS[n];
