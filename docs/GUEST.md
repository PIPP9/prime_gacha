# 게스트 켜기

로그인하지 않아도 데이터가 서버에 저장되고, Discord로 로그인하면 그 데이터로 계속할 수 있습니다.
아래 두 단계를 마치면 사이트에서 게스트가 자동으로 켜집니다. 그 전까지는 지금처럼 체험으로 표시됩니다. 휴대폰으로 모두 할 수 있습니다.

> **봇과 심판을 함께 새로 올리는 날이라면 그쪽이 먼저입니다.** `bot`과 `battle`의 한 줄을 바꾸고, 봇의 주소를 연 뒤 `/설치`를 쓰고, 그다음 아래 두 단계를 하면 됩니다. ([봇](DISCORD_BOT.md), [심판](ONLINE_BATTLE.md))

## 1. 짧은 SQL 다시 실행하기

[SQL Editor](https://supabase.com/dashboard/project/_/sql/new)를 열고, 프로젝트를 고르는 화면이 나오면 `prime-gacha`를 고릅니다. 아래를 붙여 넣고 **Run**을 누릅니다. 전에 실행한 것과 같은 SQL이고, 유저 데이터는 지워지지 않습니다.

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

**준비가 끝났어요**와 함께 소수와 특징의 개수가 나오면 성공입니다.

## 2. 로그인 설정 두 개 켜기

[Authentication의 Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers)를 열고 아래 두 개를 켠 뒤 **Save changes**를 누릅니다.

- **Allow anonymous sign-ins**: 게스트를 만들 수 있게 합니다.
- **Allow manual linking**: 게스트 데이터를 Discord 계정에 연동할 수 있게 합니다. 꺼져 있으면 게스트가 로그인해도 데이터가 옮겨지지 않습니다.

**CAPTCHA**를 켜라는 안내가 나와도 켜지 않아도 됩니다. 켜려면 사이트 코드도 바꿔야 하고, 게스트를 무제한으로 만드는 것은 이미 아래 방법으로 막고 있습니다.

같은 화면의 **Email**은 꺼 두는 편이 좋습니다. 이 게임은 게스트와 Discord 로그인만 사용합니다.

## 게스트는 이렇게 작동합니다

- **만들어지는 때:** 처음 뽑거나 출석할 때 만들어집니다. 사이트를 둘러보기만 하면 만들어지지 않습니다.
- **로그인과 같은 점:** 뽑기, 출석, 업적, 강화, 덱, 연습 대전은 로그인한 유저와 똑같이 서버에서 계산합니다.
- **로그인과 다른 점:** 온라인 대전은 Discord로 로그인해야 할 수 있습니다. 서버에서도 확인합니다.
- **기기를 구분하는 방법:** 브라우저마다 저장된 로그인 키로 구분합니다. IP 주소는 자주 바뀌고 여러 사람이 함께 쓰기도 하며, 기기의 MAC 주소는 브라우저에서 알 수 없습니다. 방문 기록과 쿠키를 지우면 키도 사라져서 게스트 데이터를 다시 불러올 수 없습니다.
- **Discord로 로그인하면:** 처음 쓰는 Discord 계정이면 게스트 데이터가 그대로 연동됩니다. 이미 데이터가 있는 계정이면 먼저 물어봅니다. 계정을 바꾸면 게스트 데이터는 그 브라우저에 보관되고, 로그아웃하면 다시 불러옵니다. 두 데이터를 합치지는 않습니다.
- **예전 체험 데이터:** 기기에서 누구나 고칠 수 있었으므로 게스트나 계정으로 옮기지 않습니다. 체험하던 사람에게는 게스트로 새로 시작할지, 체험을 계속할지 먼저 물어봅니다.
- **서버의 답이 늦으면:** 몇 초 기다린 뒤 다시 연결할지, 이 기기에서 체험할지 고르게 합니다. 고르기 전에는 뽑히지 않습니다.

## 게스트를 너무 많이 만드는 것 막기

- Supabase는 IP 주소 하나에서 한 시간에 30번까지만 게스트를 만들게 합니다.
- 게임 서버는 IP 주소 하나에서 하루 10명, 전체 하루 1,000명까지만 새 게스트를 받습니다. 넘으면 Discord로 로그인하도록 안내합니다. IP 주소는 알아볼 수 없게 바꿔서 저장하고 다음 날 지웁니다.
- 로그인한 유저와 이미 만들어진 게스트는 이 제한을 받지 않습니다.

## 무료 범위

Supabase의 무료 범위는 월 접속자 50,000명, 데이터베이스 500MB입니다. 처음 받은 광자를 다 쓴 게스트 한 명이 약 34KB를 쓰므로, 10,000명이면 약 340MB입니다. 오래 접속하지 않은 게스트를 지우는 기능은 아직 없습니다.

## 참고한 공식 문서
- https://supabase.com/docs/guides/auth/auth-anonymous
- https://supabase.com/docs/guides/auth/auth-identity-linking
- https://supabase.com/docs/guides/auth/general-configuration
- https://supabase.com/docs/guides/auth/rate-limits
- https://supabase.com/docs/guides/auth/sessions
- https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users
