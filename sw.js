// 독서 아틀라스 서비스 워커: 앱 파일은 설치 때 저장, 글자 인식 엔진은 처음 쓸 때 저장 → 이후 오프라인에서도 열림
const VERSION = 'atlas-v8';
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/util.js', './js/db.js', './js/ocr.js', './js/imgproc.js', './js/barcode.js', './js/isbn.js',
  './js/lookup.js', './js/match.js', './js/textproc.js', './js/analysis.js', './js/draw.js', './js/render.js', './js/pdf.js', './js/export.js', './js/editor.js', './js/cardnews.js', './js/cardeditor.js', './js/deckcard.js', './js/deckeditor.js', './js/icons.js', './js/themes.js', './js/version.js', './js/insta.js', './js/ai.js', './js/caption.js', './js/dragdrop.js', './js/native.js', './js/backup.js', './js/scheme.js', './js/textsize.js', './js/sync.js', './js/gdrive.js', './js/gauth.js', './js/fmtpick.js', './js/pbar.js', './js/insight.js', './js/insightui.js',
  './fonts/SingleDay.ttf', './fonts/GowunBatang-Bold.woff2', './fonts/GowunDodum-Regular.woff2', './fonts/YeonSung-Regular.woff2', './fonts/GamjaFlower-Regular.woff2', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './vendor/zxing/zxing.min.js', './vendor/tesseract/tesseract.min.js', './vendor/tesseract/worker.min.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // 도서 조회 API 등은 네트워크 그대로
  if (url.pathname.endsWith('/version.json')) return; // 최신 버전 확인은 항상 네트워크에서
  // 앱 코드: 네트워크 우선(최신 반영), 실패하면 저장본. 큰 정적 파일(글자 인식 데이터 등): 저장본 우선
  const heavy = /\/vendor\/|\/fonts\/|\/icons\//.test(url.pathname);
  if (heavy) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((ch) => ch.put(req, c)); } return r; })));
  } else {
    // 서버 쪽 캐시(GitHub Pages 약 10분)에 막혀 옛 파일이 오지 않도록 매번 새로 확인한다
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((ch) => ch.put(req, c)); } return r; }).catch(() => caches.match(req).then((h) => h || caches.match('./index.html'))));
  }
});
