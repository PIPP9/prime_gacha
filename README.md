# prime_gacha · 소수 가챠

수의 체를 통과한 소수를 뽑아 모으는 웹 게임입니다. 소수마다 가진 특징이 희소성을 정하고, 희소성이 등급을 정합니다.

- 플레이: https://pipp9.github.io/prime_gacha/
- 설계와 기본값: [docs/DESIGN.md](docs/DESIGN.md)
- Discord 로그인 연결 방법: [docs/DISCORD_LOGIN.md](docs/DISCORD_LOGIN.md)
- Discord 서버와 봇 연결 방법: [docs/DISCORD_BOT.md](docs/DISCORD_BOT.md)

빌드 과정이 없습니다. `index.html`을 웹 서버로 열면 바로 실행됩니다.

```sh
node tools/build-data.mjs        # 특징이나 이야기를 고친 뒤 등급 데이터를 다시 계산
node --test tests/*.test.mjs     # 계산과 게임 규칙 검사
```
