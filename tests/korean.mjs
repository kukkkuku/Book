// 국내 조회(카카오·국립중앙도서관) 검증. 이 환경에는 두 서비스의 키가 없어, 공식 문서의 응답 형식과 같은 "모형 응답"으로 앱의 처리만 확인한다.
// (두 서비스가 브라우저 호출을 허용하는지는 실제 서버에 보낸 시험 요청으로 확인: Access-Control-Allow-Origin: * )
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || 'http://localhost:8080';
const results = [];
const ok = (n, c, d = '') => { results.push(c); console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };

const SAP = '9788934972464';
const nlDoc = { TITLE: '사피엔스', SUBTITLE: '유인원에서 사이보그까지', AUTHOR: '유발 하라리 지음; 조현욱 옮김', PUBLISHER: '김영사', EA_ISBN: SAP, PUBLISH_PREDATE: '20150123', TITLE_URL: '', BOOK_INTRODUCTION_URL: 'https://www.nl.go.kr/seoji/contents/intro.txt', BOOK_TB_CNT_URL: 'https://www.nl.go.kr/seoji/contents/toc.txt' };
const INTRO = '인류는 어떻게 지구의 지배자가 되었을까. 이 책은 약 7만 년 전 인지 혁명으로 인간이 허구를 믿는 능력을 갖게 되었다고 설명한다. 허구를 공유하는 능력 덕분에 낯선 사람들도 대규모로 협력할 수 있었다. 이어 농업 혁명은 인류를 더 많은 식량과 더 고된 노동의 굴레에 묶어 놓았다.';
const TOC = '목차\n1부 인지 혁명 ........ 21\n2부 농업 혁명 ........ 99\n3부 인류의 통합 ........ 195\n4부 과학 혁명 ........ 337';
const kakaoDoc = { title: '사피엔스', contents: '인류는 어떻게 지구의 지배자가 되었을까…', url: 'https://search.daum.net/search?w=bookpage&bookId=1', isbn: '8934972467 ' + SAP, datetime: '2015-11-23T00:00:00.000+09:00', authors: ['유발 하라리'], publisher: '김영사', thumbnail: 'https://search1.kakaocdn.net/thumb/x.jpg' };
const hit = { nl: [], kakao: [] };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.route(/googleapis\.com\/books/, (r) => r.fulfill({ status: 429, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"error":{"code":429}}' }));
await ctx.route(/openlibrary\.org/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
await ctx.route(/dapi\.kakao\.com/, (r) => { const h = r.request().headers().authorization || ''; hit.kakao.push(h); r.fulfill({ status: h === 'KakaoAK KEY-K' ? 200 : 401, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(h === 'KakaoAK KEY-K' ? { documents: [kakaoDoc], meta: { total_count: 1 } } : { errorType: 'AccessDeniedError' }) }); });
await ctx.route(/www\.nl\.go\.kr\/seoji\/SearchApi\.do/, (r) => { const u = new URL(r.request().url()); hit.nl.push(u.searchParams.get('cert_key')); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(u.searchParams.get('cert_key') === 'KEY-N' ? { TOTAL_COUNT: '1', PAGE_NO: '1', docs: [nlDoc] } : { RESULT: 'ERROR', ERR_CODE: '011', ERR_MESSAGE: '유효하지 않은 인증키 값입니다.' }) }); });
await ctx.route(/www\.nl\.go\.kr\/seoji\/contents\/intro\.txt/, (r) => r.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: INTRO }));
await ctx.route(/www\.nl\.go\.kr\/seoji\/contents\/toc\.txt/, (r) => r.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: TOC }));
await ctx.route(/kakaocdn\.net|covers\.openlibrary/, (r) => r.abort());
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(BASE + '/index.html');
await page.waitForFunction(() => window.__atlas && window.__atlas.ready);
const waitDone = async () => { await page.waitForFunction(() => { const s = document.querySelector('#status'); return s && !s.hidden && /보관 완료|찾지 못|확정하지|검색 결과가 없어요/.test(s.innerText); }, null, { timeout: 120000 }); await page.waitForFunction(() => !document.body.classList.contains('busy')); };

// 1) 키 없음: Google 429 + Open Library 빈 응답 → 실패 안내와 키 넣기 버튼
await page.click('#btnAddBook, #emptyAdd, #folderEmpty'); await page.waitForSelector('#bookView:not([hidden])');
await page.setInputFiles('#inBarcode', path.join(here, 'fixtures', 'barFull.jpg'));
await waitDone();
const failTxt = await page.locator('#status').innerText();
ok('키가 없을 때: 찾지 못했다고 알리고 국내 도서 키 넣기를 안내한다', /정보를 찾지 못했어요/.test(failTxt) && /국내 도서 키 넣기/.test(failTxt) && /429/.test(failTxt), failTxt.replace(/\n/g, ' / '));
await page.screenshot({ path: path.join(here, 'out', 'kr-1-nokey.png') });
await page.click('#sheetBack', { position: { x: 5, y: 5 } }); // 직접 검색 시트가 같이 열려 있으므로 닫고
await page.click('#status .acts button.main');
await page.waitForSelector('#sheet [data-key="kakao"]');
// 2) 잘못된 키 → 키 문제로 표시
await page.fill('#sheet [data-key="kakao"]', 'WRONG'); await page.fill('#sheet [data-key="nl"]', 'WRONG');
await page.click('#sheet .btn.accent');
await page.click('#btnBack'); await page.click('#btnAddBook, #emptyAdd, #folderEmpty');
await page.setInputFiles('#inBarcode', path.join(here, 'fixtures', 'barFull.jpg'));
await waitDone();
const badTxt = await page.locator('#status').innerText();
ok('키가 틀리면 어느 서비스 키가 문제인지 표시', /카카오 도서 키가 올바르지 않아요/.test(badTxt) && /국립중앙도서관 키 문제/.test(badTxt), badTxt.replace(/\n/g, ' / ').slice(0, 200));
// 3) 올바른 키
await page.click('#sheetBack', { position: { x: 5, y: 5 } });
await page.click('#btnBack'); await page.click('#btnSettings');
await page.waitForSelector('#sheet [data-key="kakao"]');
await page.fill('#sheet [data-key="kakao"]', 'KEY-K'); await page.fill('#sheet [data-key="nl"]', 'KEY-N');
await page.click('#sheet .btn.accent');
await page.click('#btnAddBook, #emptyAdd, #folderEmpty');
await page.setInputFiles('#inBarcode', path.join(here, 'fixtures', 'barFull.jpg'));
await waitDone();
const r = await page.evaluate(() => { const S = window.__atlas.S; return { title: S.book && S.book.title, authors: S.book && S.book.authors, pub: S.book && S.book.publisher, desc: S.book && S.book.description.length, toc: S.book && S.book.toc.map((t) => t.raw), tocSource: S.book && S.book.tocSource, isbn: S.book && S.book.isbn, outcome: S.lastRecog.outcome }; });
console.log('   저장된 책:', JSON.stringify(r));
ok('국내 출처로 한글 제목·저자·출판사를 찾는다 (로마자 제목이 아님)', r.title === '사피엔스' && r.authors.join() === '유발 하라리' && r.pub === '김영사' && r.outcome === 'isbn-confirmed');
ok('국립중앙도서관의 책 소개와 목차를 가져온다(쪽 번호 제거, 순서 유지)', r.desc > 100 && r.toc.length === 4 && r.toc[0] === '1부 인지 혁명' && r.tocSource === '국립중앙도서관', r.toc.join(' / '));
await page.screenshot({ path: path.join(here, 'out', 'kr-2-found.png') });
// 4) 목차가 확인된 자료로 들어와서 장별 지도가 바로 만들어진다
await page.click('#actAnalyze'); await page.click('#analyzeMenu [data-cmd="chaptermap"]');
await page.waitForFunction(() => /보관 완료/.test(document.querySelector('#status').innerText), null, { timeout: 60000 });
ok('가져온 목차로 장별 지도 생성', await page.evaluate(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return !!it && it.analysisType === 'chaptermap'; }));
// 4b) 이미 저장한 책의 소개글·목차 다시 받아오기: 짧아진 소개글은 길어지고, 비어 있던 목차는 채워진다
await page.evaluate(async () => { const { S, DB } = window.__atlas; await DB.patchBook(S.book.id, { description: '짧음', toc: [], tocSource: '' }); S.book = await DB.getBook(S.book.id); });
await page.waitForFunction(() => !document.body.classList.contains('busy'));
await page.click('#btnMenu'); await page.click('text=공개 책 정보 다시 받아오기');
await page.waitForFunction(() => /정보를 다시 받았어요/.test(document.querySelector('#status').innerText), null, { timeout: 60000 });
const rf = await page.evaluate(() => ({ d: window.__atlas.S.book.description.length, toc: window.__atlas.S.book.toc.length, src: window.__atlas.S.book.tocSource }));
ok('책 정보 다시 받아오기: 소개글이 길어지고 목차가 채워진다', rf.d > 100 && rf.toc === 4 && rf.src === '국립중앙도서관', JSON.stringify(rf));
// 사용자가 넣은 목차는 다시 받아와도 지우지 않는다
await page.evaluate(async () => { const { S, DB } = window.__atlas; await DB.patchBook(S.book.id, { toc: [{ label: '', title: '내가 쓴 장', raw: '내가 쓴 장', level: 0 }], tocSource: '직접 입력' }); S.book = await DB.getBook(S.book.id); });
await page.click('#btnMenu'); await page.click('text=공개 책 정보 다시 받아오기');
await page.waitForFunction(() => /새로 받은 정보가 없어요|정보를 다시 받았어요/.test(document.querySelector('#status').innerText), null, { timeout: 60000 });
const rf2 = await page.evaluate(() => window.__atlas.S.book.toc.map((t) => t.raw));
ok('이미 있는 목차는 덮어쓰지 않는다', rf2.length === 1 && rf2[0] === '내가 쓴 장', rf2.join());
await page.waitForFunction(() => !document.body.classList.contains('busy'));

// 5) 제목 직접 검색에도 국내 출처가 쓰인다
await page.click('#btnBack'); await page.click('#btnAddBook, #emptyAdd, #folderEmpty'); await page.click('#manualBtn');
await page.fill('#sheet input[type=search]', '사피엔스'); await page.click('#sheet .btn.accent');
await page.waitForSelector('#sheet .cand');
ok('제목 검색 후보에 카카오·국립중앙도서관 결과가 나온다', hit.kakao.length > 2 && hit.nl.length > 2 && /사피엔스/.test(await page.locator('#sheet .cand').first().innerText()), `kakao ${hit.kakao.length}회 / nl ${hit.nl.length}회`);
console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`);
await b.close();
process.exit(results.every(Boolean) ? 0 : 1);
