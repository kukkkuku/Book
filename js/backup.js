// 백업 파일: 폴더 · 책 · 사진 · 발췌를 파일 하나로 묶고, 다른 기기나 아이폰 앱에서 다시 연다.
// 모양: "ATLASBK1"(8바이트) + 목록 길이(4바이트, 리틀 엔디언) + 목록(JSON) + 사진 바이트들. 조회 키는 담지 않는다.
import * as DB from './db.js';

const MAGIC = 'ATLASBK1';
const BYTES = ['blobData', 'thumbData', 'bgData'];

export async function makeBackup(onStep = () => {}) {
  const [folders, books, itemKeys] = [await DB.listFolders(), await DB.listBooks(), await DB.rawItemKeys()];
  const items = [], parts = [];
  let at = 0, n = 0;
  for (const key of itemKeys) {
    const rec = await DB.rawItem(key);
    if (!rec) continue;
    const bytes = {};
    for (const k of BYTES) if (rec[k] instanceof ArrayBuffer) {
      bytes[k] = [at, rec[k].byteLength]; at += rec[k].byteLength;
      parts.push(new Blob([rec[k]]));
      delete rec[k];
    }
    items.push({ ...rec, bytes });
    onStep(++n, itemKeys.length);
  }
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, at: Date.now(), folders, books, items }));
  const size = new DataView(new ArrayBuffer(4)); size.setUint32(0, head.length, true);
  return { blob: new Blob([MAGIC, size.buffer, head, ...parts], { type: 'application/octet-stream' }), books: books.length, items: items.length };
}

const BAD = '독서 아틀라스 백업 파일이 아니거나 일부가 빠진 파일이에요';
async function readHead(file) {
  const h = await file.slice(0, 12).arrayBuffer();
  if (h.byteLength < 12 || new TextDecoder().decode(h.slice(0, 8)) !== MAGIC) throw new Error(BAD);
  const len = new DataView(h).getUint32(8, true), base = 12 + len;
  let head;
  try { head = JSON.parse(await file.slice(12, base).text()); } catch (e) { throw new Error(BAD); }
  if (head.v !== 1) throw new Error('더 새로운 버전에서 만든 백업이에요. 앱을 최신으로 바꾼 뒤 다시 해 주세요');
  for (const it of head.items) for (const k of Object.keys(it.bytes)) if (base + it.bytes[k][0] + it.bytes[k][1] > file.size) throw new Error(BAD);
  return { head, base };
}

// 이미 있는 자료는 지우지 않고 더한다. 같은 책이 양쪽에 있으면 나중에 고친 쪽의 책 정보를 쓰고, 없는 사진만 더한다
export async function restoreBackup(file, onStep = () => {}) {
  const { head, base } = await readHead(file);
  const haveF = new Set((await DB.listFolders()).map((f) => f.id));
  for (const f of head.folders) if (!haveF.has(f.id)) await DB.putFolder(f);
  const haveI = new Set(await DB.rawItemKeys());
  const byBook = new Map();
  for (const it of head.items) { if (!byBook.has(it.bookId)) byBook.set(it.bookId, []); byBook.get(it.bookId).push(it); }
  let added = 0, merged = 0, n = 0;
  for (const b of head.books) {
    const mine = await DB.getBook(b.id);
    const recs = [];
    for (const it of byBook.get(b.id) || []) {
      if (haveI.has(it.id)) continue;
      const { bytes, ...rec } = it;
      for (const k of Object.keys(bytes)) if (BYTES.includes(k)) rec[k] = await file.slice(base + bytes[k][0], base + bytes[k][0] + bytes[k][1]).arrayBuffer();
      recs.push(rec);
    }
    const keep = mine && mine.updatedAt >= b.updatedAt ? mine : b;
    await DB.rawPutBook({ ...keep, nextSeq: Math.max(b.nextSeq || 0, (mine && mine.nextSeq) || 0) }, recs);
    if (mine) merged++; else added++;
    onStep(++n, head.books.length);
  }
  return { added, merged };
}
