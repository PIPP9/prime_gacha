// 대전 밖(뽑기 결과, 도감, 카드)에서 연습 대전으로 바로 들어가는 문.
import { Lobby } from './lobby.js';

/** 그 소수를 맨 앞에 세우고 연습 대전을 엽니다. 나머지 자리는 지금 덱과 내 소수, 대여 소수가 채우고, 저장된 덱은 바뀌지 않습니다.
 *  공개 화면의 버튼에서 불러도 됩니다. 연출이 마저 끝나기를 잠시 기다렸다가 엽니다. */
export async function practice(app, i) {
  for (let t = 0; app.director.busy && t < 50; t++) await new Promise((r) => setTimeout(r, 80));
  return new Lobby(app).practice(i);
}
