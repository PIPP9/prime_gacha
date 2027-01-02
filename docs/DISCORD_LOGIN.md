# Discord 로그인 연결하기

사이트 코드는 이미 준비되어 있습니다. 아래 계정 작업은 직접 하셔야 하고, 휴대폰 브라우저로 모두 할 수 있습니다.
화면이 좁아 메뉴가 안 보이면 브라우저 메뉴에서 **데스크톱 사이트**를 켜 주세요.

## 왜 Supabase인가요

GitHub Pages는 파일만 보여 주기 때문에 로그인에 필요한 비밀 키를 보관할 수 없습니다. 그래서 작은 서버가 따로 필요합니다.

| | Supabase (선택) | Firebase |
|---|---|---|
| Discord 로그인 | 기본으로 지원하고, 설정 화면에 키만 넣으면 됨 | 기본 지원 목록에 없음. 직접 만든 서버 함수로 연결해야 함 |
| 뽑기를 서버에서 계산 | 데이터베이스 함수로 가능하고 추가 요금 없음 | 서버 함수를 따로 만들어야 함 |
| 무료 한도 (2027-01-01 공식 요금 페이지) | 월 활성 사용자 50,000명, 데이터베이스 500MB, 전송 5GB, 프로젝트 2개 | 이번에는 비교하지 않음 |
| 주의할 점 | 무료 프로젝트는 **1주일 동안 쓰지 않으면 멈춤**. 대시보드에서 다시 켜야 함 | |
| Discord 봇 | 같은 데이터베이스의 `profiles.discord_id`로 유저를 찾을 수 있음 | |

## 순서

### 1. Supabase 프로젝트 만들기
1. https://supabase.com 에서 **Start your project**로 가입하고 **New project**를 누릅니다.
2. 이름은 `prime-gacha`, 지역은 **Northeast Asia (Seoul)** 을 고릅니다. 데이터베이스 비밀번호는 본인만 아는 곳에 보관합니다.
3. 왼쪽 메뉴의 **SQL Editor**에서 새 쿼리를 열고, 아래 짧은 SQL을 복사해 붙여 넣은 뒤 **Run**을 누릅니다.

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

4. 결과에 **준비가 끝났어요**와 함께 소수와 특징의 개수가 나오면 성공입니다. 여러 번 실행해도 괜찮고, 유저 데이터는 지워지지 않습니다.

Supabase의 `http` 기능을 켜서, 이 저장소의 [`schema.sql`](../backend/schema.sql)을 서버가 직접 받아 실행합니다. 지우는 문장이나 RLS를 알리는 확인 창이 나오면 계속 진행해도 됩니다.

<details>
<summary><b>파일을 받지 못했어요</b>가 나오거나 <code>http</code>를 켤 수 없을 때</summary>

잠시 후 한 번 더 실행해 보세요. 그래도 안 되면 [`schema.sql` 원문](https://raw.githubusercontent.com/PIPP9/prime_gacha/main/backend/schema.sql)을 열어 **전체 선택**으로 복사하고, 새 쿼리에 붙여 넣어 **Run**을 누릅니다. 결과는 같습니다. 약 80KB라서 휴대폰에서는 느릴 수 있으니, 되도록 위의 짧은 SQL을 쓰세요. 결과가 나오지 않으면 복사가 중간에 끊긴 것이니 처음부터 다시 붙여 넣으세요.

</details>

### 2. Discord 애플리케이션 만들기
1. https://discord.com/developers/applications 에 로그인하고 **New Application**을 눌러 이름을 정합니다. 나중에 봇도 이 애플리케이션에 붙입니다.
2. **OAuth2** 메뉴에서 **Client ID**를 복사하고, **Client Secret** 아래의 **Reset Secret**을 눌러 나온 값을 복사합니다. 다시 누르면 전에 받은 값은 쓸 수 없게 되니, 그때는 새 값을 넣어 주세요.
3. Supabase의 **Authentication → Sign In / Providers → Discord**를 열면 **Callback URL**이 있습니다. 그 주소를 복사해 Discord의 **OAuth2 → Redirects → Add Redirect**에 넣고 **Save Changes**를 누릅니다.

### 3. 둘을 연결하기
1. Supabase의 Discord 설정에서 **Discord Enabled**를 켜고, 방금 복사한 Client ID와 Client Secret을 넣고 **Save**를 누릅니다.
2. **Authentication → URL Configuration**에서 **Site URL**과 **Redirect URLs**에 모두 `https://pipp9.github.io/prime_gacha/` 를 넣습니다.

3. 같은 **Sign In / Providers**에서 **Email**은 끕니다. 이 게임은 게스트와 Discord 계정만 사용하므로, 켜 두면 쓰지 않는 계정이 쌓일 수 있습니다.

### 4. 공개 값 두 개 알려 주기
Supabase 프로젝트 화면 위쪽의 **Connect**를 누르면 아래 두 가지가 함께 나옵니다. 휴대폰에서는 **Framework**와 **Next.js**가 골라진 그대로 두고 화면을 아래로 내리면, `.env.local` 칸에 있습니다. 이 둘만 알려 주세요. 두 줄을 통째로 보내도 됩니다. `js/config.js`에 들어가며, 공개되어도 되는 값입니다.

- 프로젝트 주소: `NEXT_PUBLIC_SUPABASE_URL=` 뒤의 `https://….supabase.co`
- **Publishable key**: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` 뒤의, `sb_publishable_…` 로 시작하는 키. 보이지 않으면 **Settings → API Keys**에서 확인하고, 아직 없으면 거기서 먼저 만듭니다.

> **절대 보내거나 저장소에 올리면 안 되는 것:** Discord Client Secret, Supabase의 `sb_secret_…` 키와 데이터베이스 비밀번호. Client Secret은 3번의 Supabase 화면에만 넣습니다.

## 코드가 하는 일

- `js/storage/cloud.js`: PKCE 방식으로 로그인하고, 만료된 로그인을 자동으로 갱신합니다. 설정이 비어 있으면 로그인 버튼을 아예 만들지 않습니다.
- `js/core/store.js`: 뽑기, 광자, 출석, 업적을 서버에 요청하고 결과를 받습니다. 로그인하지 않은 유저는 게스트가 되고([GUEST.md](GUEST.md)), 게스트를 쓸 수 없을 때만 이 기기에서 계산하는 체험이 됩니다.
- `backend/schema.sql`: 그 계산을 하는 서버입니다. 브라우저는 표를 직접 읽거나 고칠 수 없고 정해진 함수 몇 개만 부를 수 있어서, 개발자 도구로 데이터를 고칠 수 없습니다. 광자가 바뀐 이유는 내역에 남고, 너무 잦은 요청은 거절합니다. Discord 봇도 같은 데이터를 씁니다.

## 알아 둘 점

- **체험 데이터는 계정으로 옮겨지지 않습니다.** 기기에서 누구나 고칠 수 있기 때문입니다. 서버에 저장된 게스트 데이터는 계정에 그대로 연동됩니다.
- **Discord 계정 하나에 게임 계정도 하나입니다.** 이메일 등 다른 방법으로 만든 계정은 서버에서 받지 않습니다.
- **출석은 한국 시각 자정에 초기화됩니다.**
- **특징이나 규칙을 고친 뒤에는** 1번의 짧은 SQL을 SQL Editor에서 한 번 더 실행해야 서버의 등급도 바뀝니다. 유저 데이터는 그대로 남습니다.

## 참고한 공식 문서
- https://docs.discord.com/developers/topics/oauth2
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/auth/social-login/auth-discord
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/database/extensions/http
- https://supabase.com/docs/pricing
- https://firebase.google.com/docs/auth/web/openid-connect
