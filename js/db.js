// IndexedDB 보관소: 책(books), 이미지(items), 설정(meta)
import { uid } from './util.js';

const DB_NAME = 'reading-atlas';
const DB_VER = 3;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('books')) {
        const s = db.createObjectStore('books', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('items')) {
        const s = db.createObjectStore('items', { keyPath: 'id' });
        s.createIndex('bookId', 'bookId');
        s.createIndex('bookSeq', ['bookId', 'seq']);
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('trash')) {
        const s = db.createObjectStore('trash', { keyPath: 'id' });
        s.createIndex('bookId', 'bookId');
        s.createIndex('trashedAt', 'trashedAt');
      }
      if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('보관소가 다른 탭에서 사용 중이에요'));
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const txDone = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('저장이 취소됐어요')); });

export async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* 무시 */ }
  return false;
}

export async function getMeta(key, def = null) {
  const db = await open();
  const r = await wrap(db.transaction('meta').objectStore('meta').get(key));
  return r ? r.value : def;
}
export async function setMeta(key, value) {
  const db = await open();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await txDone(tx);
}

// ── 기기 간 동기화용 「지움 기록」: 무엇을 언제 지웠는지 남겨 다른 기기에도 지우게 한다 (b:책 · i:사진 · f:폴더) ──
export async function readTombs() { return (await getMeta('syncTombs', null)) || {}; }
export async function writeTombs(t) { await setMeta('syncTombs', t); }
async function addTombs(keys) {
  if (!keys.length) return;
  const t = await readTombs(), now = Date.now();
  for (const k of keys) t[k] = now;
  await writeTombs(t);
}

export function newBookRecord(fields = {}) {
  const now = Date.now();
  return {
    id: uid(),
    title: '', subtitle: '', authors: [], publisher: '', year: '', isbn: '',
    description: '', toc: [], tocSource: '', notes: '', wiki: [],
    cover: '', sources: [], idSource: '', evidence: [],
    nextSeq: 0, createdAt: now, updatedAt: now,
    ...fields,
  };
}

export async function putBook(book) {
  const db = await open();
  book.updatedAt = Date.now();
  const tx = db.transaction('books', 'readwrite');
  tx.objectStore('books').put(book);
  await txDone(tx);
  return book;
}
export async function getBook(id) {
  const db = await open();
  return (await wrap(db.transaction('books').objectStore('books').get(id))) || null;
}
export async function listBooks() {
  const db = await open();
  const books = await wrap(db.transaction('books').objectStore('books').getAll());
  books.sort((a, b) => b.updatedAt - a.updatedAt);
  return books;
}
export async function findBookByIsbn(isbn) {
  if (!isbn) return null;
  const books = await listBooks();
  return books.find((b) => b.isbn === isbn) || null;
}

export async function deleteBook(id) {
  const db = await open();
  const tx = db.transaction(['books', 'items', 'trash'], 'readwrite');
  tx.objectStore('books').delete(id);
  const idx = tx.objectStore('items').index('bookId');
  const keys = await wrap(idx.getAllKeys(IDBKeyRange.only(id)));
  for (const k of keys) tx.objectStore('items').delete(k);
  const tkeys = await wrap(tx.objectStore('trash').index('bookId').getAllKeys(IDBKeyRange.only(id)));
  for (const k of tkeys) tx.objectStore('trash').delete(k);
  await txDone(tx);
  await addTombs(['b:' + id, ...keys.map((k) => 'i:' + k)]);
}


// ── 이미지 저장 방식 ──
// iPhone(WebKit)은 IndexedDB 안의 Blob 을 별도 파일로 두는데, 그 파일이 사라지거나 다시 저장하다 깨지는 일이 있다.
// 그래서 이미지는 Blob 이 아니라 바이트(ArrayBuffer)로 저장하고, 읽을 때 Blob 으로 되돌린다.
const BLOB_KEYS = [['blob', 'blobData', 'blobType'], ['thumb', 'thumbData', 'thumbType'], ['bg', 'bgData', 'bgType']]; // bg: 카드뉴스의 사진 배경 원본(다시 편집할 때 쓴다)
async function encodeItem(item) {
  const rec = { ...item };
  for (const [k, dk, tk] of BLOB_KEYS) {
    const v = rec[k];
    if (v instanceof Blob) {
      try {
        const buf = await v.arrayBuffer();
        if (!buf.byteLength) throw new Error('empty');
        rec[dk] = buf; rec[tk] = v.type || '';
      } catch (e) {
        // 읽을 수 없는 파일은 비어 있는 것으로 표시해 둔다 (화면에서 '원본 다시 넣기'를 안내)
        delete rec[dk]; delete rec[tk];
        if (k === 'blob') rec.status = 'missing';
      }
      delete rec[k];
    } else if (v === null || v === undefined) delete rec[k];
  }
  return rec;
}
function decodeItem(rec) {
  if (!rec) return rec;
  for (const [k, dk, tk] of BLOB_KEYS) {
    if (rec[dk] instanceof ArrayBuffer && rec[dk].byteLength) rec[k] = new Blob([rec[dk]], { type: rec[tk] || (k === 'thumb' ? 'image/jpeg' : '') });
    delete rec[dk]; delete rec[tk];
  }
  return rec;
}
// 예전 방식(Blob)으로 저장된 이미지를 바이트 방식으로 한 번 옮긴다
export async function migrateBlobs() {
  if (await getMeta('bytesMigrated', false)) return 0;
  const db = await open();
  const keys = await wrap(db.transaction('items').objectStore('items').getAllKeys());
  let moved = 0;
  for (const key of keys) {
    const rec = await wrap(db.transaction('items').objectStore('items').get(key));
    if (!rec || !(rec.blob instanceof Blob || rec.thumb instanceof Blob)) continue;
    const enc = await encodeItem(rec);
    const tx = db.transaction('items', 'readwrite');
    tx.objectStore('items').put(enc);
    await txDone(tx);
    moved++;
  }
  await setMeta('bytesMigrated', true);
  return moved;
}

// 이미지 추가: seq 는 책마다 저장 순서대로 증가
export async function addItem(bookId, item) {
  const db = await open();
  const encoded = await encodeItem(item);
  const tx = db.transaction(['books', 'items'], 'readwrite');
  const bs = tx.objectStore('books');
  const book = await wrap(bs.get(bookId));
  if (!book) { tx.abort(); throw new Error('책을 찾을 수 없어요'); }
  const seq = book.nextSeq || 0;
  book.nextSeq = seq + 1;
  book.updatedAt = Date.now();
  const rec = { id: uid(), bookId, seq, createdAt: Date.now(), status: 'ok', ...encoded };
  bs.put(book);
  tx.objectStore('items').put(rec);
  await txDone(tx);
  return decodeItem({ ...rec });
}

export async function putItem(item) {
  const db = await open();
  const enc = await encodeItem(item);
  if (enc.status === 'missing' && item.status !== 'missing') item.status = 'missing';
  enc.updatedAt = item.updatedAt = Date.now();
  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').put(enc);
  await txDone(tx);
  return item;
}
export async function getItem(id) {
  const db = await open();
  return decodeItem(await wrap(db.transaction('items').objectStore('items').get(id))) || null;
}
export async function listItems(bookId) {
  const db = await open();
  const items = (await wrap(db.transaction('items').objectStore('items').index('bookId').getAll(IDBKeyRange.only(bookId)))).map(decodeItem);
  items.sort((a, b) => a.seq - b.seq);
  return items;
}
export async function countItems(bookId) {
  const db = await open();
  return wrap(db.transaction('items').objectStore('items').index('bookId').count(IDBKeyRange.only(bookId)));
}
export async function deleteItem(id) {
  const db = await open();
  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').delete(id);
  await txDone(tx);
  await addTombs(['i:' + id]);
}

// ── 휴지통: 지운 이미지는 바로 없어지지 않고 따로 보관해 두었다가 되돌릴 수 있다 ──
export async function trashItem(id) {
  const db = await open();
  const tx = db.transaction(['items', 'trash'], 'readwrite');
  const rec = await wrap(tx.objectStore('items').get(id));
  if (!rec) { tx.abort(); return null; }
  rec.trashedAt = Date.now();
  tx.objectStore('trash').put(rec);
  tx.objectStore('items').delete(id);
  await txDone(tx);
  await addTombs(['i:' + id]);
  return rec.id;
}
// 되돌리면 원래 순서(seq) 그대로 돌아간다
export async function restoreItem(id) {
  const db = await open();
  const tx = db.transaction(['items', 'trash'], 'readwrite');
  const rec = await wrap(tx.objectStore('trash').get(id));
  if (!rec) { tx.abort(); return null; }
  delete rec.trashedAt;
  rec.updatedAt = Date.now(); // 지움 기록보다 늦게 고친 것이 되어 다른 기기에서도 되살아난다
  tx.objectStore('items').put(rec);
  tx.objectStore('trash').delete(id);
  await txDone(tx);
  return decodeItem(rec);
}
export async function listTrash(bookId) {
  const db = await open();
  const list = (await wrap(db.transaction('trash').objectStore('trash').index('bookId').getAll(IDBKeyRange.only(bookId)))).map(decodeItem);
  list.sort((a, b) => b.trashedAt - a.trashedAt);
  return list;
}
export async function countTrash(bookId) {
  const db = await open();
  return wrap(db.transaction('trash').objectStore('trash').index('bookId').count(IDBKeyRange.only(bookId)));
}
export async function purgeTrash(bookId, id = null) {
  const db = await open();
  const tx = db.transaction('trash', 'readwrite');
  const st = tx.objectStore('trash');
  if (id) st.delete(id);
  else for (const k of await wrap(st.index('bookId').getAllKeys(IDBKeyRange.only(bookId)))) st.delete(k);
  await txDone(tx);
}
// 30일이 지난 휴지통 항목은 정리한다
export async function purgeOldTrash(days = 30) {
  const db = await open();
  const cutoff = Date.now() - days * 86400000;
  const tx = db.transaction('trash', 'readwrite');
  const st = tx.objectStore('trash');
  const keys = await wrap(st.index('trashedAt').getAllKeys(IDBKeyRange.upperBound(cutoff)));
  for (const k of keys) st.delete(k);
  await txDone(tx);
  return keys.length;
}

// 책과 이미지를 한 번에 저장한다(순서대로 seq 를 매긴다). 하나라도 실패하면 아무것도 남지 않는다
export async function putBookWithItems(book, items) {
  const encoded = [];
  for (const it of items) encoded.push(await encodeItem(it));
  const recs = encoded.map((e, i) => ({ id: uid(), status: 'ok', ...e, bookId: book.id, seq: i }));
  await rawPutBook({ ...book, nextSeq: recs.length }, recs);
}

// ── 백업용: 이미지를 바이트 그대로 읽고 쓴다 ──
export async function rawItemKeys() {
  const db = await open();
  return wrap(db.transaction('items').objectStore('items').getAllKeys());
}
export async function rawItem(id) {
  const db = await open();
  return wrap(db.transaction('items').objectStore('items').get(id));
}
export async function rawPutBook(book, items) {
  const db = await open();
  const tx = db.transaction(['books', 'items'], 'readwrite');
  tx.objectStore('books').put(book);
  for (const it of items) tx.objectStore('items').put(it);
  await txDone(tx);
}

export async function firstItem(bookId) {
  const db = await open();
  return new Promise((res, rej) => {
    const req = db.transaction('items').objectStore('items').index('bookSeq').openCursor(IDBKeyRange.bound([bookId, 0], [bookId, Infinity]));
    req.onsuccess = () => res(req.result ? decodeItem(req.result.value) : null);
    req.onerror = () => rej(req.error);
  });
}

// ───────── 폴더 (서재 첫 화면의 폴더 캐릭터) ─────────
export async function listFolders() {
  const db = await open();
  const f = await wrap(db.transaction('folders').objectStore('folders').getAll());
  f.sort((a, b) => a.createdAt - b.createdAt);
  return f;
}
export async function putFolder(folder) {
  const db = await open();
  folder.updatedAt = Date.now();
  const tx = db.transaction('folders', 'readwrite');
  tx.objectStore('folders').put(folder);
  await txDone(tx);
  return folder;
}
export function newFolderRecord(name) { return { id: uid(), name, createdAt: Date.now() }; }
// 폴더를 지워도 책은 지우지 않고 첫 화면(폴더에 넣지 않은 책)으로 나온다
export async function deleteFolder(id) {
  const db = await open();
  const tx = db.transaction(['folders', 'books'], 'readwrite');
  tx.objectStore('folders').delete(id);
  const bs = tx.objectStore('books');
  const all = await wrap(bs.getAll());
  for (const b of all) if (b.folderId === id) { b.folderId = ''; b.updatedAt = Date.now(); bs.put(b); }
  await txDone(tx);
  await addTombs(['f:' + id]);
}
export async function patchBook(id, fields) {
  const b = await getBook(id);
  if (!b) return null;
  Object.assign(b, fields);
  return putBook(b);
}

// ── 기기 간 동기화용: 기록을 고친 시각 그대로 읽고 쓴다(고친 시각을 새로 찍지 않는다) ──
const BYTE_FIELDS = ['blobData', 'thumbData', 'bgData'];
/** 사진 기록을 바이트 없이 훑는다(바이트는 크기만 알려 준다) */
export async function itemMetas() {
  const db = await open();
  return new Promise((res, rej) => {
    const out = [];
    const req = db.transaction('items').objectStore('items').openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return res(out);
      const v = { ...c.value }, sizes = {};
      for (const k of BYTE_FIELDS) if (v[k] instanceof ArrayBuffer) { sizes[k] = v[k].byteLength; delete v[k]; }
      out.push({ meta: v, sizes });
      c.continue();
    };
    req.onerror = () => rej(req.error);
  });
}
export async function rawBooks() {
  const db = await open();
  return wrap(db.transaction('books').objectStore('books').getAll());
}
export async function rawPut(store, rec) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(rec);
  await txDone(tx);
}
/** 다른 기기에서 지운 것을 이 기기에서도 지운다. 사진은 휴지통으로 보내 30일 동안 되돌릴 수 있다 */
export async function syncRemove(kind, id) {
  const db = await open();
  if (kind === 'i') {
    const tx = db.transaction(['items', 'trash'], 'readwrite');
    const rec = await wrap(tx.objectStore('items').get(id));
    if (rec) { rec.trashedAt = Date.now(); tx.objectStore('trash').put(rec); tx.objectStore('items').delete(id); }
    await txDone(tx);
  } else if (kind === 'f') {
    const tx = db.transaction('folders', 'readwrite');
    tx.objectStore('folders').delete(id);
    await txDone(tx);
  } else if (kind === 'b') {
    // 책의 사진은 휴지통으로 옮긴 뒤 책을 지운다(사진은 30일 동안 남는다)
    const tx = db.transaction(['books', 'items', 'trash'], 'readwrite');
    const keys = await wrap(tx.objectStore('items').index('bookId').getAllKeys(IDBKeyRange.only(id)));
    for (const k of keys) {
      const rec = await wrap(tx.objectStore('items').get(k));
      if (rec) { rec.trashedAt = Date.now(); tx.objectStore('trash').put(rec); tx.objectStore('items').delete(k); }
    }
    tx.objectStore('books').delete(id);
    await txDone(tx);
  }
}
