# Discord 서버와 봇 연결하기

봇 프로그램과 사이트 쪽은 모두 준비되어 있습니다. 아래 네 단계는 직접 하셔야 하고, 휴대폰으로 모두 할 수 있습니다. 비용은 들지 않습니다.
화면이 좁아 메뉴가 안 보이면 브라우저 메뉴에서 **데스크톱 사이트**를 켜 주세요.

## 1. 데이터베이스에 봇의 자리 만들기

[Supabase SQL Editor](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/sql/new)를 열고, 아래를 복사해 붙여 넣은 뒤 **Run**을 누릅니다. 로그인을 연결할 때 쓴 것과 같은 SQL이고, 지금까지의 기록은 그대로 남습니다.

```sql
create extension if not exists http with schema extensions;

do $$
declare s text;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');
  select content into s from extensions.http_get(
    'https://raw.githubusercontent.com/PIPP9/prime_gacha/main/backend/schema.sql')
  where status = 200;
  if s is null or position(E'\ncommit;' in s) = 0 then
    raise exception '파일을 받지 못했어요';
  end if;
  execute split_part(split_part(s, E'\nbegin;\n', 2), E'\ncommit;', 1);
end $$;

select '준비가 끝났어요' as "결과",
  (select count(*) from game.primes) as "소수",
  (select count(*) from game.features) as "특징";
```

**준비가 끝났어요**가 나오면 됩니다. 확인 창이 나오면 계속 진행하세요.

## 2. 봇 토큰을 Supabase에 넣기

1. [Discord 개발자 포털](https://discord.com/developers/applications)에서 로그인에 쓰는 애플리케이션을 열고, **Bot** 메뉴에서 **Reset Token**을 눌러 나온 값을 복사합니다.
2. 바로 [Supabase의 Secrets 화면](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/functions/secrets)을 열어 아래처럼 넣고 **Save**를 누릅니다.
   - Key(이름): `DISCORD_BOT_TOKEN`
   - Value(값): 방금 복사한 토큰

> **토큰은 이 화면에만 넣으세요.** 대화나 저장소에 올리면 안 됩니다. 토큰을 가진 사람은 봇을 마음대로 움직일 수 있어요. 새어 나갔다면 **Reset Token**을 다시 누르면 예전 토큰은 바로 못 쓰게 됩니다.

## 3. 봇 올리기

1. [Supabase의 Edge Functions](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/functions)에서 **Deploy a new function → Via Editor**를 누릅니다.
2. 편집 칸에 미리 적힌 것을 **모두 지우고** 아래 한 줄만 붙여 넣습니다.

```ts
import 'https://raw.githubusercontent.com/PIPP9/prime_gacha/7274360ac352623ad49c4d37c7cc302d2d77b29b/bot/main.js';
```

3. 함수 이름을 `bot`으로 바꾸고 **Deploy function**을 누릅니다. 30초쯤 걸립니다.
4. 만들어진 `bot`을 열고 **Details**(또는 Settings)에서 이름에 **JWT**가 들어 있는 스위치(Verify JWT)를 **끄고** 저장합니다. 이 스위치는 Supabase에 로그인한 사람만 받겠다는 뜻이라, 켜져 있으면 Discord가 봇을 부르지 못합니다. 대신 봇이 Discord의 서명을 직접 확인합니다.

## 4. 서버를 만들고 봇 부르기

1. Discord 앱의 서버 목록에서 **서버 추가하기(+)** 를 누르고 새 서버를 만듭니다. 이미 있는 서버를 써도 됩니다.
2. [봇의 주소](https://fkrihnlvmctquzxpvyxo.supabase.co/functions/v1/bot)를 엽니다. 봇이 스스로 명령을 등록하고, 서버를 고르는 Discord 화면으로 넘어갑니다. 방금 만든 서버를 고르고 권한을 켠 채로 승인합니다.
3. 그 서버의 아무 채널에서 `/설치`를 부릅니다. 1분쯤 뒤에 채널과 역할이 생깁니다.
4. `/운영 현황`을 불러 **자동 소식**이 켜짐이면 모두 끝났습니다.

`/설치`를 부르면 사이트 설정에 이 서버로 들어오는 단추가 생겨, 누구나 들어올 수 있게 됩니다. 아직 열고 싶지 않다면 `/설치 바로가기:False`로 부르고, 준비되면 `/설치`를 다시 부르세요.

## 잘 안 될 때

| 보이는 것 | 할 일 |
|---|---|
| 봇의 주소에 `Missing authorization header`나 `401`이 나옴 | 3번의 4. JWT 스위치가 켜져 있어요. 끄고 저장해 주세요. |
| 봇의 주소에 `Requested function was not found`가 나옴 | 3번에서 함수 이름이 `bot`이 아니게 됐어요. Edge Functions에서 만든 함수를 열고, 거기 나오는 주소를 대신 여세요. |
| `봇 토큰이 없어요`, `봇 토큰이 맞지 않아요` | 2번을 다시 하고 1~2분 뒤에 봇의 주소를 여세요. |
| 봇의 주소가 빈 오류 화면(페이지가 작동하지 않습니다)으로 나옴 | 1번의 SQL을 다시 실행하고, 1분 뒤에 봇의 주소를 여세요. |
| `데이터베이스가 아직 준비되지 않았어요` | 1번의 SQL을 다시 실행해 주세요. |
| **Deploy function**을 눌렀는데 오류가 나옴 | 오류 글을 그대로 알려 주세요. 다른 방법으로 올릴 수 있게 준비할게요. |
| `/설치`가 안 보임 | Discord 앱을 껐다 켜 보세요. 그래도 안 보이면 봇의 주소를 한 번 더 여세요. |
| `봇의 주인만 쓸 수 있어요` | 애플리케이션을 만든 Discord 계정으로 불러야 해요. |
| `/운영 현황`에 자동 소식이 꺼짐 | 1번의 SQL을 다시 실행해 주세요. |

## 명령

| 누구나 | |
|---|---|
| `/뽑기` `/출석` `/업적` | 사이트와 같은 계정으로 뽑고 받습니다. |
| `/기록` `/도감` `/소수` `/대표` | 모은 것을 보고, 수 하나를 살펴보고, 대표 소수를 세웁니다. |
| `/설정` | 성좌 이상을 뽑았을 때 소개할지, 공지 알림을 받을지 정합니다. |

| 운영자 | |
|---|---|
| `/운영 현황` | 유저 수, 뽑은 횟수, 저장 공간, 자동 소식의 상태 |
| `/운영 유저` | 한 사람의 기록과 점검 결과, 그 사람에게 한 일 |
| `/운영 점검` | 기록의 앞뒤가 맞지 않는 계정을 찾습니다. 저절로 막지는 않습니다. |
| `/운영 장부` | 한 사람의 광자가 언제 왜 바뀌었는지 |
| `/운영 광자` `/운영 선물` | 한 사람에게 주거나 거두기, 모두에게 주기 |
| `/운영 제한` `/운영 제한해제` | 뽑기와 보상 막기, 풀기 |
| `/운영 공지` `/운영 공지내리기` | Discord와 사이트에 공지 올리기, 사이트에서 내리기 |
| `/운영 기록` | 운영자가 한 일 |

- 운영자를 늘리려면 그 사람에게 `/설치`가 만든 **운영자** 역할을 주세요.
- 채널과 역할의 이름, 순서, 색, 권한은 마음대로 바꿔도 됩니다. `/설치`를 다시 불러도 바꾼 것은 그대로 두고, 지워진 것만 다시 만듭니다.
- **오래 쓰지 않으면:** 무료 Supabase 프로젝트는 1주일쯤 거의 쓰지 않으면 멈춥니다. 그러면 사이트의 로그인과 봇이 함께 멈추고, Supabase 대시보드에서 다시 켜면 기록까지 돌아옵니다.

## 봇을 새로 고칠 때

봇의 코드가 바뀌면 3번의 한 줄도 바뀝니다. Edge Functions에서 `bot`을 열고 그 줄을 새것으로 바꾼 뒤 **Deploy updates**를 누르고, [봇의 주소](https://fkrihnlvmctquzxpvyxo.supabase.co/functions/v1/bot)를 한 번 엽니다. 주소에 `401`이 나오면 JWT 스위치를 다시 꺼 주세요.

## 참고한 공식 문서
- https://supabase.com/docs/guides/functions/quickstart-dashboard
- https://supabase.com/docs/guides/functions/secrets
- https://supabase.com/docs/guides/functions/limits
- https://supabase.com/kb/troubleshooting/edge-function-401-error-response
- https://supabase.com/docs/guides/functions/schedule-functions
- https://supabase.com/docs/guides/platform/free-project-pausing
- https://docs.discord.com/developers/interactions/receiving-and-responding
- https://docs.discord.com/developers/resources/application
- https://docs.discord.com/developers/topics/oauth2
- https://docs.discord.com/developers/topics/permissions
- https://support.discord.com/hc/ko/articles/204849977
