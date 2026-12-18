# 연락처 안드로이드 앱 (native-app/)

Kotlin + Jetpack Compose. 서버는 웹과 같은 Apps Script 웹 앱(`{ fn, p, token }`)을 쓴다. 패키지 `com.vizney.contact`, 폰에 보이는 앱 이름 '연락처'(2026-12-18, 비상연락망을 품은 연락처 앱), 아이콘은 커플 캘린더와 같은 세트(먹색 바탕에 흰 카드 한 장, 카드 안에 사람). 원본은 `art/icon-contact.svg` 한 장, `python3 native-app/tools/gen-icons.py` 가 `mipmap-*/ic_launcher_background.png`·`ic_launcher_foreground.png` 와 웹 아이콘을 만든다. 테마 아이콘은 `res/drawable/ic_launcher_monochrome.xml`.
판(AGP, Kotlin, Compose BOM)과 테마·컴포넌트는 부부 캘린더 `native-app/`(yehwanhwang/calendar, native-app 브랜치)에 맞춘다.

## 지금 들어 있는 것 (뼈대)

| 파일 | 내용 |
| --- | --- |
| `ui/theme/Theme.kt` | 흑백 에디토리얼 색·글꼴(Pretendard, 숫자는 Inter Tight). 밝기는 폰 설정, 글자는 sp 라 폰 글자 크기를 따른다. 노랑은 카카오 버튼에만 |
| `ui/Components.kt` | 버튼, 알약, 칩, 위 막대, 섹션 라벨, 지금 볼 것 블록 등 (아래 '디자인 시스템') |
| `ui/People.kt`, `ui/Fields.kt`, `ui/Overlays.kt` | 사람·연락처 줄, 입력 칸·알림, 창·확인 창 |
| `ui/DesignGallery.kt` | 디자인 보기(부품 모음과 예시 화면). 로그인한 뒤 '디자인 보기'로 연다 |
| `ui/AppRoot.kt` | 로그인 화면(카카오톡 → 안 되면 카카오계정), 로그인한 뒤의 자리 화면 |
| `data/Api.kt`, `data/Errors.kt` | 서버 부르기와 오류 문구(웹 `web/js/ui.js` 와 같은 문구) |
| `data/Auth.kt` | 로그인 토큰 보관, 서버 `loginKakaoToken`·`home`·`logout` |
| `data/Phone.kt` | 전화번호 정리·표기·붙여 넣은 글 나누기(웹 `web/js/phone.js` 를 그대로 옮김, 같은 테스트) |
| `data/ContactPick.kt`, `device/PhoneContacts.kt`, `ui/PickContact.kt` | 폰 연락처에서 한 분 고르기(아래) |
| `ui/Tabs.kt`, `ui/PeopleTab.kt` | 아래 탭 4개(사람·정리·통계·비상)와 사람 탭(아래 '사람 탭') |
| `data/People.kt`, `device/PhoneBook.kt` | 폰 연락처를 사람 목록으로 묶기·가나다순·찾기, 폰에서 읽기, 회사 칸 쓰기 |
| `data/Notes.kt`, `device/NoteStore.kt`, `device/NewContacts.kt`, `ui/NoteEditor.kt` | 만남 기록: 새로 저장한 사람 알아채기·알림·그룹 칩(아래 '만남 기록') |

## 사람 탭 (연락처 앱 작업 1)

- 2026-12-18 결정으로 앱은 비상연락망을 품은 연락처 앱이 됐다. 아래 탭은 사람·정리·통계·비상이고, 사람·정리·통계는 **로그인 없이** 쓴다. 카카오 로그인은 비상 탭에서만 묻는다.
- 연락처 권한 `READ_CONTACTS`·`WRITE_CONTACTS` 를 받는다(처음 사람 탭에서 한 번 묻는다. 거절하고 '다시 묻지 않음'이면 설정으로 보낸다). 통화 기록 권한은 받지 않는다(플레이 정책). `ContactPickTest.contactsPermissionsAsDecided` 가 지킨다.
- 읽은 연락처는 폰 안에서만 쓰고 서버로 보내지 않는다. 서버에는 비상연락망만 간다.
- 목록은 한글(ㄱ~ㅎ, 쌍자음은 홑자음 묶음) → 영문(A~Z) → 나머지(#) 차례, 즐겨찾기(폰 연락처 별표)는 맨 위에 한 번 더. 이름 아래 한 줄은 소속 · 직함(폰 연락처 회사 칸), 없으면 번호.
- 찾기: 이름, 초성(`ㄱㅊㅅ`), 섞어서(`김ㅊ`), 소속·직함, 번호(숫자 세 개 이상). 띄어쓰기는 무시한다.
- 같은 사람의 같은 번호가 여러 계정에 겹쳐 있으면 하나만 보인다. 다른 앱에서 연락처를 저장하거나 고치면 목록이 저절로 바뀐다.
- 한 사람 화면: 번호마다 전화 줄(누르면 전화 앱), '연락처 앱에서 열기'(고치기·지우기는 폰 연락처 앱에서).
- 그룹·만난 곳·저장한 날은 아래 '만남 기록'(작업 2), 이름 정돈은 작업 3 에서 얹는다. 정리·통계 탭은 지금 자리만 있다.
- 화면 캡처: 디자인 보기의 `app-tabs`, `people-ask`, `people-list`, `people-search`, `people-detail`.

## 만남 기록 (연락처 앱 작업 2)

- 흐름: 어느 앱에서든 연락처를 저장 → 앱이 알아채 알림 "방금 저장한 김철수 님 / 어디서 만났는지 골라 두세요" → 누르면 만남 기록 화면 → 그룹 칩 하나를 누르면 그 순간 남는다. 소속·직함·만난 곳·메모는 원할 때만.
- 알아채기: `ContactsJob`(JobScheduler 의 내용 변화 깨우기, 폰 연락처가 바뀌고 2초 조용해지면, 늦어도 15초). 한 번 돌면 다시 걸고, 부팅·업데이트 뒤에는 `ContactsJobBoot` 가 다시 건다. 앱이 열려 있으면 사람 탭이 같은 일을 한다. 앱을 보고 있을 때는 알리지 않고 목록 맨 위 '새로 저장한 사람'에만 보인다.
- 새 사람 판단(`scanContacts`, `NotesTest`): 처음 훑을 때 있던 사람은 모두 '전부터 있던 사람'(저장한 날 모름). 그 뒤 id 와 lookupKey 가 둘 다 처음 보는 사람이 새 사람이고, 그날이 저장한 날이다. 한꺼번에 6명 이상 생기면 계정 동기화·폰 옮기기로 보고 알리지 않는다.
- 알림 권한(안드로이드 13+)은 사람 탭 맨 위 안내에서 한 번 묻는다. 거절하거나 '괜찮아요'면 다시 묻지 않고, 새 사람은 목록에만 보인다.
- 둔 곳: 그룹·만난 곳·메모·저장한 날은 폰 안 `files/notes.json`(서버로 보내지 않는다). 소속·직함은 폰 연락처의 회사 칸에 쓴다(전화가 올 때·카카오톡에서도 보이게). 그룹 칩은 가족·친구·회사·거래처·학교·모임·동네·가게·병원, '+ 직접 적기'로 더한다.
- 자동 백업: `allowBackup=true`, `res/xml/backup_rules.xml`(12+)·`backup_rules_old.xml`(11 이하)에 `notes.json` 만 넣는다. 로그인 토큰과 카카오 SDK 값은 넣지 않아 새 폰에서는 비상 탭에서 다시 로그인한다.
- 이름 아래 한 줄은 소속 · 직함 → 없으면 그룹 · 만난 곳 → 없으면 번호. 찾기는 그룹·만난 곳·메모도 본다. 한 사람 화면에 '만남 기록'(그룹, 만난 곳, 메모, 저장한 날)과 '어디서 만났는지 남기기/만남 기록 고치기'.
- 실제 폰에서 저장 뒤 알림이 몇 초 만에 뜨는지, 삼성 폰에서 깨우기가 잘 되는지는 폰에서 확인해야 한다.
- 화면 캡처: 디자인 보기의 `note-notify`, `note-new`, `note-picked`, 그리고 기록이 들어간 `people-list`·`people-detail`.

## 폰 연락처에서 고르기

- 폰의 연락처 앱을 `ACTION_PICK` + `Phone.CONTENT_TYPE` 으로 띄워 **번호 한 줄**을 고르게 한다. 이 길은 연락처 권한 없이도 된다. 앱이 연락처 권한을 받게 됐으므로(위 '사람 탭') 비상 탭을 옮길 때(작업 5) 사람 목록에서 바로 고르는 길로 바꿀 수 있다.
- 한 번에 한 분. 누르면 바로 들어가고(묻지 않는다), 더 넣으려면 버튼을 다시 누른다. 번호가 여러 개인 분은 연락처 앱이 고른 번호를 준다.
- 같은 번호, 20명 한도, 번호 없음, 걸 수 없는 번호는 넣지 않고 한 줄로 알린다. 뒤로 나오면 아무 말도 하지 않는다. 연락처 앱이 없는 폰이면 알리고 직접 적는 칸을 펼친다.
- 화면에는 `PickFromPhone(existing, count, onAdd, say, openManual)` 을 '연락처 넣기' 맨 위에 놓는다(작업 6).
- 화면이 생기기 전에는 로그인한 뒤 '연락처 고르기 시험'(`PickTrial`)에서 폰의 연락처 앱이 뜨는 모습을 본다. 고른 분은 서버에 넣지 않는다.
- 실제 폰(특히 삼성 연락처 앱)에서 어떻게 보이는지는 폰에서 확인해야 한다.

## 디자인 시스템

기준은 '흑백 에디토리얼 스타일 가이드'(부부 캘린더 앱의 값)이고, 비상연락망의 접근성 규칙을 얹었다.

- **값** `ui/theme/Theme.kt`: 색 `Palette`(밝은·어두운), 글자 `T`, 여백 `Space`, 크기 `Size`, 모양 `Shapes`, 움직임 `Motion`.
  - 흰색·먹색 두 가지에 회색 보조 글자. 노랑은 카카오 버튼에만, 빨강은 지우기·나가기·알림 점에만, 사람의 색은 줄 왼쪽 4dp 막대에만.
  - 빨강 글자는 가이드의 `#D42A27` 대신 `#C42420`(밝은 화면). `soft` 바탕 위에서도 4.5:1 을 넘게 하려고.
  - 글자는 sp(폰 글자 크기를 따른다), 본문 17sp. 밝기는 폰 설정(`isSystemInDarkTheme`). 움직임은 폰의 '애니메이션 삭제'를 저절로 따른다.
- **부품**: `BigButton`(Primary 는 한 화면에 하나 / Secondary / Danger), `Pill`, `Chip`, `IconBtn`, `KakaoButton`, `TopBar`, `ScreenTitle`, `SectionLabel`, `Divider`, `Notice`(지금 볼 것), `Flag`(빨간 점 상태), `Badge`, `Empty`, `Loading`, `NameMark`, `PersonBar`, `PersonRow`, `ContactRow`(줄 전체가 전화·고치기), `CallMark`, `StepRow`, `TextInput`, `Toasts`, `Sheet`, `ConfirmDialog`.
- **규칙**
  - 누름 영역 48dp 이상, 할 일 버튼 54dp. 높이는 `heightIn(min)` 이라 글자가 커지면 같이 커진다.
  - 키보드·스위치 초점은 먹색 2dp 테두리(`Modifier.tap`).
  - 부가 정보(소속, 번호)는 이름 아래 줄. 줄의 화면 읽기 이름은 보이는 글자 차례('최명자 교회 010-1111-2222 전화').
  - 글자를 키워 폭이 18.75em 보다 좁으면 이름 칸을 숨기고 '전화'는 아이콘만, 15em 보다 좁으면 '전화'를 아래로 내린다(웹과 같은 기준).
  - 잘못 적은 칸은 빨간 둘레와 칸 바로 아래 까닭. 화면 읽기도 함께 읽는다.
- **테스트** `app/src/test/.../ui/`: `DesignTokensTest`(글자 4.5:1, 둘레·사람 색 3:1), `WordsTest`(이름 두 글자, 번호 표기), `DesignShotsTest`(부분마다 밝은·어두운, 글자 150%·200% 화면 캡처와 누름 영역 48dp 재기). 캡처는 `ci-logs-native` 브랜치의 `shots/` 에 올라간다.

## 빌드

- 이 작업 환경에서는 안드로이드 SDK 를 받을 수 없어(dl.google.com 막힘) 빌드는 GitHub Actions(`.github/workflows/native-app.yml`)로만 확인한다.
- `native-app/**` 가 바뀌면 어느 브랜치든 단위 테스트 → 서명한 APK → prerelease `native-N` 에 `contact-native.apk`. 빌드 기록은 `ci-logs-native` 브랜치의 `build.log`.
- versionCode = 1 + Actions 실행 번호.

## 서명 키

- `app/preview.keystore`(별칭 `preview`, 암호 `contact-preview`)는 **미리 보기 키**다. 저장소에 있고 암호도 공개라 미리 보기 APK 에만 쓴다. 키 해시가 늘 같아 카카오 콘솔에 한 번만 등록하면 된다.
  - 카카오 키 해시: `hEwliHmu59QGOO+YTnJs4Z9hC7w=`
- 플레이 스토어에 올리는 업로드 키는 출시(작업 10) 때 새로 만들고, 암호는 GitHub 비밀 값에만 둔다. 워크플로가 `KEYSTORE_FILE`·`KEYSTORE_PASSWORD`(·`KEYSTORE_ALIAS`) 환경 변수를 주면 그 키로 서명한다.
- 서명이 다르면 서로 위에 업데이트되지 않는다. 미리 보기 앱을 지워야 스토어 앱이 깔린다.

## 카카오

- 웹과 같은 카카오 앱을 쓴다. 콘솔에서 **플랫폼 → Android** 에 패키지 `com.vizney.contact` 와 위 키 해시를 등록하고, **네이티브 앱 키**를 `gradle.properties` 의 `KAKAO_NATIVE_APP_KEY` 에 넣는다(공개 값).
- 2026-12-18 패키지를 `com.vizney.sos` 에서 `com.vizney.contact` 로 바꿨다. 키 해시는 그대로지만 콘솔 Android 플랫폼에 새 패키지를 등록해야 앱 카카오 로그인이 된다. 옛 `com.vizney.sos` 미리 보기 앱은 폰에 따로 남으니 지운다.
- 네이티브 앱 키는 넣어 두었다(2026-12-12). 키가 비어 있으면 앱은 깔리고 열리지만 '카카오로 시작하기'가 '준비되지 않았어요'라고만 한다.
- 서버의 `loginKakaoToken`(작업 5)이 카카오 액세스 토큰의 앱 ID 를 확인하고 로그인 토큰을 준다. 웹과 회원번호가 같아 웹 계정이 그대로 열린다. 새 `Code.gs` 를 올리기 전에는 로그인 끝에 '서버가 아직 앱 로그인을 받지 못해요'가 뜬다.
- 알림 받을 기기는 `device_register`(`{ fcm_token, platform: 'android' }`)로 서버에 알린다. 앱을 열 때마다 불러도 된다(바뀐 것이 없으면 시트를 쓰지 않는다). 앱 쪽 연결은 작업 9.
