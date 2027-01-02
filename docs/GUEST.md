# 게스트 켜기

로그인하지 않아도 기록이 서버에 남고, Discord로 로그인하면 그 기록이 그대로 이어집니다.
아래 두 가지를 하면 사이트가 스스로 알아차리고 게스트를 켭니다. 그 전까지는 지금처럼 체험으로 보입니다. 휴대폰으로 모두 할 수 있습니다.

## 1. 짧은 SQL 다시 실행하기

[SQL Editor](https://supabase.com/dashboard/project/_/sql/new)를 열고, 프로젝트를 고르는 화면이 나오면 `prime-gacha`를 고릅니다. 아래를 붙여 넣고 **Run**을 누릅니다. 전에 실행한 것과 같고, 기록은 지워지지 않습니다.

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

**준비가 끝났어요**와 소수 9695, 특징 271이 나오면 된 것입니다.

## 2. 로그인 설정 두 개 켜기

[Authentication의 Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers)를 열고 두 개를 켠 뒤 **Save changes**를 누릅니다.

- **Allow anonymous sign-ins**: 게스트를 만들 수 있게 합니다.
- **Allow manual linking**: 게스트의 기록에 Discord를 붙일 수 있게 합니다. 이것이 꺼져 있으면 게스트가 로그인할 때 기록이 이어지지 않습니다.

**CAPTCHA**를 권하는 글이 나오면 켜지 않아도 됩니다. 켜려면 사이트도 함께 고쳐야 하고, 게스트가 마구 생기는 것은 아래처럼 이미 막고 있습니다.

같은 화면의 **Email**은 꺼 두는 편이 좋습니다. 게임은 게스트와 Discord만 받습니다.

## 어떻게 움직이나요

- **언제 생기나요:** 사이트를 구경만 하면 아무것도 생기지 않습니다. 처음 뽑거나 출석할 때 생깁니다.
- **무엇이 같나요:** 뽑기, 출석, 업적, 강화, 덱, 연습 대전은 로그인한 사람과 규칙도 계산하는 곳도 같습니다.
- **무엇이 다른가요:** 온라인 대전은 Discord로 로그인해야 합니다. 서버도 이를 확인합니다.
- **기기를 어떻게 알아보나요:** 브라우저마다 하나씩 가진 열쇠로 알아봅니다. 인터넷 주소(IP)는 자주 바뀌고 여럿이 함께 쓰며, 기기 주소는 브라우저가 알려 주지 않습니다. 그래서 방문 기록과 쿠키를 지우면 게스트 기록을 찾을 수 없습니다.
- **Discord로 로그인하면:** 그 Discord 계정이 처음이면 게스트의 기록이 그대로 그 사람의 것이 됩니다. 이미 기록이 있는 계정이면 먼저 물어보고, 바꾸면 게스트 기록은 그 브라우저에 맡아 두었다가 로그아웃할 때 다시 보여 줍니다. 두 기록을 합치지는 않습니다.
- **예전 체험 기록:** 누구나 고칠 수 있던 것이라 이어지지 않습니다.

## 마구 만드는 것 막기

- Supabase가 한 주소에서 한 시간에 30번까지만 받습니다.
- 서버 함수가 한 주소에서 하루 10명, 모두 합쳐 하루 1,000명까지만 새로 받습니다. 넘으면 Discord로 로그인하라고 알려 줍니다. 주소는 알아볼 수 없게 섞어서 적고 다음 날 지웁니다.
- 로그인한 사람과 이미 있는 게스트는 이 제한을 받지 않습니다.

## 무료 범위

Supabase의 무료 범위는 한 달에 접속한 사람 50,000명, 데이터베이스 500MB입니다. 처음 받은 광자를 다 쓴 게스트 한 명이 약 34KB를 쓰므로, 10,000명이면 약 340MB입니다. 오래 오지 않은 게스트를 지우는 기능은 아직 없습니다.

## 참고한 공식 문서
- https://supabase.com/docs/guides/auth/auth-anonymous
- https://supabase.com/docs/guides/auth/auth-identity-linking
- https://supabase.com/docs/guides/auth/general-configuration
- https://supabase.com/docs/guides/auth/rate-limits
- https://supabase.com/docs/guides/auth/sessions
- https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users
