// 조사 붙이기. 수는 읽는 소리를 따릅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { josa, mark, tail } from '../js/ui/common/josa.js';

test('수: 끝 숫자를 읽은 소리를 따른다', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => josa(n, '은')), ['1은', '2는', '3은', '4는', '5는', '6은', '7은', '8은', '9는']);
  assert.deepEqual([1, 2, 3, 6, 7, 8].map((n) => josa(n, '으로')), ['1로', '2로', '3으로', '6으로', '7로', '8로']);
  for (const [n, w] of [['2027', '이'], ['613', '이'], ['19937', '이'], ['65537', '이'], ['104729', '가'], ['2', '가']]) assert.equal(mark(n, '이'), w, n);
});

test('수: 0으로 끝나면 자리의 이름을 따른다', () => {
  for (const [n, w] of [['0', '이'], ['10', '이'], ['100', '이'], ['1,000', '이'], ['10,000', '이'], ['100,000', '이'], ['100000000', '이'], ['1,000,000,000,000', '가'], ['10000000000000', '가'], ['1' + '0'.repeat(13 + 2), '가'], ['1' + '0'.repeat(16), '이'], ['1' + '0'.repeat(20), '가']]) assert.equal(mark(n, '이'), w, n);
  assert.equal(josa('3,000', '으로'), '3,000으로'); assert.equal(josa('2.0', '이'), '2.0이'); assert.equal(josa('1.5', '을'), '1.5를');
});

test('줄여 쓴 수와 단위', () => {
  assert.equal(josa('136…841', '이'), '136…841이'); assert.equal(josa('200…000', '은'), '200…000은');
  assert.equal(josa('광자 300', '을'), '광자 300을'); assert.equal(josa('61%', '으로'), '61%로');
});

test('한글: 받침과 ㄹ', () => {
  assert.deepEqual(['파편', '결정', '프리즘', '광휘', '성좌', '특이점'].map((w) => josa(w, '을')), ['파편을', '결정을', '프리즘을', '광휘를', '성좌를', '특이점을']);
  assert.equal(josa('서울', '으로'), '서울로'); assert.equal(josa('도감', '으로'), '도감으로'); assert.equal(josa('메아리', '과'), '메아리와'); assert.equal(josa('소수', '이에요'), '소수예요'); assert.equal(josa('제곱수', '이라'), '제곱수라');
});

test('로마자 이름과 묶음표', () => {
  for (const [w, t] of [['Alex', 0], ['Daniel', 1], ['Sam', 2], ['Kevin', 2], ['King', 2], ['Jack', 2], ['Mike', 0], ['DJ', 0], ['VS', 0], ['HTML', 1], ['Chris', 0], ['Discord', 0]]) assert.equal(tail(w), t, w);
  assert.equal(josa('"달빛"', '이'), '"달빛"이'); assert.equal(josa('봉인(능력)', '을'), '봉인(능력)을'); assert.equal(josa('🌙', '는'), '🌙는'); assert.equal(josa('', '는'), '는');
  assert.equal(josa('2', '는', '둘째 소수 2'), '둘째 소수 2는');
});
