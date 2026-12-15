# 독서 아틀라스 (iPhone 앱)

저장소 루트의 **웹 버전을 그대로 앱 안에 담은 것**입니다. 화면과 기능이 웹 버전과 같고, 웹 버전을 고치면 다음 설치 때 앱에도 들어갑니다.
(처음에는 SwiftUI로 따로 만들었는데 웹과 기능이 달라져서 2.0부터 이렇게 바꿨습니다. 예전 화면은 git 기록에 있습니다.)

## 구조
- `Atlas.xcodeproj` 의 「www (웹 버전)」 복사 단계가 `../index.html · css · js · fonts · icons · vendor` 를 앱 안 `www` 폴더에 넣는다. 따로 복사해 둘 파일은 없다. **루트에 새 폴더를 만들면 이 단계에도 넣어야 한다.**
- `WebScreen` 앱 화면(WKWebView), `AppSchemeHandler` `app://localhost/` 주소로 파일 내어 주기, `NativeBridge` 공유 창 · 복사
- `NativeBridge.swift`의 `turn`은 사진을 몇 도 돌려야 글자가 바로 서는지, `album`은 앨범을 바로 열어 고른 사진을 돌려준다.
- `js/native.js` 앱 안에서만 켜지는 부분: `navigator.share` · 복사 · 내려받기를 아이폰 공유 창으로 잇는다.
- `LegacyStore` · `Models` 예전 앱(1.0)에 담은 책 · 사진 · 발췌 · 폴더 · 조회 키를 처음 열 때 한 번 옮긴다(`moveLegacy`). 예전 자료는 지우지 않는다. `Models` 의 이름 · 항목은 바꾸면 안 된다.

## 자료
앱의 자료는 앱 안에만 있고, 사파리 · 홈 화면 웹앱의 자료와는 따로입니다. 옮기려면 설정 → **백업 파일 만들기** → 다른 쪽 설정 → **백업 가져오기**.

## 여는 법
Xcode(16 이상) → `ios/Atlas.xcodeproj` 열기 → Signing & Capabilities 에서 Team(Personal Team) 고르기 → 아이폰 연결 후 ▶︎
무료 애플 계정이면 7일마다 다시 설치해야 합니다.

## 빌드 확인
`ios/` 를 고쳐 올리면 GitHub Actions `ios-build` 가 맥에서 서명 없이 빌드해 컴파일 오류가 없는지 확인합니다.

키보드 위 ∧ ∨ ✓ 막대는 `WebScreen.swift` 의 `hideKeyboardAccessory()` 가 없앤다(웹 화면 입력부의 `inputAccessoryView` 를 nil 로 바꿔 끼움).

문장 추출은 앱에서 아이폰의 글자 인식(Vision)을 씁니다. 한글 띄어쓰기가 웹 버전(Tesseract)보다 정확하고 사진이 폰 밖으로 나가지 않습니다.
