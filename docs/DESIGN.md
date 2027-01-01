# 소수 가챠 설계 노트

기획에 정해지지 않은 부분은 아래 기본값으로 만들었습니다. 괄호 안 파일을 고치면 바뀝니다.

## 1. 희소성과 등급

- **뽑기 대상:** 10만 미만의 모든 소수 9,592개와, 이야기가 있는 큰 소수 103개. 모두 9,695개입니다.
- **가중치:** `10 × log₂(전체 소수 수 ÷ 그 특징을 가진 소수 수)`를 반올림한 값. 절반이 가진 특징은 10, 단 하나만 가진 특징은 132입니다.
- **희소성 값:** 그 소수가 가진 모든 특징의 가중치를 더한 값.
- 가중치와 등급은 손으로 정하지 않습니다. `tools/build-data.mjs`가 전부 세어서 계산합니다.

| 등급 | 희소성 값 | 소수 수 | 비율 | 뽑기 확률 | 중복 시 광자 |
|---|---|---|---|---|---|
| 파편 | 0 ~ 126 | 5,015 | 51.73% | 47% | 10 |
| 결정 | 127 ~ 178 | 2,748 | 28.34% | 31% | 20 |
| 프리즘 | 179 ~ 240 | 1,127 | 11.62% | 13% | 50 |
| 광휘 | 241 ~ 330 | 470 | 4.85% | 7% | 130 |
| 성좌 | 331 ~ 502 | 238 | 2.45% | 1.7% | 500 |
| 특이점 | 503 이상 | 97 | 1.00% | 0.3% | 2,000 |

기준값(127, 179, 241, 331, 503)과 결정의 면 수(2, 3, 5, 7, 11, 13)도 모두 소수입니다. (`js/core/grades.js`)

### 특징
- **무리 특징 90가지** (`tools/features.mjs`): 숫자의 생김새, 이웃과의 거리, 수의 혈통, 생활 속의 수. 계산식으로 판정합니다.
- **이야기 181가지** (`tools/stories.mjs`): 기념일, 역사의 해, 널리 알려진 수, 기록. 해당하는 소수가 하나뿐이라 가중치가 가장 높습니다.
- 10만이 넘는 수는 순번이나 행운수처럼 계산 범위를 벗어나는 특징을 달지 않습니다. 그래서 유명한 큰 수라도 성좌에 머무는 경우가 있습니다.
- `지나온 해`는 2027년까지입니다. 다음 소수 해는 2029년입니다.

## 2. 뽑기와 재화 (`js/core/gacha.js`, `js/core/store.js`)

- 1회 100광자, 11연 1,000광자. 11연에는 프리즘 이상이 하나 이상 나옵니다.
- 천장: 성좌 이상 61회, 특이점 211회. 천장을 포함한 실제 확률은 성좌 약 2.3%, 특이점 약 0.7%입니다 (30만 번 모의 뽑기).
- 같은 등급 안에서는 모든 소수가 같은 확률입니다. 난수는 브라우저의 암호용 난수를 씁니다.
- 광자: 1초에 1씩 차고 6,000에서 멈춤. 시작할 때 5,000. 출석 3,000 (여덟 자리 날짜가 소수인 날은 두 배). 업적 23개.
- 결제 기능은 없습니다.

## 3. 화면

- **구조:** 빌드 없는 ES 모듈. `index.html` 하나가 기기를 보고 `js/ui/mobile`과 `css/mobile.css`, 또는 `js/ui/pc`와 `css/pc.css` 가운데 하나만 불러옵니다. 반응형 하나가 아니라 배치, 조작, 카메라 구도가 서로 다른 두 레이아웃입니다.
- **모바일:** 세로 화면, 아래쪽 탭과 큰 뽑기 단추, 끌어내려 닫는 시트, 기울기 반응.
- **PC:** 왼쪽 메뉴, 가운데 무대, 오른쪽 정보판, 3단 도감, 마우스를 따라 흐르는 빛, 단축키(1~5, Q, W, /, Enter, Esc).
- 주소 뒤에 `?view=mobile` 또는 `?view=pc`를 붙이면 강제로 볼 수 있고, 설정에서도 바꿀 수 있습니다.
- **무대** (`js/stage`): WebGL2로 직접 그립니다. 굴절과 분산이 있는 유리 결정, 961칸 숫자판, 빛 번짐과 굴절 고리 후처리. 프레임이 느리면 해상도를 스스로 낮춥니다. 처음에 작은 그림을 그려 보고 검거나 비어 있으면, 또는 그래픽 장치가 끊겨 돌아오지 않으면 2D 무대로 바뀝니다. 설정의 `무대 상태`에 어떤 무대가 도는지 나오고, 주소 뒤에 `?stage=flat`을 붙이면 2D 무대를 볼 수 있습니다.
- **뽑기 연출:** 1부터 961까지 나선(울람 나선)으로 놓인 숫자판을 실제 에라토스테네스의 체로 거릅니다. 화면의 남은 수는 진짜로 센 값이고, 마지막에 소수 162개가 남습니다. 그 빛이 결정에 모여 등급만큼 면이 늘어난 뒤 터집니다.
- **성좌 이상의 봉인:** 터지기 직전에 등급의 변 수(11, 13)만큼 선이 하나씩 이어져 결정을 에워싼 뒤 조여듭니다. 특이점은 안쪽에 {13/5} 별이 함께 그려집니다.
- **미리 보기와 다시 보기:** `확률과 규칙`에서 등급별 연출을 미리 볼 수 있습니다(기록에 남지 않음). 만난 소수는 상세 정보에서 다시 볼 수 있습니다.
- **대표 소수:** 만난 소수 하나를 세우면 첫 화면의 결정이 그 등급의 모양과 빛깔을 띱니다.
- **소수 달력:** 보상 화면에서 열며, 월과 일을 이어 읽은 수가 소수인 59일을 보여 줍니다.
- **소수 카드:** 만난 소수를 1080×1350 그림으로 만듭니다. 기기 안에서만 그립니다(`js/ui/common/card.js`).
- **닫기:** Esc와 휴대폰의 뒤로 가기는 늘 맨 위의 화면 하나만 닫습니다(`js/ui/common/layers.js`). 연출 중에는 건너뜁니다.
- 움직임 줄이기를 켜면 번쩍임과 긴 연출이 사라집니다.
- 그림과 소리는 모두 코드로 만들었습니다. 글꼴은 Chakra Petch와 IBM Plex Sans KR(SIL OFL)에서 필요한 글자만 덜어 이름을 바꿔 씁니다.

## 4. 저장

- **손님:** `Store`가 이 기기에서 계산하고 `LocalSave`에 저장합니다.
- **로그인한 사람:** `Store`가 `Cloud.call`로 서버 함수를 부르고, 서버가 뽑은 결과를 받아 보여 줍니다. 규칙은 `backend/schema.src.sql`에 있고, 숫자와 소수 목록은 `js/core`와 `data/primes.json`에서 가져옵니다.
- 뽑기 요청에는 열쇠가 하나씩 붙습니다. 답을 받기 전에 연결이 끊겨도 광자가 두 번 줄지 않고, 못 본 결과를 다음에 이어서 봅니다.
- 계정을 켜는 방법은 [DISCORD_LOGIN.md](DISCORD_LOGIN.md)를 보세요.

저장 데이터는 소수를 번호가 아니라 수 자체로 적으므로, 나중에 소수나 특징이 늘어도 기록이 유지됩니다.

## 5. 사실 확인

- 특징 27가지의 목록을 공개된 소수 목록([List of prime numbers](https://www.wikiwand.com/en/List_of_prime_numbers))과 자동으로 대조합니다. (`tests/data.test.mjs`)
- "하나뿐"이라고 소개한 성질과 이야기 속 곱셈은 테스트가 직접 계산합니다.
- 국가기념일 날짜: [행정안전부](https://www.mois.go.kr/chd/sub/a05/feteDay/screen.do)
- 가장 큰 소수: [Largest known prime number](https://en.wikipedia.org/wiki/Largest_known_prime_number), 기록의 역사: [t5k.org](https://t5k.org/notes/by_year.html)
- 셸던 소수: [Pomerance·Spicer](https://math.dartmouth.edu/~carlp/sheldon022119.pdf), 벨페고르의 소수: [Wikipedia](https://en.wikipedia.org/wiki/Belphegor%27s_prime)
- 디스코드 공개일: [Wikipedia](https://en.wikipedia.org/wiki/Discord), 에베레스트 높이: [Al Jazeera](https://www.aljazeera.com/news/2020/12/8/mt-everest-nepal-china-announce-revised-height-at-8848-metres)
- 기상콜센터 131: [기상청](https://www.weather.go.kr/kma/citizen/minwon_03.jsp), 대동여지도: [한국민족문화대백과사전](https://encykorea.aks.ac.kr/Article/E0014266), 사로스 주기: [NASA](https://eclipse.gsfc.nasa.gov/SEsaros/SEsaros.html)
- 2025년 올해의 단어 67: [NPR](https://npr.org/2025/10/31/nx-s1-5593052/67-dictionary-word-of-the-year-2025), 첫 로켓 착륙: [Space.com](https://www.space.com/31420-spacex-rocket-landing-success.html), 에디슨 공개 시연: [The Henry Ford](https://www.thehenryford.org/collections/explore/artifact/393413)
- 확인하지 못한 것은 넣지 않았습니다 (예: 113 간첩신고 번호).

## 6. 관리 방법

```sh
node tools/build-data.mjs --table   # 등급 데이터를 다시 만들고 분포를 봅니다
python tools/subset-fonts.py <@fontsource 폴더>   # 새 글자를 썼을 때 글꼴을 다시 만듭니다
node tools/build-backend.mjs        # 규칙이나 데이터를 고친 뒤 서버 파일을 다시 만듭니다
npm install --no-save @electric-sql/pglite   # 서버 검사를 돌릴 때 한 번 (없으면 건너뜁니다)
node --test tests/*.test.mjs        # 검사
node tools/stamp.mjs                # 올리기 전에 파일 버전을 적습니다
```

`tools/preview/`에는 브라우저 없이 무대를 그려 보는 도구가 있습니다.
