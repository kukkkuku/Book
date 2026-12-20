// 실제 공개 서비스(Open Library)로 ISBN 조회를 확인한다. Google Books 는 모형 없이 그대로 호출(이 샌드박스에서는 429)
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || 'http://localhost:8080';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.route(/covers\.openlibrary\.org|books\.google\.com\/books\/content/, (r) => r.abort());
const page = await ctx.newPage();
const net = [];
page.on('response', (r) => { const u = r.url(); if (/googleapis|openlibrary/.test(u)) net.push(`${r.status()} ${new URL(u).host}${new URL(u).pathname}`); });
await page.goto(BASE + '/index.html');
await page.waitForFunction(() => window.__atlas && window.__atlas.ready);
const run = async (file, mode = 'barcode') => {
  net.length = 0;
  if (await page.locator('#btnBack').isVisible()) { await page.click('#btnBack'); }
  await page.click('#btnAddBook, #emptyAdd, #folderEmpty');
  await page.setInputFiles(mode === 'cover' ? '#inCover' : '#inBarcode', path.join(here, 'fixtures', file));
  await page.waitForFunction(() => { const s = document.querySelector('#status'); return s && !s.hidden && /보관 완료|이미 보관|확정하지|찾지 못|검색 결과가 없어요|문제/.test(s.innerText); }, null, { timeout: 150000 });
  await page.waitForFunction(() => !document.body.classList.contains('busy'));
  const r = await page.evaluate(() => { const l = window.__atlas.S.lastRecog; return { isbn: l.isbn, method: l.isbnMethod, outcome: l.outcome, title: document.querySelector('#bookTitle').textContent, sub: document.querySelector('#bookSub').textContent, status: document.querySelector('#status') && document.querySelector('#status').innerText.replace(/\n/g, ' / ') }; });
  console.log(file, JSON.stringify(r), '\n   net:', [...new Set(net)].join(', '));
  return r;
};
await run('barCropOnlyDigits.jpg');   // Dune: 줄무늬 잘림 → 숫자 인식
await page.screenshot({ path: path.join(here, 'out', 'live-dune.png') });
await run('barFull.jpg');             // 한국어판 사피엔스 ISBN → Open Library 는 로마자 표기
await page.screenshot({ path: path.join(here, 'out', 'live-sapiens-ol.png') });
await b.close();
