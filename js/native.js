// 아이폰 앱(ios/) 안에서 열렸을 때만 쓰는 기능: 공유 창 · 파일 저장 · 복사, 예전 앱 자료 옮기기.
// 사파리 · 홈 화면 웹앱에서는 아무 일도 하지 않는다.
import * as DB from './db.js';
import { fileToCanvas, canvasToBlob, makeThumb, scaleCanvas, rotateCanvas } from './util.js';
import { renderCoverCard } from './render.js';

const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.atlas;
export const isNative = !!(handler && window.__atlasApp);
export const nativeBuiltAt = isNative ? window.__atlasApp.builtAt : '';
const call = (op, args = {}) => handler.postMessage({ op, ...args });
export const nativeCall = (op, args = {}) => (isNative ? call(op, args) : Promise.reject(new Error('아이폰 앱에서만 돼요')));

const CHUNK = 3 * 1024 * 1024; // 3의 배수: 조각마다 따로 base64로 바꿔도 된다
const toBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
async function sendFile(blob, name) {
  const id = await call('fileBegin', { name });
  for (let at = 0; at < blob.size; at += CHUNK) await call('fileChunk', { id, data: await toBase64(blob.slice(at, at + CHUNK)) });
  return id;
}

// 사진 속 글자를 아이폰의 글자 인식으로 읽는다: 위에서 아래 순서의 글줄 [{ text, conf, x0, x1, y, yb, h }]
export async function nativeOcr(canvas) {
  const lines = await call('ocr', { data: await toBase64(await canvasToBlob(canvas, 'image/jpeg', 0.92)) });
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text).sort((a, b) => (a.y + a.yb) - (b.y + b.yb));
}

// 다른 누리집의 그림(공개 표지)을 앱이 대신 받아 온다. 못 받으면 null
export async function nativeImage(url) {
  if (!isNative) return null;
  try {
    const r = await call('image', { url });
    if (!r || !r.data) return null;
    const bin = atob(r.data), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: r.type || 'image/jpeg' });
  } catch (e) { return null; }
}

// 책 뒷면 바코드를 카메라로 비추기만 하면 읽는다(아이폰 앱). 돌려주는 값: ISBN 13자리 · 'photo'(사진으로 찍기) · 'denied'(카메라 권한 없음) · null(닫음)
export async function scanBarcodeLive() {
  if (!isNative) return 'photo';
  try { return await call('scan'); } catch (e) { return 'photo'; }
}

// 앨범에서 사진 고르기: 아이폰 앱은 앨범을 바로 열고, 웹은 파일 선택(input)을 누른 것과 같다
export async function openAlbum(input, use, many = false) {
  if (!isNative) return input.click();
  const photos = await call('album', { many }).catch(() => null);
  if (!photos) return input.click();
  if (!photos.length) return;
  use(await Promise.all(photos.map(async (b64, i) => new File([await (await fetch('data:image/jpeg;base64,' + b64)).blob()], `photo-${i + 1}.jpg`, { type: 'image/jpeg' }))));
}

// 책을 위에서 내려다보고 찍으면 아이폰이 방향을 잘못 알아서 사진이 옆으로 눕는다. 사진 속 글자가 놓인 방향을 보고 바로 세운다.
// 글자가 거의 없거나 방향이 섞여 있으면 그대로 둔다(그때는 ⟳ 버튼으로 돌린다)
export async function uprightPhoto(canvas) {
  if (!isNative) return canvas;
  try {
    const small = await canvasToBlob(scaleCanvas(canvas, 1400), 'image/jpeg', 0.85);
    const deg = await Promise.race([toBase64(small).then((data) => call('turn', { data })), new Promise((r) => setTimeout(r, 6000, 0))]);
    return deg ? rotateCanvas(canvas, deg) : canvas;
  } catch (e) { return canvas; }
}

if (isNative) {
  const share = async ({ files = [], text = '' } = {}) => {
    const ids = [];
    for (const f of files) ids.push(await sendFile(f, f.name));
    if (!(await call('share', { ids, text }))) throw new DOMException('공유를 닫았어요', 'AbortError');
  };
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  // 붙여넣기: 웹 화면 자체의 붙여넣기(작은 「붙여넣기」 말풍선을 누르면 읽힘)를 먼저 쓰고, 안 되면 앱이 읽는다(아이폰이 「붙여넣기 허용」을 물을 수 있음)
  const webClip = navigator.clipboard;
  const readText = async () => {
    try { if (webClip && webClip.readText) { const t = await webClip.readText(); if (t) return t; } } catch (e) { /* 앱으로 */ }
    return String((await call('paste')) || '');
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => call('copy', { text: String(text) }), readText, hasText: () => call('pasteHas') } });
  // 앱 안에는 다운로드 폴더가 없다: 내려받기 링크도 공유 창(이미지 저장 · 파일에 저장)으로 연다
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[download]');
    if (!a || !a.href.startsWith('blob:')) return;
    e.preventDefault();
    fetch(a.href).then((r) => r.blob()).then((b) => share({ files: [new File([b], a.download, { type: b.type })] })).catch((err) => { if (err.name !== 'AbortError') console.warn('저장 실패', err); });
  }, true);
}

// ── 예전 아이폰 앱(웹 버전을 담기 전)에 담긴 자료를 한 번 옮긴다. 예전 자료는 지우지 않고 그대로 둔다 ──
async function photoItem(url, fields) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('예전 사진을 읽지 못했어요');
  const c = await fileToCanvas(await r.blob(), 4000);
  return { ...fields, blob: await canvasToBlob(c, 'image/jpeg', 0.92), thumb: await makeThumb(c, 320), w: c.width, h: c.height, mime: 'image/jpeg' };
}
// 돌려주는 값: 새로 옮긴 책 수. 중간에 멈추면 표시를 남기지 않아 다음에 이어서 옮긴다
export async function moveLegacy() {
  if (!isNative || await DB.getMeta('legacyMoved', false)) return 0;
  const r = await fetch('/__legacy/index.json');
  if (!r.ok) throw new Error('예전 자료를 열지 못했어요');
  const old = await r.json();
  const keys = { ...(await DB.getMeta('keys', null) || {}) };
  for (const k of ['google', 'kakao', 'nl']) if (!keys[k] && old.keys[k]) keys[k] = old.keys[k];
  await DB.setMeta('keys', keys);
  const have = new Set((await DB.listFolders()).map((f) => f.id));
  for (const f of old.folders) if (!have.has(f.id)) await DB.putFolder({ id: f.id, name: f.name, createdAt: f.at });
  let n = 0;
  for (const b of old.books) {
    if (await DB.getBook(b.id)) continue;
    const book = DB.newBookRecord({
      id: b.id, title: b.title || '제목 없음', authors: b.authors, publisher: b.publisher, isbn: b.isbn, description: b.description,
      folderId: b.folderId, createdAt: b.at, updatedAt: b.at, idSource: '예전 아이폰 앱에서 옮김',
      excerpts: b.excerpts.map((x) => ({ id: x.id, text: x.text, source: x.source, itemId: '', at: x.at })),
    });
    const items = [];
    if (b.cover) items.push(await photoItem(`/__legacy/cover/${b.id}`, { kind: 'cover', meta: { from: 'photo' }, createdAt: b.at }));
    else {
      const c = await renderCoverCard(book);
      items.push({ kind: 'cover', meta: { from: 'generated-card' }, createdAt: b.at, blob: await canvasToBlob(c, 'image/png'), thumb: await makeThumb(c, 320), w: c.width, h: c.height, mime: 'image/png' });
    }
    for (const p of b.photos) items.push(await photoItem(`/__legacy/photo/${p.id}`, { id: p.id, kind: 'photo', meta: p.text ? { from: 'photo', ocrText: p.text, ocrAt: p.at } : { from: 'photo' }, createdAt: p.at }));
    await DB.putBookWithItems(book, items); // 책과 사진을 한 번에 저장해 반쯤 옮겨진 책이 남지 않게
    n++;
  }
  await DB.setMeta('legacyMoved', true);
  return n;
}
