// 여러 기기(아이폰 앱 · PC 브라우저)에서 같은 서재를 쓰게 하는 동기화. 구글 드라이브 「앱 전용 폴더」에 둔다. (영어 서재 src/lib/sync.ts와 같은 방식)
// 방식: 폴더 · 책 · 사진마다 「마지막으로 고친 시각」이 늦은 쪽을 따른다. 지운 것은 「지움 기록」으로 다른 기기에도 전한다.
//       다른 기기에서 지운 사진은 이 기기 휴지통으로 가서 30일 동안 되돌릴 수 있다. 처음 동기화는 양쪽을 합친다(아무것도 지우지 않는다).
// 드라이브 파일(영어 서재와 같은 구글 프로젝트를 써도 섞이지 않게 atlas- 로 시작): atlas-core.json(폴더 · 책 · 사진 정보 · 지움 기록) · 사진마다 atlas-p-<사진 id>-<지문>.bin(원본 · 작은 그림 · 배경)
// 동기화하지 않는 것: 조회 키 · AI 키 같은 이 기기 설정, 휴지통.
import * as DB from './db.js';
import { AuthError, Drive } from './gdrive.js';
import { currentToken } from './gauth.js';

const STATE_KEY = 'atlas-sync';
const CORE = 'atlas-core.json';
const BYTES = ['thumbData', 'blobData', 'bgData'];

export function getSyncState() {
  try {
    const v = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
    return { enabled: !!v.enabled, email: v.email || '', lastAt: v.lastAt || 0, last: v.last || null };
  } catch (e) { return { enabled: false, email: '', lastAt: 0, last: null }; }
}
export function setSyncState(p) {
  const next = { ...getSyncState(), ...p };
  try { localStorage.setItem(STATE_KEY, JSON.stringify(next)); } catch (e) { /* 무시 */ }
  return next;
}

// ── 합치기(순수 함수) ──
export const revOf = (x) => (x && (x.updatedAt || x.createdAt)) || 0;
/** 키 순서와 상관없이 같은 내용이면 같은 글자(바뀐 게 있을 때만 올리려고 비교용) */
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}
/** 더 늦게 고친 쪽이 이기고, 지움 기록이 (그 항목의 마지막 수정보다) 늦으면 지운다. 지운 뒤 다시 고쳐진 항목은 살린다 */
export function mergeMap(kind, local, remote, tomb) {
  const merged = {}, intoLocal = [], deleteLocal = [];
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[id], r = remote[id];
    const pick = l && r ? (revOf(r) > revOf(l) ? r : l) : (l || r);
    const t = tomb[`${kind}:${id}`];
    if (t !== undefined && t >= revOf(pick)) { if (l) deleteLocal.push(id); continue; }
    if (t !== undefined) delete tomb[`${kind}:${id}`];
    merged[id] = pick;
    if (pick === r && r !== l) intoLocal.push(id);
  }
  return { merged, intoLocal, deleteLocal };
}
/** 드라이브 목록 파일 두 개를 합친다(항목마다 늦게 고친 쪽) */
export function mergeCores(a, b) {
  const pick = (x = {}, y = {}) => { const o = { ...x }; for (const [id, v] of Object.entries(y)) if (!o[id] || revOf(v) > revOf(o[id])) o[id] = v; return o; };
  return { v: 1, folders: pick(a.folders, b.folders), books: pick(a.books, b.books), items: pick(a.items, b.items), tomb: mergeTombs(a.tomb, b.tomb) };
}
export function mergeTombs(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) out[k] = Math.max(out[k] || 0, v);
  return out;
}

// ── 사진 바이트 묶음: [머리 길이 4바이트][머리 JSON {필드: 길이}][바이트들] ──
export function packBytes(rec) {
  const head = {}, parts = [];
  for (const k of BYTES) if (rec[k] instanceof ArrayBuffer) { head[k] = rec[k].byteLength; parts.push(rec[k]); }
  const h = new TextEncoder().encode(JSON.stringify(head));
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, h.length);
  return new Blob([len, h, ...parts], { type: 'application/octet-stream' });
}
export function unpackBytes(buf) {
  const hl = new DataView(buf).getUint32(0);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  let off = 4 + hl;
  const out = {};
  for (const k of BYTES) if (head[k] !== undefined) { out[k] = buf.slice(off, off + head[k]); off += head[k]; }
  return out;
}
/** 사진 바이트의 지문(바뀌었는지 알아보는 용도). 크기 + 고르게 뽑은 바이트로 빠르게 만든다 */
export function fingerprint(rec) {
  let h = 0x811c9dc5;
  const mix = (n) => { h ^= n & 0xff; h = Math.imul(h, 0x01000193) >>> 0; };
  let sizes = '';
  for (const k of BYTES) {
    const b = rec[k];
    if (!(b instanceof ArrayBuffer)) { sizes += '-'; continue; }
    sizes += b.byteLength.toString(36) + '.';
    const u = new Uint8Array(b), step = Math.max(1, Math.floor(u.length / 65536));
    for (let i = 0; i < u.length; i += step) mix(u[i]);
    for (let i = Math.max(0, u.length - 256); i < u.length; i++) mix(u[i]);
  }
  return (h.toString(36) + sizes.replace(/\.$/, '')).replace(/[^a-z0-9.-]/g, '').slice(0, 40);
}

const byId = (xs) => Object.fromEntries(xs.map((x) => [x.id, x]));
const jsonBlob = (v) => new Blob([JSON.stringify(v)], { type: 'application/json' });
const strip = (rec) => { const o = { ...rec }; for (const k of BYTES) delete o[k]; delete o.bh; return o; };
const pName = (id, bh) => `atlas-p-${id}-${bh}.bin`;

let running = false;
export const isSyncing = () => running;

export async function runSync(onStep = () => {}) {
  const token = await currentToken();
  if (!token) throw new AuthError('먼저 구글로 로그인해 주세요');
  if (running) throw new Error('이미 동기화하는 중이에요');
  running = true;
  try {
    const drive = new Drive(token);
    const res = { at: Date.now(), got: 0, sent: 0, removed: 0, warnings: [] };

    onStep('드라이브 확인 중…');
    const files = await drive.list();
    const idOf = new Map(files.filter((f) => f.name !== CORE).map((f) => [f.name, f.id]));
    // 두 기기가 처음에 동시에 올리면 목록 파일이 둘 생길 수 있다: 모두 읽어 합치고, 하나만 남긴다
    const coreFiles = files.filter((f) => f.name === CORE);
    let rCore = { v: 1, folders: {}, books: {}, items: {}, tomb: {} };
    for (const f of coreFiles) {
      const c = await drive.downloadJson(f.id);
      if (c.v !== 1) throw new Error('더 새로운 버전의 앱이 동기화한 자료예요. 앱을 최신으로 바꾼 뒤 다시 해 주세요');
      rCore = mergeCores(rCore, c);
    }
    let coreId = coreFiles.length ? coreFiles[0].id : undefined;
    res.remoteEmpty = !coreFiles.length;

    onStep('이 기기 자료 살피는 중…');
    const [lFolders, lBooks, lItems] = [await DB.listFolders(), await DB.rawBooks(), await DB.itemMetas()];
    // 사진마다 바이트 지문: 고친 시각이 같으면 지난번 지문을 그대로 쓴다
    const cache = (await DB.getMeta('syncHash', null)) || {};
    const nextCache = {};
    const local = {};
    for (const { meta } of lItems) {
      const c = cache[meta.id];
      let bh = c && c.u === revOf(meta) ? c.h : '';
      if (!bh) bh = fingerprint((await DB.rawItem(meta.id)) || {});
      nextCache[meta.id] = { u: revOf(meta), h: bh };
      local[meta.id] = { ...meta, bh };
    }

    const tomb = mergeTombs(await DB.readTombs(), rCore.tomb);
    const folders = mergeMap('f', byId(lFolders), rCore.folders || {}, tomb);
    const books = mergeMap('b', byId(lBooks), rCore.books || {}, tomb);
    const items = mergeMap('i', local, rCore.items || {}, tomb);
    // 책이 없는 사진은 남기지 않는다
    for (const id of Object.keys(items.merged)) if (!books.merged[items.merged[id].bookId]) delete items.merged[id];

    onStep('다른 기기의 변경 받는 중…');
    for (const id of folders.intoLocal) { await DB.rawPut('folders', folders.merged[id]); res.got++; }
    for (const id of books.intoLocal) { await DB.rawPut('books', books.merged[id]); res.got++; }
    let n = 0;
    for (const id of items.intoLocal) {
      const m = items.merged[id];
      if (!m) continue;
      onStep(`다른 기기의 사진 받는 중… ${++n} / ${items.intoLocal.length}`);
      let bytes;
      if (local[id] && local[id].bh === m.bh) {
        const cur = (await DB.rawItem(id)) || {};
        bytes = Object.fromEntries(BYTES.filter((k) => cur[k] instanceof ArrayBuffer).map((k) => [k, cur[k]]));
      } else {
        const fid = idOf.get(pName(id, m.bh));
        if (!fid) { res.warnings.push('아직 드라이브에 다 올라가지 않은 사진이 있어 다음에 받을게요'); continue; }
        bytes = unpackBytes(await drive.download(fid));
      }
      await DB.rawPut('items', { ...strip(m), ...bytes });
      nextCache[id] = { u: revOf(m), h: m.bh };
      res.got++;
    }
    for (const id of items.deleteLocal) { await DB.syncRemove('i', id); delete nextCache[id]; res.removed++; }
    for (const id of books.deleteLocal) { await DB.syncRemove('b', id); res.removed++; }
    for (const id of folders.deleteLocal) { await DB.syncRemove('f', id); res.removed++; }

    // 목록은 사진보다 먼저, 그리고 사진을 올리는 동안 틈틈이 올린다. 그래야 사진이 많아도 다른 기기가 폴더 · 책 · 이미 올라간 사진부터 받는다.
    // 목록에는 드라이브에 바이트가 이미 있는 사진만 넣는다(아직 못 올린 사진은 예전 것이 있으면 예전 것을 둔다).
    const coreNow = () => {
      const its = {};
      for (const [id, m] of Object.entries(items.merged)) {
        if (idOf.has(pName(id, m.bh)) || m === (rCore.items || {})[id]) its[id] = m;
        else if ((rCore.items || {})[id] && idOf.has(pName(id, rCore.items[id].bh))) its[id] = rCore.items[id];
      }
      return { v: 1, folders: folders.merged, books: books.merged, items: its, tomb };
    };
    let upCanon = coreFiles.length > 1 ? '' : canon({ v: 1, folders: rCore.folders || {}, books: rCore.books || {}, items: rCore.items || {}, tomb: rCore.tomb || {} });
    const pushCore = async () => {
      const core = coreNow(), c = canon(core);
      if (c === upCanon) return;
      coreId = await drive.upload(CORE, jsonBlob(core), coreId);
      upCanon = c;
    };
    onStep('드라이브에 올리는 중…');
    await pushCore();

    // 이 기기에만 있는(또는 이 기기 것이 더 새로운) 사진 바이트를 올린다
    const toSend = Object.values(items.merged).filter((m) => !idOf.has(pName(m.id, m.bh)) && local[m.id] && local[m.id].bh === m.bh);
    n = 0;
    let lastPush = Date.now();
    for (const m of toSend) {
      onStep(`사진 올리는 중… ${++n} / ${toSend.length}`);
      const rec = await DB.rawItem(m.id);
      if (!rec) continue;
      const name = pName(m.id, m.bh);
      idOf.set(name, await drive.upload(name, packBytes(rec)));
      if (n % 10 === 0 || Date.now() - lastPush > 20000) { await pushCore(); lastPush = Date.now(); }
    }
    await pushCore();
    res.sent = [['folders', folders], ['books', books], ['items', items]].reduce((a, [k, m]) => a + Object.keys(m.merged).filter((id) => canon(m.merged[id]) !== canon((rCore[k] || {})[id])).length, 0);
    res.sent += Object.keys(tomb).filter((k) => !(rCore.tomb || {})[k]).length; // 이 기기에서 지운 것
    // 여분 목록 파일 정리
    for (const f of coreFiles) if (f.id !== coreId) await drive.remove(f.id).catch(() => {});
    await DB.writeTombs(tomb);
    await DB.setMeta('syncHash', nextCache);

    // 이제 쓰지 않는 사진 파일 정리: 지운 사진, 그리고 새 사진이 이미 올라가 바뀐 사진의 예전 파일만 지운다.
    // 목록에 아직 없는 사진 파일은 다른 기기가 지금 올리는 중일 수 있으니(목록은 사진 뒤에 따라온다) 절대 건드리지 않는다.
    const keep = new Set(Object.values(items.merged).map((m) => pName(m.id, m.bh)));
    const gone = Object.keys(tomb).filter((k) => k.startsWith('i:') && !items.merged[k.slice(2)]).map((k) => `atlas-p-${k.slice(2)}-`);
    const replaced = new Set(Object.entries(rCore.items || {})
      .filter(([id, m]) => items.merged[id] && items.merged[id].bh !== m.bh && idOf.has(pName(id, items.merged[id].bh)))
      .map(([id, m]) => pName(id, m.bh)));
    for (const f of files) {
      if (!f.name.startsWith('atlas-p-') || keep.has(f.name)) continue;
      if (replaced.has(f.name) || gone.some((p) => f.name.startsWith(p))) await drive.remove(f.id).catch(() => {});
    }

    res.warnings = [...new Set(res.warnings)];
    setSyncState({ lastAt: res.at, last: res });
    window.dispatchEvent(new CustomEvent('atlas-sync-done', { detail: res }));
    return res;
  } finally {
    running = false;
  }
}
