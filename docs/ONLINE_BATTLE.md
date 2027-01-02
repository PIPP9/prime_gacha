# 온라인 대전 켜기

온라인 대전은 2~4명의 행동을 받아 규칙대로 푸는 **심판**이 있어야 합니다. 심판은 봇과 같은 Supabase Edge Function이고, 무료 범위 안에서 돕니다. 휴대폰 브라우저로 3분쯤 걸립니다. 새로 넣을 비밀 값은 없습니다.

## 켜기

다인전에는 `backend/battle.src.sql`의 참가자 열과 새 `battle_api`, `game.peek`가 필요합니다. 데이터베이스 변경을 먼저 적용한 뒤 심판을 배포합니다. 기존 대기열은 2인전으로 이어집니다.

1. [Supabase의 Edge Functions](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/functions)에서 **Deploy a new function → Via Editor**를 누릅니다.
2. 편집 칸에 미리 적힌 것을 **모두 지우고** 아래 한 줄만 붙여 넣습니다.

```ts
import 'https://raw.githubusercontent.com/PIPP9/prime_gacha/ce72c35669575575ca9a2f62a5fde9db000707fe/battle/main.js';
```

3. 함수 이름을 `battle`로 바꾸고 **Deploy function**을 누릅니다.
4. 만들어진 `battle`을 열고 **Details**(또는 Settings)에서 이름에 **JWT**가 들어 있는 스위치(Verify JWT)를 **끄고** 저장합니다. 누구인지는 심판이 로그인 토큰으로 직접 확인합니다.
5. [심판의 주소](https://fkrihnlvmctquzxpvyxo.supabase.co/functions/v1/battle)를 엽니다. `"ok":true`와 `"players":4`가 보이면 다인전을 지원합니다. 사이트를 새로 고치면 대전 화면에 **온라인 대전**이 나옵니다.

## 해 보기

각자 Discord로 로그인하고, 같은 인원과 같은 크기를 고른 뒤 **온라인 대전**을 누르면 만납니다. 계정이 서로 달라야 합니다. 게스트는 연습 대전만 할 수 있습니다. 지금은 미니, 미디움, 레귤러만 온라인으로 겨룹니다.

배치 화면이나 행동을 정할 때 **자동 전투**를 켤 수 있습니다. 자동 전투도 기기에서 명령만 만들어 보내고 판정은 심판이 합니다. 앱을 닫거나 화면이 백그라운드로 넘어가면 제출이 중단될 수 있습니다. 다인전에서 기권하면 해당 진영만 빠지고, 다음 턴부터 탈락자의 제출은 기다리지 않습니다.

## 잘 안 될 때

| 보이는 것 | 할 일 |
| --- | --- |
| 심판의 주소에 `Missing authorization header`나 `401`이 나옴 | 4번의 JWT 스위치가 켜져 있어요. 끄고 저장해 주세요. |
| 심판의 주소에 `Requested function was not found`가 나옴 | 함수 이름이 `battle`이 아니에요. 이 이름으로 새로 만들어 주세요. |
| 대전 화면에 **온라인 대전**이 없음 | 5번을 확인하고 사이트를 새로 고쳐 주세요. |
| "온라인 대전을 업데이트하고 있어요"라고 나옴 | 규칙이 바뀌었어요. 아래처럼 한 줄을 새것으로 바꿔 주세요. |

## 규칙이 바뀌면

2번의 한 줄도 바뀝니다. Edge Functions에서 `battle`을 열고 그 줄을 새것으로 바꾼 뒤 **Deploy updates**를 누릅니다. 그때까지 연습 대전은 그대로 할 수 있습니다.

**봇, SQL과 함께 바뀌었으면 이 순서로 합니다.** `bot`과 `battle`의 한 줄 바꾸기, [봇의 주소](https://fkrihnlvmctquzxpvyxo.supabase.co/functions/v1/bot) 열기, 서버에서 `/설치`, 짧은 SQL, 로그인 설정 두 개([게스트](GUEST.md))입니다. 심판은 SQL보다 먼저 바꿔도 됩니다.
