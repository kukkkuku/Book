// 종단 검증: 아이폰 크기 화면에서 촬영 사진 입력 → 제목/ISBN 인식 → 분석 → PNG → 보관 → 새로고침 후 순서 확인
// 사용법: node tests/serve 로 서버(8080)를 띄운 뒤  node tests/e2e.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { googleResponse } from './google-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out');
const BASE = process.env.BASE || 'http://localhost:8080';
fs.mkdirSync(OUT, { recursive: true });
const fx = (n) => path.join(here, 'fixtures', n);
// 사진을 한 장 추가하면 ‘이어서 할 일’ 시트가 뜬다: 기본은 그대로 두기, ‘edit’면 편집하기를 눌러 편집 화면이 열리는지 확인하고 닫는다
const addOne = async (file, choice = 'keep') => {
  await page.setInputFiles('#inAdd', file);
  await page.waitForSelector('#sheet:not([hidden]) [data-add-keep]', { timeout: 60000 });
  if (choice === 'edit') {
    await page.click('#sheet [data-add-edit]'); await page.waitForSelector('#editor .ed-over');
    ok('사진을 추가한 직후 ‘편집하기’를 누르면 사진 편집 화면이 바로 열린다', await page.locator('#editor .ed-act[data-act="extract"]').isVisible());
    await page.click('#editor .ed-close'); await page.waitForSelector('#editor', { state: 'detached' });
  } else await page.click('#sheet [data-add-keep]');
  await page.waitForSelector('#sheet', { state: 'hidden' });
};
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, locale: 'ko-KR' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|429|CORS/.test(m.text())) errors.push(m.text()); });
const googleCalls = [];
await ctx.route(/googleapis\.com\/books\/v1\/volumes/, async (route) => {
  const url = route.request().url();
  googleCalls.push(decodeURIComponent(new URL(url).searchParams.get('q')));
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(googleResponse(url)) });
});
// Open Library: 실제 서버를 먼저 호출하고 연결이 안 되면 같은 형식의 대체 응답을 쓴다(시험이 외부 서버 상태에 흔들리지 않도록).
// 이 샌드박스에서는 시험 도구의 요청이 프록시를 거치지 못해 대부분 대체 응답이 쓰인다. 실제 Open Library 호출은 tests/live.mjs 로 따로 확인한다.
const OL_FALLBACK = {
  '9780441172719': { title: 'Dune', authors: [{ name: 'Frank Herbert' }], publishers: [{ name: 'Ace' }], publish_date: '2005' },
  '9780735211292': { title: 'Atomic Habits', authors: [{ name: 'James Clear' }], publishers: [{ name: 'Avery' }], publish_date: '2018' },
};
let olFallbacks = 0;
await ctx.route(/openlibrary\.org\//, async (route) => {
  try { await route.fulfill({ response: await route.fetch({ timeout: 20000 }) }); } catch (e) {
    olFallbacks++;
    const m = route.request().url().match(/ISBN:(\d{13})/);
    const body = m && OL_FALLBACK[m[1]] ? { ['ISBN:' + m[1]]: OL_FALLBACK[m[1]] } : {};
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  }
});
// 공개 표지 이미지는 이 샌드박스에서 막혀 있으므로 빠르게 실패시킨다(앱은 자동 표지 카드로 대체)
await ctx.route(/covers\.openlibrary\.org|books\.google\.com\/books\/content/, (r) => r.abort());
await page.addInitScript(() => {
  window.__log = [];
  const t0 = performance.now();
  const rec = () => { const s = document.querySelector('#status'); const h = document.querySelector('#bookTitle'); const sub = document.querySelector('#bookSub');
    if (!s) return; const txt = s.hidden ? '' : (s.querySelector('b') || {}).textContent || '';
    const last = window.__log[window.__log.length - 1];
    const entry = `${txt}|${h.textContent}|${sub.textContent}`;
    if (!last || last.e !== entry) window.__log.push({ t: Math.round(performance.now() - t0), status: txt, title: h.textContent, sub: sub.textContent, e: entry }); };
  new MutationObserver(rec).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
});

const statusText = async () => (await page.locator('#status').isVisible()) ? (await page.locator('#status b').innerText()) : '';
async function waitStatus(re, timeout = 120000) { try { await waitStatus0(re, timeout); } catch (e) { console.log('   [대기 실패] 상태:', await page.evaluate(() => (document.querySelector('#status') || {}).innerText), '| 제목:', await page.evaluate(() => document.querySelector('#bookTitle').innerText), '| 로그:', JSON.stringify(await page.evaluate(() => window.__atlas.S.lastRecog))); throw e; } }
async function waitStatus0(re, timeout = 120000) { await page.waitForFunction((src) => { const s = document.querySelector('#status'); return s && !s.hidden && new RegExp(src).test(s.innerText); }, re.source, { timeout }); }
async function idle() { await page.waitForFunction(() => !document.body.classList.contains('busy'), null, { timeout: 180000 }); }
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const view = () => page.evaluate(() => window.__atlas.S.view);
async function toLibrary() {
  await idle();
  if (await page.locator('#sheet').isVisible()) await page.click('#sheetBack', { position: { x: 5, y: 5 } });
  if ((await view()) === 'book') { await page.click('#btnBack'); }
  await page.waitForSelector('#library:not([hidden])');
}
async function newBook() { await toLibrary(); await page.click('#btnAddBook'); await page.waitForSelector('#bookView:not([hidden])'); }
async function openBook(name) { await toLibrary(); await page.locator('.book-card', { hasText: name }).locator('.hit').first().click(); await page.waitForSelector('#bookView:not([hidden])'); await page.waitForFunction(() => window.__atlas.S.book); }
async function analyze(type) { await page.click('#actAnalyze'); await page.click(`#analyzeMenu [data-cmd="${type}"]`); }
const curType = () => page.evaluate(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return it && it.kind === 'analysis' ? it.analysisType : ''; });
const logSeq = async () => (await page.evaluate(() => window.__log)).map((x) => x.status).filter(Boolean).filter((v, i, a) => a[i - 1] !== v);

await page.goto(BASE + '/index.html');
await page.waitForFunction(() => window.__atlas && window.__atlas.ready);
await shot('01-library-empty');
ok('서재 첫 화면: 책 추가 버튼 · 오른쪽 설정 버튼 · 새 폴더', await page.locator('#btnAddBook').isVisible() && await page.locator('#btnSettings').isVisible() && await page.locator('#folderNew').isVisible());
// 책이 없을 때의 빈 영역도 책 추가 버튼이다
await page.click('#emptyAdd');
await page.waitForSelector('#bookView:not([hidden])');
ok('서재가 비어 있을 때 "아직 책이 없어요" 영역을 눌러도 촬영 화면으로 넘어간다', /표지에서 책 제목을 읽어요/.test(await page.locator('#bookTitle').innerText()));
await page.click('#btnBack'); await page.waitForSelector('#library:not([hidden])');
await page.click('#btnAddBook');
await page.waitForSelector('#bookView:not([hidden])');
await shot('01b-capture');
ok('책 추가를 누르면 촬영 화면: 표지 찍기·바코드 찍기·사진 선택', await page.locator('#actCover').isVisible() && await page.locator('#actBarcode').isVisible() && await page.locator('#actPick').isVisible() && /표지에서 책 제목을 읽어요/.test(await page.locator('#bookTitle').innerText()));
ok('촬영 화면에 스크롤이 없고 버튼이 모두 보인다', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && ['#actCover', '#actBarcode', '#actPick'].every((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth; })));

// ───── 책 1: 표지 찍기(기울어진 한국어 가로쓰기, 사피엔스) ─────
await page.setInputFiles('#inCover', fx('coverSapiens.jpg'));
await waitStatus(/제목 읽는 중/);
await shot('02-reading');
await waitStatus(/제목 인식 완료/);
const hdr1 = await page.locator('#bookTitle').innerText();
ok('제목 인식 완료 시 상단에 읽은 제목이 표시된다(확정 전)', /사피엔스/.test(hdr1), hdr1);
await shot('03-title-recognized');
await waitStatus(/보관 완료/);
await idle();
const seq1 = await logSeq();
console.log('   상태 순서:', seq1.join(' → '));
ok('상태 문구가 제목 읽는 중 → 제목 인식 완료 → 도서 검색 중 → 사진 저장 중 → 보관 완료 순서로 나온다', ['제목 읽는 중…', '제목 인식 완료', '도서 검색 중…', '사진 저장 중…', '보관 완료'].every((s, i, a) => seq1.indexOf(s) >= 0 && (i === 0 || seq1.indexOf(s) > seq1.indexOf(a[i - 1]))));
ok('책 1이 사피엔스로 확정되고 보관된다', (await page.locator('#bookTitle').innerText()) === '사피엔스', await page.locator('#bookTitle').innerText());
const rec1 = await page.evaluate(() => window.__atlas.S.lastRecog);
console.log('   인식 기록:', JSON.stringify({ outcome: rec1.outcome, groups: rec1.ocr.groups.map((g) => g.text), decision: rec1.decision && rec1.decision.reason }));
ok('저자/제목 근거로 확정(작은 영문 부제 아님)', rec1.outcome === 'title-confirmed', rec1.decision && rec1.decision.reason);
ok('한국어 책의 소개글은 같은 ISBN의 영어판 소개가 섞이지 않고 한글 소개가 쓰인다', await page.evaluate(() => /[가-힣]/.test(window.__atlas.S.book.description)));
await shot('04-saved-cover');

// 분석: 책 소개가 충분하므로 5가지 모두 생성
const types = ['themes', 'chaptermap', 'visualnote', 'mentalmodel', 'mindmap'];
// 장별 지도는 목차가 없으니 부족 안내가 떠야 한다
await analyze('chaptermap');
await page.waitForSelector('#status.err');
ok('목차가 없으면 장별 지도는 만들지 않고 필요한 자료를 안내한다', /목차가 필요/.test(await statusText()));
await shot('05-chaptermap-needs-toc');
await page.click('#status .acts button.main');
await page.waitForSelector('#sheet:not([hidden])');
await page.fill('textarea[aria-label="목차"]', '1부 인지 혁명\n2부 농업 혁명\n3부 인류의 통합\n4부 과학 혁명');
await page.click('#sheet .btn.accent');
await waitStatus(/보관 완료/); await idle();
ok('목차를 입력하면 장별 지도가 만들어져 같은 자리에 표시된다', (await curType()) === 'chaptermap');
let dl = [];
for (const t of types.filter((x) => x !== 'chaptermap')) {
  await analyze(t);
  await waitStatus(/보관 완료/); await idle();
  await shot('06-' + t);
  ok(`/${t} 분석 이미지가 생성·보관됨`, (await curType()) === t);
}
// 아래 버튼은 사진 추가 / 분석하기 두 개, 분석하기를 누르면 목록이 펼쳐진다
ok('책 화면 아래 버튼은 두 묶음이다: 책에 더하기(사진 추가·분석하기) / 이 페이지(편집·저장·공유·삭제)', (await page.locator('#rowBook .act:visible').count()) === 5 && /책에 더하기/.test(await page.locator('#rowBook .badd small').innerText()) && /이 페이지/.test(await page.locator('#pgGroup small').innerText()) && /사진 추가/.test(await page.locator('#actAdd').innerText()) && /분석하기/.test(await page.locator('#actAnalyze').innerText()) && /편집/.test(await page.locator('#editBtn').innerText()) && /저장·공유/.test(await page.locator('#dlBtn').innerText()) && /삭제/.test(await page.locator('#delBtn').innerText()));
// ‘사진 추가’·‘사진 선택’은 한 장만 고르는 입력칸을 연다 (여러 장 입력칸은 아이폰이 ‘n장 선택됨 + 확인’ 화면을 띄운다)
{
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#actAdd')]);
  ok('사진 추가는 한 장 고르기로 열려 확인 단계 없이 바로 끝난다', fc.isMultiple() === false);
  await fc.setFiles([]);
}
await page.click('#actAnalyze');
await page.waitForSelector('#analyzeMenu:not([hidden])');
await page.waitForTimeout(350); await shot('06b-analyze-menu');
const menuTxt = await page.locator('#analyzeMenu').innerText();
const mr = await page.evaluate(() => { const r = document.querySelector('#analyzeMenu').getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
ok('분석하기 목록이 화면 밖으로 잘리지 않는다', mr.l >= 0 && mr.r <= mr.w, JSON.stringify(mr));
ok('분석하기 목록: 5가지 분석 + 자료 입력, 이미 만든 분석은 ✓ 만들어 둠, 지금 보는 분석은 보는 중', ['핵심 주제', '장별 지도', '비주얼 노트', '사고 모델', '손글씨 지도', '자료 입력'].every((t) => menuTxt.includes(t)) && (menuTxt.match(/만들어 둠/g) || []).length === 4 && /보는 중/.test(menuTxt), menuTxt.replace(/\n/g, ' ').slice(0, 120));
await page.click('#analyzeMenu [data-cmd="themes"]');
await page.waitForFunction(() => document.querySelector('#analyzeMenu').hidden && /이미 보관된 분석이에요/.test(document.querySelector('#status').innerText), null, { timeout: 20000 });
ok('목록에서 이미 만든 분석을 고르면 그 이미지로 이동한다', (await curType()) === 'themes');
ok('손글씨 글꼴(Single Day)이 실제로 불러와져 그림에 쓰인다', await page.evaluate(() => document.fonts.check('40px "Single Day"') && [...document.fonts].some((f) => f.family.includes('Single Day') && f.status === 'loaded')));
const pager1 = await page.locator('#pagerText').innerText();
console.log('   pager:', pager1);
// PNG 다운로드 (화면에 보이는 이미지 그대로)
await page.click('#dlBtn'); await page.waitForSelector('#imageMenu:not([hidden])');
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#imageMenu >> text=PNG로 저장')]);
const dlPath = path.join(OUT, 'download-sapiens-mindmap.png');
await download.saveAs(dlPath);
const png = fs.readFileSync(dlPath);
ok('PNG 다운로드: 올바른 PNG 파일', png.slice(0, 8).toString('hex') === '89504e470d0a1a0a' && png.length > 50000, `${download.suggestedFilename()} ${png.length}B`);
// 화면의 이미지와 같은 이미지인지(픽셀 크기)
const shownSize = await page.evaluate(() => { const i = document.querySelector('#stageImg'); return [i.naturalWidth, i.naturalHeight]; });
const pngSize = [png.readUInt32BE(16), png.readUInt32BE(20)];
ok('다운로드 PNG 크기 = 화면에 표시된 이미지 크기', shownSize[0] === pngSize[0] && shownSize[1] === pngSize[1], `${shownSize} vs ${pngSize}`);

// ───── 책 2: 바코드 찍기(영문 책, ISBN → Open Library 실제 조회) ─────
await newBook();
await page.setInputFiles('#inBarcode', fx('barTilt.jpg'));
await waitStatus(/바코드 읽는 중/);
await waitStatus(/제목 인식 완료/);
ok('바코드 → ISBN 인식 상태가 상단에 표시', /ISBN|Atomic/.test(await page.locator('#bookSub').innerText() + await page.locator('#bookTitle').innerText()));
await waitStatus(/보관 완료/); await idle();
const rec2 = await page.evaluate(() => window.__atlas.S.lastRecog);
ok('책 2: ISBN 9780735211292 줄무늬로 인식 → 책 확정', rec2.isbn === '9780735211292' && rec2.outcome === 'isbn-confirmed', JSON.stringify({ isbn: rec2.isbn, m: rec2.isbnMethod, o: rec2.outcome }));
console.log('   책 2 제목:', await page.locator('#bookTitle').innerText(), '/', await page.locator('#bookSub').innerText());
await shot('07-book2');

// 책 2 분석 (소개가 있으면 바로, 없으면 자료 입력)
await analyze('mentalmodel');
await page.waitForFunction(() => { const s = document.querySelector('#status'); return s && !s.hidden && (s.classList.contains('err') || /보관 완료/.test(s.innerText)); });
let st2 = await statusText();
console.log('   책 2 /mentalmodel 상태:', st2);
if (/부족/.test(st2)) {
  await shot('08-book2-insufficient');
  await page.click('#status .acts button.main');
  await page.fill('textarea[aria-label="내 메모와 본문"]', 'Tiny changes often seem insignificant at first, but they compound into remarkable results. Habits are the compound interest of self-improvement. Focus on systems instead of goals. Small environment changes make good habits easier to start. A two-minute rule helps us stay consistent when motivation is low. Identity change comes from the votes we cast with our habits.');
  await page.click('#sheet .btn.accent');
}
await waitStatus(/보관 완료/); await idle();
await shot('09-book2-mentalmodel');
ok('책 2 사고 모델 생성', (await curType()) === 'mentalmodel');

// 목차 사진 → 글자 읽기 → 목차 입력 → 장별 지도 (책 2에 시험용 목차 사진을 사용)
await page.click('#btnMenu'); await page.click('text=분석 자료 입력');
await page.waitForSelector('textarea[aria-label="목차"]');
await page.evaluate(() => { document.querySelector('#sheet [aria-label="목차"]').dataset.t = '1'; });
await page.click('text=목차 사진에서 글자 읽기', { noWaitAfter: true }).catch(() => {});
await page.setInputFiles('#inText', fx('tocPhoto.jpg'));
await page.waitForFunction(() => /프롤로그/.test(document.querySelector('#sheet [aria-label="목차"]').value) && !document.querySelector('#sheet [aria-label="목차"]').disabled, null, { timeout: 120000 });
const tocVal = await page.inputValue('textarea[aria-label="목차"]');
ok('목차 페이지 사진에서 글자를 읽어 목차 칸에 넣는다', /제1장 습관은 복리로 쌓인다/.test(tocVal) && /에필로그 다시, 시작/.test(tocVal), tocVal.split('\n').length + '줄');
await page.click('#sheet .btn.accent');
await analyze('chaptermap');
await waitStatus(/보관 완료/); await idle();
const chap = await page.evaluate(() => { const S = window.__atlas.S; return S.book.toc.map((t) => t.raw); });
ok('읽은 목차가 순서 그대로 장별 지도에 쓰인다', chap.length === 6 && chap[0].startsWith('프롤로그') && chap[5].startsWith('에필로그'), chap.join(' / '));
await shot('09b-book2-chaptermap');

// ───── 책 3: 세로쓰기 표지(어린 왕자) ─────
await newBook();
await page.setInputFiles('#inCover', fx('coverVertical.jpg'));
await waitStatus(/제목 인식 완료/);
const hdr3 = await page.locator('#bookTitle').innerText();
ok('세로쓰기 표지 제목 인식', /어린왕자|어린 왕자/.test(hdr3), hdr3);
await waitStatus(/보관 완료|책을 확정하지 않았어요|검색 결과가 없어요/); await idle();
const rec3 = await page.evaluate(() => window.__atlas.S.lastRecog);
console.log('   책 3 결과:', rec3.outcome, JSON.stringify(rec3.ocr.groups.map((g) => g.text)), rec3.decision && rec3.decision.reason);
await shot('10-book3');

// ───── 껍데기 방지: 소개글 몇 줄만으로는 분석 이미지를 만들지 않는다 ─────
const gate = await page.evaluate(async () => {
  const { buildModel } = await import('/js/analysis.js');
  const { analyzeText } = await import('/js/textproc.js');
  const blurb = '이 책은 출간 후 오래 사랑받은 베스트셀러의 개정판이다. 저자는 인문학을 바탕으로 한 광고 이야기를 들려준다. 개정판은 사양을 바꾸어 읽기 편하게 만들었다. 기존 도서의 핵심은 그대로 두고 글을 다듬었다. 도서 안의 사진과 그림도 새로 넣었다. 책을 읽는 방법에 대한 저자의 생각이 담겨 있다.';
  const base = { title: '시험 책', authors: ['시험 저자'], description: blurb, toc: [], wiki: [], notes: '' };
  const thin = buildModel('themes', base);
  const kw = analyzeText({ ...base, description: '개정판 개정판 개정판 도서 도서 도서 베스트셀러 베스트셀러 출간 출간 출간 인문학 인문학 인문학 광고 광고 광고 광고' }).keywords.map((k) => k.w);
  return { thinOk: thin.ok, thinTitle: thin.title, thinWhy: thin.why, kw };
});
ok('소개글만 짧게 있으면 분석 이미지를 만들지 않고 자료가 얼마나 부족한지 알려 준다', gate.thinOk === false && /내용이 아직 부족/.test(gate.thinTitle) && /소개글 \d+자/.test(gate.thinWhy), JSON.stringify(gate));
// 같은 문장 하나를 여러 번 넣거나 같은 쪽을 여러 장 찍어도 자료가 늘어난 것으로 세지 않는다
const dupGate = await page.evaluate(async () => {
  const { buildModel } = await import('/js/analysis.js');
  const q = '직감은 그 생각에 공감해 줄 사람을 찾았을 때에야 비로소 힘을 발휘한다.';
  const book = { title: '브랜딩, 인사이트, 디자인', authors: ['터너 더크워스'], description: '', toc: [], wiki: [], notes: q + '\n\n' + q + '\n\n' + q,
    pages: [{ text: q }, { text: '직감은 그 생각에 공감해 줄 사람을 찾았을 때에야 비로소 힘을 발휘한다' }, { text: '미노트 웨신저, 최고경영자, 매켄지 리버 직감은 그 생각에 공감해 줄 사람을 찾았을 때에야 비로소 힘을 발휘한다.' }, { text: q }, { text: q }] };
  const r = buildModel('visualnote', book);
  return { ok: r.ok, title: r.title, why: r.why };
});
ok('같은 문장을 여러 번 넣거나 여러 장 찍어도 ‘자료가 부족해요’로 안내하고 같은 문장 반복 이미지를 만들지 않는다', dupGate.ok === false && /부족/.test(dupGate.title), JSON.stringify(dupGate));
ok('개정판·도서·출간 같은 출판 용어는 핵심 단어로 뽑지 않는다', !gate.kw.some((w) => /개정판|도서|출간|베스트셀러/.test(w)) && gate.kw.some((w) => /인문학|광고/.test(w)), gate.kw.join(','));

// ───── 찍어 둔 페이지가 분석의 기초 자료가 된다 ─────
// 소개글이 한 문장뿐인 책: 처음에는 자료 부족
await analyze('mindmap');
await page.waitForSelector('#status.err');
ok('소개글이 한 문장뿐이면 처음에는 분석할 자료가 부족하다고 안내한다', /부족/.test(await statusText()) && /사진으로 찍어 추가해 주세요/.test(await page.locator('#status').innerText()), (await statusText()));
// 페이지 사진 2장 추가
await page.setInputFiles('#inAdd', [fx('pageBees1.jpg'), fx('pageBees2.jpg')]);
await waitStatus(/보관 완료/); await idle();
await page.click('#actAnalyze');
ok('분석하기 목록에 찍어 둔 페이지를 자료로 쓴다고 알려 준다', /찍어 둔 페이지 2장/.test(await page.locator('#analyzeMenu').innerText()));
await page.click('#analyzeMenu [data-cmd="mindmap"]');
await waitStatus(/사진에서 글자 읽는 중/);
ok('분석하기를 누르면 먼저 사진에서 글자를 읽는다(찍어 둔 페이지)', /사진에서 글자 읽는 중/.test(await statusText()));
await waitStatus(/보관 완료/); await idle();
const pg = await page.evaluate(async () => {
  const { S } = window.__atlas;
  const photos = S.items.filter((x) => x.kind === 'photo');
  const an = S.items.filter((x) => x.kind === 'analysis').pop();
  const { buildModel } = await import('/js/analysis.js');
  const m = buildModel('mindmap', { ...S.book, pages: photos.map((x) => ({ id: x.id, text: x.meta.ocrText })) });
  return { n: photos.length, ocr: photos.map((x) => (x.meta.ocrText || '').length), has: photos.every((x) => /벌/.test(x.meta.ocrText || '')), basis: an && an.meta.basis, type: an && an.analysisType, heads: m.ok ? m.branches.map((b) => b.heading + ':' + b.src) : m.why };
});
console.log('   페이지 분석:', JSON.stringify(pg));
ok('찍은 페이지 2장의 글자가 읽혀 저장된다', pg.n === 2 && pg.ocr.every((n) => n > 60) && pg.has, JSON.stringify(pg.ocr));
ok('분석이 만들어지고 근거에 "내가 찍은 페이지 2장"이 표시된다', pg.type === 'mindmap' && /내가 찍은 페이지 2장/.test(pg.basis || ''), pg.basis);
ok('분석의 핵심 단어·문장이 찍은 페이지에서 나온다(공개 소개글이 아님)', Array.isArray(pg.heads) && pg.heads.length >= 2 && pg.heads.every((h) => /:page$/.test(h)) && pg.heads.some((h) => /벌|협력|꽃|일벌/.test(h)), JSON.stringify(pg.heads));
// 같은 자료로 다시 누르면 글자를 다시 읽지 않고 이미 만든 분석으로 이동
await analyze('mindmap');
await page.waitForFunction(() => /이미 보관된 분석이에요/.test((document.querySelector('#status') || {}).innerText || ''), null, { timeout: 15000 });
ok('같은 페이지로 다시 누르면 새로 읽거나 만들지 않고 이미 만든 분석을 연다', true);
// 페이지를 더 추가하면 같은 분석도 새 자료로 다시 만든다 (새 사진 1장만 읽는다)
await addOne(fx('pageBees1.jpg'));
await waitStatus(/보관 완료/); await idle();
await analyze('mindmap');
await waitStatus(/사진에서 글자 읽는 중/);
await page.waitForFunction(() => /1 \/ 1장/.test(document.querySelector('#status').innerText) || /보관 완료/.test(document.querySelector('#status').innerText), null, { timeout: 60000 });
await waitStatus(/보관 완료/); await idle();
const nA = await page.evaluate(() => window.__atlas.S.items.filter((x) => x.analysisType === 'mindmap').length);
ok('사진을 더 추가하면 같은 분석을 새 자료로 다시 만든다', nA === 2, `손글씨 지도 ${nA}장`);

// ───── 아무것도 읽지 못한 사진 → 같은 화면에서 직접 검색 ─────
await newBook();
await page.setInputFiles('#inCover', fx('blank.jpg'));
await page.waitForSelector('#sheet:not([hidden])', { timeout: 120000 });
await idle();
ok('글자·바코드가 없는 사진이면 실패를 알리고 같은 화면에서 ISBN/제목 직접 검색을 연다', /직접 검색/.test(await page.locator('#sheet h2').innerText()) && /읽지 못했어요/.test(await page.locator('#status').innerText()));
await shot('10b-nothing-read');
await page.fill('#sheet input[type=search]', '9780735211292');
await page.click('#sheet .btn.accent');
await page.waitForSelector('#sheet .cand');
ok('직접 입력한 ISBN으로 책 정보를 찾는다', /Atomic Habits/.test(await page.locator('#sheet .cand').first().innerText()));
await page.locator('#sheet .cand').first().click();
await waitStatus(/이미 보관한 책이에요|보관 완료/); await idle();

// ───── 다시 찍기: 못 읽은 사진은 같은 방식으로 바로 다시 찍을 수 있다 ─────
await newBook();
await page.setInputFiles('#inCover', fx('blank.jpg'));
await page.waitForSelector('#sheet:not([hidden])', { timeout: 120000 });
await idle();
ok('못 읽은 사진의 직접 검색 시트에 다시 찍기 버튼이 있다', await page.locator('#sheet #retakeBtn').isVisible());
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#sheet #retakeBtn')]);
const afterRetake = await page.evaluate(() => ({ preview: !!window.__atlas.S.preview, sheet: !document.querySelector('#sheet').hidden, title: document.querySelector('#bookTitle').innerText }));
ok('다시 찍기: 이전 사진을 비우고 같은 방식(표지 찍기)의 카메라를 바로 연다', fc && !afterRetake.preview && !afterRetake.sheet && /표지에서 책 제목을 읽어요/.test(afterRetake.title), JSON.stringify(afterRetake));
// 다시 찍은 사진으로 이어서 인식된다
await fc.setFiles(fx('coverHabits.jpg'));
await waitStatus(/이미 보관한 책이에요|보관 완료/); await idle();
ok('다시 찍은 사진으로 이어서 인식·보관된다', /Atomic Habits/.test(await page.locator('#bookTitle').innerText()));
// 표지와 상관없는 후보는 목록에서 뺀다
const plaus = await page.evaluate(async () => {
  const { plausible } = await import('/js/match.js');
  return { junk: plausible({ isbn: false, author: false, publisher: false, mainCov: 0.2 }), ok1: plausible({ isbn: false, author: true, publisher: false, mainCov: 0.1 }), ok2: plausible({ isbn: false, author: false, publisher: false, mainCov: 0.8 }) };
});
ok('표지와 근거가 전혀 없는 후보(예: 엉뚱한 외국어 책)는 후보 목록에서 제외한다', !plaus.junk && plaus.ok1 && plaus.ok2, JSON.stringify(plaus));

// ───── 책 본문 페이지만 고른 경우: 오래 돌지 않고 바로 안내 ─────
await newBook();
const tPage = Date.now();
await page.setInputFiles('#inPick', fx('pageDense.jpg'));
await waitStatus(/본문 페이지로 보여요/, 60000);
const pageMs = Date.now() - tPage;
ok('본문 페이지 사진만 고르면 ISBN 숫자·제목 찾기를 오래 돌리지 않고 바로 안내한다', pageMs < 25000 && /표지 앞면|바코드/.test(await page.locator('#status').innerText()), `${pageMs}ms`);
ok('안내와 함께 다시 찍기·직접 검색을 고를 수 있고 인식 상태는 끝난다', (await page.locator('#status .acts button').count()) === 2 && !(await page.evaluate(() => window.__atlas.S.busy)));
await shot('33-page-only');
// ───── 인식 중에는 취소 버튼이 있어 멈출 수 있다 ─────
await newBook();
await page.setInputFiles('#inCover', fx('coverVertical.jpg'));
await page.waitForSelector('#status .acts >> text=취소', { timeout: 30000 });
await page.click('#status .acts >> text=취소');
await idle();
const cancelled = await page.evaluate(() => ({ busy: window.__atlas.S.busy, outcome: (window.__atlas.S.lastRecog || {}).outcome, preview: !!window.__atlas.S.preview, status: document.querySelector('#status').hidden }));
ok('인식 중 취소를 누르면 멈추고 처음 상태로 돌아간다', !cancelled.busy && cancelled.outcome === 'cancelled' && !cancelled.preview && cancelled.status, JSON.stringify(cancelled));

// ───── 책 4: 작은 영문 부제만 일치 → 자동 확정 금지 ─────
await newBook();
await page.setInputFiles('#inCover', fx('coverSubOnly.jpg'));
await waitStatus(/제목 인식 완료/);
await page.waitForSelector('#sheet:not([hidden])', { timeout: 120000 });
const rec4 = await page.evaluate(() => window.__atlas.S.lastRecog);
ok('작은 영문 부제만 일치하면 자동 확정하지 않고 후보 선택을 요청', rec4.outcome === 'ambiguous', JSON.stringify(rec4.decision && { s: rec4.decision.status, r: rec4.decision.reason, top: rec4.decision.top && rec4.decision.top.title }));
await shot('11-candidates');
const candTxt = await page.locator('#sheet').innerText();
ok('후보에 근거 표시(작은 글씨에서만 일치 등)', /작은 글씨|부제|저자 확인 안 됨/.test(candTxt));
// 직접 검색으로 전환
await page.click('text=여기에 없어요');
await page.waitForSelector('#sheet input[type=search]');
await page.fill('#sheet input[type=search]', '인류의 기원');
await page.click('#sheet .btn.accent');
await page.waitForSelector('#sheet .cand');
await shot('12-manual');
await page.locator('#sheet .cand').first().click();
await waitStatus(/보관 완료/); await idle();
ok('같은 화면에서 직접 검색해 책 4를 보관', (await page.locator('#bookTitle').innerText()) === '인류의 기원', await page.locator('#bookTitle').innerText());

// ───── 사진 선택(앨범에서 여러 장): 표지 + 바코드 사진을 함께 → 이미 보관한 책이면 그 책에 추가 ─────
await newBook();
await page.setInputFiles('#inPick', [fx('coverHabits.jpg'), fx('barTilt.jpg')]);
await waitStatus(/이미 보관한 책이에요|보관 완료/); await idle();
const recPick = await page.evaluate(() => ({ r: window.__atlas.S.lastRecog, t: window.__atlas.S.book.title, n: window.__atlas.S.items.length, kinds: window.__atlas.S.items.map((x) => x.kind) }));
ok('사진 선택(여러 장): 바코드 사진에서 ISBN을 읽어 이미 보관한 책에 새 사진을 추가', recPick.r.isbn === '9780735211292' && recPick.t === 'Atomic Habits' && recPick.kinds.filter((k) => k === 'page' || k === 'barcode').length >= 2, JSON.stringify({ outcome: recPick.r.outcome, n: recPick.n, kinds: recPick.kinds }));

// ───── 보관함 ─────
await toLibrary();
await shot('13-library');
const rows = await page.locator('.book-card').count();
const libText = await page.locator('#bookList').innerText();
ok('서재: 표지 썸네일·제목·이미지 수가 보이는 책 목록', rows >= 3 && /이미지 \d+장/.test(libText) && (await page.locator('.book-card .th img').count()) >= 3, `${rows}권 / ${libText.replace(/\n/g, ' | ').slice(0, 160)}`);

// ───── 사피엔스 열어서 페이지 찍기 / 사진 추가(여러 장) / 분석 추가 ─────
await openBook('사피엔스');
await addOne(fx('barFull.jpg'));
await waitStatus(/보관 완료/); await idle();
await page.setInputFiles('#inAdd', [fx('coverHabits.jpg'), fx('barCropRot.jpg')]);
await waitStatus(/보관 완료/); await idle();
// 자료 입력 → 자료가 바뀌었으니 같은 분석도 새 이미지로 만들어 이어서 보관
await page.click('#actAnalyze'); await page.click('#analyzeMenu [data-cmd="materials"]');
await page.waitForSelector('textarea[aria-label="내 메모와 본문"]');
await page.fill('textarea[aria-label="내 메모와 본문"]', '인류는 이야기를 믿는 힘으로 협력했다. 농업은 풍요와 노동의 굴레를 함께 가져왔다. 과학은 무지를 인정하는 데서 시작했다.');
await page.click('#sheet .btn.accent');
await analyze('mindmap');
await waitStatus(/보관 완료/); await idle();
const order1 = await page.evaluate(() => window.__atlas.S.items.map((x) => x.kind + (x.analysisType ? ':' + x.analysisType : '')));
console.log('   저장 순서:', order1.join(' > '));
await shot('14-added');

// 새로고침 후 같은 순서로 다시 열리는지
await page.reload();
await page.waitForFunction(() => window.__atlas && window.__atlas.ready);
await openBook('사피엔스');
const afterReload = await page.evaluate(() => ({ title: window.__atlas.S.book.title, order: window.__atlas.S.items.map((x) => x.kind + (x.analysisType ? ':' + x.analysisType : '')), idx: window.__atlas.S.idx }));
ok('새로고침 후 서재에서 책이 그대로 열린다', afterReload.title === '사피엔스');
ok('새로고침 후 저장 순서가 그대로 유지된다', JSON.stringify(afterReload.order) === JSON.stringify(order1), afterReload.order.join(' > '));
// 처음부터 넘겨보기: 이전 버튼으로 표지까지, 다음 버튼/스와이프로 끝까지
for (let i = 0; i < 20; i++) { if (await page.locator('#prev').isDisabled()) break; await page.click('#prev'); }
ok('이전 버튼으로 표지(첫 장)까지 이동', /^1 \/ \d+ · 표지/.test(await page.locator('#pagerText').innerText()), await page.locator('#pagerText').innerText());
await shot('15-cover-first');
const labels = [];
for (let i = 0; i < afterReload.order.length; i++) {
  labels.push((await page.locator('#pagerText').innerText()).replace(/^\d+ \/ \d+ · /, ''));
  if (i < afterReload.order.length - 1) {
    // 스와이프로 넘기기 (마우스 포인터 이벤트)
    const box = await page.locator('#stageFrame').boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.5, y); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.08, y, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(120);
  }
}
console.log('   넘겨본 순서:', labels.join(' → '));
ok('좌우 스와이프로 저장 순서대로 끝까지 넘겨진다', labels.length === afterReload.order.length && labels[0] === '표지' && /분석 · 손글씨 지도/.test(labels[labels.length - 1]), labels.join(' → '));
// 확대·이동은 별도 화면 없이 책 화면 안에서 한다
ok('별도 확대 화면이 없다(한 화면으로 합침)', (await page.locator('#zoom').count()) === 0 && (await page.locator('#zoomBtn').count()) === 0);
const tr = () => page.evaluate(() => document.querySelector('#stageImg').style.transform);
await page.waitForFunction(() => document.querySelector('#stageImg').naturalWidth > 0);
const s0 = await tr();
const fit0 = await page.evaluate(() => { const i = document.querySelector('#stageImg').getBoundingClientRect(), f = document.querySelector('#stageFrame').getBoundingClientRect(); return { w: Math.round(i.width), fw: Math.round(f.width), inside: i.left >= f.left - 1 && i.right <= f.right + 1 && i.bottom <= f.bottom + 1 }; });
ok('책 화면에서 이미지가 카드 폭에 맞춰 잘리지 않고 크게 보인다', fit0.inside && fit0.w >= fit0.fw * 0.9, JSON.stringify(fit0));
const zb = await page.locator('#stageFrame').boundingBox();
await page.mouse.move(zb.x + zb.width / 2, zb.y + zb.height / 2); await page.mouse.wheel(0, -300); await page.mouse.wheel(0, -300);
await page.waitForTimeout(150);
const s1 = await tr();
ok('책 화면에서 바로 확대할 수 있다(손가락 벌리기·마우스 휠)', s0 !== s1 && /scale\(/.test(s1), `${s0} → ${s1}`);
await shot('16-zoom-inline');
await page.mouse.dblclick(zb.x + zb.width / 2, zb.y + zb.height / 2);
ok('확대한 상태에서 두 번 탭하면 원래 크기로 돌아온다', (await tr()) === s0, await tr());
ok('확대·축소 버튼(＋ − 맞춤)은 없다(손으로 확대)', (await page.locator('#zoomCtl, #zIn, #zOut, #zReset').count()) === 0);
// 두 번 탭으로 확대, 확대한 상태에서 끌면 이동, 맞춤 상태에서 밀면 다음 장
const box = await page.locator('#stageFrame').boundingBox();
await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
const sz = await tr();
await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45, { steps: 5 }); await page.mouse.up();
const sp = await tr();
ok('두 번 탭으로 확대되고, 확대한 상태에서 끌면 이동한다(장이 넘어가지 않음)', sz !== s0 && sp !== sz && (await page.evaluate(() => window.__atlas.S.idx)) === afterReload.order.length - 1, `${sz} → ${sp}`);
await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
// 책 화면에서 사진 추가하면 방금 추가한 사진이 바로 그 자리에 보인다
const nBefore = await page.evaluate(() => window.__atlas.S.items.length);
await addOne(fx('barTilt.jpg'), 'edit');
await page.waitForFunction((n) => window.__atlas.S.items.length === n + 1 && !document.body.classList.contains('busy'), nBefore, { timeout: 60000 });
await page.waitForFunction(() => document.querySelector('#stageImg').naturalWidth > 0 && /추가한 사진/.test(document.querySelector('#pagerText').textContent));
const zi = await page.evaluate(() => ({ kind: window.__atlas.S.items[window.__atlas.S.idx].kind, last: window.__atlas.S.idx === window.__atlas.S.items.length - 1, shown: document.querySelector('#stageImg').naturalWidth > 0, pager: document.querySelector('#pagerText').textContent }));
ok('사진 추가 후 방금 추가한 사진이 같은 화면에 바로 보인다', zi.kind === 'photo' && zi.last && zi.shown, JSON.stringify(zi));
await shot('16b-photo-added');
order1.push('photo');

// ───── 이미지 손상 → 상태 표시 → 원본 사진 다시 넣기 ─────
await page.evaluate(async () => {
  const S = window.__atlas.S; const it = S.items[2]; // 세 번째 항목의 파일을 망가뜨림
  it.blob = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])], { type: 'image/jpeg' }); it.rev = (it.rev || 0) + 1;
  await window.__atlas.DB.putItem(it);
});
await page.reload(); await page.waitForFunction(() => window.__atlas && window.__atlas.ready);
await openBook('사피엔스');
for (let i = 0; i < 20; i++) { if (await page.locator('#prev').isDisabled()) break; await page.click('#prev'); }
for (let i = 0; i < 2; i++) await page.click('#next');
await page.waitForSelector('#broken:not([hidden])');
await shot('17-broken');
ok('열리지 않는 이미지는 상태를 표시한다', /이미지를 열 수 없어요/.test(await page.locator('#broken').innerText()));
const idxBefore = await page.evaluate(() => window.__atlas.S.idx);
await page.setInputFiles('#inReplace', fx('coverHabits.jpg'));
await waitStatus(/보관 완료/); await idle();
await page.waitForSelector('#broken', { state: 'hidden' });
const idxAfter = await page.evaluate(() => window.__atlas.S.idx);
ok('같은 페이지에 원본 사진을 다시 넣어 복구', idxBefore === idxAfter && (await page.locator('#stageImg').evaluate((i) => i.complete && i.naturalWidth > 0)), `idx ${idxBefore}→${idxAfter}`);
await shot('18-recovered');
await page.reload(); await page.waitForFunction(() => window.__atlas && window.__atlas.ready);
await openBook('사피엔스');
const order2 = await page.evaluate(() => window.__atlas.S.items.map((x) => x.kind + (x.analysisType ? ':' + x.analysisType : '')));
ok('복구 후 새로고침해도 순서 유지', JSON.stringify(order2) === JSON.stringify(order1));

// ───── 폴더: 만들기 · 폴더 안에서 책 추가 · 이동 · 이름 바꾸기 · 삭제 ─────
await toLibrary();
await page.click('#folderNew');
await page.fill('#sheet input[type=text]', '소설');
await page.click('#sheet .btn.accent');
await page.waitForSelector('.folder-tile[data-folder]');
ok('새 폴더를 만들면 서재 첫 화면에 폴더 캐릭터가 생긴다', /소설/.test(await page.locator('#folderGrid').innerText()) && (await page.locator('.folder-tile svg').count()) >= 2);
await shot('19-folders');
await page.locator('.folder-tile[data-folder]').first().click();
await page.waitForSelector('#folderEmpty');
ok('폴더를 열면 비어 있다고 알린다', /이 폴더는 비어 있어요/.test(await page.locator('#libBody').innerText()));
// 폴더 안에서 책 추가 → 그 폴더에 들어간다
await page.click('#btnAddBook');
await page.waitForSelector('#bookView:not([hidden])');
await page.setInputFiles('#inBarcode', fx('barCropOnlyDigits.jpg'));
await waitStatus(/이미 보관한 책이에요|보관 완료/); await idle();
const inFolderBook = await page.evaluate(async () => { const S = window.__atlas.S; const f = await window.__atlas.DB.listFolders(); return { title: S.book.title, folderIsSoseol: S.book.folderId === f[0].id }; });
ok('폴더를 연 채 추가한 새 책(Dune)은 그 폴더에 들어간다', inFolderBook.folderIsSoseol && inFolderBook.title === 'Dune', JSON.stringify(inFolderBook));
await toLibrary();
ok('폴더를 열어 둔 채 서재로 돌아오면 같은 폴더가 열려 있다', await page.locator('#folderRename').isVisible());
await shot('20-folder-open');
// 이름 바꾸기
await page.click('#folderRename');
await page.fill('#sheet input[type=text]', '소설 읽기');
await page.click('#sheet .btn.accent');
await page.waitForFunction(() => /소설 읽기/.test(document.querySelector('#libBody').innerText));
ok('폴더 이름을 바꿀 수 있다', true);
// 폴더 밖으로 나가 첫 화면에서 책 ⋯ 로 폴더 이동
await page.click('#folderBack');
await page.waitForSelector('#folderGrid');
const tileText = await page.locator('.folder-tile[data-folder]').first().innerText();
ok('첫 화면 폴더 타일에 책 수가 표시된다', /소설 읽기/.test(tileText) && /책 1/.test(tileText), tileText.replace(/\n/g, ' '));
await page.locator('.book-card', { hasText: '사피엔스' }).locator('.more').click();
await page.click('#sheet >> text=폴더로 이동');
await page.locator('#sheet [data-folder]').first().click();
await page.waitForFunction(() => /책 2/.test(document.querySelector('.folder-tile[data-folder]').innerText));
ok('책 카드 ⋯ 메뉴로 폴더에 옮기면 첫 화면 목록에서 빠지고 폴더 책 수가 늘어난다', (await page.locator('.book-card', { hasText: '사피엔스' }).count()) === 0);
// 폴더 삭제 → 책은 남고 첫 화면으로
await page.locator('.folder-tile[data-folder]').first().click();
await page.waitForSelector('#folderDelete');
page.once('dialog', (d) => d.accept());
await page.click('#folderDelete');
await page.waitForSelector('#folderGrid');
ok('폴더를 지워도 책은 지워지지 않고 첫 화면으로 나온다', (await page.locator('.book-card', { hasText: '사피엔스' }).count()) === 1 && (await page.locator('.folder-tile[data-folder]').count()) === 0);
await shot('21-after-folder-delete');


// ── 표지 색상 변경 ──
await page.locator('.book-card', { hasText: '사피엔스' }).locator('.more').click();
await page.click('#sheet >> text=표지 색상 바꾸기');
await page.waitForSelector('#sheet .palette .sw');
await page.click('#sheet .palette .sw[data-color="#6b2f3a"]');
await page.waitForFunction(() => { const c = document.querySelector('.book-card.colored'); return c && getComputedStyle(c).getPropertyValue('--bc').trim() === '#6b2f3a'; });
ok('표지 색을 바꾸면 서재 카드에 그 색이 입혀진다', true);
const savedColor = await page.evaluate(async () => (await window.__atlas.DB.listBooks()).find((b) => /사피엔스/.test(b.title)).color);
ok('표지 색은 책에 저장된다', savedColor === '#6b2f3a', savedColor);
await shot('22-library-colored');
await page.reload(); await page.waitForSelector('.book-card');
ok('새로고침 뒤에도 표지 색이 남아 있다', (await page.locator('.book-card.colored').count()) === 1);
// 색상 카드 추가 → 책 화면에서 보이고, 색을 바꾸면 카드가 다시 그려진다
await page.locator('.book-card', { hasText: '사피엔스' }).locator('.hit').click();
await page.waitForSelector('#stage img, #stage canvas', { timeout: 8000 }).catch(() => {});
await page.click('#btnMenu');
await page.click('#sheet >> text=표지 색상');
await page.click('#sheet >> text=표지 카드 추가');
await page.evaluate(async () => { for (let k = 0; k < 60; k++) { const b = (await window.__atlas.DB.listBooks()).find((x) => /사피엔스/.test(x.title)); if ((await window.__atlas.DB.listItems(b.id)).some((i) => i.meta && i.meta.from === 'generated-card')) return; await new Promise((r) => setTimeout(r, 200)); } });
const before = await page.evaluate(async () => { const b = (await window.__atlas.DB.listBooks()).find((x) => /사피엔스/.test(x.title)); const it = (await window.__atlas.DB.listItems(b.id)).find((i) => i.meta && i.meta.from === 'generated-card'); return it.blob.size; });
await page.click('#btnMenu');
await page.click('#sheet >> text=표지 색상');
await page.click('#sheet .palette .sw[data-color="#1f5c46"]');
await page.waitForTimeout(1200);
const after = await page.evaluate(async () => { const b = (await window.__atlas.DB.listBooks()).find((x) => /사피엔스/.test(x.title)); const it = (await window.__atlas.DB.listItems(b.id)).find((i) => i.meta && i.meta.from === 'generated-card'); return it.blob.size; });
ok('색상 표지 카드는 색을 바꾸면 다시 그려진다', before !== after, `${before} → ${after}`);
await shot('23-book-colored-card');

// ── PDF 내보내기 ──
await page.click('#btnMenu');
await page.click('#sheet >> text=PDF로 저장');
await page.click('#pdfGo');
await page.waitForSelector('#pdfDl', { timeout: 120000 });
const pdfInfo = await page.evaluate(async () => {
  const p = window.__lastPdf; const buf = new Uint8Array(await p.blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { name: p.name, size: p.size, pages: p.pages, b64: btoa(bin), dl: document.querySelector('#pdfDl').getAttribute('download') };
});
fs.writeFileSync(path.join(OUT, 'book.pdf'), Buffer.from(pdfInfo.b64, 'base64'));
ok('PDF가 만들어지고 파일 이름이 책 제목을 따른다', pdfInfo.size > 20000 && /사피엔스.*독서정리\.pdf$/.test(pdfInfo.dl), `${pdfInfo.dl} ${pdfInfo.pages}쪽 ${pdfInfo.size}B`);
await shot('24-pdf-ready');
await page.click('#sheetClose');


// ── 이미지는 Blob 이 아니라 바이트로 저장 (iPhone 에서 Blob 파일이 사라지는 문제 대비) ──
const rawItems = () => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('reading-atlas'); r.onerror = () => rej(r.error);
  r.onsuccess = () => { const q = r.result.transaction('items').objectStore('items').getAll(); q.onsuccess = () => res(q.result.map((x) => ({ id: x.id, blob: x.blob instanceof Blob, data: x.blobData instanceof ArrayBuffer ? x.blobData.byteLength : 0, thumbData: x.thumbData instanceof ArrayBuffer, status: x.status }))); q.onerror = () => rej(q.error); };
}));
let raw = await rawItems();
ok('보관된 이미지는 모두 바이트(ArrayBuffer)로 저장돼 있다', raw.length > 5 && raw.every((r) => !r.blob && r.data > 0 && r.thumbData), `${raw.length}개`);
// 예전 방식(Blob)으로 저장된 이미지가 있어도 실행 시 바이트로 옮겨지고 그대로 열린다
const legacyId = await page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('reading-atlas'); r.onerror = () => rej(r.error);
  r.onsuccess = () => {
    const db = r.result; const g = db.transaction('items').objectStore('items').getAll();
    g.onsuccess = async () => {
      const it = g.result.find((x) => x.blobData); const blob = new Blob([it.blobData], { type: it.blobType });
      const rec = { ...it, id: 'legacy-test', blob }; delete rec.blobData; delete rec.blobType;
      const tx = db.transaction(['items', 'meta'], 'readwrite');
      tx.objectStore('items').put(rec); tx.objectStore('meta').put({ key: 'bytesMigrated', value: false });
      tx.oncomplete = () => res(rec.id); tx.onerror = () => rej(tx.error);
    };
  };
}));
raw = await rawItems();
ok('(준비) 예전 방식 Blob 이미지 한 장을 만들어 둠', raw.find((r) => r.id === legacyId && r.blob));
await page.reload(); await page.waitForSelector('.book-card');
raw = await rawItems();
const mig = raw.find((r) => r.id === legacyId);
ok('앱을 다시 열면 예전 Blob 이미지가 바이트 방식으로 옮겨진다', mig && !mig.blob && mig.data > 0, JSON.stringify(mig));
const readable = await page.evaluate(async () => { const it = await window.__atlas.DB.getItem('legacy-test'); const b = await createImageBitmap(it.blob); return b.width > 0; });
ok('옮긴 뒤에도 이미지가 열린다', readable);
// 사진 글자 읽기 같은 정보 갱신(putItem)을 해도 이미지가 그대로 열린다
const afterPut = await page.evaluate(async () => { const DB = window.__atlas.DB; const it = await DB.getItem('legacy-test'); it.meta = { ...(it.meta || {}), ocrText: 'x' }; await DB.putItem(it); const again = await DB.getItem('legacy-test'); const b = await createImageBitmap(again.blob); await DB.deleteItem('legacy-test'); return b.width > 0 && again.meta.ocrText === 'x'; });
ok('정보만 갱신해도 이미지는 그대로 열린다', afterPut);


// ── 사진 편집: 자르기 · 형광펜 · 문장 추출 ──
const unit = await page.evaluate(async () => {
  const m = await import('./js/editor.js');
  const wobbly = Array.from({ length: 12 }, (_, i) => ({ x: 100 + i * 40, y: 300 + (i % 2) * 6 }));
  const st = m.straighten(wobbly, 40);
  const diag = Array.from({ length: 12 }, (_, i) => ({ x: 100 + i * 40, y: 100 + i * 40 }));
  const regs = m.strokeRegions([{ width: 40, pts: [{ x: 100, y: 300 }, { x: 600, y: 300 }] }, { width: 40, pts: [{ x: 580, y: 310 }, { x: 900, y: 310 }] }, { width: 40, pts: [{ x: 100, y: 900 }, { x: 500, y: 900 }] }], 1200, 1600);
  return { straightLen: st.length, sameY: st.length === 2 && st[0].y === st[1].y, diagKept: m.straighten(diag, 40).length === 12, regions: regs.length, topFirst: regs[0] && regs[0].y < regs[1].y,
    sent: m.toSentences('이 책은 인류의 역사를 다룬다. 저자는 세 가지 혁명을 말한다. 마지막 장은 미래를 묻는다.').split('\n').length };
});
ok('형광펜 획은 거의 직선이면 곧게 펴지고, 대각선은 그대로 둔다', unit.sameY && unit.diagKept, JSON.stringify(unit));
ok('겹치는 형광펜 영역은 하나로 합쳐 위에서 아래로 정렬된다', unit.regions === 2 && unit.topFirst, `${unit.regions}개`);
ok('읽은 글자를 문장 단위로 나눈다', unit.sent === 3, `${unit.sent}줄`);
// 글자가 있는 사진으로 이동 (앞 단계에서 새로고침해 서재로 돌아와 있으므로 책을 다시 연다)
await page.locator('.book-card', { hasText: '사피엔스' }).locator('.hit').click();
await page.waitForFunction(() => window.__atlas.S.book && window.__atlas.S.items.length > 5);
const photoIdx = await page.evaluate(async () => { const { S, DB } = window.__atlas; const all = await DB.listItems(S.book.id); return all.findIndex((i) => i.kind === 'photo' && i.meta && /[가-힣]{3,}/.test(i.meta.ocrText || '')); });
ok('(준비) 글자가 있는 추가한 사진이 있다', photoIdx >= 0, String(photoIdx));
for (let g = 0; g < 30; g++) { const cur = await page.evaluate(() => window.__atlas.S.idx); if (cur === photoIdx) break; await page.click(cur < photoIdx ? '#next' : '#prev'); }
await page.waitForSelector('#editBtn:not([hidden])');
ok('사진 위에 편집 버튼이 보인다', true);
const countItems = () => page.evaluate(async () => (await window.__atlas.DB.listItems(window.__atlas.S.book.id)).length);
const n0 = await countItems();
await page.click('#editBtn');
await page.waitForSelector('#editor .ed-over');
await page.waitForTimeout(400);
await shot('41-editor-area');
const edBox = async () => page.locator('#editor .ed-over').boundingBox();
// 자르기: 기본 영역(가장자리 4% 안쪽)으로 자르면 사진이 작아진다
const w0 = await page.evaluate(() => window.__editor.base.width);
await page.click('#editor .ed-act[data-act="crop"]');
const w1 = await page.evaluate(() => window.__editor.base.width);
ok('자르기를 누르면 사진이 선택 영역만큼 작아진다', w1 < w0 * 0.95 && w1 > w0 * 0.85, `${w0} → ${w1}`);
// 되돌리기
await page.click('#editor .ed-undo');
const w2 = await page.evaluate(() => window.__editor.base.width);
ok('되돌리기를 누르면 원래 크기로 돌아온다', w2 === w0, `${w2}`);
// 형광펜: 손가락으로 글줄 위를 칠한다
await page.click('#editor .ed-act[data-act="mark"]');
let b = await edBox();
await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.5);
await page.mouse.down();
for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + b.width * (0.2 + i * 0.07), b.y + b.height * 0.5 + (i % 2) * 2);
await page.mouse.up();
const nStr = await page.evaluate(() => window.__editor.strokes.length);
ok('형광펜으로 칠하면 획이 생기고 곧은 선으로 펴진다', nStr === 1 && (await page.evaluate(() => window.__editor.strokes[0].pts.length)) === 2, `${nStr}획`);
await page.click('#editor .ed-dot:nth-child(3)');
const col = await page.evaluate(() => { const s = window.__editor.strokes; return s.length; });
await shot('25-editor-mark');
// 문장 추출: 사진 전체 읽기 → 문장을 발췌로 저장
await page.click('#editor .ed-btn.gold'); // 칠하기 끝 → 영역 고르기로 돌아온다
await page.click('#editor .ed-act[data-act="extract"]');
await page.waitForSelector('#cardEditor canvas.ce-prev', { timeout: 120000 });
const exText = await page.evaluate(() => window.__cardEditor.st.text);
ok('문장 추출: 중간 화면 없이 바로 카드 편집기가 열리고 읽은 글자가 글 칸에 들어 있다', /[가-힣]{2,}/.test(exText) && (await page.locator('#editor textarea.ed-text').count()) === 0, exText.replace(/\n/g, ' / ').slice(0, 60));
const tabNames = await page.locator('#cardEditor .ce-tab').allInnerTexts();
ok('카드 편집기: 도구 줄은 글 · 컬러·배경 · 사진 배경 · 화면비율 순서이고, 처음에는 조작판이 접혀 카드만 크게 보인다', tabNames.map((t) => t.replace(/\s+/g, '').replace(/[^가-힣·]/g, '')).join('|') === '글|컬러·배경|사진배경|화면비율' && !(await page.locator('#cardEditor .ce-panel').isVisible()) && (await page.locator('#cardEditor.tray').count()) === 0, tabNames.join('|'));
const stageBox = await page.evaluate(() => { const c = document.querySelector('#cardEditor canvas.ce-prev').getBoundingClientRect(), d = document.querySelector('#cardEditor .ce-dock').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height), gap: Math.round(d.top - c.bottom), vw: window.innerWidth }; });
ok('미리보기가 화면 폭 대부분을 쓰고 도구 줄 바로 위까지 내려온다', stageBox.w >= stageBox.vw * 0.8 && stageBox.h >= 400, JSON.stringify(stageBox));
await shot('26-editor-extract');
await page.click('#cardEditor [data-tab="text"]'); await page.waitForSelector('#cardEditor.tray .ce-panel');
ok('글 도구를 누르면 조작판이 올라오고 글꼴만 먼저 보인다', (await page.locator('#cardEditor [data-font="batang"]').isVisible()) && !(await page.locator('#ceSize').isVisible()) && !(await page.locator('#ceCopy').isVisible()));
await page.click('#cardEditor [data-tab="text"]'); await page.waitForTimeout(350);
ok('같은 도구를 다시 누르면 조작판이 접힌다', !(await page.locator('#cardEditor .ce-panel').isVisible()));
await page.click('#cardEditor [data-tab="text"]'); await page.click('#cardEditor .ce-fold'); await page.waitForTimeout(350);
ok('조작판의 ✕를 누르면 접힌다', !(await page.locator('#cardEditor .ce-panel').isVisible()));
await page.click('#cardEditor [data-tab="text"]'); await page.waitForSelector('#cardEditor.tray .ce-panel');
await page.click('#cardEditor [data-sub="more"]');
await page.click('#ceExcerpt');
await page.waitForFunction(() => (window.__atlas.S.book.excerpts || []).length === 1);
ok('글 탭의 ‘발췌 저장’으로 읽은 문장을 발췌로 저장하면 책에 남는다', (await page.textContent('#ceExcerpt')).includes('저장됨'));
// 복사 버튼, 글씨 크기·글자색·정렬
await page.evaluate(() => { window.__copied = ''; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
await page.click('#ceCopy');
ok('문장 칸 옆 복사 버튼이 문장을 클립보드로 복사한다', (await page.evaluate(() => window.__copied)).trim() === exText.trim(), await page.evaluate(() => window.__copied));
const px0 = await page.evaluate(() => { const o = window.__cardEditor.st.style; return { pct: o.fontPct, ink: o.inkColor, align: o.align }; });
await page.click('#cardEditor [data-sub="size"]'); await page.fill('#ceSize', '70'); await page.waitForTimeout(350);
await page.click('#cardEditor [data-sub="ink"]'); await page.click('#ceInk [data-ink="#ff6b5b"]');
await page.click('#cardEditor [data-sub="align"]'); await page.click('#cardEditor [data-align="center"]'); await page.waitForTimeout(500);
const px1 = await page.evaluate(() => { const o = window.__cardEditor.st.style; return { pct: o.fontPct, ink: o.inkColor, align: o.align }; });
ok('글씨 크기·글자색·정렬을 바꾸면 값이 반영된다', px0.align === 'left' && px1.pct === 70 && px1.ink === '#ff6b5b' && px1.align === 'center', JSON.stringify([px0, px1]));
const rnd = await page.evaluate(async () => {
  const m = await import('./js/cardnews.js');
  const bk = { title: '시험 책', authors: ['저자'] }, t = '글씨 크기와 정렬을 시험하는 짧은 문장입니다.';
  const bbox = (c) => { const g = c.getContext('2d'); const W = c.width, H = c.height, d = g.getImageData(0, Math.round(H * 0.3), W, Math.round(H * 0.4)).data; let x0 = W, x1 = 0, red = 0;
    for (let y = 0; y < Math.round(H * 0.4); y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] > 200 && d[i + 1] < 130 && d[i + 2] < 120) { red++; if (x < x0) x0 = x; if (x > x1) x1 = x; } }
    return { x0, x1, red, W }; };
  const base = { theme: 'solid', color: '#ffffff' };
  const L = await m.renderCardNews(bk, t, { ...base, inkColor: '#ff0000', align: 'left', showBook: false });
  const C = await m.renderCardNews(bk, t, { ...base, inkColor: '#ff0000', align: 'center', showBook: false });
  const R = await m.renderCardNews(bk, t, { ...base, inkColor: '#ff0000', align: 'right', showBook: false });
  const big = await m.renderCardNews(bk, t, { ...base, inkColor: '#ff0000', fontPct: 100, showBook: false });
  const small = await m.renderCardNews(bk, t, { ...base, inkColor: '#ff0000', fontPct: 60, showBook: false });
  const a = bbox(L), b = bbox(C), c = bbox(R), e = bbox(big), f = bbox(small);
  return { l: [a.x0, a.x1], c: [b.x0, b.x1], r: [c.x0, c.x1], W: a.W, bigRed: e.red, smallRed: f.red, redSome: a.red > 300 };
});
ok('정렬: 왼쪽·가운데·오른쪽으로 글이 놓이고 글자색이 칠해진다', rnd.redSome && rnd.l[0] < rnd.c[0] && rnd.c[0] < rnd.r[0] && Math.abs((rnd.c[0] + rnd.c[1]) / 2 - rnd.W / 2) < 80 && rnd.r[1] > rnd.W - 130, JSON.stringify(rnd));
ok('글씨 크기: 100%보다 60%가 글자 면적이 작다', rnd.smallRed < rnd.bigRed * 0.8, JSON.stringify([rnd.bigRed, rnd.smallRed]));
// 쪽 아래의 ‘제목 | 저자’ 줄·쪽 번호는 본문이 아니라 화자·출처로 가고, 줄 앞에 떨어진 한 글자(그림자)는 지운다
{
  const sp = await page.evaluate(async () => {
    const e = await import('./js/editor.js'), o = await import('./js/ocr.js');
    const L = (text, h, y, x0, x1) => ({ text, h, y, yb: y + h * 1.44, x0, x1 });
    const frag = e.splitSource([L('아름다움의 반대는', 60, 290, 344, 810), L('추함이 아니라 무심함이다.', 63, 384, 230, 859), L('한 이유 슈테판 자그마이스터', 50, 1370, 600, 1108), L('아름다움이 중요', 26, 1372, 118, 560)]);
    const iso = e.splitSource([L('아름다움의 반대는', 91, 423, 247, 577), L('추함이 아니라 무심함이다.', 95, 564, 118, 700), L('중요한 이유 슈테판 자그마이스터', 62, 2005, 118, 900)]);
    const pg = e.splitSource([L('아름다움의 반대는', 91, 423, 247, 577), L('추함이 아니라 무심함이다.', 95, 564, 118, 700), L('127', 30, 1990, 1000, 1060), L('중요한 이유 슈테판 자그마이스터', 40, 2005, 118, 900)]);
    const body = e.splitSource([L('첫 번째 줄의 글입니다', 60, 100, 50, 700), L('두 번째 줄의 글입니다', 61, 190, 50, 700), L('세 번째 줄의 글입니다', 59, 280, 50, 700), L('네 번째 줄은 짧다', 58, 370, 50, 500)]);
    const W = (t, x0, x1) => ({ text: t, conf: 90, x0, x1 });
    const stray = o.pruneEdges({ text: '래 아름다움의 반대는', conf: 90, words: [W('래', 20, 60), W('아름다움의', 300, 520), W('반대는', 540, 700)] });
    const keep = o.pruneEdges({ text: '그 사람은 말했다', conf: 90, words: [W('그', 100, 140), W('사람은', 160, 300), W('말했다', 320, 460)] });
    return { fragMain: frag.main.map((l) => l.text), fragSrc: frag.source.map((l) => l.text), isoSrc: iso.source.map((l) => l.text), isoMain: iso.main.length, pgMain: pg.main.length, pgSrc: pg.source.map((l) => l.text), bodyMain: body.main.length, bodySrc: body.source.length, stray: stray.text, keep: keep.text };
  });
  ok('쪽 아래 ‘제목 | 저자’ 줄이 조각나 읽혀도 한 줄로 이어 화자·출처로 가고, 본문엔 남지 않는다', sp.fragMain.length === 2 && sp.fragSrc.length === 1 && /아름다움이 중요/.test(sp.fragSrc[0]) && /슈테판/.test(sp.fragSrc[0]), JSON.stringify(sp));
  ok('본문과 멀리 떨어진 아래쪽 한 줄은 글자가 조금만 작아도 화자·출처로 가고, 쪽 번호는 버려진다', sp.isoMain === 2 && sp.isoSrc.length === 1 && sp.pgMain === 2 && sp.pgSrc.length === 1 && !/127/.test(sp.pgSrc.join('')), JSON.stringify(sp));
  ok('보통 본문(줄 크기가 같은 네 줄)은 나누지 않고, 줄 맨 앞에 멀리 떨어진 한 글자만 지운다(정상적인 한 글자 낱말은 둔다)', sp.bodyMain === 4 && sp.bodySrc === 0 && sp.stray === '아름다움의 반대는' && sp.keep === '그 사람은 말했다', JSON.stringify(sp));
  const bf = await page.evaluate(async () => {
    const m = await import('./js/ocr.js'), u = await import('./js/util.js'), e = await import('./js/editor.js');
    const blob = await (await fetch('./tests/fixtures/beautyFooter.jpg')).blob();
    const r = await m.readTextBlockQ(await u.fileToCanvas(blob, 2200)); const x = e.splitSource(r.lines);
    return { main: x.main.map((l) => l.text), src: x.source.map((l) => l.text) };
  });
  ok('쪽 아래에 제목·저자가 있는 사진: 글귀 두 줄만 본문이고, 제목·저자는 출처로 나뉜다', bf.main.length === 2 && /아름다움/.test(bf.main[0]) && /무심함/.test(bf.main[1]) && bf.src.length === 1 && /슈테판/.test(bf.src[0]), JSON.stringify(bf));
}
// 기울어진 글귀 사진(종이 가장자리 그늘·굽은 책장): 짧은 낱말과 줄 끝 꾸밈이 빠지지 않아야 한다
const tq = await page.evaluate(async () => {
  const m = await import('./js/ocr.js'), u = await import('./js/util.js');
  const blob = await (await fetch('./tests/fixtures/tiltQuote.jpg')).blob();
  const r = await m.readTextBlockQ(await u.fileToCanvas(blob, 2200));
  return r.text;
});
ok('기울어진 글귀 사진: ‘달을’·‘처럼’이 읽히고 줄 끝에 닫는 따옴표 찌꺼기(괄호·물음표)가 없다', /달을/.test(tq) && /처럼/.test(tq) && !/[)?:;]$/m.test(tq.split('\n').slice(0, 4).join('\n')), tq.replace(/\n/g, ' / '));
// 책 한 쪽을 찍은 원본 사진(첫 줄 앞에 여는 따옴표, 둘째 줄 첫 낱말이 작게 기운 글귀)에서 첫 줄 끝 ‘느껴라’와 둘째 줄 첫 낱말 ‘달을’이 빠지지 않아야 한다
const tq2 = await page.evaluate(async () => {
  const m = await import('./js/ocr.js'), u = await import('./js/util.js');
  const blob = await (await fetch('./tests/fixtures/tiltQuote2.jpg')).blob();
  return (await m.readTextBlockQ(await u.fileToCanvas(blob, 2200))).text;
});
ok('기울어진 책 한 쪽 사진: 첫 줄 ‘생각하지 말고 느껴라’와 둘째 줄 ‘달을’이 모두 읽힌다', /느껴라/.test(tq2.split('\n')[0]) && /생\s?각/.test(tq2.split('\n')[0]) && /달을/.test(tq2.split('\n')[1] || ''), tq2.replace(/\n/g, ' / '));
// 줄 맨 앞 여는 따옴표(‘)는 지우고 글자는 그대로 둔다
const sm = await page.evaluate(async () => {
  const ip = await import('./js/imgproc.js');
  const c = document.createElement('canvas'); c.width = 400; c.height = 130; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 130); g.fillStyle = '#000';
  g.fillRect(60, 30, 8, 24); // 여는 따옴표(위쪽의 작은 덩어리)
  g.fillRect(90, 30, 60, 10); g.fillRect(115, 30, 10, 90); g.fillRect(90, 110, 60, 10); // 글자 하나 (위·아래에 모두 획)
  const before = g.getImageData(0, 0, 400, 130).data; const dark = (d, x, y) => d[(y * 400 + x) * 4] < 128;
  ip.stripEdgeMarks(c, 90);
  const after = c.getContext('2d').getImageData(0, 0, 400, 130).data;
  return { quote: dark(before, 62, 40) && !dark(after, 62, 40), glyph: dark(after, 120, 70) && dark(after, 95, 34) && dark(after, 95, 114) };
});
ok('줄 맨 앞 여는 따옴표만 지우고 글자는 그대로 둔다', sm.quote && sm.glyph, JSON.stringify(sm));
// 줄 단위 읽기와 한 단 읽기를 합칠 때, 믿음 점수만 높고 줄 끝 낱말이 빠진 읽기는 쓰지 않는다
const mg = await page.evaluate(async () => {
  const m = await import('./js/ocr.js');
  const a = [{ text: '생각하지 말고 느껴라', conf: 55, y0: 0, yb: 100, h: 80 }, { text: '달을 가리키는 손가락', conf: 50, y0: 110, yb: 210, h: 80 }];
  const c = [{ text: '생각하지 말고', conf: 92, y0: 10, y1: 90, x0: 0, x1: 300, words: [{ text: '생각하지', conf: 92 }, { text: '말고', conf: 92 }] }, { text: '달을 가리키는 손가락 처럼', conf: 90, y0: 120, y1: 200, x0: 0, x1: 400, words: [{ text: '달을', conf: 90 }, { text: '가리키는', conf: 90 }, { text: '손가락', conf: 90 }, { text: '처럼', conf: 90 }] }];
  return m.mergeByLine(a, c).map((l) => l.text);
});
ok('줄 합치기: 더 짧게 읽힌 줄은 쓰지 않고, 더 길게 읽힌 줄은 쓴다', mg[0] === '생각하지 말고 느껴라' && mg[1] === '달을 가리키는 손가락 처럼', JSON.stringify(mg));
// 줄바꿈을 적은 글귀는 글씨를 조금 줄여서라도 한 줄이 두 줄로 꺾이지 않게 한다
const kp = await page.evaluate(async () => {
  const m = await import('./js/cardnews.js');
  const t = '생각하지 말고 느껴라\n달을 가리키는 손가락처럼\n손가락에만 집중하면 하늘의\n모든 장관을 놓치고 만다';
  const c = await m.renderCardNews({ title: '책', authors: ['저'] }, t, { theme: 'solid', color: '#ffffff', showBook: false, font: 'myeongjo' });
  return { n: c.__box.n, size: c.__box.size };
});
ok('줄바꿈을 적은 글귀는 줄 수가 그대로 유지된다(꺾이지 않게 글씨가 줄어든다)', kp.n === 4, JSON.stringify(kp));
// 사진 보정: 흑백·주변 어둡게·흐려짐
const fxr = await page.evaluate(async () => {
  const m = await import('./js/cardnews.js');
  const img = document.createElement('canvas'); img.width = 200; img.height = 250; const g = img.getContext('2d');
  g.fillStyle = '#e04030'; g.fillRect(0, 0, 200, 250); g.fillStyle = '#2060d0'; g.fillRect(60, 80, 80, 90);
  const px = (c, x, y) => Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3));
  const bk = { title: '책', authors: ['저'] }, base = { photo: { img, mode: 'orig', dark: 0 }, showBook: false };
  const color = await m.renderCardNews(bk, '', { ...base });
  const gray = await m.renderCardNews(bk, '', { ...base, photo: { img, mode: 'orig', dark: 0, gray: true } });
  const flat = { img: (() => { const f = document.createElement('canvas'); f.width = 200; f.height = 250; const fg = f.getContext('2d'); fg.fillStyle = '#c8c8c8'; fg.fillRect(0, 0, 200, 250); return f; })() };
  const edge = await m.renderCardNews(bk, '', { photo: { ...flat, mode: 'grad', dir: 'edge', str: 0.8, tone: 'black' }, showBook: false });
  const W = edge.width, H = edge.height;
  const sharp = await m.renderCardNews(bk, '', { ...base });
  const soft = await m.renderCardNews(bk, '', { ...base, photo: { img, mode: 'orig', dark: 0, soft: 0.8 } });
  const sep = await m.renderCardNews(bk, '', { ...base, photo: { img, mode: 'orig', dark: 0, filter: 'sepia' } });
  const cool = await m.renderCardNews(bk, '', { ...base, photo: { img, mode: 'orig', dark: 0, filter: 'cool' } });
  const edgeX = Math.round(W * 60 / 200); // 파란 네모의 왼쪽 경계
  return { c: px(color, 20, 20), gr: px(gray, 20, 20), center: px(edge, W / 2, H / 2)[0], corner: px(edge, 4, 4)[0], sharpSplit: Math.abs(px(sharp, edgeX - 5, H / 2)[0] - px(sharp, edgeX + 5, H / 2)[0]), sep: px(sep, 20, 20), cool: px(cool, W / 2, H / 2), softSplit: Math.abs(px(soft, edgeX - 5, H / 2)[0] - px(soft, edgeX + 5, H / 2)[0]) };
});
ok('사진 보정: 흑백은 색을 없애고, 주변 어둡게는 모서리가 더 어둡고, 흐려짐은 경계를 부드럽게 한다', fxr.c[0] !== fxr.c[2] && fxr.gr[0] === fxr.gr[1] && fxr.gr[1] === fxr.gr[2] && fxr.corner < fxr.center - 40 && fxr.softSplit < fxr.sharpSplit * 0.8 && fxr.sep[0] > fxr.sep[1] && fxr.sep[1] > fxr.sep[2] && fxr.cool[2] > fxr.cool[0], JSON.stringify(fxr));
const kl = await page.evaluate(async () => {
  const m = await import('./js/editor.js');
  const q = '생각 하지 말고 느껴라\n달을 가리키는 손가락 처럼\n손가락 에만 집중 하면 하늘의 EY\n모든 장관을 놓치고 만다)';
  const body = Array.from({ length: 12 }, (_, i) => `이것은 긴 본문의 ${i + 1}번째 줄이며 아주 길게 이어지는 문장입니다`).join('\n');
  return { quote: m.keepLines(q), body: m.keepLines(body) };
});
ok('짧은 글귀는 책의 줄 나눔을 그대로 두고 줄 끝의 영문 찌꺼기는 지운다 (긴 본문은 문장 단위로 엮는다)', kl.quote === '생각 하지 말고 느껴라\n달을 가리키는 손가락 처럼\n손가락 에만 집중 하면 하늘의\n모든 장관을 놓치고 만다)' && kl.body === null, JSON.stringify(kl));
const brk = await page.evaluate(async () => {
  const m = await import('./js/cardnews.js');
  const ext = (c) => { const g = c.getContext('2d'), W = c.width, H = c.height, d = g.getImageData(0, Math.round(H * 0.25), W, Math.round(H * 0.5)).data; let y0 = 1e9, y1 = 0; for (let y = 0; y < Math.round(H * 0.5); y++) for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; if (d[i] < 80 && d[i + 1] < 80 && d[i + 2] < 80) { if (y < y0) y0 = y; if (y > y1) y1 = y; } } return y1 - y0; };
  const base = { theme: 'solid', color: '#ffffff', inkColor: '#000000', showBook: false };
  const bk = { title: '책', authors: ['저'] };
  const one = await m.renderCardNews(bk, '첫째 줄 둘째 줄', base), two = await m.renderCardNews(bk, '첫째 줄\n둘째 줄', base);
  return { one: ext(one), two: ext(two) };
});
ok('글에서 적은 줄바꿈은 카드에 그대로 줄바꿈으로 나온다', brk.two > brk.one * 1.5, JSON.stringify(brk));
// 미리보기를 가볍게 누르면 카드 위에서 바로 글을 고친다
{
  const pb = await page.evaluate(() => { const r = document.querySelector('#cardEditor canvas.ce-prev').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.click(pb.x + pb.w / 2, pb.y + pb.h / 2); await page.waitForTimeout(500);
  const i1 = await page.evaluate(() => ({ inl: document.querySelector('#cardEditor').classList.contains('inl'), ta: !!document.querySelector('#cardEditor .ce-inline textarea'), focus: document.activeElement && document.activeElement.closest('.ce-inline') !== null, dock: getComputedStyle(document.querySelector('#cardEditor .ce-dock')).display }));
  ok('미리보기를 누르면 카드 위에 글 입력칸이 열리고 아래 조작판은 잠시 숨는다', i1.inl && i1.ta && i1.focus && i1.dock === 'none', JSON.stringify(i1));
  const dash = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  ok('지금 고치는 칸은 점선 박스로 표시된다', dash === 'dashed', dash);
  await page.keyboard.type(' 직접고침'); await page.waitForTimeout(300);
  const stTxt = await page.evaluate(() => window.__cardEditor.st.text);
  ok('미리보기에서 친 글이 바로 문장으로 반영된다', stTxt.endsWith('직접고침'), stTxt.slice(-12));
  await page.mouse.click(60, 20); await page.waitForTimeout(700); // 제목 줄(버튼이 아닌 곳)을 눌러 입력칸을 닫는다
  const i2 = await page.evaluate(() => ({ inl: document.querySelector('#cardEditor').classList.contains('inl'), ov: !!document.querySelector('#cardEditor .ce-inline'), box: window.__cardEditor.st.text }));
  ok('바깥을 누르면 입력칸이 닫히고 고친 글이 카드 글로 남는다', !i2.inl && !i2.ov && i2.box.endsWith('직접고침'), JSON.stringify(i2).slice(0, 120));
}
// 카드의 작은 출처 글씨를 누르면 본문이 아니라 출처 칸에 커서가 간다
{
  const pt = await page.evaluate(() => { const b = window.__cardEditor.box, r = document.querySelector('#cardEditor canvas.ce-prev').getBoundingClientRect(), sc = r.width / b.W; return { x: r.x + (b.x + b.w * 0.2) * sc, y: r.y + (b.y + b.n * b.lh + 64 + b.srcSize * 0.7) * sc }; });
  await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(500);
  const on = await page.evaluate(() => { const a = document.activeElement; return { tag: a && a.tagName, aria: a && a.getAttribute('aria-label') }; });
  ok('작은 출처 글씨를 누르면 출처 칸에서 바로 고친다', on.tag === 'INPUT' && /화자|출처/.test(on.aria || ''), JSON.stringify(on));
  await page.mouse.click(60, 20); await page.waitForTimeout(700);
}
const bgOff = await page.evaluate(() => ({ inert: document.getElementById('app').inert, hidden: getComputedStyle(document.getElementById('app')).visibility }));
ok('카드 편집 중에는 뒤의 책 화면이 숨겨지고 선택되지 않는다 (키보드 사이로 비치거나 ∧∨ 이동에 끼지 않게)', bgOff.inert && bgOff.hidden === 'hidden', JSON.stringify(bgOff));
const hdr = await page.evaluate(() => [...document.querySelectorAll('#cardEditor .ce-top > b, #cardEditor .ce-top button')].map((e) => e.textContent.trim()));
ok('카드 편집기 윗줄은 제목 · 다시 추출 · 저장 · ✕ 순서다 (사진 편집 화면과 같은 배치)', hdr.join('|') === '카드뉴스 만들기|다시 추출|저장|✕', hdr.join('|'));
await page.click('#ceRe'); await page.click('#ceRe'); // 고친 내용이 있으면 한 번 더 눌러야 닫힌다: 다시 추출은 사진 편집 화면으로 돌아가 영역을 다시 고르게 한다
await page.waitForSelector('#cardEditor', { state: 'detached' });
ok('카드 편집기를 닫으면 사진 편집 화면으로 돌아온다', (await page.locator('#editor .ed-over').count()) === 1);
// 새 사진으로 저장 (원본 유지)
await page.click('#editor .ed-save');
await page.click('#editor .ed-btn.gold');
await page.waitForSelector('#editor', { state: 'detached' });
const n1 = await countItems();
ok('편집을 새 사진으로 저장하면 사진이 한 장 늘고 원본은 그대로다', n1 === n0 + 1, `${n0} → ${n1}`);
const edited = await page.evaluate(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return { from: it.meta && it.meta.from, kind: it.kind }; });
ok('새 사진은 보고 있는 자리에 열린다', edited.from === 'edited', JSON.stringify(edited));
// 덮어쓰기
await page.click('#editBtn'); await page.waitForSelector('#editor .ed-over'); await page.waitForTimeout(300);
await page.click('#editor .ed-act[data-act="mark"]');
b = await edBox();
await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.4); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.4); await page.mouse.up();
await page.click('#editor .ed-save');
await page.click('#editor .ed-col .ed-btn:nth-child(2)');
await page.waitForSelector('#editor', { state: 'detached' });
const rep = await page.evaluate(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return { rev: it.rev, edited: it.meta && it.meta.edited, n: S.items.length }; });
ok('덮어쓰기는 사진 수를 늘리지 않고 새 내용으로 바꾼다', rep.rev >= 1 && rep.edited && rep.n === n1, JSON.stringify(rep));
// 발췌한 문장 목록
await page.click('#btnMenu');
await page.click('#sheet >> text=발췌한 문장');
await page.waitForSelector('#sheet .ex-item');
ok('메뉴의 발췌한 문장에 저장한 문장이 보인다', (await page.locator('#sheet .ex-item').count()) === 1);
// ── 카드뉴스: 발췌한 문장 → 배경·색을 고른 한 장 → 페이지로 추가 ──
const cardBefore = await countItems();
await page.click('#sheet .ex-item >> text=카드뉴스');
await page.waitForSelector('#cardEditor canvas.ce-prev');
await page.waitForFunction(() => { const c = document.querySelector('#cardEditor canvas.ce-prev'); return c && c.width === 1080 && c.height === 1350; });
ok('카드뉴스 미리보기가 4:5 카드로 그려진다', true);
// 모양을 고르기 전에는 색 조합의 추천 모양이 적용되고, 직접 고른 뒤에는 색 조합을 바꿔도 모양이 그대로다
await page.click('#cardEditor [data-tab="color"]');
await page.click('#cardEditor [data-cf="빨강·노랑"]');
await page.click('#cardEditor [data-theme-id="sunset"]');
const shapeAuto = await page.locator('#cardEditor .ce-shape[aria-pressed=true]').first().getAttribute('data-theme');
await page.click('#cardEditor [data-sub="shape"]');
await page.click('#cardEditor [data-gf="종이"]');
await page.click('#cardEditor .ce-shape[data-theme="kraft"]');
await page.click('#cardEditor [data-sub="pal"]');
await page.click('#cardEditor [data-cf="보라·분홍"]');
await page.click('#cardEditor [data-theme-id="lilac"]');
await page.click('#cardEditor [data-cf="초록"]');
await page.click('#cardEditor [data-theme-id="mint"]');
const shapeKept = await page.locator('#cardEditor .ce-shape[aria-pressed=true]').first().getAttribute('data-theme');
ok('배경 모양을 고른 뒤 색 조합을 바꿔도 모양은 그대로 둔다', shapeAuto === 'gradient' && shapeKept === 'kraft', shapeAuto + ' → ' + shapeKept);
// 일러스트는 사진 배경 탭에서 사진처럼 고른다
await page.click('#cardEditor [data-tab="photo"]');
await page.click('#ceIll');
const illIds = await page.$$eval('#cardEditor [data-ill]', (b) => b.map((x) => x.dataset.ill));
await page.click('#cardEditor [data-ill="papercut"]');
await page.waitForFunction(() => window.__cardEditor.st.usePhoto && window.__cardEditor.st.illust === 'papercut' && document.querySelector('#cardEditor canvas.ce-prev.photo'), null, { timeout: 15000 });
await page.waitForTimeout(500);
const illOk = await page.evaluate(() => { const c = document.querySelector('#cardEditor canvas.ce-prev'); const d = c.getContext('2d').getImageData(c.width * 0.7, c.height * 0.18, 1, 1).data; const st = window.__cardEditor.st; return { w: c.width, rgb: [...d].slice(0, 3), mode: st.ph.mode, blob: !!st.bgBlob, imgW: st.img.width }; });
ok('사진 배경 탭 ‘일러스트’에서 5종을 고르면 사진 배경으로 쓰이고(원본 그대로, 위치·확대·필터 가능) 저장용 그림도 만들어진다', illIds.join() === 'wash,papercut,dusk,sunroom,mist' && illOk.w === 1080 && illOk.rgb[0] > 200 && illOk.mode === 'orig' && illOk.blob && illOk.imgW === 1080, JSON.stringify({ illIds, illOk }));
ok('모양 탭의 목록에는 이제 일러스트 묶음이 없다 (사진 배경으로 옮김)', await (async () => { await page.click('#cardEditor [data-tab="color"]'); await page.click('#cardEditor [data-sub="shape"]'); return (await page.locator('#cardEditor [data-gf="일러스트"]').count()) === 0; })());
await page.click('#cardEditor [data-gf="장식"]');
await page.click('#cardEditor .ce-shape[data-theme="marker"]');
await page.click('#cardEditor [data-sub="pal"]');
await page.click('#cardEditor [data-cf="커스텀"]');
await page.evaluate(() => { window.__cu = document.querySelector('#ceCustom'); });
await page.fill('#ceCustom', '#3a6b2f'); await page.waitForTimeout(250); // 색 선택창에서 색을 연달아 고르는 모양
await page.fill('#ceCustom', '#6b2f3a'); await page.waitForTimeout(400);
const keepInput = await page.evaluate(() => ({ same: document.querySelector('#ceCustom') === window.__cu, n: document.querySelectorAll('#cardEditor [data-cc]').length }));
ok('색 선택창에서 색을 고르는 동안 선택 입력칸이 사라지지 않고(선택창이 닫히지 않음) 내 색 칩은 하나만 늘어난다', keepInput.same && keepInput.n === 1, JSON.stringify(keepInput));
const myChips = await page.evaluate(() => ({ chips: [...document.querySelectorAll('#cardEditor [data-cc]')].map((b) => b.dataset.cc), saved: JSON.parse(localStorage.getItem('atlas.customColors') || '[]'), col: window.__cardEditor.st.style.color, tid: window.__cardEditor.st.style.tid }));
ok('컬러 ‘커스텀’에서 고른 색은 내 색 칩으로 남고 카드에 적용된다', myChips.chips[0] === '#6b2f3a' && myChips.saved[0] === '#6b2f3a' && myChips.col === '#6b2f3a' && myChips.tid === '', JSON.stringify(myChips));
await page.click('#cardEditor [data-tab="ratio"]');
await page.click('#cardEditor [data-ratio="1:1"]');
const bookOn = await page.getAttribute('#ceBook', 'aria-pressed');
await page.click('#ceBook');
const bookOff = await page.getAttribute('#ceBook', 'aria-pressed');
ok('‘책 정보 넣기’로 제목·저자·앱 이름 영역을 넣고 뺄 수 있다(처음엔 켜짐)', bookOn === 'true' && bookOff === 'false', bookOn + ' → ' + bookOff);
await page.waitForFunction(() => { const c = document.querySelector('#cardEditor canvas.ce-prev'); return c && c.height === 1080; });
ok('배경·색·비율을 바꾸면 미리보기가 바뀐다', true);
await shot('27-cardnews-sheet');
const px = await page.evaluate(() => { const c = document.querySelector('#cardEditor canvas.ce-prev'); const d = c.getContext('2d').getImageData(10, 10, 1, 1).data; return [...d]; });
ok('형광펜 배경은 밝은 종이색이다', px[0] > 230 && px[1] > 225, JSON.stringify(px));
await page.click('#cardSave');
await page.waitForFunction(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return it && it.kind === 'card'; });
const cardInfo = await page.evaluate(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return { n: S.items.length, from: it.meta.from, hasText: /예시용/.test(it.meta.text), w: it.w, h: it.h, theme: it.meta.style.theme, size: it.blob.size }; });
ok('카드뉴스가 페이지(이미지)로 추가되고 바로 열린다', cardInfo.n === cardBefore + 1 && cardInfo.from === 'excerpt' && cardInfo.hasText && cardInfo.w === 1080 && cardInfo.h === 1080, JSON.stringify(cardInfo));
ok('카드뉴스 화면 이름이 보인다', /카드뉴스/.test(await page.locator('#pagerText').innerText()));

// ── 이미 만든 카드뉴스 다시 고치기 (사진 배경 포함) ──
ok('카드뉴스 페이지에서도 ✎ 편집 버튼이 보인다', await page.locator('#editBtn').isVisible());
const cardsBefore = await countItems();
const revBefore = await page.evaluate(() => { const S = window.__atlas.S; return S.items[S.idx].rev || 0; });
await page.click('#editBtn'); await page.waitForSelector('#cardEditor');
await page.waitForFunction(() => { const c = document.querySelector('#cardEditor canvas.ce-prev'); return c && c.width === 1080; });
ok('카드 편집기가 저장된 카드의 글·비율 그대로 열리고 ‘이 카드 바꾸기’가 있다', !/저장된 카드를 불러왔어요/.test(await page.locator('#cardEditor').innerText()) && (await page.locator('#cardEditor [data-do="update"]').count()) === 1 && await page.evaluate(() => document.querySelector('#cardEditor canvas.ce-prev').height === 1080));
await page.click('#cardEditor [data-tab="text"]');
ok('저장해 둔 문장이 입력칸에 그대로 들어 있다', /예시용/.test(await page.evaluate(() => window.__cardEditor.st.text)));
await page.click('#cardEditor [data-font="batang"]');
await page.click('#cardEditor [data-tab="photo"]');
await page.setInputFiles('#ceFile', fx('pageBees1.jpg'));
await page.waitForFunction(() => document.querySelector('#cardEditor canvas.ce-prev.photo'), null, { timeout: 15000 });
// 사진 배경 상태에서 컬러·배경 탭으로 가도 모양 썸네일은 사진이 아니라 각자 모양대로 그려진다
await page.click('#cardEditor [data-tab="color"]'); await page.waitForSelector('#cardEditor .ce-shape canvas', { state: 'attached' }); await page.waitForTimeout(1800);
const thumbs = await page.evaluate(() => [...document.querySelectorAll('#cardEditor .ce-shape canvas')].map((c) => c.toDataURL().length));
ok('사진 배경에서 컬러·배경 탭으로 가도 모양 썸네일이 사진으로 덮이지 않는다', thumbs.length >= 3 && new Set(thumbs).size > 2, JSON.stringify(thumbs));
await page.click('#cardEditor [data-cf="초록"]'); await page.click('#cardEditor [data-theme-id]'); await page.waitForTimeout(300);
const offPh = await page.evaluate(() => window.__cardEditor.st.usePhoto);
await page.click('#cardEditor [data-tab="photo"]'); await page.waitForTimeout(300);
const backPh = await page.evaluate(() => ({ use: window.__cardEditor.st.usePhoto, prev: document.querySelector('#cardEditor canvas.ce-prev').classList.contains('photo'), ctl: document.querySelectorAll('#cardEditor [data-k="glass"]').length }));
ok('컬러·배경을 골랐다가 사진 배경 탭으로 돌아오면 쓰던 사진 배경이 그대로 살아난다', offPh === false && backPh.use && backPh.ctl === 1, JSON.stringify({ offPh, ...backPh }));
ok('사진을 고른 뒤 ‘불러오는 중’ 안내가 남아 있지 않다', await page.evaluate(() => document.querySelector('#cardEditor .ce-busy').hidden));
await page.click('#cardEditor [data-k="glass"]');
await page.waitForSelector('#cardEditor [aria-label="흐림"]');
ok('사진 배경: 원본·그라데이션·글라스 중 글라스를 고르면 흐림·농도 조절이 나온다', (await page.locator('#cardEditor [aria-label="유리 농도"]').count()) === 1);
await page.waitForTimeout(700);
await shot('42-card-edit-photo');
await page.click('#cardEditor [data-do="update"]');
await page.waitForSelector('#cardEditor', { state: 'detached' }, { timeout: 15000 });
await page.waitForFunction((r) => { const S = window.__atlas.S; return S.items[S.idx] && (S.items[S.idx].rev || 0) > r; }, revBefore, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(300);
const upd = await page.evaluate(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return { n: S.items.length, kind: it.kind, rev: it.rev || 0, font: it.meta.style.font, usePhoto: it.meta.style.usePhoto, mode: it.meta.style.photo && it.meta.style.photo.mode, hasBg: it.bg instanceof Blob && it.bg.size > 1000 }; });
ok('‘이 카드 바꾸기’: 카드 수는 그대로, 같은 카드가 새 내용(글꼴·사진 배경)으로 바뀐다', upd.n === cardsBefore && upd.kind === 'card' && upd.rev === revBefore + 1 && upd.font === 'batang' && upd.usePhoto === true && upd.mode === 'glass' && upd.hasBg, JSON.stringify(upd));
// 다시 열면 사진 배경과 글라스 설정이 그대로 불러와진다
await page.click('#editBtn'); await page.waitForSelector('#cardEditor');
await page.waitForFunction(() => document.querySelector('#cardEditor canvas.ce-prev.photo'), null, { timeout: 15000 });
const tab0 = await page.evaluate(() => (document.querySelector('#cardEditor .ce-tab[aria-selected=true]') || {}).dataset ? 'open' : 'closed');
await page.click('#cardEditor [data-tab="photo"]');
const reopened = await page.evaluate(() => ({ glass: document.querySelector('#cardEditor .ce-seg [data-k="glass"][aria-pressed=true]') !== null }));
ok('다시 열면 저장해 둔 사진 배경과 글라스 설정이 그대로 열린다', tab0 === 'closed' && reopened.glass, JSON.stringify({ tab0, ...reopened }));
await page.click('#cardEditor [data-do="new"]');
await page.waitForSelector('#cardEditor', { state: 'detached' }, { timeout: 15000 });
await page.waitForFunction((n) => window.__atlas.S.items.length === n + 1, cardsBefore);
ok('‘새 카드로’: 원래 카드는 두고 고친 카드가 하나 더 추가된다', true);
const delOrig = await page.evaluate(() => window.__atlas.S.items.filter((i) => i.kind === 'card').length);
ok('카드가 둘 이상으로 남는다', delOrig >= 2, String(delOrig));
await shot('28-cardnews-page');
// 편집 화면에서 읽은 문장 → 바로 카드뉴스 (편집 화면 위에 시트가 떠야 한다)
await page.click('#btnMenu'); await page.click('#sheet >> text=발췌한 문장');
await page.waitForSelector('#sheet .ex-item');
await page.click('#sheetClose');
const imgIdx = await page.evaluate(() => window.__atlas.S.items.findIndex((i) => i.kind === 'photo'));
for (let g = 0; g < 30; g++) { const cur = await page.evaluate(() => window.__atlas.S.idx); if (cur === imgIdx) break; await page.click(cur < imgIdx ? '#next' : '#prev'); }
await page.click('#editBtn'); await page.waitForSelector('#editor .ed-over');
await page.click('#editor .ed-act[data-act="extract"]');
await page.waitForSelector('#cardEditor canvas.ce-prev', { timeout: 120000 });
const onTop = await page.evaluate(() => { const r = document.querySelector('#cardEditor .ce-top').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return !!(e && e.closest('#cardEditor')); });
ok('사진 편집 화면 위에서도 카드 편집기가 맨 앞에 열린다', onTop);
await page.click('#cardSave');
await page.waitForFunction(() => window.__atlas.S.items.filter((i) => i.kind === 'card').length === 2);
ok('편집 화면에서 만든 카드뉴스도 책에 추가된다', true);
await page.waitForSelector('#editor', { state: 'detached' }, { timeout: 15000 });
const afterCard = await page.evaluate(() => { const S = window.__atlas.S; return { kind: S.items[S.idx].kind, editor: !!document.querySelector('#editor'), sheet: !document.querySelector('#sheet').hidden }; });
ok('카드 페이지를 추가하면 편집 화면이 저절로 닫히고 새 카드 페이지가 열려 있다', afterCard.kind === 'card' && !afterCard.editor && !afterCard.sheet, JSON.stringify(afterCard));


// ── 화자·출처 구분: 작은 글씨 줄은 화자·출처로 따로, 카드뉴스에서도 따로 보인다 ──
const split = await page.evaluate(async () => {
  const { splitSource } = await import('./js/editor.js');
  const L = (h, t = '글') => ({ text: t + '가나다' + h, h });
  return {
    top: splitSource([L(40, 'a'), L(70, 'b'), L(72, 'c'), L(70, 'd')]),
    bottom: splitSource([L(72, 'a'), L(70, 'b'), L(40, 'c'), L(38, 'd')]),
    body: splitSource([L(33), L(33), L(34), L(33), L(34)]),
    two: splitSource([L(40), L(70)]),
  };
});
ok('작은 글씨가 맨 위에 붙어 있으면 화자·출처로 나눈다', split.top.source.length === 1 && split.top.main.length === 3 && split.top.where === 'top');
ok('작은 글씨가 맨 아래에 붙어 있으면 화자·출처로 나눈다', split.bottom.source.length === 2 && split.bottom.where === 'bottom');
ok('글줄 크기가 비슷한 본문 페이지는 나누지 않는다', split.body.source.length === 0 && split.two.source.length === 0);
await addOne(fx('quoteSpeaker.jpg'));
await page.waitForFunction(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return it && it.kind === 'photo' && it.meta && it.meta.name === 'quoteSpeaker.jpg'; }, null, { timeout: 30000 });
await page.waitForSelector('#editBtn:not([hidden])');
await page.click('#editBtn'); await page.waitForSelector('#editor .ed-over');
await page.click('#editor .ed-act[data-act="extract"]');
await page.waitForSelector('#cardEditor canvas.ce-prev', { timeout: 120000 });
const spkMain = await page.evaluate(() => window.__cardEditor.st.text), spkSrc = await page.evaluate(() => window.__cardEditor.st.source);
ok('문장 추출: 큰 글은 문장 칸에, 작은 글(화자·출처)은 따로 나뉜다', /직감/.test(spkMain) && !/미노트/.test(spkMain) && /미노트/.test(spkSrc), `문장: ${spkMain.replace(/\n/g, ' / ')} | 화자: ${spkSrc}`);
await shot('36-speaker-split');
await page.waitForSelector('#cardEditor canvas.ce-prev');
ok('카드 편집기에도 화자·출처 칸이 채워져 열린다', /미노트/.test(await page.evaluate(() => window.__cardEditor.st.source)));
await page.waitForTimeout(500);
await shot('37-speaker-card');
await page.click('#cardEditor [data-tab="text"]'); await page.click('#cardEditor [data-sub="more"]');
await page.click('#ceExcerpt'); // 발췌로도 저장(화자 포함)
await page.waitForFunction(() => (window.__atlas.S.book.excerpts || []).some((e) => /미노트/.test(e.source || '')));
await page.click('#cardSave');
await page.waitForFunction(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return it && it.kind === 'card' && /미노트/.test((it.meta || {}).source || ''); });
const exs = await page.evaluate(() => (window.__atlas.S.book.excerpts || []).filter((e) => /미노트/.test(e.source || '')).length);
ok('카드뉴스 페이지에 화자·출처가 따로 저장되고 발췌에도 화자가 함께 남는다', exs >= 1, String(exs));
await page.waitForSelector('#editor', { state: 'detached' });

// ── 사진 속 형광 표시(전자책 화면의 노란 띠)를 찾아 그 글만 읽는다 ──
await addOne(fx('ebookHighlight.jpg'));
await page.waitForFunction(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return it && it.kind === 'photo' && it.meta && it.meta.name === 'ebookHighlight.jpg'; }, null, { timeout: 30000 });
await page.waitForSelector('#editBtn:not([hidden])');
const hlUnit = await page.evaluate(async () => {
  const { S } = window.__atlas; const it = S.items[S.idx];
  const u = await import('./js/util.js'); const ip = await import('./js/imgproc.js');
  const c = await u.fileToCanvas(it.blob, 2200); const r = ip.highlightRegions(c);
  const w = ip.whitenHighlights(c); const px = w.getContext('2d').getImageData(Math.round(c.width * 0.3), Math.round(c.height * 0.5), 1, 1).data;
  return { n: r.regions.length, y: r.regions[0] && +r.regions[0].y.toFixed(2), h: r.regions[0] && +r.regions[0].h.toFixed(2), white: [...px].slice(0, 3) };
});
ok('사진 속 형광 띠가 한 덩어리로 잡히고(위치가 맞고) 지우면 바탕이 흰색이 된다', hlUnit.n === 1 && hlUnit.y > 0.3 && hlUnit.y < 0.5 && hlUnit.h > 0.2 && hlUnit.white.every((v) => v > 240), JSON.stringify(hlUnit));
await page.click('#editBtn'); await page.waitForSelector('#editor .ed-over');
await page.waitForFunction(() => [...document.querySelectorAll('#editor .ed-btn')].some((b) => /사진 속 형광 읽기 \(1곳\)/.test(b.textContent) && !b.disabled));
ok('문장 추출에 ‘사진 속 형광 읽기 (n곳)’ 버튼이 나타난다', true);
await page.click('#editor .ed-btn >> text=사진 속 형광 읽기');
await page.waitForSelector('#cardEditor canvas.ce-prev', { timeout: 120000 });
const hlText = await page.evaluate(() => window.__cardEditor.st.text), hlSrc = await page.evaluate(() => window.__cardEditor.st.source);
ok('형광 친 부분만 읽고(첫 줄 등 칠하지 않은 줄은 빼고) 화자로 잘못 나누지 않는다', /pressure/i.test(hlText) && /technology/i.test(hlText) && !/favorite/i.test(hlText) && hlSrc === '', hlText.replace(/\n/g, ' / ').slice(0, 120) + ' | src:' + hlSrc);
await shot('38-highlight-read');
await page.click('#cardEditor .ce-x'); await page.waitForSelector('#cardEditor', { state: 'detached' });
await page.click('#editor .ed-close'); await page.waitForSelector('#editor', { state: 'detached' });

// ── 인스타그램으로 보내기: 카드뉴스 묶음 → 스토리 이미지 / 릴스 영상 / 피드 이미지 ──
await page.click('#btnMenu'); await page.click('#sheet >> text=인스타 보내기');
await page.waitForSelector('#sheet .ig-tile');
const igInfo = await page.evaluate(() => ({ tiles: document.querySelectorAll('#sheet .ig-tile').length, on: document.querySelectorAll('#sheet .ig-tile.on').length, cards: window.__atlas.S.items.filter((i) => i.kind === 'card').length, fmts: [...document.querySelectorAll('#sheet [data-fmt]')].map((b) => b.dataset.fmt) }));
ok('인스타 보내기: 이미지 묶음을 고르는 화면(카드뉴스가 먼저 골라져 있다)', igInfo.tiles >= igInfo.cards && igInfo.on === igInfo.cards && igInfo.cards >= 2 && igInfo.fmts.join() === 'story,reel,feed', JSON.stringify(igInfo));
await page.fill('#sheet input.card-source', '@reading_atlas');
await page.click('#sheet [data-fmt="story"]'); await page.click('#igMake');
await page.waitForSelector('#igShare', { timeout: 120000 });
const igStory = await page.evaluate(async () => { const r = window.__igResult; const out = []; return { r }; });
ok('스토리: 선택한 카드마다 이미지 한 장씩, 아이디가 저장된다', igStory.r.fmt === 'story' && igStory.r.files.length >= 2 && igStory.r.files.every((f) => f.type === 'image/jpeg' && f.size > 20000 && /스토리-\d\d\.jpg$/.test(f.name)) && igStory.r.handle === 'reading_atlas', JSON.stringify(igStory.r).slice(0, 200));
const [igDl] = await Promise.all([page.waitForEvent('download'), page.click('#igShare')]);
const igDlSize = fs.statSync(await igDl.path()).size;
ok('공유 창을 쓸 수 없는 환경에서는 이미지 파일로 내려받는다', igDlSize > 20000, `${igDl.suggestedFilename()} ${igDlSize}B`);
// 만든 스토리 이미지는 9:16(1080×1920)이다
const igDims = await page.evaluate(async () => { const img = document.querySelector('#sheet img.ig-prev'); return { w: img.naturalWidth, h: img.naturalHeight }; });
ok('스토리 이미지는 1080×1920 (9:16)', igDims.w === 1080 && igDims.h === 1920, JSON.stringify(igDims));
await shot('39-insta-ready');
await page.click('#sheet >> text=다시 고르기'); await page.waitForSelector('#sheet .ig-tile');
// 릴스(영상): 시험에서는 장당 0.6초로 짧게 녹화
await page.evaluate(() => { window.__igPerSlide = 600; });
await page.click('#sheet [data-fmt="reel"]'); await page.click('#igMake');
await page.waitForSelector('#igShare', { timeout: 120000 });
const igReel = await page.evaluate(() => window.__igResult);
ok('릴스: 선택한 카드로 영상 파일 1개를 만든다', igReel.fmt === 'reel' && igReel.files.length === 1 && /^video\//.test(igReel.files[0].type) && igReel.files[0].size > 3000, JSON.stringify(igReel.files));
await page.click('#sheetClose'); await page.waitForFunction(() => document.querySelector('#sheet').hidden);
// 이미지 한 장 메뉴에서도 바로 보낼 수 있다(그 이미지만 골라진 채로)
await page.click('#dlBtn'); await page.click('#imageMenu >> text=인스타로 보내기');
await page.waitForSelector('#sheet .ig-tile');
const igOne = await page.evaluate(() => ({ on: document.querySelectorAll('#sheet .ig-tile.on').length, saved: null }));
ok('이미지 위 ⋯ 메뉴의 ‘인스타로 보내기’는 그 이미지 한 장만 골라서 연다', igOne.on === 1, JSON.stringify(igOne));
await page.click('#sheetClose'); await page.waitForFunction(() => document.querySelector('#sheet').hidden);

// ── 아주 연한 형광(흰 바탕의 연노랑): 칠한 줄만 읽고, 줄 중간에서 시작·끝나는 형광도 그 범위만 읽는다 ──
await addOne(fx('ebookPale.jpg'));
await page.waitForFunction(() => { const S = window.__atlas.S; const it = S.items[S.idx]; return it && it.kind === 'photo' && it.meta && it.meta.name === 'ebookPale.jpg'; }, null, { timeout: 30000 });
await page.waitForSelector('#editBtn:not([hidden])');
await page.click('#editBtn'); await page.waitForSelector('#editor .ed-over');
await page.waitForFunction(() => [...document.querySelectorAll('#editor .ed-btn')].some((b) => /사진 속 형광 읽기 \(1곳\)/.test(b.textContent) && !b.disabled), null, { timeout: 15000 });
ok('연한 연노랑 형광도 찾아서 ‘사진 속 형광 읽기’ 버튼이 켜진다', true);
await page.click('#editor .ed-btn >> text=사진 속 형광 읽기');
await page.waitForSelector('#cardEditor canvas.ce-prev', { timeout: 120000 });
const paleText = await page.evaluate(() => window.__cardEditor.st.text);
ok('형광 친 글만 읽는다: 칠하지 않은 앞뒤 줄과 줄 앞 ‘만,’·줄 뒤 ‘그것은 당’은 빠진다', /왼쪽/.test(paleText) && /따뜻하고/.test(paleText) && /알게/.test(paleText) && !/상황을|동석한|그것은|하게 된다면/.test(paleText), paleText.replace(/\n/g, ' / ').slice(0, 120));
await shot('40-pale-highlight');
await page.click('#cardEditor .ce-x'); await page.waitForSelector('#cardEditor', { state: 'detached' });
await page.click('#editor .ed-close'); await page.waitForSelector('#editor', { state: 'detached' });

// ── AI 분석(선택): 근거 인용을 받아 자료에 실제로 있는 것만 남긴다 ──
const aiUnit = await page.evaluate(async () => {
  const m = await import('./js/ai.js');
  const passages = [{ id: 'S1', src: 'page', label: 'p', text: '인류는 허구를 믿는 능력 덕분에 낯선 사람들과도 협력할 수 있었다. 농업 혁명은 더 많은 식량을 주었다.' }];
  return {
    real: !!m.locateQuote('허구를 믿는 능력 덕분에 낯선 사람들과도 협력할 수 있었다', passages),
    spaced: !!m.locateQuote('허구를  믿는 능력 덕분에,  낯선 사람들과도 협력할 수 있었다.', passages),
    fake: !!m.locateQuote('인류는 달에 도시를 세웠다고 이 책은 말한다 분명히', passages),
    short: !!m.locateQuote('협력', passages),
    parsed: m.parseJson('```json\n{"a": 1}\n```').a,
  };
});
ok('AI 근거 검사: 실제 인용은 통과(공백·문장부호 차이 무시), 지어낸 인용·너무 짧은 인용은 탈락', aiUnit.real && aiUnit.spaced && !aiUnit.fake && !aiUnit.short && aiUnit.parsed === 1, JSON.stringify(aiUnit));
// 생각하는 모델이 출력 한도를 다 써서 답이 비면, 생각을 끄고 한 번 더 불러 답을 받는다
const thinkCalls = [];
await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const gen = route.request().postDataJSON().generationConfig || {};
  thinkCalls.push({ budget: gen.thinkingConfig && gen.thinkingConfig.thinkingBudget, max: gen.maxOutputTokens });
  if (!gen.thinkingConfig) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS', content: { role: 'model' } }] }) });
  return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok": true}' }] } }] }) });
});
const thinkOk = await page.evaluate(async () => { const { testAI } = await import('./js/ai.js'); try { return await testAI({ provider: 'gemini', key: 'k', model: 'm1', baseUrl: '' }); } catch (e) { return 'ERR ' + e.message; } });
ok('Gemini가 생각하느라 출력 한도를 다 써 답이 비어도 재시도해서 연결 시험이 통과한다', thinkOk === true && thinkCalls.length === 2 && thinkCalls[0].max >= 1024 && thinkCalls[1].budget === 0, JSON.stringify({ thinkOk, thinkCalls }));
await page.unroute('https://generativelanguage.googleapis.com/**');
let aiCalls = 0, aiMode = 'ok';
await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  aiCalls++;
  if (aiMode === 'quota') return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":{"message":"quota"}}' });
  const body = route.request().postDataJSON(); const text = body.contents[0].parts[0].text;
  if (!/\[요청\]/.test(text)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok": true}' }] } }] }) });
  const m = /\[S1\] \([^)]*\)\n([\s\S]*?)(?:\n\n\[S2\]|\n\n\[요청\])/.exec(text);
  const sn = (m ? m[1] : '').split(/(?<=[.!?다])\s+/).map((x) => x.trim()).filter((x) => x.length >= 20 && x.length <= 90);
  const pick = (i) => sn[i % Math.max(1, sn.length)] || '';
  const out = { message: { text: '모의 중심 메시지', evidence: pick(0) }, themes: [
    { label: '주제 하나', text: '설명 하나', evidence: pick(1) }, { label: '주제 둘', text: '설명 둘', evidence: pick(2) }, { label: '주제 셋', text: '설명 셋', evidence: pick(3) },
    { label: '가짜 주제', text: '지어낸 설명', evidence: '이 문장은 자료 어디에도 없는 지어낸 인용입니다 정말로 그렇습니다' }] };
  return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) });
});
await toLibrary();
await page.click('#btnSettings'); await page.waitForSelector('#sheet #aiTest');
await page.fill('#sheet input[aria-label="AI 키"]', 'test-key-123');
await page.click('#sheet #aiTest');
await page.waitForFunction(() => /연결됐어요/.test(document.querySelector('#sheet .ai-box').innerText), null, { timeout: 15000 });
ok('설정의 AI 분석 칸: 키를 넣고 ‘연결 시험’을 누르면 연결 결과가 보인다', aiCalls >= 1);
await page.click('#sheet .btn.accent.block'); await page.waitForFunction(() => document.querySelector('#sheet').hidden);
const savedAi = await page.evaluate(async () => (await window.__atlas.DB.getMeta('keys', {})).ai);
ok('AI 키는 이 기기의 저장소에 저장된다', savedAi && savedAi.key === 'test-key-123' && savedAi.provider === 'gemini', JSON.stringify({ ...savedAi, key: '***' }));
await openBook('사피엔스');
await analyze('themes');
await page.waitForFunction(() => /보관 완료|이미 보관된|AI 분석을 만들지 못했어요|자료가 부족|내용이 아직 부족/.test((document.querySelector('#status') || {}).innerText || ''), null, { timeout: 60000 });
const aiRes = await page.evaluate(() => { const m = window.__lastModel; const S = window.__atlas.S; const it = S.items[S.idx]; return { ai: m && m.ai, n: m && m.themes && m.themes.length, dropped: m && m.droppedCount, basis: m && m.basis, status: document.querySelector('#status').innerText.slice(0, 40), kind: it.kind, metaBasis: it.meta && it.meta.basis }; });
ok('AI 분석: 근거가 확인된 주제만 남고 지어낸 인용 항목은 버려진다', aiRes.ai === true && aiRes.n === 3 && aiRes.dropped === 1 && /AI 정리/.test(aiRes.basis || ''), JSON.stringify(aiRes));
ok('AI로 만든 분석 이미지가 책에 보관되고 근거에 AI 표시가 남는다', aiRes.kind === 'analysis' && /AI 정리/.test(aiRes.metaBasis || ''));
await shot('41-ai-themes');
// 한도 초과(429)면 이유를 알리고 ‘AI 없이 만들기’를 고르게 한다
aiMode = 'quota';
await analyze('visualnote');
await page.waitForFunction(() => /AI 분석을 만들지 못했어요/.test((document.querySelector('#status') || {}).innerText || ''), null, { timeout: 60000 });
const aiErr = await page.locator('#status').innerText();
ok('AI 오류(무료 한도 초과)는 이유와 함께 알리고 ‘AI 없이 만들기’를 고르게 한다', /무료 사용 한도/.test(aiErr) && /AI 없이 만들기/.test(aiErr), aiErr.replace(/\n/g, ' / ').slice(0, 100));
await page.unroute('https://generativelanguage.googleapis.com/**');
await page.evaluate(async () => { const { S, DB } = window.__atlas; S.keys.ai.key = ''; await DB.setMeta('keys', S.keys); });

// ── 색 테마: 표지·서재 카드·카드뉴스가 같은 색 묶음을 쓴다 ──
const pxOf = (sel) => page.evaluate((q) => { const c = document.querySelector(q); const d = c.getContext('2d').getImageData(4, 4, 1, 1).data; return [d[0], d[1], d[2]]; }, sel);
await page.click('#btnMenu'); await page.click('#sheet >> text=표지 색상');
await page.waitForSelector('#sheet .theme-sw');
ok('표지 색상에 색 테마 35종과 단색 24가지가 있다', (await page.locator('#sheet .theme-sw').count()) === 35 && (await page.locator('#sheet .palette .sw').count()) === 24);
await page.click('#sheet .theme-sw[data-theme="sunset"]');
await page.waitForFunction(async () => { const b = (await window.__atlas.DB.listBooks()).find((x) => /사피엔스/.test(x.title)); return b && b.theme === 'sunset'; });
const bk = await page.evaluate(async () => { const b = (await window.__atlas.DB.listBooks()).find((x) => /사피엔스/.test(x.title)); return { theme: b.theme, c1: b.color, c2: b.color2 }; });
ok('테마를 고르면 책에 테마와 두 색이 저장된다', bk.theme === 'sunset' && bk.c1 === '#c4512b' && bk.c2 === '#de7a3e', JSON.stringify(bk));
const coverPx = await page.evaluate(async () => {
  const { DB } = window.__atlas;
  for (let k = 0; k < 100; k++) { // 표지 카드를 다시 그리는 동안 기다린다 (최대 약 20초)
    const b = (await DB.listBooks()).find((x) => /사피엔스/.test(x.title)); const it = (await DB.listItems(b.id)).find((i) => i.meta && i.meta.from === 'generated-card');
    const bmp = await createImageBitmap(it.blob); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(6, 6, 1, 1).data;
    if (d[0] > 170 && d[1] < 110) return [d[0], d[1], d[2]];
    await new Promise((r) => setTimeout(r, 200));
  }
  return [0, 0, 0];
});
ok('색상 표지 카드가 테마 색(노을)으로 다시 그려진다', coverPx[0] > 170 && coverPx[1] < 110 && coverPx[2] < 80, JSON.stringify(coverPx));
// 책 화면에서 그 표지 카드를 열어 보면 새 색으로 보인다(이전에 본 옛 이미지가 남지 않는다)
await page.waitForFunction(() => { const S = window.__atlas.S; return S.items.some((i) => i.meta && i.meta.from === 'generated-card' && (i.rev || 0) >= 1); }, null, { timeout: 15000 });
for (let g = 0; g < 30; g++) { const st = await page.evaluate(() => { const S = window.__atlas.S; return { cur: S.idx, want: S.items.findIndex((i) => i.meta && i.meta.from === 'generated-card') }; }); if (st.cur === st.want) break; await page.click(st.cur < st.want ? '#next' : '#prev'); }
await page.waitForFunction(() => { const im = document.querySelector('#stageImg'); return im && im.complete && im.naturalWidth > 100; });
await page.waitForTimeout(300);
const shownPx = await page.evaluate(() => { const im = document.querySelector('#stageImg'); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(6, 6, 1, 1).data; return [d[0], d[1], d[2]]; });
ok('책 화면에서 표지 카드를 열면 바꾼 테마 색(노을)으로 보인다', shownPx[0] > 170 && shownPx[1] < 110 && shownPx[2] < 80, JSON.stringify(shownPx));
// 카드뉴스도 같은 테마로 시작한다
await page.click('#btnMenu'); await page.click('#sheet >> text=발췌한 문장');
await page.waitForSelector('#sheet .ex-item');
await page.click('#sheet .ex-item >> text=카드뉴스');
await page.waitForSelector('#cardEditor canvas.ce-prev');
await page.click('#cardEditor [data-tab="color"]');
await page.waitForFunction(() => document.querySelector('#cardEditor [data-cf="빨강·노랑"][aria-pressed=true]') && document.querySelector('#cardEditor [data-theme-id="sunset"][aria-pressed=true]'));
await page.waitForTimeout(500);
const cardPx1 = await pxOf('#cardEditor canvas.ce-prev');
ok('카드뉴스는 책의 테마(노을)로 시작하고 같은 색이 칠해진다', cardPx1[0] > 170 && cardPx1[1] < 110, JSON.stringify(cardPx1));
await page.click('#cardEditor [data-cf="보라·분홍"]');
await page.click('#cardEditor [data-theme-id="lilac"]');
await page.waitForTimeout(600);
const cardPx2 = await pxOf('#cardEditor canvas.ce-prev');
ok('카드뉴스에서 다른 테마(라벤더)를 고르면 색이 바뀐다', cardPx2[2] > cardPx2[0] && cardPx2[0] < 130 && cardPx2[0] !== cardPx1[0], JSON.stringify(cardPx2));
await shot('32-card-themes');
await page.click('#cardEditor .ce-x'); // 고친 내용이 있으면 한 번 더 눌러야 닫힌다
await page.click('#cardEditor .ce-x');
await page.waitForSelector('#sheet .ex-item');
await page.click('#sheetClose');
// ── 카드뉴스 배경 25종(일러스트 5종 포함)·단색 16가지: 모두 그려지고 서로 다르다 ──
const bgs = await page.evaluate(async () => {
  const m = await import('./js/cardnews.js'); const t = await import('./js/themes.js');
  const out = [];
  for (const [bg] of m.CARD_THEMES) {
    const c = await m.renderCardNews({ title: '시험 책', authors: ['저자'] }, '배경 시험 문장입니다. 글자가 잘 보여야 해요.', { theme: bg, color: '#1f4e6b', color2: '#4aa3b5', accent: '#1f4e6b', source: '시험 화자' });
    const g = c.getContext('2d'); const px = [g.getImageData(8, 8, 1, 1).data, g.getImageData(c.width / 2, c.height * 0.45, 1, 1).data, g.getImageData(c.width - 8, c.height - 8, 1, 1).data];
    out.push({ bg, w: c.width, h: c.height, sig: px.map((d) => [...d].slice(0, 3).join(',')).join('|') });
  }
  return { out, nThemes: t.THEMES.length, nColors: m.CARD_COLORS.length, ids: new Set(t.THEMES.map((x) => x.id)).size, bgOk: t.THEMES.every((x) => m.CARD_THEMES.some(([b]) => b === x.bg)) };
});
ok('카드뉴스 배경 25종(일러스트 5종 포함)이 모두 그려진다', bgs.out.length === 25 && bgs.out.every((o) => o.w === 1080 && o.h === 1350), `${bgs.out.length}종`);
ok('배경마다 모양이 다르다(견본 픽셀이 겹치지 않는다)', new Set(bgs.out.map((o) => o.sig)).size >= 15, `${new Set(bgs.out.map((o) => o.sig)).size}가지`);
ok('색 테마 35종(중복 없음)과 단색 16가지, 모든 테마의 추천 배경이 실제 배경이다', bgs.nThemes === 35 && bgs.ids === 35 && bgs.nColors === 16 && bgs.bgOk, JSON.stringify({ t: bgs.nThemes, c: bgs.nColors, ok: bgs.bgOk }));
// ── 닫기는 모든 화면에서 같은 ✕, 같은 자리(오른쪽 위) ──
const xPos = {};
await page.click('#btnMenu'); await page.waitForSelector('#sheet .tile'); await page.waitForTimeout(400);
xPos.menu = await page.evaluate(() => { const b = document.querySelector('#sheetClose').getBoundingClientRect(), sh = document.querySelector('#sheet').getBoundingClientRect(); return { right: Math.round(sh.right - b.right), top: Math.round(b.top - sh.top), vis: b.width > 30, txt: document.querySelector('#sheetClose').textContent }; });
await page.click('#sheetClose'); await page.waitForFunction(() => document.querySelector('#sheet').hidden);
ok('시트 오른쪽 위에 ✕ 닫기 버튼이 있고 누르면 닫힌다', xPos.menu.vis && xPos.menu.txt === '✕' && xPos.menu.top < 30 && xPos.menu.right < 30, JSON.stringify(xPos.menu));
await page.click('#btnMenu'); await page.click('#sheet >> text=발췌한 문장'); await page.waitForSelector('#sheet .ex-item, #sheet h2'); await page.waitForTimeout(400);
const xEx = await page.evaluate(() => { const b = document.querySelector('#sheetClose').getBoundingClientRect(), sh = document.querySelector('#sheet').getBoundingClientRect(); return { right: Math.round(sh.right - b.right), top: Math.round(b.top - sh.top), bottomClose: [...document.querySelectorAll('#sheet .btn')].some((x) => x.textContent.trim() === '닫기') }; });
ok('다른 시트에서도 ✕가 같은 자리에 있고 아래쪽 ‘닫기’ 버튼은 없다', Math.abs(xEx.right - xPos.menu.right) <= 2 && Math.abs(xEx.top - xPos.menu.top) <= 2 && !xEx.bottomClose, JSON.stringify(xEx));
await page.click('#sheetClose'); await page.waitForFunction(() => document.querySelector('#sheet').hidden);
await page.click('#editBtn'); await page.waitForSelector('#editor .ed-over');
const xEd = await page.evaluate(() => { const b = document.querySelector('#editor .ed-close').getBoundingClientRect(); return { right: Math.round(window.innerWidth - b.right), top: Math.round(b.top), txt: document.querySelector('#editor .ed-close').textContent, w: Math.round(b.width) }; });
ok('사진 편집 화면에서도 오른쪽 위에 같은 ✕ 버튼이 있다', xEd.txt === '✕' && xEd.w >= 36 && xEd.right < 30, JSON.stringify(xEd));
await page.click('#editor .ed-close'); await page.waitForSelector('#editor', { state: 'detached' });
// ── 메뉴 정리: 책 메뉴는 묶음별 타일, 이미지 한 장의 일은 이미지 위 ⋯ ──
await page.click('#btnMenu'); await page.waitForSelector('#sheet .tile');
const menuInfo = await page.evaluate(() => { const sh = document.querySelector('#sheet'); return { tiles: sh.querySelectorAll('.tile').length, heads: [...sh.querySelectorAll('.menu-h')].map((h) => h.textContent), scroll: sh.scrollHeight - sh.clientHeight, text: sh.innerText }; });
ok('책 메뉴는 3묶음 타일(10개)로 한 화면에 들어온다', menuInfo.tiles === 10 && menuInfo.heads.length === 3 && menuInfo.scroll <= 2, JSON.stringify({ t: menuInfo.tiles, h: menuInfo.heads, s: menuInfo.scroll }));
ok('책 메뉴에 이미지 한 장에 대한 항목(삭제·PNG·편집)이 없다', !/이미지 삭제|PNG|사진 편집|공유/.test(menuInfo.text));
await page.waitForTimeout(400);
await shot('30-book-menu');
await page.click('#sheet h2'); await page.evaluate(() => document.querySelector('#sheetBack').click());
await page.click('#dlBtn'); await page.waitForSelector('#imageMenu:not([hidden])');
const imgMenuText = await page.locator('#imageMenu').innerText();
const curKind = await page.evaluate(() => { const S = window.__atlas.S; return S.items[S.idx].kind; });
ok('저장·공유 버튼의 메뉴: 저장·공유만 있고 편집·삭제는 없다(그건 옆 버튼)', /PNG로 저장/.test(imgMenuText) && /공유/.test(imgMenuText) && /인스타/.test(imgMenuText) && !/사진 편집/.test(imgMenuText) && !/이 이미지 삭제/.test(imgMenuText), imgMenuText.replace(/\n/g, ' / ').slice(0, 80));
await page.waitForTimeout(400);
await shot('31-image-menu');
ok('알림 글에 null 같은 찌꺼기가 없다', !/null|undefined/.test(await page.locator('#toast').innerText().catch(() => '')));
await page.evaluate(() => document.querySelector('#menuBack').click());
// ── 삭제한 사진 되돌리기 ──
const trashBefore = await page.evaluate(() => { const S = window.__atlas.S; return { n: S.items.length, id: S.items[S.idx].id, seq: S.items[S.idx].seq, idx: S.idx }; });
await page.click('#delBtn');
await page.waitForFunction((n) => window.__atlas.S.items.length === n - 1, trashBefore.n);
ok('현재 이미지를 삭제하면 목록에서 빠진다(확인창 없이 바로)', true);
ok('삭제하면 되돌리기 버튼이 있는 알림이 뜬다', await page.locator('#toast .toast-act').isVisible());
const inTrash = await page.evaluate(async (id) => { const { S, DB } = window.__atlas; const t = await DB.listTrash(S.book.id); const live = await DB.getItem(id); return { n: t.length, has: t.some((x) => x.id === id), live: !!live, readable: t[0] ? (await createImageBitmap(t[0].blob)).width > 0 : false }; }, trashBefore.id);
ok('지운 사진은 완전히 지워지지 않고 보관함에 남으며 파일도 읽힌다', inTrash.has && !inTrash.live && inTrash.readable, JSON.stringify(inTrash));
// 되돌리기 버튼
await page.click('#toast .toast-act');
await page.waitForFunction((n) => window.__atlas.S.items.length === n, trashBefore.n);
const back = await page.evaluate(() => { const S = window.__atlas.S; return { idx: S.idx, id: S.items[S.idx].id, seqs: S.items.map((x) => x.seq) }; });
ok('알림의 되돌리기를 누르면 원래 순서 자리로 돌아와 열린다', back.id === trashBefore.id && back.idx === trashBefore.idx && back.seqs.every((v, i, a) => i === 0 || a[i - 1] < v), JSON.stringify({ idx: back.idx, want: trashBefore.idx }));
// 알림을 놓쳐도 메뉴의 보관함에서 되돌린다
await page.click('#delBtn');
await page.waitForFunction((n) => window.__atlas.S.items.length === n - 1, trashBefore.n);
await page.click('#btnMenu');
await page.click('#sheet >> text=삭제한 사진');
await page.waitForSelector('#sheet .trash-row');
ok('메뉴에 삭제한 사진 보관함이 생기고 지운 사진이 보인다', (await page.locator('#sheet .trash-row').count()) === 1);
await shot('29-trash');
await page.click('#sheet .trash-row >> text=되돌리기');
await page.waitForFunction((n) => window.__atlas.S.items.length === n, trashBefore.n);
ok('보관함에서 되돌릴 수 있다', true);
await page.click('#sheetClose');
// 완전히 삭제
await page.click('#delBtn');
await page.waitForFunction((n) => window.__atlas.S.items.length === n - 1, trashBefore.n);
await page.click('#btnMenu'); await page.click('#sheet >> text=삭제한 사진');
await page.waitForSelector('#sheet .trash-row');
page.once('dialog', (d) => d.accept());
await page.click('#sheet .trash-row >> text=완전히 삭제');
await page.waitForFunction(() => !document.querySelector('#sheet .trash-row'));
const gone = await page.evaluate(async () => (await window.__atlas.DB.countTrash(window.__atlas.S.book.id)));
ok('완전히 삭제하면 보관함에서도 사라진다', gone === 0, String(gone));
await page.click('#sheetClose');
const pdfN = await page.evaluate(async () => (await window.__atlas.DB.listItems(window.__atlas.S.book.id)).length);
ok('삭제한 사진은 목록·개수에 잡히지 않는다', pdfN === trashBefore.n - 1, `${pdfN}`);

// ── 앱 버전 · 최신 버전 확인 (설정 화면) ──
await toLibrary();
let latestSha = 'abc1234';
const bctx = page.context();
await bctx.route('**/js/version.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const VERSION = { sha: "abc1234", label: "v1.0.7", builtAt: "2026-12-01 21:36" };' }));
await bctx.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ sha: latestSha, label: latestSha === 'abc1234' ? 'v1.0.7' : 'v1.0.8', builtAt: '2026-12-02 09:10' }) }));
await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
await page.reload(); await page.waitForSelector('#btnSettings');
await page.click('#btnSettings'); await page.waitForSelector('#sheet .ver-row');
await page.waitForFunction(() => /최신 버전이에요/.test(document.querySelector('#sheet .ver-status').innerText), null, { timeout: 15000 });
const verText = await page.locator('#sheet .ver-row').innerText();
ok('설정에 앱 버전(v1.0.N)과 빌드 시각, 괄호 안 커밋 해시가 보인다', /앱 버전\s*v1\.0\.7/.test(verText) && /2026-12-01 21:36 빌드/.test(verText) && /\(abc1234\)/.test(verText), verText.replace(/\n/g, ' / '));
ok('최신 버전과 같으면 ‘최신 버전이에요’로 표시한다', /✓ 최신 버전이에요/.test(verText));
await shot('34-version-ok');
await page.click('#sheet .ver-btn');
await page.waitForFunction(() => /이미 최신 버전이에요/.test(document.querySelector('#toast').innerText));
ok('같은 버전에서 새로고침을 누르면 ‘이미 최신 버전’이라고 알리고 그대로 둔다', true);
// 새 버전이 올라온 경우: 안내 + 누르면 앱 코드 저장본을 지우고 다시 불러온다
latestSha = 'def5678';
await page.evaluate(async () => { const c = await caches.open('atlas-v2'); await c.put('/marker-old-js/js/old.js', new Response('x')); await c.put('/vendor/keep.bin', new Response('y')); });
await page.click('#sheetClose').catch(() => {}); await page.evaluate(() => document.querySelector('#sheetBack').click());
await page.click('#btnSettings'); await page.waitForSelector('#sheet .ver-row');
await page.waitForFunction(() => /새 버전이 있어요: v1\.0\.8/.test(document.querySelector('#sheet .ver-status').innerText), null, { timeout: 15000 });
ok('새 버전이 있으면 새 버전 번호와 함께 알려 준다', true);
await shot('35-version-new');
await Promise.all([page.waitForEvent('load'), page.click('#sheet .ver-btn')]);
await page.waitForSelector('#btnSettings');
const kept = await page.evaluate(async () => { const c = await caches.open('atlas-v2'); const keys = (await c.keys()).map((k) => new URL(k.url).pathname); return { oldJs: keys.includes('/marker-old-js/js/old.js'), vendor: keys.includes('/vendor/keep.bin') }; });
ok('최신 버전으로 새로고침: 앱 코드 저장본은 지우고 글자 인식 데이터 같은 큰 파일은 남긴다', !kept.oldJs && kept.vendor, JSON.stringify(kept));
await bctx.unroute('**/js/version.js'); await bctx.unroute('**/version.json*');

ok('콘솔/페이지 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log('\nGoogle Books 모형 호출:', googleCalls.length, '회 / Open Library 대체 응답 사용:', olFallbacks, '회');
// ── 손가락 동작: 모으고 벌리기로 확대·축소, 사진 배경이 있으면 사진을, 없으면 카드를 크게 본다 ──
{
  const gz = await page.evaluate(async () => {
    const m = await import('./js/cardeditor.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    m.openCardEditor({ book: { title: '동작 시험', authors: ['저자'] }, text: '손가락으로 확대하는 시험 문장입니다.\n두 줄로 써 봅니다.', source: '시험' });
    await wait(1200);
    const root = document.querySelector('#cardEditor'), prev = root.querySelector('canvas.ce-prev');
    const r0 = prev.getBoundingClientRect(), cx = r0.x + r0.width / 2, cy = r0.y + r0.height / 2;
    const ev = (t, id, x, y) => prev.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }));
    const pinchTo = async (d0, d1, shift = 0) => { ev('pointerdown', 1, cx - d0 / 2, cy); ev('pointerdown', 2, cx + d0 / 2, cy); for (let i = 1; i <= 5; i++) { const d = d0 + (d1 - d0) * i / 5; ev('pointermove', 1, cx - d / 2 + shift * i / 5, cy); ev('pointermove', 2, cx + d / 2 + shift * i / 5, cy); await wait(20); } ev('pointerup', 1, cx, cy); ev('pointerup', 2, cx, cy); await wait(60); };
    const out = {};
    // 사진 없이: 벌리면 카드가 커지고(보기만), 모으면 원래 크기로 돌아온다
    await pinchTo(80, 200); out.viewOut = prev.style.transform; out.zoomedCls = prev.classList.contains('zoomed');
    prev.dispatchEvent(new MouseEvent('click', { clientX: cx, clientY: cy, bubbles: true })); await wait(300); out.noEdit = !root.classList.contains('inl'); // 확대 직후의 손가락 뗌은 글 고치기를 열지 않는다
    await pinchTo(200, 60); out.viewIn = prev.style.transform;
    // 사진 배경이 있을 때: 벌리면 사진이 확대되고, 두 손가락으로 끌면 사진이 움직인다
    const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 2400, 0); gr.addColorStop(0, '#d33'); gr.addColorStop(1, '#33d'); g.fillStyle = gr; g.fillRect(0, 0, 2400, 1800);
    const st = window.__cardEditor.st; st.img = c; st.usePhoto = true; st.ph.zoom = 1; st.ph.x = 0.5; st.ph.y = 0.5; window.__cardEditor.draw(); await wait(500);
    await pinchTo(80, 160); out.ph2 = +st.ph.zoom.toFixed(2);
    const x0 = st.ph.x; await pinchTo(120, 120, -60); out.panMoved = st.ph.x > x0 + 0.01; out.phKeep = +st.ph.zoom.toFixed(2);
    await pinchTo(60, 400); out.phMax = +st.ph.zoom.toFixed(2);
    await pinchTo(400, 20); out.phMin = +st.ph.zoom.toFixed(2);
    out.viewPhoto = prev.style.transform;
    root.querySelector('.ce-x').click(); await wait(300); const x = root.querySelector('.ce-x'); if (x) x.click(); await wait(300);
    return out;
  });
  ok('손가락 동작(사진 없음): 두 손가락을 벌리면 카드를 크게 보고, 그 뒤 손을 떼어도 글 고치기가 열리지 않으며, 모으면 원래 크기로 돌아온다', /scale\(/.test(gz.viewOut) && gz.zoomedCls && gz.noEdit && gz.viewIn === '', JSON.stringify(gz));
  ok('손가락 동작(사진 배경): 벌리면 사진이 확대되고(최대 3배·최소 1배), 두 손가락으로 끌면 사진 위치가 움직인다', gz.ph2 > 1.5 && gz.panMoved && gz.phKeep >= gz.ph2 - 0.01 && gz.phMax === 3 && gz.phMin === 1 && gz.viewPhoto === '', JSON.stringify(gz));
}
// ── 글 고치기: 키보드가 올라와도 카드를 밀지 않고 남는 자리에 통째로 맞춘다 (아이폰 키보드는 가짜 visualViewport 로 흉내) ──
{
  const kb = await page.evaluate(async () => {
    const fake = new EventTarget(); fake.height = innerHeight; fake.offsetTop = 0; fake.width = innerWidth; fake.scale = 1;
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    const m = await import('./js/cardeditor.js');
    m.openCardEditor({ book: { title: '키보드 시험', authors: ['저자'] }, text: '생각하지 말고 느껴라.\n달을 가리키는 손가락처럼\n손가락에만 집중하면 하늘의\n모든 장관을 놓치고 만다.', source: '브루스 리' });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(1200);
    const root = document.querySelector('#cardEditor'), prev = root.querySelector('canvas.ce-prev'), stage = root.querySelector('.ce-stage');
    const r0 = prev.getBoundingClientRect();
    prev.dispatchEvent(new PointerEvent('pointerdown', { clientX: r0.x + r0.width / 2, clientY: r0.y + r0.height / 2, bubbles: true, pointerId: 1 }));
    prev.dispatchEvent(new PointerEvent('pointerup', { clientX: r0.x + r0.width / 2, clientY: r0.y + r0.height / 2, bubbles: true, pointerId: 1 }));
    prev.dispatchEvent(new MouseEvent('click', { clientX: r0.x + r0.width / 2, clientY: r0.y + r0.height / 2, bubbles: true }));
    await wait(500);
    const out = { inl: root.classList.contains('inl') };
    // 키보드(약 330px)가 올라온다: 크기 변화가 연달아 와도 한 번으로 모인다
    const KB = 330; fake.height = innerHeight - KB;
    for (let i = 0; i < 6; i++) { fake.dispatchEvent(new Event('resize')); fake.dispatchEvent(new Event('scroll')); }
    await wait(700);
    const top = root.querySelector('.ce-top').getBoundingClientRect(), r1 = prev.getBoundingClientRect(), ta = root.querySelector('.ce-inline textarea').getBoundingClientRect(), sr = root.querySelector('.ce-inline input').getBoundingClientRect();
    Object.assign(out, { kb: root.classList.contains('kb'), rootH: Math.round(root.getBoundingClientRect().height), vvH: Math.round(fake.height), tf: stage.style.transform, cardTop: Math.round(r1.top), headBottom: Math.round(top.bottom), cardBottom: Math.round(r1.bottom), limit: Math.round(fake.height - 56), taTop: Math.round(ta.top), srcBottom: Math.round(sr.bottom), before: Math.round(r0.height), after: Math.round(r1.height) });
    // 키보드 값이 그대로인 신호가 더 와도 카드 크기·자리가 변하지 않는다 (출렁임 없음)
    for (let i = 0; i < 8; i++) { fake.dispatchEvent(new Event('scroll')); await wait(30); }
    const r2 = prev.getBoundingClientRect(); out.stable = Math.abs(r2.top - r1.top) < 0.5 && Math.abs(r2.height - r1.height) < 0.5;
    // 키보드가 내려간다
    fake.height = innerHeight; fake.dispatchEvent(new Event('resize')); await wait(700);
    out.kbOff = !root.classList.contains('kb') && root.style.height === '';
    root.querySelector('.ce-x').click(); await wait(300); root.querySelector('.ce-x') && root.querySelector('.ce-x').click(); await wait(300);
    delete window.visualViewport;
    return out;
  });
  ok('글 고치기: 키보드가 올라오면 카드가 윗줄 아래·키보드 위 막대 위의 남는 자리에 통째로 들어가고, 밀어 올리지 않는다', kb.inl && kb.kb && kb.rootH === kb.vvH && !kb.tf && kb.cardTop >= kb.headBottom - 1 && kb.cardBottom <= kb.limit + 1 && kb.srcBottom <= kb.limit + 1, JSON.stringify(kb));
  ok('글 고치기: 키보드 신호가 연달아 와도 카드 크기·자리가 흔들리지 않고, 키보드가 내려가면 원래대로 돌아온다', kb.stable && kb.kbOff, JSON.stringify(kb));
}
// ── 크게 본 채로 글 고치기: 입력칸이 확대된 카드와 같은 배율·자리로 겹치고, 커서가 키보드·가장자리에 가려지지 않는다 ──
{
  const zt = await page.evaluate(async () => {
    const fake = new EventTarget(); fake.height = innerHeight; fake.offsetTop = 0; fake.width = innerWidth; fake.scale = 1;
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    const m = await import('./js/cardeditor.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    m.openCardEditor({ book: { title: '확대 글 시험', authors: ['저자'] }, text: '생각하지 말고 느껴라.\n달을 가리키는 손가락처럼\n손가락에만 집중하면 하늘의\n모든 장관을 놓치고 만다.', source: '브루스 리' });
    await wait(1200);
    const root = document.querySelector('#cardEditor'), prev = root.querySelector('canvas.ce-prev'), stage = root.querySelector('.ce-stage');
    const r0 = prev.getBoundingClientRect(), cx = r0.x + r0.width / 2, cy = r0.y + r0.height / 2;
    const ev = (t, id, x, y) => prev.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }));
    const pinchTo = async (d0, d1) => { ev('pointerdown', 1, cx - d0 / 2, cy); ev('pointerdown', 2, cx + d0 / 2, cy); for (let i = 1; i <= 5; i++) { const d = d0 + (d1 - d0) * i / 5; ev('pointermove', 1, cx - d / 2, cy); ev('pointermove', 2, cx + d / 2, cy); await wait(20); } ev('pointerup', 1, cx, cy); ev('pointerup', 2, cx, cy); await wait(60); };
    const out = {};
    await pinchTo(80, 210); out.zoomed = prev.classList.contains('zoomed');
    await wait(400); // 확대 직후의 뗌과 구분되도록 잠시 둔다
    // 확대한 채로 글 위를 가볍게 누른다
    const rz = prev.getBoundingClientRect(), tx = rz.x + rz.width / 2, ty = rz.y + rz.height * 0.45;
    ev('pointerdown', 7, tx, ty); ev('pointerup', 7, tx, ty); prev.dispatchEvent(new MouseEvent('click', { clientX: tx, clientY: ty, bubbles: true })); await wait(600);
    const box = root.querySelector('.ce-inline'); out.inl = root.classList.contains('inl') && !!box; out.stillZoom = prev.classList.contains('zoomed');
    out.boxTf = box ? box.style.transform : '';
    out.sameScale = box && prev.style.transform.replace(/\s/g, '') === box.style.transform.replace(/\s/g, '');
    // 입력칸이 확대된 카드 위, 카드와 같은 자리에 있다(글 첫 줄 왼쪽이 카드 안쪽)
    const ta = root.querySelector('.ce-inline textarea'), rt = ta.getBoundingClientRect(), rp = prev.getBoundingClientRect();
    out.inside = rt.left >= rp.left - 2 && rt.right <= rp.right + 2 && rt.top >= rp.top - 2 && rt.bottom <= rp.bottom + 2;
    out.scaleRatio = +(rt.width / (parseFloat(box.style.width) || 1)).toFixed(2);
    // 키보드가 올라온다 → 커서(글 맨 끝)가 키보드 위 안전한 자리 안에 있도록 화면이 따라간다
    const KB = 330; fake.height = innerHeight - KB; fake.dispatchEvent(new Event('resize')); await wait(700);
    ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); await wait(300);
    const sr = stage.getBoundingClientRect(), rt2 = ta.getBoundingClientRect(), view = prev.style.transform;
    const hi = sr.bottom - 60;
    // 글 끝 줄은 입력칸 맨 아래: 입력칸 아래쪽이 가려질 만큼 확대돼 있어도 커서 줄은 안전 구역 안
    out.lastLineVisible = rt2.bottom <= hi + 2 || rt2.bottom - (parseFloat(ta.style.lineHeight) * 2.5) <= hi;
    out.stillInl = root.classList.contains('inl');
    // 글자를 더 쳐도 입력칸이 확대된 카드와 같은 배율을 유지한다
    ta.value += '\n새 줄'; ta.dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
    out.keepScale = box.style.transform.replace(/\s/g, '').includes('scale(') && prev.style.transform.includes('scale(');
    out.text = window.__cardEditor.st.text.includes('새 줄');
    // 글 쓰는 중에 끌어서 화면 옮기기: 카드 빈 곳·입력칸 위에서 끌어도 글 고치기는 이어지고, 가볍게 빈 곳을 누르면 끝난다
    const ev2 = (el, t, id, x, y) => el.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: true }));
    const drag = async (el, id, x, y, dx, dy) => { ev2(el, 'pointerdown', id, x, y); for (let i = 1; i <= 4; i++) { ev2(el, 'pointermove', id, x + dx * i / 4, y + dy * i / 4); await wait(15); } ev2(el, 'pointerup', id, x + dx, y + dy); await wait(80); };
    const v0 = prev.style.transform; await drag(prev, 21, tx, ty, 30, 0);
    out.panOutside = prev.style.transform !== v0 && root.classList.contains('inl');
    const v1 = prev.style.transform, rb = ta.getBoundingClientRect(); await drag(ta, 22, rb.x + rb.width / 2, rb.y + 20, -25, 0);
    out.panInside = prev.style.transform !== v1 && root.classList.contains('inl') && box.style.transform.replace(/\s/g, '') === prev.style.transform.replace(/\s/g, '');
    ev2(prev, 'pointerdown', 23, tx, ty); ev2(prev, 'pointerup', 23, tx, ty); await wait(300);
    out.tapEnds = !root.classList.contains('inl');
    root.querySelector('.ce-x').click(); await wait(300); root.querySelector('.ce-x') && root.querySelector('.ce-x').click(); await wait(300);
    delete window.visualViewport;
    return out;
  });
  ok('확대한 채로 글 고치기: 확대 중에 글을 누르면 확대가 풀리지 않은 채 입력칸이 열리고, 카드와 같은 배율·자리로 겹친다', zt.zoomed && zt.inl && zt.stillZoom && zt.sameScale && zt.inside, JSON.stringify(zt));
  ok('확대한 채로 글 고치기: 키보드가 올라와도 글 끝 커서가 가려지지 않고, 글을 더 쳐도 배율이 유지된다', zt.lastLineVisible && zt.stillInl && zt.keepScale && zt.text, JSON.stringify(zt));
  ok('확대한 채로 글 고치기: 글 쓰는 중에도 카드 빈 곳이나 입력칸을 끌면 화면이 움직이고(글 고치기 유지), 빈 곳을 가볍게 누르면 끝난다', zt.panOutside && zt.panInside && zt.tapEnds, JSON.stringify(zt));
}
// ── 책장 모아보기: 책등이 읽은 정도만큼 차오르고, 북마크는 내가 표시하며, 표지 색상을 따른다 ──
{
  await toLibrary();
  const info = await page.evaluate(async () => {
    const DB = await import('./js/db.js');
    const a = await DB.putBook(DB.newBookRecord({ title: '책장 시험 하나', authors: ['저자'], progress: 40, marked: false, color: '#a0522d' }));
    const b = await DB.putBook(DB.newBookRecord({ title: '책장 시험 둘', authors: ['저자'] }));
    const list = await DB.listBooks(); return { a: list.find((x) => x.title === '책장 시험 하나').id, b: list.find((x) => x.title === '책장 시험 둘').id };
  });
  await page.reload(); await page.waitForSelector('#bookList');
  const listFirst = await page.locator('.book-card', { hasText: '책장 시험 하나' }).innerText();
  await page.click('.lib-seg button[data-mode=shelf]'); await page.waitForSelector('#shelf .spine');
  const sa = page.locator(`.spine[data-book="${info.a}"]`), sb = page.locator(`.spine[data-book="${info.b}"]`);
  const g = await page.evaluate(({ a, b }) => {
    const q = (id) => document.querySelector(`.spine[data-book="${id}"]`), bottom = (id) => Math.round(q(id).getBoundingClientRect().bottom);
    const fill = (id) => q(id).querySelector('.fill').getBoundingClientRect().height / q(id).getBoundingClientRect().height;
    return { fa: +fill(a).toFixed(2), fb: +fill(b).toFixed(2), ba: bottom(a), bb: bottom(b), ha: Math.round(q(a).getBoundingClientRect().height), hb: Math.round(q(b).getBoundingClientRect().height), bgA: getComputedStyle(q(a).querySelector('.fill')).backgroundImage, bgB: getComputedStyle(q(b).querySelector('.fill')).backgroundImage, rib: getComputedStyle(q(a).querySelector('.rib')).opacity };
  }, info);
  ok('책장 보기: 책등이 읽은 정도(40%)만큼 차오르고 안 읽은 책은 비어 있으며, 모든 책등의 아래가 선반에 나란히 놓인다', Math.abs(g.fa - 0.4) < 0.03 && g.fb === 0 && g.ba === g.bb, JSON.stringify(g));
  ok('책장 보기: 책등 색은 표지 색상을 따르고(색을 정한 책), 안 정한 책은 기본 색을 쓰며, 북마크가 없으면 리본이 보이지 않는다', /rgb/.test(g.bgA) && g.bgA !== g.bgB && g.rib === '0', JSON.stringify(g));
  ok('목록 보기에서도 읽은 정도가 작게 보인다', /읽은 정도 40%/.test(listFirst), listFirst);
  // 책을 눌러 읽은 정도와 북마크를 바꾼다
  await sb.click(); await page.waitForSelector('#pgRange');
  await page.locator('.pg-quick button[data-q="100"]').click(); await page.click('#pgMark'); await page.waitForTimeout(300);
  const after = await page.evaluate(async (id) => { const DB = await import('./js/db.js'); const b = await DB.getBook(id); const q = document.querySelector(`.spine[data-book="${id}"]`); return { p: b.progress, m: b.marked, mark: q.classList.contains('mark'), done: q.dataset.p }; }, info.b);
  ok('책을 눌러 `다 읽음`과 북마크를 켜면 책 정보에 저장되고 뒤의 책등도 바로 바뀐다', after.p === 100 && after.m === true && after.mark && after.done === '100', JSON.stringify(after));
  await page.locator('#sheetClose').click(); await page.waitForTimeout(300);
  const chips = await page.locator('.sh-chips button').allInnerTexts();
  await page.locator('.sh-chips button[data-filter=mark]').click(); await page.waitForTimeout(300);
  const onlyMark = await page.locator('#shelf .spine').count(), markIds = await page.locator('#shelf .spine').evaluateAll((els) => els.map((e) => e.dataset.book));
  await page.locator('.sh-chips button[data-filter=done]').click(); await page.waitForTimeout(300);
  const onlyDone = await page.locator('#shelf .spine').evaluateAll((els) => els.map((e) => e.dataset.book));
  await page.locator('.sh-chips button[data-filter=all]').click();
  ok('책장 걸러 보기: 북마크 · 다 읽음 칩이 맞는 책만 보여 준다', chips.length === 5 && markIds.length === onlyMark && markIds.includes(info.b) && !markIds.includes(info.a) && onlyDone.includes(info.b), JSON.stringify({ chips, markIds, onlyDone }));
  // 보기 방식은 다시 열어도 기억한다
  await page.reload(); await page.waitForSelector('#shelf .spine');
  const keepMode = await page.locator('.lib-seg button[data-mode=shelf]').getAttribute('aria-pressed');
  ok('책장 보기를 고르면 다시 열어도 책장으로 열린다', keepMode === 'true');
  await page.click('.lib-seg button[data-mode=list]'); await page.waitForSelector('#bookList');
  ok('목록으로 돌아오면 기존 책 카드 목록이 그대로 보인다', await page.locator('.book-card').count() >= 3);
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 통과`);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
await browser.close();
process.exit(failed.length ? 1 : 0);
