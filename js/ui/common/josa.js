// 조사 붙이기. 수는 한국어로 읽는 소리를 따릅니다: 2027은(칠), 100이(백), 1,000,000,000,000를(조), 31로(일로).
// 화면을 쓰지 않으므로 봇도 그대로 불러 씁니다.
//   josa(613, '이')  → '613이'      josa('망각', '을') → '망각을'      josa(31, '으로') → '31로'

const PAIR = { 은: ['은', '는'], 이: ['이', '가'], 을: ['을', '를'], 과: ['과', '와'], 으로: ['으로', '로'], 이라: ['이라', '라'], 이에요: ['이에요', '예요'], 이나: ['이나', '나'], 아: ['아', '야'] };
for (const [a, b] of Object.values(PAIR)) PAIR[b] = PAIR[a];      // '는'이라고 불러도 같은 뜻입니다.

// 끝소리: 0 없음, 1 ㄹ, 2 그 밖의 받침
const DIGIT = [2, 1, 0, 2, 0, 0, 2, 1, 1, 0];                      // 영 일 이 삼 사 오 육 칠 팔 구
const SMALL = [0, 2, 2, 2];                                       // (없음) 십 백 천
const LARGE = [0, 2, 2, 0, 2, 0, 0, 2, 0, 2, 2, 0, 2];            // (없음) 만 억 조 경 해 자 양 구 간 정 재 극

/** 수를 읽었을 때의 끝소리. 줄여 쓴 수(136…841)와 소수점 아래는 끝 숫자 하나로 읽습니다. */
function digits(s) {
  const t = /[^\d,]/.test(s) ? '' : s.replace(/,/g, '');
  const last = +s.at(-1);
  if (last || !t || !/[1-9]/.test(t)) return DIGIT[last];
  const zeros = t.length - t.replace(/0+$/, '').length;
  return zeros < 4 ? SMALL[zeros] : LARGE[zeros >> 2] ?? 2;
}
/** 로마자로 끝나는 이름. 홀로 선 대문자는 글자 이름으로(R 알), 낱말은 흔한 끝소리로 읽습니다. */
function latin(w) {
  const c = w.at(-1).toLowerCase();
  if (w === w.toUpperCase() || w.length === 1) return { l: 1, r: 1, m: 2, n: 2 }[c] ?? 0;
  if (/(ng|m|n)$/i.test(w)) return 2;
  if (/[aeiou][bkpc]$/i.test(w) || /(ck|ap|op)$/i.test(w)) return 2;
  return c === 'l' ? 1 : /[aeiou]t$/i.test(w) ? 2 : 0;
}

/** 말의 끝소리: 0 받침 없음, 1 ㄹ 받침, 2 그 밖의 받침 */
export function tail(word) {
  const s = String(word).replace(/\([^()]*\)\s*$/, '').replace(/[\s"'”’」』》〉)\].,!?~]+$/, '') || String(word);
  const c = s.at(-1) ?? '';
  if (/[가-힣]/.test(c)) { const k = (c.charCodeAt(0) - 0xac00) % 28; return k === 8 ? 1 : k ? 2 : 0; }
  if (/[ㄱ-ㅎ]/.test(c)) return c === 'ㄹ' ? 1 : 2;
  if (/\d/.test(c)) return digits(s.match(/[\d,.…]+$/)[0]);
  if (/[a-z]/i.test(c)) return latin(s.match(/[a-z]+$/i)[0]);
  return 0;                                                       // %(퍼센트)나 그림 글자
}
/** 말에 맞는 조사만 */
export const mark = (word, kind) => { const [a, b] = PAIR[kind], t = tail(word); return t === 0 || (t === 1 && a === '으로') ? b : a; };
/** 말에 조사를 붙인 것. shown을 주면 그 모양으로 적고 소리는 word를 따릅니다. */
export const josa = (word, kind, shown = word) => `${shown}${mark(word, kind)}`;
