// 등급표. 희소성 값이 min 이상이면 그 등급입니다. 기준값도, 결정의 면 수(sides)도 모두 소수예요.
// rate는 1회 뽑기에서 그 등급이 나올 확률(%)이고, 합은 100입니다.
export const GRADES = [
  { id: 'shard', name: '파편', en: 'SHARD', sides: 2, min: 0, rate: 47, color: '#7f9bb8', ink: '#56718f', tint: [0.5, 0.68, 0.88], iri: 0, refund: 10 },
  { id: 'crystal', name: '결정', en: 'CRYSTAL', sides: 3, min: 127, rate: 31, color: '#2ba4ff', ink: '#0c73c4', tint: [0.2, 0.66, 1], iri: 0, refund: 20 },
  { id: 'prism', name: '프리즘', en: 'PRISM', sides: 5, min: 179, rate: 13, color: '#10c4bb', ink: '#04857f', tint: [0.08, 0.86, 0.8], iri: 0, refund: 50 },
  { id: 'radiance', name: '광휘', en: 'RADIANCE', sides: 7, min: 241, rate: 7, color: '#3f5bff', ink: '#2f45d6', tint: [0.24, 0.38, 1], iri: 0.1, refund: 130 },
  { id: 'astral', name: '성좌', en: 'ASTRAL', sides: 11, min: 331, rate: 1.77, color: '#8f4dff', ink: '#7331dd', tint: [0.58, 0.3, 1], iri: 0.3, refund: 500 },
  { id: 'singular', name: '특이점', en: 'SINGULARITY', sides: 13, min: 503, rate: 0.2, color: '#b04dff', ink: '#6a2fd0', tint: [0.66, 0.5, 1], iri: 1, refund: 2000 },
  { id: 'infinite', name: '무한', en: 'INFINITY', sides: 17, min: 997, rate: 0.03, color: '#14b8f0', ink: '#16327f', tint: [0.46, 0.74, 1], iri: 1.3, refund: 7000 },
];

export const gradeOf = (score) => {
  let g = 0;
  for (let i = 1; i < GRADES.length; i++) if (score >= GRADES[i].min) g = i;
  return g;
};
