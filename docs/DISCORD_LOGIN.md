# Discord 로그인 연결하기

사이트 코드는 이미 준비되어 있습니다. 아래 계정 작업은 직접 하셔야 하고, 휴대폰 브라우저로 모두 할 수 있습니다.
화면이 좁아 메뉴가 안 보이면 브라우저 메뉴에서 **데스크톱 사이트**를 켜 주세요.

## 왜 Supabase인가요

GitHub Pages는 파일만 보여 주는 곳이라 로그인 비밀 키를 둘 곳이 없습니다. 그래서 바깥에 작은 서버가 하나 필요합니다.

| | Supabase (선택) | Firebase |
|---|---|---|
| Discord 로그인 | 기본으로 지원하고, 설정 화면에 키만 넣으면 됨 | 기본 지원 목록에 없음. 직접 만든 서버 함수로 연결해야 함 |
| 데이터 잠금 | 사람마다 자기 줄만 읽고 쓰게 데이터베이스가 막음 | 규칙으로 가능 |
| 무료 한도 (2027-01-01 공식 요금 페이지) | 월 활성 사용자 50,000명, 데이터베이스 500MB, 전송 5GB, 프로젝트 2개 | 이번에는 비교하지 않음 |
| 주의할 점 | 무료 프로젝트는 **1주일 동안 쓰지 않으면 멈춤**. 대시보드에서 다시 켜야 함 | |
| 나중의 봇 | 같은 데이터베이스의 `profiles.discord_id`로 사람을 찾으면 됨 | |

## 순서

### 1. Supabase 프로젝트 만들기
1. https://supabase.com 에서 가입하고 **New project**를 누릅니다.
2. 이름은 `prime-gacha`, 지역은 **Northeast Asia (Seoul)** 을 고릅니다. 데이터베이스 비밀번호는 본인만 아는 곳에 보관합니다.
3. 왼쪽 메뉴의 **SQL Editor**를 열고, 이 저장소의 [`backend/schema.sql`](../backend/schema.sql) 내용을 전부 붙여 넣은 뒤 **Run**을 누릅니다.

### 2. Discord 애플리케이션 만들기
1. https://discord.com/developers 에서 **New Application**을 누르고 이름을 정합니다. 나중에 봇도 이 애플리케이션에 붙입니다.
2. **OAuth2** 메뉴에서 **Client ID**를 복사하고, **Client Secret**을 새로 만들어 복사합니다.
3. Supabase의 **Authentication → Sign In / Providers → Discord**를 열면 **Callback URL**이 있습니다. 그 주소를 복사해 Discord의 **OAuth2 → Redirects → Add Redirect**에 넣고 **Save Changes**를 누릅니다.

### 3. 둘을 연결하기
1. Supabase의 Discord 설정에서 **Discord enabled**를 켜고, 방금 복사한 Client ID와 Client Secret을 넣고 **Save**를 누릅니다.
2. **Authentication → URL Configuration**에서 **Site URL**과 **Redirect URLs**에 모두 `https://pipp9.github.io/prime_gacha/` 를 넣습니다.

### 4. 공개 값 두 개 알려 주기
Supabase의 **Project Settings → API Keys**에서 아래 두 가지만 알려 주세요. `js/config.js`에 들어가며, 공개되어도 되는 값입니다.

- 프로젝트 주소: `https://….supabase.co`
- **Publishable key**: `sb_publishable_…` 로 시작하는 키

> **절대 보내거나 저장소에 올리면 안 되는 것:** Discord Client Secret, Supabase의 `sb_secret_…` 키와 데이터베이스 비밀번호. Client Secret은 3번의 Supabase 화면에만 넣습니다.

## 코드가 하는 일

- `js/storage/cloud.js`: PKCE 방식으로 로그인하고, 만료된 로그인을 스스로 갱신합니다. 설정이 비어 있으면 로그인 단추를 아예 만들지 않습니다.
- `js/storage/keeper.js`: 게임이 저장을 부탁하면 기기에는 바로, 계정에는 4초 묶음으로 저장합니다. 두 기기의 기록이 다르면 무엇을 이어 갈지 물어봅니다.
- `backend/schema.sql`: 사람마다 자기 줄만 읽고 쓸 수 있게 잠그고, 판 번호를 비교해 서로 덮어쓰는 일을 막습니다.

## 알아 둘 한계

지금은 뽑기 결과를 브라우저가 정합니다. 개발자 도구를 쓰면 자기 기록을 고칠 수 있습니다. 순위표나 교환처럼 다른 사람과 견주는 기능을 넣을 때는 뽑기와 광자 계산을 서버 함수로 옮겨야 합니다. 규칙이 `js/core/gacha.js` 한곳에 모여 있어 옮기기 쉽습니다.

## 참고한 공식 문서
- https://supabase.com/docs/guides/auth/social-login/auth-discord
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/pricing
- https://firebase.google.com/docs/auth/web/openid-connect
