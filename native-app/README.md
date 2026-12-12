# 비상연락망 안드로이드 앱 (native-app/)

Kotlin + Jetpack Compose. 서버는 웹과 같은 Apps Script 웹 앱(`{ fn, p, token }`)을 쓴다. 패키지 `com.vizney.sos`, 앱 이름 '비상연락망', 아이콘 E안 'SOS'(먹색 바탕에 흰 글자, `res/drawable/ic_launcher_*.xml`).
판(AGP, Kotlin, Compose BOM)과 테마·컴포넌트는 부부 캘린더 `native-app/`(yehwanhwang/calendar, native-app 브랜치)에 맞춘다.

## 지금 들어 있는 것 (뼈대)

| 파일 | 내용 |
| --- | --- |
| `ui/theme/Theme.kt` | 흑백 에디토리얼 색·글꼴(Pretendard, 숫자는 Inter Tight). 밝기는 폰 설정, 글자는 sp 라 폰 글자 크기를 따른다. 노랑은 카카오 버튼에만 |
| `ui/Components.kt` | 버튼, 알약, 위 막대 등. 누름 영역 48dp 이상, 높이는 글자에 따라 늘어난다 |
| `ui/AppRoot.kt` | 로그인 화면(카카오톡 → 안 되면 카카오계정), 로그인한 뒤의 자리 화면 |
| `data/Api.kt`, `data/Errors.kt` | 서버 부르기와 오류 문구(웹 `web/js/ui.js` 와 같은 문구) |
| `data/Auth.kt` | 로그인 토큰 보관, 서버 `loginKakaoToken`·`home`·`logout` |

## 빌드

- 이 작업 환경에서는 안드로이드 SDK 를 받을 수 없어(dl.google.com 막힘) 빌드는 GitHub Actions(`.github/workflows/native-app.yml`)로만 확인한다.
- `native-app/**` 가 바뀌면 어느 브랜치든 단위 테스트 → 서명한 APK → prerelease `native-N` 에 `sos-native.apk`. 빌드 기록은 `ci-logs-native` 브랜치의 `build.log`.
- versionCode = 1 + Actions 실행 번호.

## 서명 키

- `app/preview.keystore`(별칭 `preview`, 암호 `sos-preview`)는 **미리 보기 키**다. 저장소에 있고 암호도 공개라 미리 보기 APK 에만 쓴다. 키 해시가 늘 같아 카카오 콘솔에 한 번만 등록하면 된다.
  - 카카오 키 해시: `hEwliHmu59QGOO+YTnJs4Z9hC7w=`
- 플레이 스토어에 올리는 업로드 키는 출시(작업 10) 때 새로 만들고, 암호는 GitHub 비밀 값에만 둔다. 워크플로가 `KEYSTORE_FILE`·`KEYSTORE_PASSWORD`(·`KEYSTORE_ALIAS`) 환경 변수를 주면 그 키로 서명한다.
- 서명이 다르면 서로 위에 업데이트되지 않는다. 미리 보기 앱을 지워야 스토어 앱이 깔린다.

## 카카오

- 웹과 같은 카카오 앱을 쓴다. 콘솔에서 **플랫폼 → Android** 에 패키지 `com.vizney.sos` 와 위 키 해시를 등록하고, **네이티브 앱 키**를 `gradle.properties` 의 `KAKAO_NATIVE_APP_KEY` 에 넣는다(공개 값).
- 네이티브 앱 키는 넣어 두었다(2026-12-12). 키가 비어 있으면 앱은 깔리고 열리지만 '카카오로 시작하기'가 '준비되지 않았어요'라고만 한다.
- 서버에는 카카오 액세스 토큰을 확인하는 `loginKakaoToken` 이 있어야 한다(작업 5 '서버 앱 입구'). 그 전에는 로그인 끝에 '서버가 아직 앱 로그인을 받지 못해요'가 뜬다.
