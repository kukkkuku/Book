# 독서 아틀라스

책 표지나 뒷면 바코드를 찍으면 **제목을 자동으로 읽고**, 버튼 하나로 **한 장짜리 분석 이미지(PNG)** 를 만들어 **책별로 보관**하는 아이폰용 독서 앱(PWA)입니다.
유료 AI API 키 없이 동작합니다. 빌드 과정도 없는 정적 파일 묶음이라 어디에나 올릴 수 있습니다.

## 아이폰에서 쓰기
1. Safari로 배포 주소를 연다 → 공유 버튼 → **홈 화면에 추가**
2. **표지 찍기 / 바코드 찍기 / 사진 선택** 으로 책을 인식 → 오른쪽 `/themes /chaptermap /visualnote /mentalmodel /mindmap` 버튼으로 분석
3. 왼쪽 위 책장 아이콘 = 보관함. 책을 열면 표지부터 저장 순서대로 넘겨 볼 수 있다 (좌우 스와이프·이전/다음 버튼, 탭하면 확대)

## 배포 (GitHub Pages)
빌드가 필요 없는 정적 사이트라 저장소 설정만 켜면 됩니다.
저장소 **Settings → Pages → Build and deployment → Source: Deploy from a branch → 이 브랜치(`claude/reading-atlas-pwa-cn2zie`) / `/ (root)`** 저장.
잠시 뒤 `https://kukkkuku.github.io/Book/` 에서 열립니다 (하위 경로에서도 동작하도록 모든 경로가 상대 경로입니다. `.nojekyll` 포함).

## 로컬 실행·검증
```bash
node tools/serve.mjs 8080            # http://localhost:8080
npm i -g playwright                  # (이미 있으면 생략)
node tests/e2e.mjs                   # 종단 검증 (아이폰 크기 화면, 합성 표지·바코드 사진 사용)
node tests/live.mjs                  # 실제 Open Library 로 ISBN 조회 확인
```

## 동작 방식
| 단계 | 사용 기술 (모두 기기·브라우저 안에서 실행) |
|---|---|
| 글자 인식 | Tesseract.js (한국어+영어 모델 내장). 기울기 보정, 세로쓰기 열 → 가로 변환, 90° 회전 재시도 |
| 바코드 | 브라우저 `BarcodeDetector`(있으면) + ZXing. 방향·띠 자르기·기울기 시도. 줄무늬가 잘리면 인쇄된 ISBN 숫자를 글자 인식으로 읽음(체크섬 검증) |
| 도서 정보 | Google Books(키 없이도 시도, 설정에서 개인 키 입력 가능) + Open Library. 위키백과는 사용자가 확인해야 자료로 추가 |
| 책 확정 | 표지 글자와 후보의 제목·저자·출판사·ISBN을 비교. **작은 영문 부제·홍보 문구만 일치하면 자동 확정하지 않고** 후보를 보여 줌 |
| 분석 | 확인된 소개글·목차·사용자 입력 자료에서만 핵심어/문장을 뽑아 캔버스로 그림. 자료가 부족하면 필요한 자료를 안내 |
| 보관 | IndexedDB (책별, 저장 순서 유지). Service Worker 로 오프라인 실행 |

## 알아둘 한계
- 한국어 책 조회는 Google Books 에 크게 의존합니다. 키 없는 공용 한도(429)에 걸리면 Open Library만 쓰게 되고, 그 경우 한국어판 제목이 로마자로 나올 수 있습니다 (앱이 **한글 제목 입력**을 바로 안내). 설정에서 무료 Google Books API 키를 넣으면 안정적입니다.
- 분석 이미지는 AI 요약이 아니라 입력 자료에서 문장·핵심어를 추려 배치한 것입니다. 목차는 확인된(공개/사용자 입력) 것만 사용하고, 없으면 만들지 않습니다.
- 자료는 이 브라우저의 저장소에만 있습니다. 중요한 이미지는 PNG로 내려받아 두세요.
- 서드파티 구성: Tesseract.js (Apache-2.0), ZXing (Apache-2.0), Single Day 글꼴 (OFL).
