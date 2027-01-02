# Discord 서버와 봇 연결하기

봇 프로그램과 사이트는 준비가 끝났습니다. 아래 네 단계만 직접 해 주세요. 모두 휴대폰으로 할 수 있고, 비용은 들지 않습니다.
화면이 좁아서 메뉴가 안 보이면 브라우저 메뉴에서 **데스크톱 사이트**를 켜 주세요.

## 1. 데이터베이스 준비하기

[Supabase SQL Editor](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/sql/new)를 열고, 아래 내용을 복사해서 붙여 넣은 뒤 **Run**을 누릅니다. 로그인을 연결할 때 쓴 SQL과 같고, 지금까지의 데이터는 그대로 남습니다.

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

**준비가 끝났어요**가 나오면 성공입니다. 도중에 확인 창이 뜨면 계속 진행해 주세요.

## 2. 봇 토큰을 Supabase에 넣기

1. [Discord 개발자 포털](https://discord.com/developers/applications)에서 로그인에 쓰는 애플리케이션을 엽니다. **Bot** 메뉴에서 **Reset Token**을 누르고, 새로 나온 값을 복사합니다.
2. 바로 [Supabase의 Secrets 화면](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/functions/secrets)을 열어 아래처럼 입력하고 **Save**를 누릅니다.
   - Key(이름): `DISCORD_BOT_TOKEN`
   - Value(값): 방금 복사한 토큰

> **토큰은 이 화면에만 넣으세요.** 대화나 저장소에 올리면 안 됩니다. 토큰을 아는 사람은 봇을 마음대로 조종할 수 있습니다. 토큰이 유출됐다면 **Reset Token**을 다시 눌러 주세요. 예전 토큰은 바로 쓸 수 없게 됩니다.

## 3. 봇 올리기

1. [Supabase의 Edge Functions](https://supabase.com/dashboard/project/fkrihnlvmctquzxpvyxo/functions)에서 **Deploy a new function → Via Editor**를 누릅니다.
2. 편집 칸에 미리 적혀 있는 내용을 **모두 지우고** 아래 한 줄만 붙여 넣습니다.

```ts
import 'https://raw.githubusercontent.com/PIPP9/prime_gacha/73c4f259a7b0ee0a90e67e4339725193931acb98/bot/main.js';
```

3. 함수 이름을 `bot`으로 바꾸고 **Deploy function**을 누릅니다. 30초쯤 걸립니다.
4. 만들어진 `bot`을 열고 **Details**(또는 Settings)에서 이름에 **JWT**가 들어간 스위치(Verify JWT)를 **끄고** 저장합니다. 이 스위치가 켜져 있으면 Supabase에 로그인한 사람만 봇에 접속할 수 있어서, Discord의 요청이 봇에 닿지 않습니다. 꺼도 괜찮은 이유는 봇이 Discord의 서명을 직접 확인하기 때문입니다.

## 4. 서버를 만들고 봇 초대하기

1. Discord 앱의 서버 목록에서 **서버 추가하기(+)** 를 누르고 새 서버를 만듭니다. 이미 있는 서버를 써도 됩니다.
2. [봇의 주소](https://fkrihnlvmctquzxpvyxo.supabase.co/functions/v1/bot)를 엽니다. 봇이 명령어를 등록한 뒤, 서버를 고르는 Discord 화면으로 넘어갑니다. 방금 만든 서버를 고르고, 권한을 모두 켠 상태로 승인합니다.
3. 그 서버의 아무 채널에서나 `/설치`를 입력합니다. 1분쯤 지나면 채널과 역할이 생깁니다.
4. `/운영 현황`을 입력해서 **자동 소식**이 켜짐으로 나오면 모두 끝났습니다.

`/설치`를 쓰면 사이트 설정에 이 서버로 들어오는 버튼이 생겨서 누구나 들어올 수 있습니다. 아직 공개하고 싶지 않다면 `/설치 바로가기:False`를 쓰고, 준비가 되면 `/설치`를 다시 써 주세요.

## 잘 안 될 때

| 보이는 것 | 할 일 |
|---|---|
| 봇의 주소에 `Missing authorization header`나 `401`이 나옴 | JWT 스위치가 켜져 있습니다. 3번의 4단계처럼 끄고 저장해 주세요. |
| 봇의 주소에 `Requested function was not found`가 나옴 | 함수 이름이 `bot`이 아닙니다. Edge Functions에서 만든 함수를 열고, 거기에 나오는 주소를 대신 열어 주세요. |
| `봇 토큰이 아직 없어요`, `봇 토큰이 올바르지 않아요` | 2번을 다시 하고 1~2분 뒤에 봇의 주소를 열어 주세요. |
| 봇의 주소가 빈 오류 화면(페이지가 작동하지 않습니다)으로 나옴 | 1번의 SQL을 다시 실행하고, 1분 뒤에 봇의 주소를 열어 주세요. |
| `데이터베이스가 아직 준비되지 않았어요` | 1번의 SQL을 다시 실행해 주세요. |
| **Deploy function**을 눌렀는데 오류가 나옴 | 오류 내용을 그대로 알려 주세요. 다른 방법을 준비하겠습니다. |
| `/설치`가 안 보임 | Discord 앱을 껐다가 켜 보세요. 그래도 안 보이면 봇의 주소를 한 번 더 열어 주세요. |
| `봇 주인만 쓸 수 있어요` | 애플리케이션을 만든 Discord 계정으로 써야 합니다. |
| `/운영 현황`에 `봇을 깨우지 못했어요 (401)`이 나옴 | JWT 스위치가 켜져 있습니다. 3번의 4단계처럼 끄고 저장해 주세요. |
| 특이점을 획득했는데 알림이 없음 | 사이트에 Discord로 로그인하지 않았거나, 이 서버에 없거나, `/설정`에서 기록 공개를 끈 유저는 알리지 않습니다. `/운영 현황`의 자동 소식에서 마지막 결과를 볼 수 있습니다. |
| `/운영 현황`에 자동 소식이 꺼짐으로 나옴 | 1번의 SQL을 다시 실행해 주세요. |

## 명령어

| 누구나 | |
|---|---|
| `/뽑기` `/출석` `/업적` | 사이트와 같은 계정으로 소수를 뽑고 보상을 받습니다. |
| `/기록` `/도감` `/소수` `/대표` | 보유한 소수를 보고, 소수 하나를 자세히 찾아보고, 대표 소수를 설정합니다. |
| `/대전모집` | 대전-모집 채널에 상대를 찾는 글을 올립니다. 알림은 `/설정`에서 켠 유저에게만, 10분에 한 번까지 갑니다. |
| `/문의` | 운영자만 보는 유저-문의 채널로 보냅니다. 운영자가 **답하기**를 누르면 봇이 DM으로 전합니다. |
| `/설정` | 기록을 공개할지, 공지 알림과 대전 알림을 받을지 정합니다. |

| 운영자 | |
|---|---|
| `/운영 현황` | 유저 수(게스트 포함), 뽑기 횟수, 저장 공간, 자동 소식 상태 |
| `/운영 유저` | 유저 한 명의 기록과 점검 결과, 그 유저에게 한 운영 기록 |
| `/운영 서버점검` | 채널과 역할의 권한이 권장 설정과 다른 곳을 보여 줍니다. 봇 주인이 버튼을 누르면 모두, 또는 고른 것만 맞춥니다. 누르기 전에는 아무것도 바뀌지 않습니다. |
| `/운영 점검` | 데이터가 이상한 계정을 찾습니다. 자동으로 제한하지는 않습니다. |
| `/운영 내역` | 유저의 광자가 언제 왜 늘고 줄었는지 봅니다. |
| `/운영 광자` `/운영 선물` | 한 명에게 지급하거나 회수하기, 모든 유저에게 지급하기 |
| `/운영 제한` `/운영 제한해제` | 뽑기와 보상 받기를 제한하거나 풀기 |
| `/운영 규칙` | 서버 규칙을 미리 보고, 고치고, 처음-오셨다면에 올립니다. 봇 주인만 올릴 수 있습니다. |
| `/운영 공지` `/운영 공지내리기` | Discord와 사이트에 공지 올리기, 사이트에서 내리기 |
| `/운영 기록` | 운영자가 한 일 |

- 운영자를 늘리려면 그 사람에게 `/설치`가 만든 **운영자** 역할을 주세요.
- 채널과 역할의 이름, 순서, 색, 권한은 마음대로 바꿔도 됩니다. `/설치`를 다시 써도 바꾼 것은 그대로 두고, 지워진 것만 다시 만듭니다.
- **오래 쓰지 않으면:** 무료 Supabase 프로젝트는 1주일쯤 거의 쓰지 않으면 자동으로 멈춥니다. 그러면 사이트 로그인과 봇도 함께 멈추고, Supabase 대시보드에서 다시 켜면 데이터까지 그대로 돌아옵니다.

## 봇을 새로 고칠 때

봇의 코드가 바뀌면 3번의 한 줄도 바뀝니다. Edge Functions에서 `bot`을 열고 그 줄을 새 줄로 바꾼 뒤 **Deploy updates**를 누릅니다. 그다음 [봇의 주소](https://fkrihnlvmctquzxpvyxo.supabase.co/functions/v1/bot)를 한 번 열어야 새 명령어가 등록됩니다. `401`이 나오면 JWT 스위치를 다시 꺼 주세요. 환영 글과 채널 설명을 바꾸거나, 새로 생긴 채널(대전-모집, 유저-문의)과 역할을 만들려면 서버에서 `/설치`를 한 번 더 쓰고, 권한은 `/운영 서버점검`에서 확인해 주세요. 이미 있는 채널과 역할은 그대로 둡니다.

**데이터베이스의 SQL도 함께 바뀌었으면 봇이 먼저입니다.** 봇을 새로 올리고(대전의 심판 `battle`도 바뀌었으면 같은 화면에서 함께, [안내](ONLINE_BATTLE.md)), 봇의 주소를 열고, `/설치`까지 쓴 다음에 SQL을 실행해 주세요. [게스트](GUEST.md)의 로그인 설정 두 개는 맨 마지막입니다. 새 봇은 예전 데이터베이스에서도 그대로 움직이지만, 예전 봇은 새로 생긴 등급(무한)의 결과를 보여 주지 못합니다.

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
