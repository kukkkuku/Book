// 독서 아틀라스 — 화면 흐름: 촬영 → 제목 인식 → 도서 확인 → 분석 이미지 → 책별 보관
import { $, $$, el, uid, sleep, fileToCanvas, canvasToBlob, makeThumb, fmtDate, safeFileName, scaleCanvas, rotateCanvas } from './util.js';
import { ico } from './icons.js';
import * as DB from './db.js';
import { readCover, readTextBlock, warmUpOcr, setOcrProgress } from './ocr.js';
import { scanIsbn, scanBars, hasBarPattern, estimateTextLines } from './barcode.js';
import { lookupByIsbn, searchCandidates, wikiSearch, parseIsbnInput, mergeAll } from './lookup.js';
import { decide, evidenceChips, norm, plausible } from './match.js';
import { COMMANDS, CMD_BY_ID, buildModel } from './analysis.js';
import { renderAnalysis, renderCoverCard, coverCardColors } from './render.js';
import { parseToc, tocToText, materialsHash } from './textproc.js';
import { prettyIsbn } from './isbn.js';
import { exportBookPdf } from './export.js';
import { imagesToPdf } from './pdf.js';
import { pickFormat } from './fmtpick.js';
import { pageBar } from './pbar.js';
import { openEditor } from './editor.js';
import { THEME_BY_ID, bookColors } from './themes.js';
import { VERSION } from './version.js';
import { AI_PROVIDERS, aiReady, aiName, buildModelAI, testAI } from './ai.js';
import { buildCaption, captionSource, aiCaption } from './caption.js';
import { liveCount as insightCount, captionForItems, shareCheck, saveDraft, saveDraftFiles, loadDraft, clearDraft } from './insight.js';
import { setInsightDeps, aiPanel, askSheet, thoughtSheet, holdToPick, askAi } from './insightui.js';
import { IG_FORMATS, cleanHandle, renderSlide, slideFile, buildReel, shareFiles, COVER_STYLES, COVER_BGS } from './insta.js';
import { DEFAULT_CARD } from './cardnews.js';
import { openCardEditor } from './cardeditor.js';
import { openDeckEditor } from './deckeditor.js';
import { enableBookDrag, enableGridReorder } from './dragdrop.js';
import { isNative, nativeBuiltAt, moveLegacy, uprightPhoto, openAlbum, scanBarcodeLive, nativeImage } from './native.js';
import { makeBackup, restoreBackup } from './backup.js';
import { runSync, getSyncState, setSyncState, isSyncing } from './sync.js';
import { signIn, signOut, getClientId, setClientId, builtInClientId, currentToken, preloadGsi } from './gauth.js';
import { Drive } from './gdrive.js';
import { getScheme, setScheme } from './scheme.js';
import { applyTextSize } from './textsize.js';

// 새로 받은 사진: 크기를 줄이고, 옆으로 누웠으면 세운다
const photoCanvas = async (file, side = 2200) => uprightPhoto(await fileToCanvas(file, side));

const S = {
  book: null, items: [], idx: 0, busy: false,
  preview: null, // 인식 중 보여줄 사진 { url }
  view: 'library', openFolder: '', mode: 'cover',
  keys: { google: '', kakao: '', nl: '', ai: { provider: 'gemini', key: '', model: '', baseUrl: '' } }, urls: new Map(), lastRecog: null, sheetResolve: null,
};
window.__atlas = { S, DB };
// 분석 기능은 우선 숨겨 둔다(만들어 둔 분석 이미지와 자료는 그대로 있다). 다시 켜려면 이 값을 true 로 바꾼다. 시험에서는 atlas.analysis = 1 로 켠다
const ANALYSIS = (() => { try { return localStorage.getItem('atlas.analysis') === '1'; } catch (e) { return false; } })();

// ───────────────────────── 작은 도구 ─────────────────────────
let toastTimer = 0;
function toast(msg, ms = 2600, action = null) {
  const t = $('#toast');
  t.replaceChildren(...[el('span', { text: msg }), action ? el('button', { class: 'toast-act', text: action.label, onclick: () => { t.hidden = true; clearTimeout(toastTimer); action.run(); } }) : null].filter(Boolean));
  t.classList.toggle('has-act', !!action);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function setBusy(b) { S.busy = b; document.body.classList.toggle('busy', b); }

let statusTimer = 0;
function showStatus({ kind = 'busy', title, sub = '', actions = [], top = false, hideAfter = 0 }) {
  const box = $('#status');
  clearTimeout(statusTimer);
  box.className = kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : '';
  if (top) box.classList.add('top');
  box.dataset.kind = kind;
  const kids = [
    el('div', { class: 'ico' }, kind === 'busy' ? el('div', { class: 'spin' }) : kind === 'ok' ? '✓' : kind === 'err' ? '!' : 'i'),
    el('div', {}, el('b', { text: title }), sub ? el('small', { text: sub }) : null),
  ];
  if (actions.length) kids.push(el('div', { class: 'acts' }, actions.map((a) => el('button', { class: a.main ? 'main' : '', onclick: a.fn, text: a.label }))));
  if (kind !== 'busy') kids.push(el('button', { class: 'x-btn st-x', type: 'button', 'aria-label': '닫기', text: '✕', onclick: hideStatus })); // 알림도 같은 ✕로 닫는다
  box.replaceChildren(...kids);
  box.hidden = false;
  if (hideAfter) statusTimer = setTimeout(hideStatus, hideAfter);
}
let showBusyCancel = () => {};
// 오래 걸릴 수 있는 인식 단계에는 취소 버튼을 함께 보여 준다
function showBusy(o) { showStatus({ ...o, kind: 'busy', actions: [{ label: '취소', fn: () => showBusyCancel() }] }); }
function hideStatus() { clearTimeout(statusTimer); $('#status').hidden = true; }
function updateStatusSub(text) { const s = $('#status small'); if (s) s.textContent = text; else { const b = $('#status b'); if (b) b.after(el('small', { text })); } }

const MODES = {
  cover: { top: '표지에서 책 제목을 읽어요', empty: '책 표지를 찍어보세요' },
  barcode: { top: '뒷면 바코드(ISBN)로 책을 찾아요', empty: '뒷면 바코드나 ISBN 숫자를 찍어보세요' },
  pick: { top: '사진에서 표지나 바코드를 찾아요', empty: '표지나 바코드 사진을 골라보세요' },
};
function setHeader({ title, sub = '', tag = '', tagKind = '', hint = false }) {
  const t = $('#bookTitle');
  t.textContent = title || '독서 아틀라스';
  t.classList.toggle('hint', !!hint);
  const sb = $('#bookSub');
  sb.replaceChildren(tag ? el('span', { class: 'tag ' + tagKind, text: tag }) : '', sub);
}

function headerForBook() {
  const b = S.book;
  $('#btnGrid').hidden = !b; $('#pageMore').hidden = !b; // 책 메뉴는 서재의 책 카드 ⋯ 에서 연다. 책 화면 오른쪽 위 ⋯ 는 지금 페이지 메뉴
  if (!b) return setHeader({ title: MODES[S.mode].top, hint: true });
  // 책 화면 위에는 제목과 ✎ 만 한 줄로 (저자 · 출판사 · ISBN 은 ✎ 책 정보에서 본다)
  queueMicrotask(() => { const t = $('#bookTitle'); if (S.book === b && t) t.replaceChildren(el('span', { class: 'tt', text: b.title }), el('button', { class: 'title-ed', 'aria-label': '책 정보 수정', icon: 'write', onclick: (e) => { e.stopPropagation(); editBookInfo(); } })); });
  setHeader({ title: b.title, sub: '' });
}

function setMode(m) {
  S.mode = m;
  $$('.act.mode').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $('#emptyMsg').textContent = MODES[m].empty;
  if (!S.book && !S.preview && !S.busy) headerForBook();
}

// ───────────────────────── 시트 ─────────────────────────
function openSheet(content, { onClose } = {}) {
  closeSheet(true);
  $('#toast').hidden = true; // 시트 위에 알림이 겹치지 않게
  $('#sheetBody').replaceChildren(...[].concat(content).filter(Boolean));
  $('#sheet').style.transform = ''; $('#sheet').dataset.lift = ''; // 자판 때문에 올려 둔 창은 제자리로
  $('#sheetBack').hidden = false; $('#sheet').hidden = false;
  $('#sheet').scrollTop = 0;
  S.sheetOnClose = onClose || null;
}
function closeSheet(silent) {
  if ($('#sheet').hidden) return;
  $('#sheet').hidden = true; $('#sheetBack').hidden = true;
  const f = S.sheetOnClose; S.sheetOnClose = null;
  if (f && !silent) f();
}
$('#sheetBack').addEventListener('click', () => closeSheet());
$('#sheetClose').addEventListener('click', () => closeSheet());

function askText(title, value = '', hint = '', { multi = false } = {}) {
  return new Promise((resolve) => {
    const input = multi ? el('textarea', { 'aria-label': title, style: 'min-height:160px' }) : el('input', { type: 'text', value, 'aria-label': title });
    if (multi) input.value = value;
    let done = false;
    const finish = (v) => { if (done) return; done = true; closeSheet(true); resolve(v); };
    openSheet([
      el('h2', { text: title }), hint ? el('p', { class: 'hint', text: hint }) : null, input,
      el('div', { class: 'row', style: 'margin-top:12px' },
        el('button', { class: 'btn sub', style: 'flex:1', onclick: () => finish(null), text: '취소' }),
        el('button', { class: 'btn accent', style: 'flex:1', onclick: () => finish(input.value.trim()), text: '저장' })),
    ], { onClose: () => finish(null) });
    setTimeout(() => input.focus(), 50);
  });
}

// 사진에서 읽은 문장: 고친 뒤 발췌에 담거나, 바로 카드로 만든다
function askExcerpt(text, source = '') {
  return new Promise((resolve) => {
    const ta = el('textarea', { 'aria-label': '읽은 문장', style: 'min-height:120px' }); ta.value = text;
    const src = el('input', { type: 'text', value: source || '', placeholder: '쪽수나 말한 사람 (없어도 돼요)', 'aria-label': '출처' });
    let done = false;
    const finish = (card) => { if (done) return; const t = card == null ? '' : ta.value.trim(); done = true; closeSheet(true); resolve(t ? { text: t, source: src.value.trim(), card } : null); };
    openSheet([
      el('h2', { text: '읽은 문장' }), el('p', { class: 'hint', style: 'padding-right:40px', text: '틀린 글자를 고쳐 주세요. 발췌에 모아 두었다가 한꺼번에 카드로 만들 수 있어요.' }),
      ta, el('label', { text: '출처' }), src,
      el('div', { class: 'row', style: 'margin-top:14px' },
        el('button', { class: 'btn sub', style: 'flex:1', onclick: () => finish(false), icon: 'pin', text: '발췌에 담기' }),
        el('button', { class: 'btn accent', style: 'flex:1', onclick: () => finish(true), icon: 'cards', text: '카드 만들기' })),
    ], { onClose: () => finish(null) });
  });
}

// ───────────────────────── 이미지 주소 관리 ─────────────────────────
function urlFor(item, key = 'blob') {
  const blob = item[key];
  if (!(blob instanceof Blob) || !blob.size) return null;
  const k = item.id + ':' + key + ':' + (item.rev || 0);
  if (!S.urls.has(k)) S.urls.set(k, URL.createObjectURL(blob));
  return S.urls.get(k);
}
function dropUrls(prefix) {
  for (const [k, v] of [...S.urls]) if (k.startsWith(prefix)) { URL.revokeObjectURL(v); S.urls.delete(k); }
}

const KIND_LABEL = { cover: '표지', analysis: '분석', page: '촬영 페이지', photo: '추가한 사진', barcode: '바코드 사진', card: '카드뉴스' };
function itemLabel(it) {
  if (!it) return '';
  if (it.kind === 'analysis') return '분석 · ' + ((CMD_BY_ID[it.analysisType] || {}).name || '');
  return KIND_LABEL[it.kind] || '이미지';
}

// ───────────────────────── 무대(가운데 큰 이미지) ─────────────────────────
function currentItem() { return S.items[S.idx] || null; }

// 책 화면 아래 ‘이 페이지’ 묶음(편집·저장·공유·삭제)은 보고 있는 페이지가 있을 때만 보인다
const pgTools = (on) => { S.pgOn = !!on; }; // 이 페이지 메뉴(⋯)를 쓸 수 있는지
function renderStage() { renderStage0(); renderTrack(); }
function renderStage0() {
  const img = $('#stageImg'), empty = $('#empty'), broken = $('#broken');
  const pager = $('#pager');
  broken.hidden = true;
  img.onerror = null;
  if (S.preview) {
    img.hidden = false; empty.hidden = true; pager.hidden = true; pgTools(false);
    img.onload = zFit; img.src = S.preview.url; $('#rowNew').hidden = !!S.book;
    return updateFab();
  }
  const it = currentItem();
  if (!S.book || !it) {
    img.hidden = true; img.removeAttribute('src'); empty.hidden = !!S.book; pager.hidden = true; $('#rowNew').hidden = !!S.book;
    pgTools(false);
    return updateFab();
  }
  empty.hidden = true;
  const url = urlFor(it);
  const showBroken = () => {
    img.hidden = true;
    broken.hidden = false;
    broken.replaceChildren(
      el('h3', { text: '이미지를 열 수 없어요' }),
      el('p', { text: `${itemLabel(it)} · ${it.status === 'missing' ? '보관된 파일이 비어 있어요' : '파일이 손상되었거나 읽을 수 없어요'}.\n같은 페이지에 원본 사진을 다시 넣을 수 있어요.` , style: 'white-space:pre-line' }),
      el('button', { onclick: () => openAlbum($('#inReplace'), (f) => replaceCurrent(f[0])), text: '원본 사진 다시 넣기' }),
      ...(ANALYSIS && it.kind === 'analysis' ? [el('button', { class: 'btn sub', onclick: () => regenerateAnalysis(it), text: '분석 다시 만들기' })] : []),
    );
    pgTools(false);
  };
  if (!url) { showBroken(); } else {
    img.hidden = false;
    img.onerror = showBroken;
    img.onload = () => { broken.hidden = true; img.hidden = false; zFit(); };
    img.src = url;
    img.alt = `${S.book.title} ${itemLabel(it)}`;
    pgTools(true);
  }
  pager.hidden = S.items.length <= 0;
  $('#pagerText').textContent = `${S.idx + 1} / ${S.items.length} · ${itemLabel(it)}`;
  $('#turnBtn').hidden = !url || !canTurn(it);
  $('#prev').disabled = S.idx <= 0; $('#next').disabled = S.idx >= S.items.length - 1;
  updateFab();
}

function updateFab() {
  const it = S.preview ? null : currentItem();
  $('#actAnalyze').classList.toggle('on', !!it && it.kind === 'analysis');
  $('#actEdit').hidden = !(it && (it.kind === 'card' || it.kind === 'cover' || ['photo', 'page', 'barcode'].includes(it.kind)));
  $('#rowBook').hidden = !S.book || !!S.preview;
  $('#rowNew').hidden = !!S.book;
  $('#bookView').classList.toggle('hasbook', !!S.book);
  if (!S.book || S.preview) fabOpen(false);
}

// ───── 카드 편집기처럼: 페이지를 옆으로 넘기는 카드 줄 · 모아보기 · 크게 보기 ─────
// 책을 보는 동안에는 카드 줄이 기본 화면이고, 지금 카드를 누르면 크게 보기(확대·이동이 되는 사진 틀)로 바뀐다
const trackOn = () => !!S.book && !S.preview && S.items.length > 0 && !S.big;
let trackSig = '', trackScrollT = 0, trackLock = false, trackVis = [];
function renderTrack() {
  const on = trackOn();
  $('#bookView').classList.toggle('trackmode', on);
  $('#bookView').classList.toggle('bigmode', !!S.big && !!S.book && !S.preview);
  $('#track').hidden = !on;
  $('#pageMore').style.visibility = S.pgOn ? '' : 'hidden';
  if (!on) return;
  const row = $('#trackRow');
  // 모아보기 「카드」·「사진」에서 들어오면 그 종류만 한 장씩 넘겨 본다. 그 밖의 페이지로 가면(새 사진 등) 다시 전체
  // 거르기(카드 · 사진 · 전체)에 맞는 것만 넘겨 본다. 지금 페이지가 걸러진 종류가 아니면(새 사진을 넣은 때 등) 전체로
  if (gridKind !== 'all' && (!S.items[S.idx] || kindGroup(S.items[S.idx]) !== gridKind)) gridKind = 'all';
  drawKind();
  const vis = S.items.map((_, i) => i).filter((i) => gridKind === 'all' || kindGroup(S.items[i]) === gridKind); trackVis = vis;
  const sig = gridKind + '|' + S.items.map((x) => x.id + ':' + (x.rev || 0)).join(',');
  if (sig !== trackSig) {
    trackSig = sig;
    row.replaceChildren(...vis.map((i) => { const it = S.items[i];
      const slot = el('button', { class: 'tslot', 'data-i': String(i), 'aria-label': `${i + 1}번째 · ${itemLabel(it)}`, onclick: () => tapSlot(i) });
      const img = el('img', { alt: '', draggable: 'false' });
      img.onerror = () => { img.remove(); slot.classList.add('broken'); slot.textContent = '열 수 없는 이미지'; };
      slot.append(img);
      return slot;
    }));
    requestAnimationFrame(() => scrollTrackTo(S.idx, false));
  }
  [...row.children].forEach((slot) => {
    const i = +slot.dataset.i, it = S.items[i]; if (!it) return;
    const img = slot.querySelector('img'); if (!img) return;
    const near = Math.abs(i - S.idx) <= 1;
    const u = (near && urlFor(it)) || urlFor(it, 'thumb') || urlFor(it);
    if (u && img.getAttribute('src') !== u) img.src = u;
    slot.classList.toggle('on', i === S.idx);
  });
  // 몇 쪽 중 몇 쪽: 「2 ━━━━──── 22」 한 줄 막대 (누르거나 끌면 그 쪽으로)
  const n = vis.length, pos = Math.max(0, vis.indexOf(S.idx)), dots = $('#trackDots');
  if (!dots._pb) {
    dots._pb = pageBar({ label: '쪽', onPick: (j) => { tapSlot(trackVis[j]); if (!$('#pageGrid').hidden) { toggleGrid(true); $('#pageGrid .pg-tile.on')?.scrollIntoView({ block: 'center' }); } } });
    dots.replaceChildren(dots._pb.el); dots.removeAttribute('aria-hidden');
  }
  dots.style.visibility = n < 2 ? 'hidden' : ''; dots._pb.set(pos, n);
  drawViewBtn();
  const it = currentItem();
  $('#trackInfo').textContent = it ? `${pos + 1} / ${n} · ${itemLabel(it)}` : '';
  if (!trackLock) scrollTrackTo(S.idx, true);
}
function scrollTrackTo(i, smooth) {
  const row = $('#trackRow'), slot = row.querySelector(`[data-i="${i}"]`); if (!slot) return;
  const x = slot.offsetLeft + slot.offsetWidth / 2 - row.clientWidth / 2;
  if (Math.abs(row.scrollLeft - x) > 2) row.scrollTo({ left: x, behavior: smooth ? 'smooth' : 'auto' });
}
function tapSlot(i) {
  if (S.busy) return;
  if (i !== S.idx) { S.idx = i; hideStatus(); renderStage(); } // 옆 카드를 누르면 그 페이지로
}
function bindTrack() {
  const row = $('#trackRow');
  row.addEventListener('scroll', () => {
    clearTimeout(trackScrollT);
    trackScrollT = setTimeout(() => { // 넘기기가 멈추면 가운데 카드를 지금 페이지로
      const mid = row.scrollLeft + row.clientWidth / 2;
      let best = S.idx, bd = 1e9;
      [...row.children].forEach((c) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = +c.dataset.i; } });
      if (best !== S.idx) { S.idx = best; hideStatus(); trackLock = true; renderStage(); trackLock = false; }
    }, 90);
  }, { passive: true });
}
// 위 줄 단추: 한장씩 보기 ↔ 모아보기
function drawViewBtn() {
  const w = $('#viewSw'); if (!w) return;
  const grid = !$('#pageGrid').hidden;
  w.querySelectorAll('[data-v]').forEach((b) => { const on = (b.dataset.v === 'grid') === grid; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
// 오른쪽 위 거르기 단추: 지금 고른 종류 이름
function drawKind() {
  const k = GRID_KINDS.find(([x]) => x === gridKind);
  $('#kindName').textContent = k ? k[1] : '전체';
  $('#btnGrid').setAttribute('aria-label', `보기 거르기 · 지금 ${k ? k[1] : '전체'}`);
}
function kindMenu(anchor) {
  if (!S.book || S.busy) return;
  const cnt = (k) => (k === 'all' ? S.items.length : S.items.filter((x) => kindGroup(x) === k).length);
  const rows = GRID_KINDS.filter(([k]) => k === 'all' || cnt(k)).map(([k, name]) => ({ label: (k === gridKind ? '✓ ' : '') + name, n: cnt(k), run: () => setKind(k) }));
  dropMenu(anchor, rows, { narrow: true });
}
function setKind(k) {
  gridKind = k;
  if (k !== 'all' && !(S.items[S.idx] && kindGroup(S.items[S.idx]) === k)) { const j = S.items.findIndex((x) => kindGroup(x) === k); if (j >= 0) S.idx = j; } // 그 종류의 첫 장으로
  if (gridSel && k !== 'all') for (const id of [...gridSel]) { const it = S.items.find((x) => x.id === id); if (!it || kindGroup(it) !== k) gridSel.delete(id); } // 다른 종류는 고른 것에서 뺀다
  hideStatus(); renderStage();
  if (!$('#pageGrid').hidden) { $('#pageGrid').scrollTop = 0; toggleGrid(true); }
  requestAnimationFrame(() => scrollTrackTo(S.idx, false));
}
// 모아보기: 모든 페이지를 바둑판으로
let gridSel = null; // 모아보기에서 고르는 중이면 고른 이미지 id 모음
let gridKind = 'card'; // 오른쪽 위 거르기: 카드 · 사진 · 전체 · 분석. 한장씩 보기와 모아보기에 함께 쓴다
const GRID_KINDS = [['card', '카드'], ['photo', '사진'], ['all', '전체'], ['analysis', '분석']]; // 카드가 맨 앞 · 기본
const kindGroup = (it) => (it.kind === 'card' ? 'card' : it.kind === 'analysis' ? 'analysis' : it.kind === 'cover' ? 'cover' : 'photo');
// 고른 것들을 편집: 한 장이면 그 편집기, 여러 장이면 같은 종류일 때만 (사진은 차례로, 카드는 카드 묶음 편집기)
function editPicked(ids) {
  const its = ids.map((id) => S.items.find((x) => x.id === id)).filter(Boolean);
  if (!its.length) return;
  if (its.length === 1) { const i = S.items.indexOf(its[0]); S.idx = i; toggleGrid(false); hideStatus(); renderStage(); return requestAnimationFrame(() => { scrollTrackTo(i, false); editCurrent(); }); }
  const gs = new Set(its.map(kindGroup));
  if (gs.size > 1) return toast('사진 · 카드 · 표지는 편집 방법이 달라요 · 오른쪽 위에서 한 종류를 골라 주세요');
  const k = [...gs][0];
  if (k === 'photo') { toggleGrid(false); hideStatus(); return editMany(ids); }
  if (k === 'card') { // 고른 카드만 카드 편집기에 띄우고 1/N 으로 넘겨 본다
    const keys = its.map(cardKeyOf);
    toggleGrid(false); hideStatus();
    return deckSheet(S.book.id, keys[0], 'one', keys);
  }
  return toast('분석 이미지는 고칠 수 없어요');
}
function toggleGrid(force) {
  const g = $('#pageGrid');
  const open = force != null ? force : g.hidden;
  if (!open || !S.book) { gridSel = null; $('#bookView').classList.remove('selecting'); g.hidden = true; drawViewBtn(); return; }
  const keep = g.hidden ? 0 : g.scrollTop;
  const sel = gridSel;
  $('#bookView').classList.toggle('selecting', !!sel);
  const has = (k) => k === 'all' || S.items.some((x) => kindGroup(x) === k);
  if (!has(gridKind)) gridKind = has('card') ? 'card' : 'all';
  const vis = S.items.filter((x) => gridKind === 'all' || kindGroup(x) === gridKind);
  const mixed = sel && sel.size > 1 && new Set(S.items.filter((x) => sel.has(x.id)).map(kindGroup)).size > 1;
  g.replaceChildren(...[
    el('div', { class: 'pg-h' },
      el('b', { text: `${gridKind === 'all' ? '전체' : GRID_KINDS.find(([k]) => k === gridKind)[1]} ${vis.length}장` }),
      sel && sel.size ? el('span', { class: 'pg-n', text: `${sel.size}장 선택` }) : null,
      sel ? (() => { const all = vis.length && vis.every((x) => sel.has(x.id)); return el('button', { class: 'pg-sel ghost', onclick: () => { gridSel = all ? new Set() : new Set(vis.map((x) => x.id)); toggleGrid(true); }, text: all ? '모두 풀기' : '모두' }); })() : null,
      el('button', { class: 'pg-sel', onclick: () => { gridSel = sel ? null : new Set(); toggleGrid(true); }, text: sel ? '취소' : '선택' })),
    el('div', { class: 'pg-grid' + (sel ? ' selecting' : '') }, ...S.items.map((it, i) => [it, i]).filter(([it]) => gridKind === 'all' || kindGroup(it) === gridKind).map(([it, i]) => {
      const u = urlFor(it, 'thumb') || urlFor(it);
      const on = sel && sel.has(it.id);
      return el('button', { class: 'pg-tile' + (!sel && i === S.idx ? ' on' : '') + (on ? ' picked' : ''), 'data-id': it.id, 'aria-pressed': sel ? String(!!on) : null, 'aria-label': `${i + 1}번째 · ${itemLabel(it)}`, onclick: () => {
        if (sel) { on ? sel.delete(it.id) : sel.add(it.id); toggleGrid(true); return; }
        S.idx = i; toggleGrid(false); hideStatus(); renderStage(); requestAnimationFrame(() => scrollTrackTo(i, false));
      } },
        el('span', { class: 'pg-img' }, u ? el('img', { src: u, alt: '' }) : null, sel ? el('i', { class: 'pg-check', 'aria-hidden': 'true' }) : null),
        el('small', { text: `${i + 1} · ${itemLabel(it)}` }));
    }),
    sel || gridKind !== 'all' ? null : el('button', { class: 'pg-tile add', 'aria-label': '앨범에서 사진 넣기', onclick: () => { toggleGrid(false); $('#actAdd').click(); } }, el('span', { class: 'pg-img', text: '＋' }), el('small', { text: '사진 넣기' }))),
    sel ? el('div', { class: 'pg-bar' },
      el('button', { class: 'pg-act' + (mixed ? ' off' : ''), 'aria-label': mixed ? '편집 (종류가 섞여 있어 할 수 없어요)' : '편집', disabled: !sel.size, onclick: () => editPicked(pickedIds(sel)) }, ico('write'), el('span', { text: '편집' })),
      el('button', { class: 'pg-act', 'aria-label': '공유', disabled: !sel.size, onclick: () => shareMany(pickedIds(sel)) }, ico('share'), el('span', { text: '공유' })),
      el('button', { class: 'pg-act', 'aria-label': '인스타로 보내기', disabled: !sel.size, onclick: () => { const ids = pickedIds(sel); toggleGrid(false); instaSheet(S.book.id, { only: ids }); } }, ico('insta'), el('span', { text: '인스타' })),
      el('button', { class: 'pg-act', 'aria-label': '카드뉴스 만들기', disabled: !sel.size, onclick: () => cardsFromMany(pickedIds(sel)) }, ico('cards'), el('span', { text: '카드뉴스' })),
      el('button', { class: 'pg-act danger', 'aria-label': sel.size ? `${sel.size}장 삭제` : '삭제', disabled: !sel.size, onclick: () => deleteMany(pickedIds(sel)) }, ico('trash'), el('span', { text: '삭제' }))) : null].filter(Boolean));
  g.hidden = false; g.scrollTop = keep; drawViewBtn(); drawKind(); initGridDrag();
}
// 모아보기에서 꾹 눌러 끌어 순서 바꾸기: 옮긴 뒤 책의 페이지 번호(seq)를 새 순서대로 다시 매긴다(쓰던 번호들을 그대로 나눠 쓴다)
async function moveItems(ids, targetId, after) {
  if (!S.book || S.busy || !ids.length || ids.includes(targetId)) return;
  const order = S.items.map((x) => x.id), mv = order.filter((id) => ids.includes(id)), rest = order.filter((id) => !ids.includes(id));
  const at = rest.indexOf(targetId); if (at < 0) return;
  rest.splice(at + (after ? 1 : 0), 0, ...mv);
  const seqs = S.items.map((x) => x.seq || 0).sort((a, b) => a - b);
  setBusy(true);
  try {
    for (let k = 0; k < rest.length; k++) {
      const cur = S.items.find((x) => x.id === rest[k]);
      if (!cur || cur.seq === seqs[k]) continue;
      const rec = await DB.getItem(rest[k]); if (!rec) continue;
      rec.seq = seqs[k]; await DB.putItem(rec);
    }
    await reloadItems();
  } catch (e) { toast('순서를 바꾸지 못했어요: ' + (e.message || e)); }
  finally { setBusy(false); }
  toggleGrid(true);
}
let gridDragOn = false;
function initGridDrag() {
  if (gridDragOn) return; gridDragOn = true;
  enableGridReorder($('#pageGrid'), {
    canDrag: () => !!S.book && !S.busy && !$('#pageGrid').hidden,
    moving: (id) => (gridSel && gridSel.has(id) ? pickedIds(gridSel) : [id]),
    thumb: (id) => { const it = S.items.find((x) => x.id === id); return it ? urlFor(it, 'thumb') || urlFor(it) || '' : ''; },
    onDrop: (ids, target, after) => moveItems(ids, target, after),
  });
}
// 고른 순서가 아니라 페이지 순서대로
const pickedIds = (sel) => S.items.filter((x) => sel.has(x.id)).map((x) => x.id);
// 고른 이미지 여러 장을 한 번에 공유(사진 앱 저장 · 메시지 · 인스타 등)
async function shareMany(ids) {
  if (!ids.length || S.busy) return;
  const fmt = await pickFormat({ n: ids.length, title: `${ids.length}장 공유` });
  if (!fmt) return;
  if (fmt === 'pdf') return sharePdf(ids.map((id) => S.items.find((x) => x.id === id)).filter(Boolean));
  setBusy(true);
  let files = [];
  try {
    for (const id of ids) { const it = S.items.find((x) => x.id === id); if (!it) continue; files.push(new File([await itemPngBlob(it)], itemFileName(it), { type: 'image/png' })); }
  } catch (e) { toast('이미지를 준비하지 못했어요: ' + (e.message || e)); files = []; }
  finally { setBusy(false); }
  if (!files.length) return;
  try { await shareFiles(files, { title: S.book ? S.book.title : '' }); }
  catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했어요: ' + (e.message || e)); }
}
// 페이지 사진 글에서 카드에 넣을 앞부분: 문장 단위로 200자 안쪽
function cardTextOf(t) {
  const flat = String(t || '').replace(/-\n(?=\S)/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (flat.length <= 200) return flat;
  const parts = flat.match(/[^.!?。…]+[.!?。…]+["'”’)]*\s*|[^.!?。…]+$/g) || [flat];
  let out = '';
  for (const p of parts) { if ((out + p).length > 200) break; out += p; }
  return (out || flat.slice(0, 200)).trim();
}
// 고른 것들로 카드뉴스: 카드는 그대로, 사진은 거기서 뽑아 둔 문장(없으면 사진 글자를 읽어 앞부분)을 카드로
async function cardsFromMany(ids) {
  if (!ids.length || S.busy || !S.book) return;
  const bookId = S.book.id;
  const picked = S.items.filter((x) => ids.includes(x.id));
  const photos = picked.filter((x) => ['photo', 'page'].includes(x.kind) && okBlob(x));
  const cards = picked.filter((x) => x.kind === 'card');
  let firstKey = cards.length ? cardKeyOf(cards[0]) : null, made = 0;
  if (photos.length) {
    setBusy(true);
    try {
      const exs = () => (S.book.excerpts || []);
      const bare = photos.filter((p) => !exs().some((x) => x.itemId === p.id));
      if (bare.length) await ocrItems(bare, '카드뉴스에 넣을 글을 읽어요');
      let first = null;
      for (const p of photos) {
        const have = exs().filter((x) => x.itemId === p.id);
        if (have.length) { first = first || have[0].id; continue; }
        const it = (await DB.getItem(p.id)) || p;
        const text = cardTextOf(it.meta && it.meta.ocrText);
        if (!text) continue;
        const id = await addExcerpt(bookId, text, p.id); made++;
        first = first || id;
      }
      if (first && (!firstKey || S.items.findIndex((x) => x.id === photos[0].id) < S.items.findIndex((x) => x.id === cards[0].id))) firstKey = first;
    } catch (e) { toast('글을 읽지 못했어요: ' + (e.message || e)); }
    finally { hideStatus(); setBusy(false); }
  }
  if (!firstKey) return toast(photos.length ? '고른 사진에서 글자를 찾지 못했어요' : '카드로 만들 사진이나 카드를 골라 주세요');
  gridSel = null; toggleGrid(false);
  if (made) toast(`사진 ${made}장의 글을 카드로 넣었어요 · 길면 앞부분만 넣었어요`, 3800);
  deckSheet(bookId, firstKey, 'all');
}
// 여러 장을 한꺼번에 ‘삭제한 사진’으로 옮긴다(30일 동안 되돌릴 수 있음)
async function deleteMany(ids) {
  if (!ids.length || S.busy || !S.book) return;
  const bookId = S.book.id;
  setBusy(true);
  try { for (const id of ids) { await DB.trashItem(id); dropUrls(id); } await reloadItems(); }
  catch (e) { toast('삭제하지 못했어요: ' + (e.message || e)); }
  finally { setBusy(false); }
  gridSel = null; trackSig = '';
  if (S.items.length) toggleGrid(true); else toggleGrid(false);
  renderStage();
  toast(`${ids.length}장을 삭제했어요`, 5200, { label: '되돌리기', run: async () => {
    for (const id of ids) { try { await DB.restoreItem(id); } catch (e) { /* 이미 되돌림 */ } }
    if (S.book && S.book.id === bookId) { await reloadItems(); trackSig = ''; renderStage(); if (!$('#pageGrid').hidden) toggleGrid(true); }
    toast('원래 자리로 되돌렸어요');
  } });
}

// 이 페이지 메뉴: 페이지 번호 옆(크게 보기에서는 오른쪽 위) ⋯ 를 누르면 펼쳐지는 목록
function pageMenu(anchor) {
  const it = currentItem();
  if (!it || S.preview || S.busy) return;
  dropMenu(anchor, [
    ...(canTurn(it) && urlFor(it) ? [{ label: '오른쪽으로 돌리기', run: () => turnCurrent() }, null] : []),
    { label: '사진 앱에 저장 · 공유', run: () => shareItem(it) },
    { label: '인스타로 보내기', run: () => instaSheet(S.book.id, { only: [it.id] }) },
    { label: 'PNG로 저장', run: () => downloadItem(it) },
    { label: 'PDF로 저장 · 공유', run: () => sharePdf([it]) },
    null,
    { label: '이 페이지 삭제', danger: true, run: () => deleteCurrent() },
  ]);
}

// 오른쪽 아래 플로팅 버튼: 누르면 기능이 위로 펼쳐진다
function fabOpen(on) {
  const list = $('#fabList'); if (!list) return;
  list.hidden = !on; $('#fabBack').hidden = !on;
  $('#fabBtn').classList.toggle('on', on); $('#fabBtn').setAttribute('aria-expanded', String(on));
  $('#fabBtn').setAttribute('aria-label', on ? '더보기 닫기' : '더보기');
  if (on && S.book) { // 이미 있으면 ‘바꾸기 · 고치기’로
    $('#actCoverMake span').textContent = S.items.some((x) => x.kind === 'cover') ? '표지 바꾸기' : '표지 만들기';
    $('#actIntro span').textContent = hasIntro() ? '첫 장 고치기' : '첫 장 만들기';
    $('#actCoverMake').setAttribute('aria-label', $('#actCoverMake span').textContent); $('#actIntro').setAttribute('aria-label', $('#actIntro span').textContent);
  }
}
// 아래 ⋯ : 넣기 · 만들기를 글자 목록으로
function moreMenu(anchor) {
  if (!S.book || S.preview) return;
  const exN = (S.book.excerpts || []).length;
  dropMenu(anchor, [
    { label: '사진 찍기', run: () => $('#inShoot').click() },
    { label: '앨범에서 가져오기', run: () => $('#actAdd').click() },
    { label: '파일에서 가져오기', run: () => $('#inFile').click() },
    null,
    { label: S.items.some((x) => x.kind === 'cover') ? '표지 바꾸기' : '표지 만들기', run: () => coverSheet() },
    { label: hasIntro() ? '첫 장 고치기' : '첫 장 만들기', run: () => $('#actIntro').click() },
    { label: '발췌한 문장', n: exN, run: () => excerptsSheet(S.book.id) },
    { label: 'AI에게 묻기', n: askCount(S.book), run: () => openAsk() },
  ]);
}
const hasIntro = () => S.items.some((x) => x.kind === 'card' && cardKeyOf(x) === 'intro');
// 아래 줄의 AI 단추: 고른 AI가 아이콘으로 보인다. 누르면 묻기, 꾹 누르면 AI 바꾸기
const askCount = (book) => (Array.isArray(book && book.aiNotes) ? book.aiNotes.filter((x) => !x.del).length : 0) + insightCount(book);
function openAsk() { if (!S.book || S.preview || S.busy) return; const it = currentItem(); askSheet(S.book.id, { itemId: it ? it.id : null }); }
function drawAskMark() {
  const a = askAi(), t = $('#askMark'); if (!t) return;
  t.textContent = a.mark; t.setAttribute('font-size', a.mark.length > 2 ? '9.5' : a.mark.length > 1 ? '12' : '15');
  $('#actAsk').setAttribute('aria-label', `AI에게 묻기: ${a.name} (꾹 누르면 AI 바꾸기)`);
}
function bindFab() {
  holdToPick($('#actAsk'), () => openAsk());
  document.addEventListener('askai', drawAskMark); drawAskMark();
  $('#actThought').onclick = () => { if (S.book && !S.preview && !S.busy) thoughtSheet(S.book.id); };
  $('#fabBtn').onclick = (e) => moreMenu(e.currentTarget);
  $('#fabBack').onclick = () => fabOpen(false);
  $('#fabList').addEventListener('click', (e) => { if (e.target.closest('button')) setTimeout(() => fabOpen(false), 0); }); // 고른 뒤에는 접는다
}

function go(delta) {
  if (S.busy || S.preview) return;
  const n = S.idx + delta;
  if (n < 0 || n >= S.items.length) return;
  S.idx = n; renderStage(); hideStatus();
}
function goTo(i) { S.idx = Math.max(0, Math.min(S.items.length - 1, i)); renderStage(); }

async function loadBook(id, idx = 0) {
  const book = await DB.getBook(id);
  if (!book) return false;
  S.book = book;
  S.items = await DB.listItems(id); gridKind = S.items.some((x) => x.kind === 'card') ? 'card' : 'all'; // 책을 열면 카드가 있으면 카드부터
  S.idx = Math.min(idx, Math.max(0, S.items.length - 1));
  if (gridKind === 'card' && kindGroup(S.items[S.idx]) !== 'card') { if (idx === 0) S.idx = S.items.findIndex((x) => x.kind === 'card'); else gridKind = 'all'; } // 처음 열면 첫 카드부터
  S.preview = null; S.big = false; trackSig = '';
  if ($('#pageGrid')) $('#pageGrid').hidden = true;
  headerForBook(); renderStage();
  return true;
}
async function reloadItems(selectId) {
  S.items = await DB.listItems(S.book.id);
  if (selectId) { const i = S.items.findIndex((x) => x.id === selectId); if (i >= 0) S.idx = i; }
  S.idx = Math.min(S.idx, Math.max(0, S.items.length - 1));
  S.book = await DB.getBook(S.book.id);
}

// ───────────────────────── 이미지 저장 ─────────────────────────
async function canvasToJpeg(canvas) { return canvasToBlob(canvas, 'image/jpeg', 0.88); }

async function saveCanvasItem(bookId, canvas, { kind, analysisType, materialHash, mime = 'image/jpeg', meta = {} }) {
  const blob = mime === 'image/png' ? await canvasToBlob(canvas, 'image/png') : await canvasToJpeg(canvas);
  const thumb = await makeThumb(canvas, 320);
  return DB.addItem(bookId, { kind, analysisType, materialHash, blob, thumb, w: canvas.width, h: canvas.height, mime: blob.type, meta });
}

// 도서 검색이 알려 준 표지 그림을 받아 온다. 카카오는 작은 그림(120×174) 주소를 주므로 그 안에 든 원본 주소를 먼저 받아 본다
function coverUrls(url) {
  const out = [];
  try { const fname = new URL(url).searchParams.get('fname'); if (/kakaocdn\.net\/thumb\//.test(url) && /^https?:\/\//.test(fname || '')) out.push(fname.replace(/^http:/, 'https:')); } catch (e) { /* 주소가 아니면 그대로 */ }
  out.push(url);
  return out;
}
async function fetchImageBlob(url) {
  try {
    // 아이폰 앱: 웹 화면은 다른 누리집의 그림을 직접 읽지 못해(대부분 막혀 있다) 앱이 대신 받아 준다
    if (isNative) return await nativeImage(url);
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch(url, { signal: ctl.signal, mode: 'cors' }); clearTimeout(t);
    return r.ok ? await r.blob() : null;
  } catch (e) { return null; }
}
async function fetchCoverBlob(url) {
  if (!url) return null;
  for (const u of coverUrls(url)) {
    const b = await fetchImageBlob(u);
    if (b && b.type.startsWith('image/') && b.size >= 1500) return b;
  }
  return null;
}
// 받아 온 표지 그림을 그릴 수 있는 그림판으로
async function coverCanvasFrom(url) {
  const rb = await fetchCoverBlob(url);
  const bmp = rb ? await createImageBitmap(rb).catch(() => null) : null;
  if (!bmp || bmp.width < 40 || bmp.height < 40) return null;
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
  return c;
}

// ───────────────────────── 책 만들기 ─────────────────────────
// ctx: { coverCanvas, extraCanvases:[{canvas,kind}], ocrTitle, idSource, evidence }
async function createBookFrom(cand, ctx = {}) {
  showStatus({ kind: 'busy', title: '사진 저장 중…', sub: '책 정보를 보관함에 넣고 있어요' });
  let enriched = cand;
  if (cand.isbn && !cand.enriched) {
    try { const r = await lookupByIsbn(cand.isbn, { keys: S.keys }); if (r.book) enriched = { ...mergeAll([r.book, cand], cand.isbn), title: cand.title || r.book.title }; } catch (e) { /* 기본 정보만 */ }
  }
  const dup = enriched.isbn ? await DB.findBookByIsbn(enriched.isbn) : null;
  let book = dup;
  let isNew = false;
  if (!book) {
    isNew = true;
    book = DB.newBookRecord({
      title: enriched.title || ctx.ocrTitle || '제목 없음', subtitle: enriched.subtitle || '', authors: enriched.authors || [],
      publisher: enriched.publisher || '', year: enriched.year || '', isbn: enriched.isbn || '',
      description: enriched.description || '',
      toc: enriched.tocText ? parseToc(enriched.tocText) : (enriched.toc || []).map((t) => ({ label: '', title: t.title, raw: t.title, level: t.level || 0 })),
      tocSource: (enriched.tocText || (enriched.toc || []).length) ? (enriched.tocSource || '공개 도서 정보') : '',
      cover: enriched.cover || '', sources: enriched.sourceNotes || (enriched.source ? [enriched.source] : []),
      idSource: ctx.idSource || '', evidence: ctx.evidence || [], folderId: S.openFolder || '',
    });
    await DB.putBook(book);
    // 표지: 내가 찍은 사진 > 공개 표지 이미지 > 자동 표지 카드
    if (ctx.coverCanvas) await saveCanvasItem(book.id, ctx.coverCanvas, { kind: 'cover', meta: { from: 'photo' } });
    else {
      const c = await coverCanvasFrom(enriched.cover);
      if (c) await saveCanvasItem(book.id, c, { kind: 'cover', meta: { from: 'public-cover' } });
      if (!(await DB.countItems(book.id))) {
        const card = await renderCoverCard(book);
        await saveCanvasItem(book.id, card, { kind: 'cover', mime: 'image/png', meta: { from: 'generated-card' } });
      }
    }
  } else if (ctx.coverCanvas) {
    await saveCanvasItem(book.id, ctx.coverCanvas, { kind: 'page', meta: { from: 'recognition' } });
  }
  for (const ex of ctx.extraCanvases || []) await saveCanvasItem(book.id, ex.canvas, { kind: ex.kind || 'photo', meta: { from: 'recognition' } });
  S.preview = null;
  await loadBook(book.id, isNew ? 0 : Math.max(0, (await DB.countItems(book.id)) - 1));
  S.lastSaved = { id: book.id, isNew };
  const hint = /^[\x00-\x7FÀ-ɏʼʹā-ſ'’ʼ\-,.:; ]+$/.test(book.title) && /^97(889|811)/.test(book.isbn)
    ? ' · 한글 제목은 책 제목 옆 ✎ 를 눌러 바꿀 수 있어요' : '';
  showStatus({
    kind: 'ok', title: isNew ? '보관 완료' : '이미 보관한 책이에요', hideAfter: hint ? 0 : 6000,
    sub: isNew ? `‘${book.title}’ 표지를 보관함에 저장했어요${hint ? ' · 조회된 제목이 로마자 표기예요' : ''}` : `‘${book.title}’을 열었어요. 새 사진은 이 책에 추가했어요`,
    actions: hint ? [{ label: '한글 제목 입력', main: true, fn: async () => { await editBookInfo(); hideStatus(); } }, { label: '그대로 두기', fn: hideStatus }] : [],
  });
  return book;
}

// ───────────────────────── 책 인식 흐름 ─────────────────────────
function ocrProgressHook(label) {
  setOcrProgress((m) => {
    if (!S.busy) return;
    if (m.status === 'recognizing text') updateStatusSub(`${label} ${Math.round((m.progress || 0) * 100)}%`);
    else if (/loading|initializ/.test(m.status || '')) updateStatusSub('글자 인식 준비 중… (처음 한 번만 오래 걸려요)');
  });
}

async function runRecognition(files, mode) {
  if (!files || !files.length || S.busy) return;
  setBusy(true);
  const rec = { mode, steps: [], isbn: null, ocr: null, decision: null, t0: performance.now(), cancel: false };
  S.lastRecog = rec;
  const CANCELLED = new Error('cancelled');
  const chk = () => { if (rec.cancel) throw CANCELLED; };
  showBusyCancel = () => { rec.cancel = true; showStatus({ kind: 'busy', title: '취소하는 중…', sub: '지금 읽던 단계가 끝나면 멈춰요' }); };
  try {
    if (S.preview) URL.revokeObjectURL(S.preview.url);
    S.preview = { url: URL.createObjectURL(files[0]) };
    renderStage();
    setHeader({ title: '독서 아틀라스', sub: '사진을 확인하는 중' });
    const shots = [];
    for (const f of files.slice(0, 6)) shots.push({ canvas: await (mode === 'barcode' ? fileToCanvas : photoCanvas)(f, 2000), kind: 'unknown' });

    // 책 본문 페이지(줄무늬 없이 글줄이 빽빽한 사진)는 표지·바코드 찾기에서 따로 알아본다
    for (const s of shots) s.pageLike = !hasBarPattern(s.canvas) && estimateTextLines(s.canvas) >= 12;
    const allPage = shots.length > 0 && shots.every((s) => s.pageLike);
    chk();
    let isbn = null, isbnInfo = null;
    const ocr = { groups: [], lines: [], text: '' };
    // 1) 바코드 (바코드 모드·사진 선택)
    if (mode !== 'cover' && !allPage) {
      showBusy({ title: '바코드 읽는 중…', sub: '줄무늬가 잘렸으면 옆의 ISBN 숫자를 읽어요' });
      ocrProgressHook('ISBN 숫자 인식');
      for (const s of shots) {
        chk();
        const r = await scanIsbn(s.canvas, (step) => { rec.steps.push('barcode:' + step); if (step === 'digits') showBusy({ title: 'ISBN 숫자 읽는 중…', sub: '사진 방향을 바꿔가며 읽고 있어요' }); }, { shouldStop: () => rec.cancel });
        if (r) { isbn = r.isbn; isbnInfo = r; s.kind = 'barcode'; break; }
      }
    }
    chk();
    // 본문 페이지뿐이면 제목을 읽어 봐야 소용이 없다: 바로 안내한다
    if (allPage && !isbn && mode !== 'cover') {
      rec.outcome = 'page-only';
      const sCtxP = { coverCanvas: null, extraCanvases: shots.map((s) => ({ canvas: s.canvas, kind: 'photo' })), ocrTitle: '' };
      showStatus({ kind: 'err', title: '책 본문 페이지로 보여요', sub: '책을 찾으려면 표지 앞면이나 뒷면 바코드를 찍어 주세요. 이 사진은 책을 정한 뒤 그 책에 함께 보관할 수 있어요', actions: [{ label: '다시 찍기', main: true, fn: () => retake() }, { label: '직접 검색', fn: () => openManual({ ctx: sCtxP }) }] });
      setHeader({ title: '독서 아틀라스', sub: '표지나 바코드가 필요해요' });
      setBusy(false);
      return;
    }
    // 2) 표지 글자 (표지 모드·사진 선택·바코드 실패 시)
    const needCover = mode === 'cover' || mode === 'pick' || (mode === 'barcode' && !isbn);
    if (needCover) {
      showBusy({ title: '제목 읽는 중…', sub: '글자 인식 준비 중…' });
      ocrProgressHook('글자 인식');
      const targets = (mode === 'cover' ? shots.slice(0, 1) : shots.filter((s) => s.kind !== 'barcode')).slice(0, 3);
      for (const t of targets) {
        chk();
        const r = await readCover(t.canvas, (step) => { if (step === 'vertical') updateStatusSub('세로쓰기 글자를 확인하는 중…'); if (step === 'rotate') updateStatusSub('사진을 돌려서 확인하는 중…'); });
        ocr.groups.push(...r.groups); ocr.lines.push(...r.lines); ocr.text += r.text + '\n';
        t.kind = 'cover';
        t.ocr = r;
        if (!isbn && mode === 'cover') { try { const b = await scanBars(t.canvas); if (b) { isbn = b.isbn; isbnInfo = b; } } catch (e) { /* 무시 */ } }
      }
      ocr.groups.sort((a, b) => b.score - a.score);
    }
    rec.ocr = { groups: ocr.groups.slice(0, 6).map((g) => ({ text: g.text, rel: +g.rel.toFixed(2), conf: Math.round(g.conf) })), lines: ocr.lines.length };
    rec.isbn = isbn; rec.isbnMethod = isbnInfo && isbnInfo.method;
    const titleGuess = ocr.groups[0] ? ocr.groups[0].text : '';

    // 제목 인식 완료 (책 확정 전)
    if (titleGuess || isbn) {
      const shown = titleGuess ? titleGuess : `ISBN ${prettyIsbn(isbn)}`;
      setHeader({ title: shown, tag: titleGuess ? '읽은 제목 · 미확정' : 'ISBN 인식' });
      showStatus({ kind: 'ok', title: '제목 인식 완료', sub: titleGuess ? `읽은 글자: ${titleGuess}${isbn ? ` · ISBN ${prettyIsbn(isbn)}` : ''} (아직 책으로 확정 전)` : `ISBN ${prettyIsbn(isbn)}${isbnInfo && isbnInfo.method === 'digits' ? ' · 인쇄된 숫자에서 읽음' : ''}` });
      await sleep(900);
    }

    const coverShot = shots.find((s) => s.kind === 'cover');
    const barcodeShot = shots.find((s) => s.kind === 'barcode');
    const sCtx = {
      coverCanvas: coverShot ? coverShot.canvas : null,
      extraCanvases: [...(barcodeShot ? [{ canvas: barcodeShot.canvas, kind: 'barcode' }] : []), ...shots.filter((s) => s !== coverShot && s !== barcodeShot).map((s) => ({ canvas: s.canvas, kind: 'photo' }))],
      ocrTitle: titleGuess,
    };

    if (!titleGuess && !isbn) {
      rec.outcome = 'nothing';
      showStatus({ kind: 'err', title: '제목이나 ISBN을 읽지 못했어요', sub: '아래에서 ISBN이나 제목을 직접 검색할 수 있어요', actions: [{ label: '직접 검색', main: true, fn: () => openManual({ ctx: sCtx }) }, { label: '다시 찍기', fn: () => retake() }] });
      setHeader({ title: '독서 아틀라스', sub: '책을 찾지 못했어요' });
      setBusy(false);
      return openManual({ ctx: sCtx });
    }

    // 3) 도서 검색
    chk();
    showBusy({ title: '도서 검색 중…', sub: isbn ? `ISBN ${prettyIsbn(isbn)}` : `‘${titleGuess}’` });
    let errors = [];
    if (isbn) {
      const r = await lookupByIsbn(isbn, { keys: S.keys });
      errors = r.errors;
      if (r.book) {
        rec.outcome = 'isbn-confirmed';
        sCtx.idSource = 'ISBN'; sCtx.evidence = ['ISBN 일치'];
        // 표지 글자와 ISBN 결과가 완전히 다르면 알려 준다
        const b = await createBookFrom({ ...r.book, enriched: true }, sCtx);
        setBusy(false); return b;
      }
    }
    // ISBN 으로 못 찾았거나 ISBN 이 없으면 표지 글자로 검색
    if (titleGuess) {
      const qs = [...new Set(ocr.groups.slice(0, 4).map((g) => g.text).filter((t) => (t.match(/[가-힣A-Za-z]/g) || []).length >= 2))];
      if (ocr.groups.length >= 2) qs.push((ocr.groups[0].text + ' ' + ocr.groups[1].text).trim());
      const sr = await searchCandidates(qs.slice(0, 5), { keys: S.keys });
      errors = errors.concat(sr.errors);
      const dec = decide(sr.candidates, ocr, isbn ? [isbn] : []);
      rec.decision = { status: dec.status, reason: dec.reason, top: dec.top ? { title: dec.top.cand.title, ev: dec.top.ev } : null, n: sr.candidates.length };
      if (dec.status === 'confirmed') {
        rec.outcome = 'title-confirmed';
        sCtx.idSource = dec.reason; sCtx.evidence = evidenceChips(dec.top.ev).filter((c) => c.ok).map((c) => c.text);
        const b = await createBookFrom(dec.top.cand, sCtx);
        setBusy(false); return b;
      }
      rec.outcome = dec.ranked.length ? 'ambiguous' : 'no-result';
      showStatus({ kind: 'err', title: dec.ranked.length ? '책을 확정하지 않았어요' : '검색 결과가 없어요', sub: dec.ranked.length ? dec.reason : (errSummary(errors) || '아래에서 직접 검색해 보세요') + keyHint(titleGuess), actions: dec.ranked.length ? [] : keyActions() });
      setHeader({ title: titleGuess, tag: '읽은 제목 · 확인 필요' });
      setBusy(false);
      if (dec.ranked.length) return openCandidates(dec, sCtx, errors);
      return openManual({ ctx: sCtx, query: titleGuess, note: errSummary(errors) });
    }
    // ISBN 만 있고 정보가 없는 경우
    rec.outcome = 'isbn-not-found';
    showStatus({ kind: 'err', title: '이 ISBN의 책 정보를 찾지 못했어요', sub: (errSummary(errors) || `ISBN ${prettyIsbn(isbn)}`) + keyHint(isbn), actions: keyActions() });
    setBusy(false);
    return openManual({ ctx: sCtx, isbn, note: errSummary(errors) });
  } catch (e) {
    if (e === CANCELLED) {
      rec.outcome = 'cancelled'; hideStatus();
      if (S.preview) { try { URL.revokeObjectURL(S.preview.url); } catch (e2) { /* 무시 */ } S.preview = null; }
      headerForBook(); renderStage(); toast('인식을 취소했어요');
      return;
    }
    console.error(e);
    rec.outcome = 'error'; rec.error = String(e && e.message || e);
    showStatus({ kind: 'err', title: '인식 중 문제가 생겼어요', sub: String(e && e.message || e), actions: [{ label: '직접 검색', main: true, fn: () => openManual({}) }] });
  } finally { setBusy(false); }
}

// 국내 도서 조회 키가 없으면 안내
const hasKoKey = () => !!(S.keys.kakao || S.keys.nl);
function keyHint(seed) { return hasKoKey() ? '' : ' · 국내 책은 설정에서 카카오/국립중앙도서관 키를 넣으면 찾아요'; }
function keyActions() { return hasKoKey() ? [] : [{ label: '국내 도서 키 넣기', main: true, fn: () => openSettings() }]; }

function errSummary(errors) {
  const m = [...new Set((errors || []).map((e) => e.message))];
  return m.length ? '조회 문제: ' + m.join(' · ') : '';
}

function candRow(c, { onPick, ev, pick = '선택' }) {
  const th = el('div', { class: 'th' });
  if (c.cover) { const i = el('img', { src: c.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }); i.onerror = () => i.remove(); th.append(i); } else th.append(ico('bookshut'));
  return el('button', { class: 'cand', onclick: () => onPick(c), 'aria-label': `${c.title} ${pick}` },
    th,
    el('div', {},
      el('h3', { text: c.title + (c.subtitle ? ` : ${c.subtitle}` : '') }),
      el('p', { text: [(c.authors || []).slice(0, 2).join(', '), c.publisher, c.year].filter(Boolean).join(' · ') || '정보 부족' }),
      c.isbn ? el('p', { text: 'ISBN ' + prettyIsbn(c.isbn) }) : null,
      ev ? el('div', { class: 'chips' }, evidenceChips(ev).map((ch) => el('span', { class: 'chip ' + (ch.ok ? 'ok' : ''), text: (ch.ok ? '✓ ' : '· ') + ch.text }))) : null,
    ));
}

// 사진이 잘못 찍혔거나 못 읽었을 때: 지금 사진을 버리고 같은 방식으로 바로 다시 찍는다
function retake() {
  if (S.busy) return;
  closeSheet(true); hideStatus();
  if (S.preview) { try { URL.revokeObjectURL(S.preview.url); } catch (e) { /* 무시 */ } S.preview = null; }
  S.book = null; S.items = []; S.idx = 0;
  headerForBook(); renderStage();
  if (S.mode === 'pick') return openAlbum($('#inPick1'), (f) => runRecognition(f, 'pick'));
  $(S.mode === 'barcode' ? '#inBarcode' : '#inCover').click();
}
const retakeBtn = () => el('button', { class: 'btn accent block', id: 'retakeBtn', style: 'margin-top:12px', onclick: () => retake(), icon: 'camera', text: '다시 찍기' });

function openCandidates(dec, sCtx, errors) {
  return new Promise((resolve) => {
    const shown = dec.ranked.filter((r) => plausible(r.ev)).slice(0, 6);
    const read = sCtx.ocrTitle ? `표지에서 읽은 글자: ‘${sCtx.ocrTitle}’` : '';
    openSheet([
      el('h2', { text: shown.length ? '이 책이 맞나요?' : '표지 제목을 확신하지 못했어요' }),
      el('p', { class: 'hint', text: shown.length ? `${dec.reason}. 표지 글자와 가장 잘 맞는 순서로 보여 드려요. 맞는 책을 직접 골라 주세요.` : '표지 글자와 맞는 책을 찾지 못했어요. 표지가 정면으로 크게 나오게 다시 찍거나, 직접 검색해 주세요.' }),
      read ? el('p', { class: 'hint', style: 'margin-top:-4px', text: read }) : null,
      shown.length ? el('div', { class: 'list' }, shown.map((r) => candRow(r.cand, {
        ev: r.ev,
        onPick: async (c) => {
          closeSheet(true);
          setBusy(true);
          try { await createBookFrom(c, { ...sCtx, idSource: '직접 선택', evidence: evidenceChips(r.ev).filter((x) => x.ok).map((x) => x.text) }); } finally { setBusy(false); }
          resolve(c);
        },
      }))) : null,
      errSummary(errors) ? el('div', { class: 'note warn', text: errSummary(errors) }) : null,
      retakeBtn(),
      el('button', { class: 'btn sub block', style: 'margin-top:8px', onclick: () => { closeSheet(true); openManual({ ctx: sCtx, query: sCtx.ocrTitle }); resolve(null); }, text: shown.length ? '여기에 없어요 · 직접 검색' : '직접 검색' }),
    ], { onClose: () => resolve(null) });
  });
}

// 같은 화면에서 ISBN/제목 직접 검색
// 바코드를 바로 읽었을 때: 사진 없이 ISBN 으로 곧장 책을 찾는다
async function searchByIsbn(isbn) {
  if (S.busy) return;
  setBusy(true);
  const ctx = { mode: 'barcode' };
  try {
    setHeader({ title: `ISBN ${prettyIsbn(isbn)}`, tag: '바코드 인식' });
    showBusy({ title: '도서 검색 중…', sub: `ISBN ${prettyIsbn(isbn)}` });
    const r = await lookupByIsbn(isbn, { keys: S.keys });
    if (r.book) {
      await createBookFrom({ ...r.book, enriched: true }, { ...ctx, idSource: 'ISBN', evidence: ['ISBN 일치'] });
      setBusy(false); return;
    }
    setBusy(false);
    showStatus({ kind: 'err', title: 'ISBN으로 책을 찾지 못했어요', sub: (errSummary(r.errors) || '제목으로 직접 검색해 보세요') });
    openManual({ ctx, isbn, note: errSummary(r.errors) });
  } catch (e) {
    setBusy(false);
    showStatus({ kind: 'err', title: '검색하지 못했어요', sub: String(e.message || e) });
    openManual({ ctx, isbn });
  }
}
function openManual({ ctx = {}, query = '', isbn = '', note = '' } = {}) {
  const input = el('input', { type: 'search', value: isbn || query, placeholder: 'ISBN(13자리·10자리) 또는 책 제목', enterkeyhint: 'search', 'aria-label': 'ISBN 또는 제목' });
  const list = el('div', { class: 'list' });
  const msg = el('p', { class: 'hint', text: note || '' });
  const pickCand = async (c) => {
    closeSheet(true); setBusy(true);
    try { await createBookFrom(c, { ...ctx, idSource: '직접 검색', evidence: ['직접 선택'] }); } catch (e) { showStatus({ kind: 'err', title: '저장하지 못했어요', sub: String(e.message || e) }); } finally { setBusy(false); }
  };
  const run = async () => {
    const q = input.value.trim();
    if (!q) return;
    list.replaceChildren(el('p', { class: 'hint', text: '검색 중…' }));
    msg.textContent = '';
    const code = parseIsbnInput(q);
    try {
      if (code) {
        const r = await lookupByIsbn(code, { keys: S.keys });
        list.replaceChildren();
        if (r.book) list.append(candRow({ ...r.book, enriched: true }, { onPick: pickCand }));
        else { msg.textContent = `ISBN ${prettyIsbn(code)} 정보를 찾지 못했어요. ${errSummary(r.errors)}`; list.append(saveTyped(code)); }
      } else {
        const r = await searchCandidates([q], { keys: S.keys });
        list.replaceChildren();
        r.candidates.slice(0, 8).forEach((c) => list.append(candRow(c, { onPick: pickCand })));
        if (!r.candidates.length) msg.textContent = '검색 결과가 없어요. ' + errSummary(r.errors);
        list.append(saveTyped(''));
      }
    } catch (e) { list.replaceChildren(); msg.textContent = String(e.message || e); }
  };
  const saveTyped = (code) => el('button', { class: 'btn sub block', onclick: async () => {
    const t = input.value.trim();
    const title = parseIsbnInput(t) ? (ctx.ocrTitle || '') : t;
    const name = await askText('책 제목', title, '입력한 제목으로 책을 만들어요.');
    if (!name) return;
    closeSheet(true); setBusy(true);
    try { await createBookFrom({ title: name, authors: [], isbn: code || parseIsbnInput(t) || '' }, { ...ctx, idSource: '직접 입력', evidence: ['직접 입력'] }); } finally { setBusy(false); }
  }, text: '찾는 책이 없어요 · 이 제목으로 직접 만들기' });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  openSheet([
    el('h2', { text: '직접 검색' }),
    el('p', { class: 'hint', text: 'ISBN 숫자나 책 제목으로 찾아요. 같은 화면에서 바로 책을 골라 보관할 수 있어요.' }),
    el('div', { class: 'row' }, input, el('button', { class: 'btn accent', style: 'flex:none', onclick: run, text: '검색' })),
    msg, list,
    S.preview ? retakeBtn() : null,
  ]);
  if (isbn || query) setTimeout(run, 30);
}

// ───────────────────────── 분석 ─────────────────────────
async function coverBitmap() {
  const it = S.items.find((x) => x.kind === 'cover');
  if (!it || !it.blob) return null;
  try { return await createImageBitmap(it.blob); } catch (e) { return null; }
}

// 사용자가 찍어 둔 페이지(사진)는 분석의 기초 자료다: 사진에서 글자를 읽어 책에 저장해 두고(한 번만) 분석에 쓴다
const PAGE_KINDS = ['photo', 'page', 'barcode'];
const pageItems = () => S.items.filter((x) => PAGE_KINDS.includes(x.kind));
// 분석 자료: 내가 발췌한 문장은 내 메모와 함께 '내가 넣은 자료'로 쓴다. 사진을 편집하면 다른 자료로 본다
function bookWithPages() {
  const ex = (S.book.excerpts || []).map((e) => e.text).join('\n');
  return { ...S.book, notes: [S.book.notes, ex].filter((t) => t && t.trim()).join('\n'), pages: pageItems().map((x) => ({ id: x.id + (x.rev ? ':' + x.rev : ''), text: (x.meta && x.meta.ocrText) || '' })) };
}
// 사진 목록에서 아직 글자를 읽지 않은 것만 읽어 저장한다 (한 번만)
async function ocrItems(list, label) {
  const need = list.filter((x) => PAGE_KINDS.includes(x.kind) && !(x.meta && typeof x.meta.ocrText === 'string'));
  let n = 0;
  for (const it of need) {
    n++;
    showStatus({ kind: 'busy', title: '사진에서 글자 읽는 중…', sub: `${n} / ${need.length}장 · ${label}` });
    ocrProgressHook(`${n}/${need.length}장 글자 인식`);
    let text = '';
    try { text = await readTextBlock(await fileToCanvas(it.blob, 2200)); } catch (e) { text = ''; }
    it.meta = { ...(it.meta || {}), ocrText: text, ocrAt: Date.now() };
    await DB.putItem(it);
  }
  return need.length;
}
const ensurePageOcr = () => ocrItems(pageItems(), '찍어 둔 페이지를 분석 자료로 써요');

async function runAnalysis(type, { force = false, noAI = false } = {}) {
  if (S.busy) return;
  if (!S.book) { toast('먼저 책을 찍어서 보관해 주세요'); pulseCapture(); return; }
  closeSheet(true);
  const useAI = !noAI && type !== 'chaptermap' && aiReady(S.keys.ai);
  const hash = type + ':' + materialsHash(bookWithPages()) + (useAI ? ':ai' : '');
  const existing = !force && S.items.find((x) => x.kind === 'analysis' && x.analysisType === type && x.materialHash === hash);
  if (existing) {
    goTo(S.items.indexOf(existing));
    return showStatus({ kind: 'info', title: '이미 보관된 분석이에요', sub: '같은 자료로 만든 이미지를 열었어요. 자료나 찍은 페이지를 바꾸면 새로 만들어요', hideAfter: 3500 });
  }
  setBusy(true);
  $('#actAnalyze').setAttribute('aria-busy', 'true');
  try {
    await ensurePageOcr();
    let model = buildModel(type, bookWithPages());
    if (!model.ok) { setBusy(false); return showInsufficient(type, model); }
    if (useAI) {
      // 규칙 기반의 '자료가 충분한가' 확인을 통과한 뒤에만 AI에 보낸다
      try { model = await buildModelAI(type, bookWithPages(), S.keys.ai, model, { onStep: (t) => showStatus({ kind: 'busy', title: 'AI 분석 만드는 중…', sub: `${t} · ${aiName(S.keys.ai)}` }) }); } catch (e) {
        setBusy(false);
        return showStatus({ kind: 'err', title: 'AI 분석을 만들지 못했어요', sub: String(e.message || e), actions: [{ label: '다시 시도', main: true, fn: () => runAnalysis(type) }, e.insufficient ? { label: '자료 입력하기', fn: () => openMaterials(type) } : { label: 'AI 없이 만들기', fn: () => runAnalysis(type, { noAI: true }) }] });
      }
    }
    window.__lastModel = model;
    showStatus({ kind: 'busy', title: '분석 만드는 중…', sub: `${CMD_BY_ID[type].cmd} · ${CMD_BY_ID[type].name}${model.basis ? ' · ' + model.basis : ''}` });
    await sleep(30);
    const cb = type === 'chaptermap' ? await coverBitmap() : null;
    const canvas = await renderAnalysis(model, { cover: cb });
    showStatus({ kind: 'busy', title: '사진 저장 중…', sub: '책 묶음에 이어서 보관하고 있어요' });
    const rec = await saveCanvasItem(S.book.id, canvas, { kind: 'analysis', analysisType: type, materialHash: hash, mime: 'image/png', meta: { basis: model.basis || model.source || '' } });
    await reloadItems(rec.id);
    renderStage(); headerForBook();
    showStatus({ kind: 'ok', title: '보관 완료', sub: `${CMD_BY_ID[type].name} 이미지를 ‘${S.book.title}’에 저장했어요 (${S.idx + 1}번째)`, hideAfter: 5000 });
  } catch (e) {
    console.error(e);
    showStatus({ kind: 'err', title: '분석 이미지를 만들지 못했어요', sub: String(e.message || e), actions: [{ label: '다시 시도', main: true, fn: () => runAnalysis(type) }] });
  } finally { $('#actAnalyze').removeAttribute('aria-busy'); setBusy(false); }
}

async function regenerateAnalysis(item) {
  const type = item.analysisType;
  if (S.busy) return;
  setBusy(true);
  try {
    await ensurePageOcr();
    const model = buildModel(type, bookWithPages());
    if (!model.ok) { setBusy(false); return showInsufficient(type, model); }
    showStatus({ kind: 'busy', title: '분석 만드는 중…' });
    const cb = type === 'chaptermap' ? await coverBitmap() : null;
    const canvas = await renderAnalysis(model, { cover: cb });
    item.blob = await canvasToBlob(canvas, 'image/png'); item.thumb = await makeThumb(canvas, 320); item.status = 'ok'; item.rev = (item.rev || 0) + 1;
    await DB.putItem(item); renderStage();
    showStatus({ kind: 'ok', title: '보관 완료', sub: '같은 자리의 분석 이미지를 다시 만들었어요', hideAfter: 4000 });
  } finally { setBusy(false); }
}

function showInsufficient(type, m) {
  const c = CMD_BY_ID[type];
  showStatus({
    kind: 'err', title: m.title, top: false,
    sub: `${c.cmd} · ${m.why}. ${m.needs[0]}`,
    actions: [{ label: '자료 입력하기', main: true, fn: () => openMaterials(type) }],
  });
  const b = S.book;
  const have = m.have;
  S.lastInsufficient = { type, have, why: m.why };
  void b;
}

// ───────────────────────── 자료 입력 ─────────────────────────
function openMaterials(forType) {
  const b = S.book;
  if (!b) return toast('먼저 책을 보관해 주세요');
  closeSheet(true);
  const desc = el('textarea', { placeholder: '공개 책 소개 또는 출판사 소개글을 붙여넣어요', 'aria-label': '책 소개' }, b.description || '');
  const toc = el('textarea', { placeholder: '한 줄에 한 장씩 (예: 1장 시작하는 말)', 'aria-label': '목차', style: 'min-height:130px' }, tocToText(b.toc));
  const notes = el('textarea', { placeholder: '읽은 부분, 인상 깊은 문장, 서평, 메모를 넣어요', 'aria-label': '내 메모와 본문' }, b.notes || '');
  const tocCount = el('span', { class: 'count' });
  const upd = () => { const n = parseToc(toc.value).filter((x) => x.level === 0).length; tocCount.textContent = n ? `${n}개 인식` : ''; };
  toc.addEventListener('input', upd); upd();
  const wikiBox = el('div', { class: 'list' });
  const ocrInto = (ta) => () => { S.ocrTarget = ta; $('#inText').click(); };
  const need = forType === 'chaptermap' ? '장별 지도는 목차가 필요해요. 목차를 붙여넣거나 목차 페이지를 사진으로 읽어 넣어 주세요.' : (forType ? '분석에 쓸 문장이 더 필요해요. 책 소개·서평·메모를 몇 문장 넣거나 목차를 넣어 주세요.' : ANALYSIS ? '넣은 자료에서만 분석 이미지를 만들어요. 확인하지 못한 장 제목이나 내용은 지어내지 않아요.' : '여기에 적은 소개 · 목차 · 메모는 PDF로 저장할 때 함께 담겨요.');
  const wq = el('input', { type: 'text', value: b.title, 'aria-label': '위키백과 검색어' });
  const doWiki = async () => {
    wikiBox.replaceChildren(el('p', { class: 'hint', text: '위키백과에서 찾는 중…' }));
    try {
      let res = await wikiSearch(wq.value.trim(), 'ko');
      if (!res.length) res = await wikiSearch(wq.value.trim(), 'en');
      wikiBox.replaceChildren(...(res.length ? res.map((w) => el('div', { class: 'cand', style: 'grid-template-columns:1fr' },
        el('div', {}, el('h3', { text: `${w.title} (${w.lang})` }), el('p', { text: (w.extract || '요약 없음').slice(0, 160) + ((w.extract || '').length > 160 ? '…' : '') }),
          el('div', { class: 'row', style: 'margin-top:8px' }, el('button', { class: 'btn sub', onclick: () => { b.wiki = (b.wiki || []).filter((x) => x.url !== w.url).concat([{ title: w.title, url: w.url, extract: w.extract, lang: w.lang }]); toast('이 책의 자료에 추가했어요 (저장을 눌러 확정)'); }, text: '이 책이 맞아요 · 자료에 추가' }))))) : [el('p', { class: 'hint', text: '찾지 못했어요' })]));
    } catch (e) { wikiBox.replaceChildren(el('div', { class: 'note warn', text: String(e.message || e) })); }
  };
  openSheet([
    el('h2', { text: ANALYSIS ? '분석 자료 입력' : '목차 · 메모' }),
    el('p', { class: 'hint', text: need }),
    ANALYSIS && pageItems().length ? el('p', { class: 'hint', style: 'margin-top:-4px', text: `찍어 둔 페이지 ${pageItems().length}장의 글자도 분석에 자동으로 써요. (분석하기를 누를 때 글자를 읽어요)` }) : null,
    el('button', { class: 'btn sub block', id: 'refreshInfo', style: 'margin-bottom:4px', onclick: () => { closeSheet(true); refreshBookInfo({ reopenMaterials: forType || true }); }, icon: 'refresh', text: '공개 책 정보 다시 받아오기 (소개글·목차)' }),
    el('label', {}, '책 소개 · 줄거리'), desc,
    el('label', {}, '목차 ', tocCount), toc,
    el('button', { class: 'btn sub', style: 'margin-top:8px', onclick: ocrInto(toc), icon: 'camera', text: '목차 사진에서 글자 읽기' }),
    el('label', {}, '내 메모 · 본문 일부'), notes,
    el('button', { class: 'btn sub', style: 'margin-top:8px', onclick: ocrInto(notes), icon: 'camera', text: '본문 사진에서 글자 읽기' }),
    el('label', {}, '공개 자료 더 찾기 (선택)'),
    el('div', { class: 'row' }, wq, el('button', { class: 'btn sub', style: 'flex:none', onclick: doWiki, text: '위키백과' })), wikiBox,
    (b.wiki || []).length ? el('p', { class: 'hint', text: `추가한 위키백과 자료: ${(b.wiki || []).map((w) => w.title).join(', ')}` }) : null,
    el('div', { class: 'row', style: 'margin-top:16px' },
      el('button', { class: 'btn accent', style: 'flex:1', onclick: async () => {
        b.description = desc.value.trim(); b.notes = notes.value.trim();
        const nt = toc.value.trim();
        if (nt !== tocToText(b.toc).trim()) { b.toc = parseToc(nt); b.tocSource = b.toc.length ? '직접 입력' : ''; }
        await DB.putBook(b); S.book = b; closeSheet(true);
        toast('자료를 저장했어요');
        if (forType) runAnalysis(forType);
      }, text: forType ? `저장하고 ${CMD_BY_ID[forType].cmd} 만들기` : '저장' })),
  ]);
}

// ───────────────────────── 분석하기 드롭다운 ─────────────────────────
function closeAnalyzeMenu() {
  $('#analyzeMenu').hidden = true; $('#imageMenu').hidden = true; $('#menuBack').hidden = true;
  $('#actAnalyze').setAttribute('aria-expanded', 'false');
}
function toggleAnalyzeMenu() {
  if (!S.book) return toast('먼저 책을 보관해 주세요');
  const menu = $('#analyzeMenu');
  if (!menu.hidden) return closeAnalyzeMenu();
  const done = new Set(S.items.filter((x) => x.kind === 'analysis' && x.materialHash === x.analysisType + ':' + materialsHash(bookWithPages())).map((x) => x.analysisType));
  const cur = currentItem();
  const curType = cur && cur.kind === 'analysis' ? cur.analysisType : '';
  const nPages = pageItems().length;
  menu.replaceChildren(
    ...(aiReady(S.keys.ai) ? [el('div', { class: 'menu-note', text: `AI 분석 켜짐 · ${aiName(S.keys.ai)} (자료 안의 내용만, 원문 인용 확인)` })] : []),
    ...(nPages ? [el('div', { class: 'menu-note', text: `찍어 둔 페이지 ${nPages}장의 글자를 분석 자료로 써요` })] : []),
    ...COMMANDS.map((c) => el('button', { role: 'menuitem', 'data-cmd': c.id, class: c.id === curType ? 'now' : '', onclick: () => { closeAnalyzeMenu(); runAnalysis(c.id); } },
      el('span', {}, el('b', { text: c.name }), el('small', { text: c.cmd })),
      c.id === curType ? el('em', { text: '보는 중' }) : done.has(c.id) ? el('em', { class: 'done', text: '✓ 만들어 둠' }) : null)),
    el('hr'),
    el('button', { role: 'menuitem', 'data-cmd': 'materials', onclick: () => { closeAnalyzeMenu(); openMaterials(); } }, el('span', {}, el('b', { text: '자료 입력' }), el('small', { text: '목차 · 소개 · 메모를 넣어 분석 재료 늘리기' }))),
  );
  const r = $('#fabBtn').getBoundingClientRect();
  menu.style.bottom = `${window.innerHeight - r.top + 8}px`;
  menu.hidden = false; $('#menuBack').hidden = false;
  // 버튼 오른쪽 끝에 맞추되, 메뉴가 화면 왼쪽·오른쪽 밖으로 나가지 않게 한다 (버튼이 왼쪽에 있어도 잘리지 않음)
  const mw = menu.offsetWidth || 320;
  const left = Math.min(Math.max(10, r.right - mw), window.innerWidth - mw - 10);
  menu.style.right = 'auto'; menu.style.left = `${Math.max(10, left)}px`;
  $('#actAnalyze').setAttribute('aria-expanded', 'true');
}

// ───────────────────────── 메뉴 ─────────────────────────
function menuItem(label, onclick, { danger = false, sub = '' } = {}) {
  return el('button', { class: 'menu-item' + (danger ? ' danger' : ''), onclick: () => { closeSheet(true); onclick(); } }, el('span', {}, label, sub ? el('small', { text: sub }) : null));
}
// 책 전체에 대한 메뉴 (이미지 한 장에 대한 일은 이미지 위 ⋯ 버튼에 있다)
// 책 메뉴: 서재의 책 카드 ⋯ 를 누르면 그 자리에서 아래로 펼쳐지는 간단한 목록
async function openMenu({ lib = false, anchor = null } = {}) {
  if (!S.book) return;
  const b = S.book;
  const trashN = await DB.countTrash(b.id).catch(() => 0);
  const exN = (b.excerpts || []).length;
  const inBook = (fn) => async () => { if (lib) await openBookFromLibrary(b.id); fn(); }; // 책 화면에 결과가 보이는 일은 책을 연 뒤에
  // 다른 곳에 있는 일은 두지 않는다: 정보 수정은 책 화면 제목 옆 ✎, 카드뉴스는 발췌한 문장에서 (폴더 이동은 끌기와 메뉴 둘 다)
  dropMenu(anchor, [
    { label: '전체 편집', run: inBook(() => { gridKind = 'all'; gridSel = new Set(); toggleGrid(true); }) }, // 이 책의 사진 · 카드 전부를 모아 보고 골라서 편집 (종류는 위 탭에서)
    { label: '발췌한 문장', n: exN, run: () => excerptsSheet(b.id) },
    { label: 'AI에게 묻기', n: askCount(b), run: () => askSheet(b.id, { itemId: null }) },
    { label: '폴더 옮기기', run: () => moveSheet(b, async () => { toast('폴더를 옮겼어요'); }) },
    ...(ANALYSIS ? [{ label: '분석 자료 입력', run: inBook(() => openMaterials()) }] : []), // 분석이 꺼져 있으면 목차·메모는 쓸 곳이 없어 숨긴다
    { label: '삭제한 사진', n: trashN, run: () => trashSheet(b.id) },
    null,
    { label: 'PDF로 저장', run: () => exportSheet(b.id) },
    null,
    { label: '책 삭제', danger: true, run: () => deleteBook() },
  ]);
}

// 누른 자리에서 펼쳐지는 드롭 목록. rows 의 null 은 구분선
function dropMenu(anchor, rows, { narrow = false } = {}) {
  closeDrop();
  const back = el('div', { id: 'dropBack', onclick: () => closeDrop() });
  const menu = el('div', { id: 'dropMenu', role: 'menu', class: narrow ? 'narrow' : null }, ...rows.map((r) => r ? el('button', { role: 'menuitem', class: r.danger ? 'danger' : '', onclick: () => { closeDrop(); r.run(); } },
    el('span', { text: r.label }), r.n ? el('em', { text: String(r.n) }) : null) : el('hr')));
  document.body.append(back, menu);
  const ar = anchor ? anchor.getBoundingClientRect() : { top: 80, bottom: 80, right: window.innerWidth - 12 };
  const mh = menu.offsetHeight, mw = menu.offsetWidth, vh = window.innerHeight;
  const below = ar.bottom + 6 + mh <= vh - 12;
  menu.style.top = (below ? ar.bottom + 6 : Math.max(12, ar.top - 6 - mh)) + 'px';
  menu.style.left = Math.max(12, Math.min(ar.right - mw, window.innerWidth - mw - 12)) + 'px';
  menu.style.transformOrigin = below ? 'top right' : 'bottom right';
}
function closeDrop() { document.getElementById('dropMenu')?.remove(); document.getElementById('dropBack')?.remove(); }

// 지금 보는 이미지 한 장에 대한 메뉴 (이미지 위 ⋯ 버튼)
async function toggleImageMenu() {
  const menu = $('#imageMenu');
  if (!menu.hidden) return closeAnalyzeMenu();
  const it = currentItem();
  if (!it || S.preview) return;
  const trashN = await DB.countTrash(S.book.id).catch(() => 0);
  const item = (icon, label, sub, fn, danger = false) => el('button', { role: 'menuitem', class: danger ? 'danger' : '', onclick: () => { closeAnalyzeMenu(); fn(); } },
    el('span', {}, el('b', { icon, text: label }), sub ? el('small', { text: sub }) : null));
  menu.replaceChildren(
    item('download', 'PNG로 저장', '파일로 내려받아요', () => downloadItem(it)),
    item('book', 'PDF로 저장 · 공유', '파일 앱에 저장하거나 문서로 보내요', () => sharePdf([it])),
    item('share', '사진 앱에 저장 · 공유', 'iPhone에서는 ‘이미지 저장’을 고르세요', () => shareItem(it)),
    item('insta', '인스타로 보내기', '이 이미지를 스토리·피드로', () => instaSheet(S.book.id, { only: [it.id] })),
    );
  const r = $('#fabBtn').getBoundingClientRect();
  menu.style.top = 'auto';
  menu.style.bottom = `${window.innerHeight - r.top + 8}px`;
  menu.hidden = false; $('#menuBack').hidden = false;
  const mw = menu.offsetWidth || 300;
  menu.style.right = 'auto'; menu.style.left = `${Math.max(10, Math.min(r.right - mw, window.innerWidth - mw - 10))}px`;
}

// 이미 저장한 책의 공개 정보(소개글·목차 등)를 다시 받아 온다.
// 규칙: 더 풍부할 때만 소개글을 바꾸고, 내가 넣었거나 이미 있는 목차는 지우지 않는다.
const hangul = (t) => /[가-힣]/.test(t || '');
function applyFetched(b, f) {
  const changes = [];
  const cur = b.description || '';
  if (f.description && (!cur.trim() || f.description.length > cur.length + 20 || (!hangul(cur) && hangul(f.description)))) {
    b.description = f.description; changes.push(`소개글 ${cur.length}자 → ${f.description.length}자`);
  }
  if (!(b.toc || []).length && (f.tocText || (f.toc || []).length)) {
    b.toc = f.tocText ? parseToc(f.tocText) : f.toc.map((t) => ({ label: '', title: t.title, raw: t.title, level: t.level || 0 }));
    b.tocSource = f.tocSource || '공개 도서 정보';
    if (b.toc.length) changes.push(`목차 ${b.toc.filter((x) => x.level === 0).length}개`); else b.tocSource = '';
  }
  for (const k of ['subtitle', 'publisher', 'year']) if (!b[k] && f[k]) { b[k] = f[k]; changes.push(k === 'publisher' ? '출판사' : k === 'year' ? '출판 연도' : '부제'); }
  if (!(b.authors || []).length && (f.authors || []).length) { b.authors = f.authors; changes.push('저자'); }
  if (!b.isbn && f.isbn) { b.isbn = f.isbn; changes.push('ISBN'); }
  b.sources = [...new Set([...(b.sources || []), ...(f.sourceNotes || [])])];
  return changes;
}

async function refreshBookInfo({ reopenMaterials = false } = {}) {
  const b = S.book;
  if (!b || S.busy) return;
  const finish = async (f, errors) => {
    const changes = f ? applyFetched(b, f) : [];
    await DB.putBook(b); S.book = await DB.getBook(b.id); headerForBook();
    if (changes.length) showStatus({ kind: 'ok', title: '정보를 다시 받았어요', sub: `새로 채운 것: ${changes.join(' · ')}`, hideAfter: 7000 });
    else showStatus({ kind: 'info', title: '새로 받은 정보가 없어요', sub: (errSummary(errors) || '지금 찾을 수 있는 공개 정보는 이미 다 들어 있어요') + keyHint(), actions: keyActions(), hideAfter: hasKoKey() ? 7000 : 0 });
    if (reopenMaterials) openMaterials(typeof reopenMaterials === 'string' ? reopenMaterials : undefined);
  };
  setBusy(true);
  try {
    showStatus({ kind: 'busy', title: '도서 검색 중…', sub: '공개 책 정보를 다시 받아오는 중' });
    let isbn = b.isbn;
    if (!isbn) {
      // ISBN이 없는 책(직접 만든 책)은 제목으로 후보를 찾아 고르게 한다
      const sr = await searchCandidates([b.title], { keys: S.keys });
      if (!sr.candidates.length) { setBusy(false); return finish(null, sr.errors); }
      hideStatus(); setBusy(false);
      openSheet([
        el('h2', { text: '이 책이 맞나요?' }),
        el('p', { class: 'hint', text: `‘${b.title}’에 해당하는 책을 골라 주세요. 고른 책의 소개글·목차를 가져와요.` }),
        el('div', { class: 'list' }, sr.candidates.slice(0, 6).map((c) => candRow(c, { onPick: async (cand) => {
          closeSheet(true); setBusy(true);
          try {
            showStatus({ kind: 'busy', title: '도서 검색 중…' });
            const r = cand.isbn ? await lookupByIsbn(cand.isbn, { keys: S.keys }) : { book: cand, errors: [] };
            await finish(r.book || cand, r.errors);
          } finally { setBusy(false); }
        } }))),
      ]);
      return;
    }
    const r = await lookupByIsbn(isbn, { keys: S.keys });
    await finish(r.book, r.errors);
  } catch (e) {
    showStatus({ kind: 'err', title: '다시 받아오지 못했어요', sub: String(e.message || e) });
  } finally { setBusy(false); }
}

async function editBookInfo() {
  const b = S.book;
  const t = await askText('책 제목', b.title);
  if (t) b.title = t;
  const a = await askText('저자 (쉼표로 구분)', (b.authors || []).join(', '));
  if (a !== null) b.authors = a.split(',').map((x) => x.trim()).filter(Boolean);
  await DB.putBook(b); headerForBook();
  toast('책 정보를 수정했어요');
}

async function deleteCurrent() {
  const it = currentItem(); if (!it) return;
  const bookId = S.book.id;
  await DB.trashItem(it.id); dropUrls(it.id);
  await reloadItems(); renderStage();
  toast('삭제했어요', 4000, { label: '되돌리기', run: () => restoreTrashed(bookId, it.id) });
}
async function restoreTrashed(bookId, id) {
  const rec = await DB.restoreItem(id);
  if (!rec) return toast('이미 되돌렸거나 보관 기간이 지났어요');
  if (S.book && S.book.id === bookId) { await reloadItems(id); renderStage(); }
  toast('원래 자리로 되돌렸어요');
}
let trashUrls = [];
async function trashSheet(bookId) {
  trashUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const list = await DB.listTrash(bookId);
  const row = (x) => {
    const th = el('div', { class: 'th' }, ico('photo'));
    const src = x.thumb || x.blob;
    if (src instanceof Blob && src.size) { const u = URL.createObjectURL(src); trashUrls.push(u); const img = el('img', { src: u, alt: '' }); img.onerror = () => img.remove(); th.replaceChildren(img); }
    return el('div', { class: 'trash-row', 'data-id': x.id },
      th,
      el('div', { class: 'tr-body' }, el('b', { text: itemLabel(x) }), el('small', { text: `${fmtDate(x.trashedAt)} 삭제` }),
        el('div', { class: 'row' },
          el('button', { class: 'btn accent', text: '되돌리기', onclick: async () => { await restoreTrashed(bookId, x.id); trashSheet(bookId); } }),
          el('button', { class: 'btn sub', text: '완전히 삭제', onclick: async () => { if (!confirm('완전히 삭제하면 되돌릴 수 없어요. 삭제할까요?')) return; await DB.purgeTrash(bookId, x.id); trashSheet(bookId); } }))));
  };
  openSheet([
    el('h2', { text: `삭제한 사진 (${list.length})` }),
    el('p', { class: 'hint', text: '지운 이미지는 30일 동안 여기에 보관돼요. 되돌리면 원래 순서 자리로 돌아가요.' }),
    ...(list.length ? list.map(row) : [el('p', { class: 'hint', text: '삭제한 사진이 없어요.' })]),
    el('div', { class: 'row', style: 'margin-top:12px' },
      list.length ? el('button', { class: 'btn sub', text: '보관함 비우기', onclick: async () => { if (!confirm('보관함의 사진을 모두 완전히 삭제할까요? 되돌릴 수 없어요.')) return; await DB.purgeTrash(bookId); trashSheet(bookId); } }) : null),
  ]);
}
async function deleteBook() {
  if (!confirm(`‘${S.book.title}’과(와) 저장한 이미지 ${S.items.length}장을 모두 삭제할까요?`)) return;
  const id = S.book.id;
  await DB.deleteBook(id);
  S.items.forEach((x) => dropUrls(x.id));
  S.book = null; S.items = []; S.idx = 0;
  toast('책을 삭제했어요');
  await leaveBook();
}

// ───────────────────────── 앱 버전 · 최신 버전 확인 ─────────────────────────
async function fetchLatestVersion() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.sha ? j : null;
  } catch (e) { return null; }
}
const isDev = () => VERSION.sha === 'dev';
// 앱 코드 저장본만 지우고(글자 인식 데이터·글꼴은 그대로) 서비스 워커를 갱신한 뒤 새로 불러온다
async function reloadToLatest() {
  try {
    if ('caches' in window) for (const key of await caches.keys()) {
      const c = await caches.open(key);
      for (const req of await c.keys()) if (!/\/(vendor|fonts|icons)\//.test(new URL(req.url).pathname)) await c.delete(req);
    }
  } catch (e) { /* 지우지 못해도 새로 불러오면 된다 */ }
  try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.update(); } catch (e) { /* 무시 */ }
  location.reload();
}
function versionRow() {
  // 아이폰 앱은 맥에서 다시 설치할 때 최신으로 바뀐다(새로고침으로는 바뀌지 않는다)
  if (isNative) return el('div', { class: 'ver-row' }, el('div', {}, el('div', { class: 'ver-title' }, '아이폰 앱 ', el('b', { text: nativeBuiltAt })), el('small', { text: '맥에서 다시 설치하면 최신 버전으로 바뀌어요' })));
  const status = el('small', { class: 'ver-status', text: '최신 버전 확인 중…' });
  const btn = el('button', { class: 'ver-btn', text: '최신 버전으로 새로고침' });
  let latest = null;
  const show = () => {
    if (!latest) { status.textContent = '인터넷에 연결되면 최신 버전을 확인해요'; status.className = 'ver-status'; return; }
    const same = !isDev() && latest.sha === VERSION.sha;
    status.textContent = same ? '✓ 최신 버전이에요' : isDev() ? `배포된 최신: ${latest.label || latest.sha}` : `새 버전이 있어요: ${latest.label || latest.sha}${latest.builtAt ? ` (${latest.builtAt})` : ''}`;
    status.className = 'ver-status ' + (same ? 'ok' : 'new');
  };
  fetchLatestVersion().then((v) => { latest = v; show(); });
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = '확인 중…';
    latest = await fetchLatestVersion(); show();
    if (!latest) { btn.disabled = false; btn.textContent = '최신 버전으로 새로고침'; return toast('인터넷에 연결돼 있지 않아요'); }
    if (!isDev() && latest.sha === VERSION.sha) { btn.disabled = false; btn.textContent = '최신 버전으로 새로고침'; return toast(`이미 최신 버전이에요 (${VERSION.label || VERSION.sha})`); }
    btn.textContent = '새 버전으로 바꾸는 중…';
    await reloadToLatest();
  };
  return el('div', { class: 'ver-row' },
    el('div', {}, el('div', { class: 'ver-title' }, '앱 버전 ', el('b', { text: VERSION.label || VERSION.sha })), el('small', { text: VERSION.builtAt ? `${VERSION.builtAt} 빌드` : '개발 중인 버전' }), VERSION.label && VERSION.sha ? el('small', { class: 'ver-sha', text: `(${VERSION.sha})` }) : null, status),
    btn);
}
// 앱을 연 뒤 한 번, 새 버전이 올라와 있으면 알려 준다
async function checkVersionOnce() {
  if (isNative || isDev() || !navigator.onLine) return;
  const latest = await fetchLatestVersion();
  if (latest && latest.sha !== VERSION.sha) toast('새 버전이 나왔어요', 12000, { label: '새로고침', run: reloadToLatest });
}

// ───────────────────────── 백업 · 옮기기 ─────────────────────────
function backupBox() {
  const msg = el('p', { class: 'hint', style: 'margin:8px 0 0', 'aria-live': 'polite' });
  const say = (text, cls = '') => { msg.textContent = text; msg.className = ('hint ' + cls).trim(); };
  const out = el('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap' });
  const file = el('input', { type: 'file', hidden: true, id: 'backupFile' });
  let working = false;
  const run = async (fn) => {
    if (working) return;
    working = true;
    try { await fn(); } catch (e) { say('× ' + (e.message || e), 'err'); } finally { working = false; }
  };
  const make = () => run(async () => {
    out.replaceChildren(); say('백업 파일 만드는 중…');
    const r = await makeBackup((n, t) => say(`백업 파일 만드는 중… ${n} / ${t}`));
    if (!r.books) return say('아직 담은 책이 없어요');
    const d = new Date(), p = (x) => String(x).padStart(2, '0');
    const name = `독서아틀라스-백업-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.atlas`;
    const f = new File([r.blob], name, { type: 'application/octet-stream' });
    const url = URL.createObjectURL(r.blob); libUrls.push(url);
    say(`✓ 책 ${r.books}권 · 이미지 ${r.items}장 (${(r.blob.size / 1048576).toFixed(1)}MB)`, 'ok');
    out.append(...[
      el('button', { class: 'btn accent', id: 'backupShare', type: 'button', text: '파일로 저장·보내기', onclick: async () => {
        try {
          if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] });
          else out.querySelector('#backupDl').click();
        } catch (e) { if (e.name !== 'AbortError') say('× 보내지 못했어요: ' + (e.message || e), 'err'); }
      } }),
      isNative ? null : el('a', { class: 'btn sub', id: 'backupDl', href: url, download: name, text: '내려받기' }),
    ].filter(Boolean));
  });
  file.addEventListener('change', () => {
    const f = file.files[0]; file.value = '';
    if (f) run(async () => {
      out.replaceChildren(); say('백업 가져오는 중…');
      const r = await restoreBackup(f, (n, t) => say(`백업 가져오는 중… ${n} / ${t}권`));
      await renderLibrary();
      say(`✓ 새로 담은 책 ${r.added}권${r.merged ? ` · 이미 있어 합친 책 ${r.merged}권` : ''}`, 'ok');
    });
  });
  return el('div', { class: 'ai-box', id: 'backupBox' },
    el('h3', { class: 'menu-h', style: 'margin-top:0', text: '백업 · 다른 곳으로 옮기기' }),
    el('p', { class: 'hint', style: 'margin:0 0 8px', text: '폴더·책·사진·발췌를 파일 하나로 만들어요. 다른 기기나 아이폰 앱의 이 화면에서 ‘백업 가져오기’로 열면 그대로 들어와요. 조회 키와 삭제한 사진은 담지 않아요.' }),
    el('div', { class: 'row', style: 'flex-wrap:wrap' },
      el('button', { class: 'btn sub', id: 'backupMake', type: 'button', text: '백업 파일 만들기', onclick: make }),
      el('button', { class: 'btn sub', id: 'backupLoad', type: 'button', text: '백업 가져오기', onclick: () => file.click() })),
    file, msg, out);
}

// ───────────────────────── 기기 간 동기화(구글 드라이브) ─────────────────────────
// 설정 → 기기 간 동기화(I-grab과 같은 모양): 설명 · 계정 · 마지막 동기화 · 자동 · 지금 동기화(진행 막대) · 로그아웃
function syncPage() {
  const msg = el('p', { class: 'hint', style: 'margin:4px 2px 0;white-space:pre-line', 'aria-live': 'polite' });
  const say = (text, cls = '') => { msg.textContent = text; msg.className = ('hint ' + cls).trim(); };
  const cid = el('input', { type: 'text', value: builtInClientId() ? '' : getClientId(), placeholder: '….apps.googleusercontent.com', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': '구글 클라이언트 ID' });
  const cidWrap = builtInClientId() ? null : el('div', { style: 'margin-bottom:12px' },
    el('label', {}, isNative ? '구글 클라이언트 ID (아이폰용)' : '구글 클라이언트 ID (웹용)'), cid,
    el('p', { class: 'hint', style: 'margin:6px 0 0', text: '구글 클라우드에서 한 번만 만들어 넣어요. 비밀번호가 아닌 공개 값이에요.' }));
  const info = el('div');
  const acts = el('div', { class: 'set-group' });
  const foot = el('p', { class: 'hint set-foot' });
  let working = false, step = '';
  const run = async (fn) => {
    if (working || isSyncing()) return;
    working = true; say(''); paint();
    try { await fn(); } catch (e) {
      say('× ' + (e.message || e), 'err');
    } finally { working = false; step = ''; paint(); }
  };
  const syncNow = async () => {
    const r = await runSync((t) => { step = t; paint(); });
    if (r.remoteEmpty && !r.sent) return say('드라이브에 아직 받을 자료가 없어요. 다른 기기에서 같은 계정으로 앱을 열면, 이 기기도 저절로 받아요', 'ok');
    say(`✓ 맞췄어요 · 받은 것 ${r.got} · 보낸 것 ${r.sent}${r.removed ? ` · 지운 것 ${r.removed}` : ''}${r.warnings.length ? '\n' + r.warnings.join('\n') : ''}`, 'ok');
  };
  const login = () => run(async () => {
    if (cidWrap) setClientId(cid.value);
    if (!getClientId()) throw new Error('먼저 구글 클라이언트 ID를 넣어 주세요');
    step = '구글 로그인 창을 여는 중…'; paint();
    const token = await signIn();
    const email = await new Drive(token).about().catch(() => '');
    setSyncState({ enabled: true, email });
    await syncNow();
  });
  const line = (label, value) => el('div', { class: 'set-row static' }, el('span', { class: 'set-lb', text: label }), el('span', { class: 'set-val', text: value }));
  const paint = () => {
    const st = getSyncState();
    const busy = working || isSyncing();
    if (cidWrap) cidWrap.hidden = st.enabled;
    info.replaceChildren(...(st.enabled ? [setGroup(
      line('계정', st.email || '구글 계정'),
      line('마지막 동기화', agoText(st.lastAt)),
      line('자동으로', '열 때 · 켜 둔 동안 2분마다'))] : []));
    const main = el('button', { class: 'set-row set-act', type: 'button', id: st.enabled ? 'syncNow' : 'syncLogin', disabled: busy, onclick: st.enabled ? () => run(async () => {
      if (!(await currentToken())) { step = '로그인이 풀려 다시 로그인하는 중…'; paint(); await signIn(); }
      await syncNow();
    }) : login }, busy ? stepProgress(step || '동기화하는 중…') : el('span', { class: 'set-lb', text: st.enabled ? '지금 동기화' : '구글로 로그인' }));
    acts.replaceChildren(...[main, st.enabled ? el('button', { class: 'set-row set-out', type: 'button', id: 'syncOut', disabled: busy, text: '로그아웃', onclick: () => run(async () => {
      await signOut(); setSyncState({ enabled: false, email: '' }); say('로그아웃했어요. 이 기기 자료는 그대로 있어요');
    }) }) : null].filter(Boolean));
    foot.textContent = st.enabled ? '같은 것을 두 기기에서 고치면 더 늦게 고친 쪽이 남고, 한 기기에서 지운 것은 다른 기기에서도 지워져요.' : '로그인 창에는 앱 이름이 「Reading Atlas」로 보여요(영어 서재 · I-grab과 같은 로그인이에요).';
  };
  paint();
  preloadGsi();
  // 자동 동기화가 돌고 있으면 그 진행도 여기서 보이게, 끝나면 다시 그린다
  const alive = () => document.body.contains(acts);
  const onStep = (e) => { if (!alive()) return window.removeEventListener('atlas-sync-step', onStep); if (!working) { step = e.detail; paint(); } };
  const onDone = () => { if (!alive()) return window.removeEventListener('atlas-sync-done', onDone); if (!working) { step = ''; setTimeout(paint, 0); } };
  window.addEventListener('atlas-sync-step', onStep);
  window.addEventListener('atlas-sync-done', onDone);
  return [el('p', { class: 'hint', text: '구글로 로그인하면 폴더 · 책 · 사진 · 발췌를 내 구글 드라이브의 이 앱 전용 숨김 폴더에 두고 아이폰 · 아이패드 · PC끼리 맞춰요. 드라이브의 다른 파일은 볼 수 없어요.' }), cidWrap, info, acts, msg, foot];
}
// 앱을 열 때 · 다시 돌아올 때 · 켜 둔 동안 2분마다, 로그인이 살아 있으면 조용히 맞춘다
// 자동 동기화: 열거나 돌아왔을 때 바로(20초에 한 번까지), 켜 둔 동안 2분마다, 다 못 받았으면(다른 기기가 아직 올리는 중) 20초 뒤에 다시
let syncTried = 0, fastLeft = 15;
async function autoSync(opening = false) {
  const st = getSyncState();
  if (opening) fastLeft = 15;
  if (!st.enabled || isSyncing() || !navigator.onLine || document.visibilityState !== 'visible') return;
  const fast = !opening && fastLeft > 0 && st.last && st.last.warnings && st.last.warnings.length;
  if (Date.now() - Math.max(st.lastAt || 0, syncTried) < (opening || fast ? 20000 : 120000)) return;
  if (fast) fastLeft--;
  syncTried = Date.now();
  if (!(await currentToken())) return;
  try { await runSync((t) => window.dispatchEvent(new CustomEvent('atlas-sync-step', { detail: t }))); } catch (e) { console.warn('자동 동기화 실패', e); }
}
window.addEventListener('atlas-sync-done', async (e) => {
  const r = e.detail || {};
  if (!r.got && !r.removed) return;
  try {
    await renderLibrary();
    if (S.book && S.view !== 'library') {
      if (await DB.getBook(S.book.id)) await reloadItems();
      toast('다른 기기에서 바뀐 내용을 받았어요');
    }
  } catch (err) { console.warn(err); }
});

// 화면 색: 기기 설정 따라가기 · 밝게 · 어둡게 (누르면 바로 바뀐다)
function schemeBox() {
  const opts = [['system', '기기 따라가기'], ['light', '밝게'], ['dark', '어둡게']];
  const seg = el('div', { class: 'scheme-seg', role: 'group', 'aria-label': '화면 색' });
  const paint = () => seg.replaceChildren(...opts.map(([v, t]) => el('button', { type: 'button', text: t, 'aria-pressed': String(getScheme() === v), dataset: { scheme: v }, onclick: () => { setScheme(v); paint(); } })));
  paint();
  return el('div', { class: 'ai-box', id: 'schemeBox' },
    el('h3', { class: 'menu-h', style: 'margin-top:0', text: '화면 색' }),
    seg);
}

async function openSettings(page) {
  const field = (label, k, ph, help, link, linkText) => [
    el('label', {}, label),
    el('input', { type: 'text', value: S.keys[k] || '', placeholder: ph, autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': label, dataset: { key: k } }),
    el('p', { class: 'hint', style: 'margin:6px 0 0' }, help, ' ', el('a', { href: link, target: '_blank', rel: 'noopener', style: 'color:var(--accent);font-weight:700', text: linkText })),
  ];
  let est = '';
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); est = `사용 ${(e.usage / 1048576).toFixed(1)}MB / 한도 약 ${Math.round(e.quota / 1048576)}MB`; } } catch (e) { /* 무시 */ }
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  const box = el('div', {},
    ...field('카카오 도서 검색 REST API 키 (국내 책 · 추천)', 'kakao', '32자리 영문·숫자', '카카오 로그인 → 앱 만들기 → 앱 키 → REST API 키를 복사해 붙여넣어요.', 'https://developers.kakao.com/console/app', '카카오 개발자 콘솔 열기'),
    ...field('국립중앙도서관 ISBN 서지정보 인증키 (국내 책 · 목차·소개 포함)', 'nl', '인증키', '국립중앙도서관 회원가입 → Open API 인증키 신청 → 담당자 승인(시간이 걸릴 수 있어요) 순서예요.', 'https://www.nl.go.kr/NL/contents/N31101010000.do', 'Open API 이용안내 열기'),
    ...field('Google Books API 키 (선택)', 'google', 'AIza…', '없어도 되지만 공용 한도(429)에 걸리면 조회가 막혀요.', 'https://console.cloud.google.com/apis/library/books.googleapis.com', 'API 키 만들기'),
  );
  const ai = S.keys.ai || (S.keys.ai = { provider: 'gemini', key: '', model: '', baseUrl: '' });
  const aiSel = el('select', { 'aria-label': 'AI 서비스', class: 'ai-sel' }, ...AI_PROVIDERS.map((p) => el('option', { value: p.id, text: p.name, selected: ai.provider === p.id })));
  const aiKey = el('input', { type: 'password', value: ai.key || '', placeholder: 'AI 키', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'AI 키' });
  const aiModel = el('input', { type: 'text', value: ai.model || '', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'AI 모델' });
  const aiBase = el('input', { type: 'text', value: ai.baseUrl || '', placeholder: 'https://api.groq.com/openai/v1', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'AI 주소' });
  const aiBaseWrap = el('div', {}, el('label', {}, '주소 (OpenAI 호환)'), aiBase);
  const aiHint = el('p', { class: 'hint', style: 'margin:6px 0 0' });
  const aiResult = el('p', { class: 'hint', style: 'margin:8px 0 0', 'aria-live': 'polite' });
  const syncAi = () => {
    const pv = AI_PROVIDERS.find((x) => x.id === aiSel.value) || AI_PROVIDERS[0];
    aiBaseWrap.hidden = pv.id !== 'openai';
    aiModel.placeholder = pv.id === 'gemini' ? `${pv.model} (비워 두면 기본값)` : '모델 이름 (예: llama-3.3-70b-versatile)';
    aiHint.textContent = pv.hint;
  };
  aiSel.addEventListener('change', syncAi); syncAi();
  const readAi = () => ({ provider: aiSel.value, key: aiKey.value.trim(), model: aiModel.value.trim(), baseUrl: aiBase.value.trim() });
  const aiBox = el('div', { class: 'ai-box' },
    el('h3', { class: 'menu-h', style: 'margin-top:0', text: 'AI 분석 (선택)' }),
    el('p', { class: 'hint', style: 'margin:0 0 8px', text: '키를 넣으면 분석을 AI가 정리해요. 확인된 자료(찍은 페이지·메모·발췌·소개글)만 AI 서비스로 보내고, 항목마다 원문 인용을 받아 자료에 실제로 있는 것만 남겨요. 키는 이 기기에만 저장돼요. 무료 단계에서는 보낸 글이 서비스 개선에 쓰일 수 있어요.' }),
    el('label', {}, 'AI 서비스'), aiSel,
    el('label', {}, 'AI 키'), aiKey, aiHint,
    aiBaseWrap,
    el('label', {}, '모델'), aiModel,
    el('div', { class: 'row', style: 'margin-top:8px;align-items:center' },
      el('button', { class: 'btn sub', id: 'aiTest', text: '연결 시험', onclick: async () => {
        const cfg = readAi();
        if (!aiReady(cfg)) { aiResult.textContent = '키(와 주소·모델)를 먼저 넣어 주세요'; return; }
        aiResult.textContent = '시험하는 중…';
        try { await testAI(cfg); aiResult.textContent = '✓ 연결됐어요. 이제 분석을 AI로 만들어요'; aiResult.className = 'hint ok'; } catch (e) { aiResult.textContent = '× ' + (e.message || e); aiResult.className = 'hint err'; }
      } })),
    aiResult);
  const saveKeys = async () => {
    for (const i of box.querySelectorAll('input[data-key]')) S.keys[i.dataset.key] = i.value.trim();
    S.keys.ai = readAi();
    await DB.setMeta('keys', S.keys);
  };
  // 설정은 짧은 목록만 먼저 보여 주고, 누른 항목만 따로 연다(I-grab처럼). 키 · AI는 나올 때(‹ 설정 · 닫기) 저장한다
  const keyCount = ['kakao', 'nl', 'google'].filter((k) => S.keys[k]).length;
  const pages = {
    keys: () => setPage('도서 조회 키', [el('p', { class: 'hint', text: '키 없이는 Google Books(공용 한도)와 Open Library만 조회해서 한국어 책을 못 찾을 수 있어요. 키는 이 기기에만 저장되고, 책 조회를 요청할 때 해당 서비스로만 전송돼요.' }), box], saveKeys),
    ai: () => setPage('AI 분석', unhead(aiBox), saveKeys),
    scheme: () => setPage('화면 색', unhead(schemeBox())),
    backup: () => setPage('백업 · 옮기기', unhead(backupBox())),
    sync: () => setPage('기기 간 동기화', syncPage()),
    info: () => setPage('보관 공간 · 버전', [
      el('div', { class: 'note', text: isNative ? `보관 공간: ${est || '확인할 수 없어요'}\n자료는 이 아이폰의 앱 안에만 있어요. 앱을 지우면 함께 지워지니 동기화를 켜 두거나 가끔 백업 파일을 만들어 두세요.` : `보관 공간: ${est || '확인할 수 없어요'} · 자동 삭제 방지 ${persisted ? '켜짐' : '요청 중/미적용'}\n자료는 이 브라우저의 기기 저장소에만 있어요. Safari에서 오랫동안 안 열면 지워질 수 있으니 가끔 백업 파일을 만들어 두세요.`, style: 'white-space:pre-line' }),
      versionRow(),
    ]),
  };
  if (page && pages[page]) return pages[page]();
  const st = getSyncState();
  openSheet([
    el('h2', { text: '설정' }),
    setGroup(
      setRow('refresh', '기기 간 동기화', st.enabled ? `켜짐 · ${agoText(st.lastAt)}` : '꺼짐', pages.sync, 'setSync'),
      setRow('download', '백업 · 옮기기', null, pages.backup, 'setBackup')),
    setGroup(
      setRow('dark', '화면 색', SCHEME_LABEL[getScheme()] || '', pages.scheme, 'setScheme'),
      setRow('book', '도서 조회 키', keyCount ? `${keyCount}개` : '없음', pages.keys, 'setKeys'),
      ANALYSIS ? setRow('sparkle', 'AI 분석', aiReady(S.keys.ai || {}) ? '켜짐' : '꺼짐', pages.ai, 'setAi') : null),
    setGroup(setRow('folder', '보관 공간 · 버전', VERSION.label || VERSION.sha || '', pages.info, 'setInfo')),
  ]);
}

// ── 설정 화면 조각(아이폰 설정 · I-grab과 같은 모양) ──
const SCHEME_LABEL = { system: '기기 따라가기', light: '밝게', dark: '어둡게' };
function setRow(icon, label, value, onclick, id) {
  return el('button', { class: 'set-row', type: 'button', id, onclick },
    ico(icon, 'set-ic'), el('span', { class: 'set-lb', text: label }),
    value != null ? el('span', { class: 'set-val', text: value }) : null,
    el('span', { class: 'set-chev', 'aria-hidden': 'true', text: '›' }));
}
const setGroup = (...rows) => el('div', { class: 'set-group' }, ...rows.filter(Boolean));
/** 한 항목 화면: 위에 「‹ 설정」, 제목, 내용. 나올 때(뒤로 · 닫기) onLeave */
function setPage(title, body, onLeave) {
  let left = false;
  const leave = async () => { if (left) return; left = true; if (onLeave) await onLeave(); };
  const back = el('button', { class: 'set-back', type: 'button', id: 'setBack', text: '‹ 설정', onclick: async () => { await leave(); openSettings(); } });
  openSheet([back, el('h2', { text: title }), ...[].concat(body)], { onClose: leave });
}
/** 상자 안의 작은 제목은 화면 제목과 겹치니 뺀다 */
function unhead(box) { const h = box.querySelector(':scope > h3.menu-h'); if (h) h.remove(); box.classList.add('plain'); return box; }
function agoText(ms) {
  if (!ms) return '아직 안 함';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  return `${fmtDate(ms)} ${new Date(ms).toTimeString().slice(0, 5)}`;
}
/** 진행 글에 「12 / 31」이 있으면 글 + 숫자 + 막대로 그린다 */
function stepProgress(t) {
  const m = /(\d+)\s*\/\s*(\d+)\D*$/.exec(t || '');
  const text = m ? t.slice(0, m.index).replace(/[…\s]+$/, '') : (t || '동기화하는 중…');
  const wrap = el('span', { class: 'set-prog', role: 'status' }, el('span', { class: 'set-prog-top' }, el('span', { class: 'set-lb', text }), m ? el('span', { class: 'set-val', text: `${m[1]} / ${m[2]}` }) : null));
  if (m && +m[2] > 0) wrap.append(el('span', { class: 'set-bar' }, el('i', { style: `width:${Math.min(100, (+m[1] / +m[2]) * 100)}%` })));
  return wrap;
}

// ───────────────────────── 다운로드 · 공유 ─────────────────────────
async function itemPngBlob(it) {
  if (!(it.blob instanceof Blob) || !it.blob.size) throw new Error('이미지가 비어 있어요');
  if (it.blob.type === 'image/png') return it.blob;
  const bmp = await createImageBitmap(it.blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
  return canvasToBlob(c, 'image/png');
}
function itemFileName(it) { return `${safeFileName(S.book ? S.book.title : 'book')}-${safeFileName(itemLabel(it))}-${it.seq + 1}.png`; }
async function downloadItem(it) {
  try {
    const blob = await itemPngBlob(it);
    const a = el('a', { href: URL.createObjectURL(blob), download: itemFileName(it) });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    if (!isNative) toast('PNG로 저장했어요 (다운로드 폴더/파일 앱)');
  } catch (e) { toast('PNG를 만들지 못했어요: ' + (e.message || e)); }
}
// 고른 페이지들을 PDF 한 파일로 만들어 공유 (파일 앱에 저장도 여기서)
async function sharePdf(items) {
  if (!items.length || S.busy) return;
  setBusy(true);
  let file = null;
  try {
    toast(`PDF ${items.length}쪽을 만드는 중이에요`);
    const blobs = []; for (const it of items) blobs.push(await itemPngBlob(it));
    const title = S.book ? S.book.title : '독서 아틀라스';
    const pdf = await imagesToPdf(blobs, { title });
    const name = items.length === 1 ? itemFileName(items[0]).replace(/\.png$/, '.pdf') : `${safeFileName(title || 'book')}-${items.length}쪽.pdf`;
    file = new File([pdf], name, { type: 'application/pdf' });
  } catch (e) { toast('PDF를 만들지 못했어요: ' + (e.message || e)); }
  finally { setBusy(false); }
  if (!file) return;
  try { await shareFiles([file], { title: S.book ? S.book.title : '' }); }
  catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했어요: ' + (e.message || e)); }
}
async function shareItem(it) {
  try {
    const blob = await itemPngBlob(it);
    const file = new File([blob], itemFileName(it), { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: S.book ? S.book.title : '독서 아틀라스' });
    else { await downloadItem(it); }
  } catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했어요: ' + (e.message || e)); }
}

// ───────────────────────── 사진 추가 / 교체 ─────────────────────────
async function addPhotos(files, kind) {
  if (!S.book || !files.length || S.busy) return;
  setBusy(true);
  try {
    let n = 0, lastId = null;
    for (const f of files) {
      n++;
      showStatus({ kind: 'busy', title: '사진 저장 중…', sub: `${n} / ${files.length}장` });
      const canvas = await photoCanvas(f);
      const rec = await saveCanvasItem(S.book.id, canvas, { kind, meta: { from: kind === 'page' ? 'camera' : 'album', name: f.name || '' } });
      lastId = rec.id;
    }
    await reloadItems(lastId); renderStage();
    showStatus({ kind: 'ok', title: '보관 완료', sub: `‘${S.book.title}’에 사진 ${files.length}장을 추가했어요`, hideAfter: 4500, actions: [{ label: '문장 뽑기', main: true, fn: () => { hideStatus(); editPhoto(); } }] }); // 더 묻지 않는다: 방금 넣은 사진이 보이고, 이어서 찍거나 편집할 수 있다
    // 확대 보기에서 추가했다면 방금 추가한 사진을 그 자리에서 바로 보여 준다
  } catch (e) { showStatus({ kind: 'err', title: '사진을 저장하지 못했어요', sub: String(e.message || e) }); } finally { setBusy(false); }
}

// 보고 있는 사진을 오른쪽으로 90도 돌려 바로 저장한다
const canTurn = (it) => !!it && EDITABLE.includes(it.kind) && okBlob(it) && (it.kind !== 'cover' || isShot(it));
async function turnCurrent() {
  const it = currentItem();
  if (!canTurn(it) || S.busy || S.preview) return;
  setBusy(true);
  try {
    const c = rotateCanvas(await fileToCanvas(it.blob, 4096), 90);
    it.blob = await canvasToBlob(c, 'image/jpeg', 0.95); it.thumb = await makeThumb(c, 320); it.mime = 'image/jpeg'; it.w = c.width; it.h = c.height;
    it.rev = (it.rev || 0) + 1; it.meta = { ...(it.meta || {}) }; delete it.meta.ocrText; delete it.meta.ocrAt;
    await DB.putItem(it); dropUrls(it.id + ':');
    await reloadItems(it.id); renderStage();
  } catch (e) { toast('사진을 돌리지 못했어요: ' + (e.message || e)); } finally { setBusy(false); }
}

async function replaceCurrent(file) {
  const it = currentItem(); if (!it || !file) return;
  setBusy(true);
  try {
    showStatus({ kind: 'busy', title: '사진 저장 중…', sub: '같은 페이지에 원본 사진을 다시 넣는 중' });
    const canvas = await photoCanvas(file);
    it.blob = await canvasToJpeg(canvas); it.thumb = await makeThumb(canvas, 320); it.mime = 'image/jpeg'; it.w = canvas.width; it.h = canvas.height;
    it.status = 'ok'; it.rev = (it.rev || 0) + 1; it.meta = { ...(it.meta || {}), replaced: Date.now() };
    await DB.putItem(it);
    renderStage();
    showStatus({ kind: 'ok', title: '보관 완료', sub: '같은 자리에 원본 사진을 다시 넣었어요', hideAfter: 4000 });
  } catch (e) { showStatus({ kind: 'err', title: '사진을 다시 넣지 못했어요', sub: String(e.message || e) }); } finally { setBusy(false); }
}

async function ocrTextPhoto(file) {
  const ta = S.ocrTarget; if (!file || !ta) return;
  const prev = ta.value;
  ta.disabled = true; ta.value = prev + (prev ? '\n' : '') + '(글자를 읽는 중…)';
  setOcrProgress((m) => { if (m.status === 'recognizing text') ta.value = prev + (prev ? '\n' : '') + `(글자를 읽는 중… ${Math.round(m.progress * 100)}%)`; });
  try {
    const canvas = await photoCanvas(file);
    const text = await readTextBlock(canvas);
    ta.value = prev + (prev ? '\n' : '') + text;
    ta.dispatchEvent(new Event('input'));
    toast(text ? '글자를 읽어 넣었어요. 틀린 글자는 고쳐 주세요' : '글자를 읽지 못했어요');
  } catch (e) { ta.value = prev; toast('글자를 읽지 못했어요: ' + (e.message || e)); } finally { ta.disabled = false; }
}

function pulseCapture() { $('#rowNew').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 500 }); }

// ───────────────────────── 서재 (폴더 캐릭터 + 책 카드) · eReader와 같은 구조 ─────────────────────────
const INK = '#3a3330';
const FCOLORS = [['#fbdcbd', '#f4c698'], ['#ee8d63', '#df7448'], ['#86b8e2', '#6ea6d8'], ['#cdd48f', '#b9c277'], ['#bfbfbf', '#a6a6a6']];
const hashId = (id) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h; };
const SW = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
// 폴더 캐릭터: 색·표정은 id로 정해져 늘 같은 모습, 비면 졸고 책이 있으면 종이가 삐죽 나온다
function folderSvg(id, count) {
  const h = hashId(id), [front, back] = FCOLORS[h % FCOLORS.length], mood = (h >> 3) % 3, papers = Math.min(count, 3);
  const cx = 51, cy = 47;
  const face = count === 0
    ? `<g fill="none" ${SW} stroke-width="2.2"><path d="M${cx - 17} ${cy} q4 3.5 8 0"/><path d="M${cx + 9} ${cy} q4 3.5 8 0"/><ellipse cx="${cx}" cy="${cy + 8}" rx="3" ry="2" fill="${INK}" stroke="none"/></g>`
    : `<circle cx="${cx - 13}" cy="${cy}" r="2.5" fill="${INK}"/><circle cx="${cx + 13}" cy="${cy}" r="2.5" fill="${INK}"/>` +
      (mood === 0 ? `<path d="M${cx - 6} ${cy + 7} h12" fill="none" ${SW} stroke-width="2.2"/>` : mood === 1 ? `<path d="M${cx - 6} ${cy + 5} q6 6 12 0" fill="none" ${SW} stroke-width="2.2"/>` : `<ellipse cx="${cx}" cy="${cy + 7}" rx="5" ry="3.4" fill="#fff" ${SW} stroke-width="2"/>`);
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="94" rx="30" ry="3.6" fill="#000" opacity="0.08"/>
<path d="M38 72 V90 H47 M62 72 V90 H71" fill="none" ${SW}/>
${papers >= 1 ? `<rect x="50" y="3" width="18" height="22" rx="1.5" fill="#fff" transform="rotate(-7 59 14)" ${SW} stroke-width="2.2"/>` : ''}
${papers >= 2 ? `<rect x="64" y="5" width="18" height="22" rx="1.5" fill="#f4f1ea" transform="rotate(9 73 16)" ${SW} stroke-width="2.2"/>` : ''}
${papers >= 3 ? `<rect x="34" y="6" width="18" height="22" rx="1.5" fill="#fff" transform="rotate(-14 43 17)" ${SW} stroke-width="2.2"/>` : ''}
<path d="M10 22 a4 4 0 0 1 4 -4 H38 a4 4 0 0 1 3 1.4 L46 25 H88 a4 4 0 0 1 4 4 V72 H10 Z" fill="${back}" ${SW}/>
<path d="M10 30 a4 4 0 0 1 4 -4 H88 a4 4 0 0 1 4 4 V70 a4 4 0 0 1 -4 4 H14 a4 4 0 0 1 -4 -4 Z" fill="${front}" ${SW}/>
<path d="M10 50 q-7 3 -5 10 M92 50 q7 3 5 10" fill="none" ${SW}/>${face}
<circle cx="${cx - 22}" cy="${cy + 6}" r="4.2" fill="#e9a6c4" opacity="0.85"/><circle cx="${cx + 22}" cy="${cy + 6}" r="4.2" fill="#e9a6c4" opacity="0.85"/></svg>`;
}
const NEW_FOLDER_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="94" rx="30" ry="3.6" fill="#000" opacity="0.05"/><path d="M38 72 V90 H47 M62 72 V90 H71" fill="none" stroke="${INK}" stroke-opacity="0.45" stroke-width="2.4" stroke-dasharray="4 4" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 22 a4 4 0 0 1 4 -4 H38 a4 4 0 0 1 3 1.4 L46 25 H88 a4 4 0 0 1 4 4 V70 a4 4 0 0 1 -4 4 H14 a4 4 0 0 1 -4 -4 Z" fill="#fff" fill-opacity="0.6" stroke="${INK}" stroke-opacity="0.55" stroke-width="2.4" stroke-dasharray="5 4.5" stroke-linejoin="round"/><path d="M50 38 V62 M38 50 H62" stroke="${INK}" stroke-opacity="0.7" stroke-width="3.2" stroke-linecap="round"/></svg>`;
const svgEl = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };

const libUrls = [];
let libBooks = [], libFolders = []; // 서재에 지금 보이는 책 · 폴더(끌어 넣기에서 제목 · 폴더 이름을 찾는 데 쓴다)
const hashFolder = () => { const m = location.hash.match(/^#\/folder\/(.+)$/); return m ? decodeURIComponent(m[1]) : ''; };
const setHashFolder = (id) => { try { history.replaceState(null, '', id ? `#/folder/${encodeURIComponent(id)}` : location.pathname + location.search); } catch (e) { /* 무시 */ } };

function showView(v) {
  S.view = v;
  $('#library').hidden = v !== 'library';
  $('#bookView').hidden = v !== 'book';
  $('#app').dataset.view = v;
}

// 설정 단추는 제목 줄 오른쪽에 둔다(맨 위 한 줄을 혼자 차지하지 않게). 처음 한 번 잡아 두고 그릴 때마다 옮겨 붙인다
let SETTINGS_BTN = null;
async function renderLibrary() {
  const [books, folders] = await Promise.all([DB.listBooks(), DB.listFolders()]);
  if (S.openFolder && !folders.some((f) => f.id === S.openFolder)) { S.openFolder = ''; setHashFolder(''); }
  libUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const active = folders.find((f) => f.id === S.openFolder);
  const inFolder = (id) => books.filter((b) => b.folderId === id);
  const loose = books.filter((b) => !b.folderId || !folders.some((f) => f.id === b.folderId));
  const shown = active ? inFolder(active.id) : loose;
  libBooks = books; libFolders = folders;
  // 책이 없을 때는 가운데 빈 카드가 「책 추가」를 맡으므로 위 단추는 숨긴다(같은 단추가 겹치지 않게)
  const emptyCard = !shown.length && (!!active || !books.length);
  const add = !emptyCard ? el('button', { class: 'btn-main', id: 'btnAddBook', onclick: () => startCapture(), text: '책 추가' }) : null;
  SETTINGS_BTN = SETTINGS_BTN || $('#btnSettings');
  const actions = el('div', { class: 'lib-actions' }, add, SETTINGS_BTN);
  const parts = [];

  if (active) {
    parts.push(el('div', { class: 'folder-nav' },
      el('button', { id: 'folderBack', 'data-drop': '__root', onclick: () => enterFolder(''), 'aria-label': '서재로' }, svgEl('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>'), '서재'),
      el('div', { class: 'icons' },
        el('button', { id: 'folderRename', 'aria-label': '폴더 이름 바꾸기', onclick: () => renameFolder(active), icon: 'write' }),
        el('button', { id: 'folderDelete', class: 'del', 'aria-label': '폴더 지우기', onclick: () => removeFolder(active, inFolder(active.id).length), icon: 'trash' }))));
    const ttl = el('div', { class: 'ttl' }, svgEl(folderSvg(active.id, inFolder(active.id).length)), el('h1', { class: 'page-title', text: active.name }));
    parts.push(el('div', { class: 'lib-head' }, ttl, actions));
  } else {
    parts.push(el('div', { class: 'lib-head' }, el('h1', { class: 'page-title', text: '서재' }), actions));
    const grid = el('div', { class: 'folder-grid', id: 'folderGrid' });
    for (const f of folders) {
      const n = inFolder(f.id).length;
      grid.append(el('button', { class: 'folder-tile', 'data-folder': f.id, onclick: () => enterFolder(f.id) }, svgEl(folderSvg(f.id, n)), el('b', { text: f.name }), el('span', { text: `책 ${n}` })));
    }
    grid.append(el('button', { class: 'folder-tile new', id: 'folderNew', onclick: () => newFolder() }, svgEl(NEW_FOLDER_SVG), el('b', { text: '새 폴더' }), el('span', { text: '\u00a0' })));
    parts.push(grid);
    if (folders.length && loose.length) parts.push(el('h2', { class: 'sec-title', text: `폴더에 넣지 않은 책 ${loose.length}` }), el('p', { class: 'drag-hint', id: 'dragHint', text: '책 카드나 책등을 꾹 눌렀다가 위의 폴더로 끌어다 놓으면 폴더에 들어가요' }));
  }

  if (!shown.length) {
    parts.push(active
      ? el('button', { class: 'empty-card', id: 'folderEmpty', onclick: () => startCapture() }, svgEl(folderSvg(active.id, 0).replace('<svg ', '<svg style="width:96px;height:96px;display:block;margin:0 auto 4px" ')), el('b', { text: '이 폴더는 비어 있어요' }), '여기를 눌러 책을 바로 추가하거나, 서재 첫 화면에서 책 카드를 꾹 눌러 이 폴더로 끌어다 놓아요.', el('span', { class: 'pill-add', text: '＋ 책 추가' }))
      : (!books.length ? el('button', { class: 'empty-card', id: 'emptyAdd', onclick: () => startCapture() }, el('div', { class: 'big', icon: 'books' }), el('b', { text: '아직 책이 없어요' }), '여기를 눌러 표지나 뒷면 바코드를 찍어 보세요.', el('span', { class: 'pill-add', text: '＋ 책 추가' })) : ''));
  } else {
    const ul = el('ul', { class: 'book-list', id: 'bookList' });
    for (const b of shown) ul.append(await bookCard(b));
    parts.push(ul);
  }
  $('#libBody').replaceChildren(...parts.filter(Boolean));
}

// ───────────────────────── 사진 편집 · 발췌 ─────────────────────────
const EDITABLE = ['cover', 'photo', 'page', 'barcode'];
const canExtract = (it) => !!it && ['photo', 'page'].includes(it.kind) && it.blob instanceof Blob && it.blob.size > 0; // 문장을 뽑을 수 있는 책장 사진
async function addExcerpt(bookId, text, itemId = '', source = '') {
  const b = await DB.getBook(bookId);
  const id = uid();
  b.excerpts = [...(b.excerpts || []), { id, text, source: source || '', itemId, at: Date.now() }];
  await DB.putBook(b);
  if (S.book && S.book.id === bookId) S.book = await DB.getBook(bookId);
  return id;
}
async function editCurrent() {
  const it = currentItem();
  if (it && it.kind === 'card' && !S.busy && !S.preview) return editCard(it);
  if (it && it.kind === 'cover') return coverSheet();
  return editPhoto();
}
// 사진 편집: 자르기 · 형광펜 · 문장 추출
// 여러 장 편집: 표지·분석·카드처럼 사진 편집기로 열 수 없는 건 빼고, 사진을 한 장씩 차례로 연다
async function editMany(ids) {
  const list = ids.map((id) => S.items.find((x) => x.id === id)).filter((it) => it && it.kind !== 'cover' && EDITABLE.includes(it.kind) && it.blob instanceof Blob && it.blob.size);
  const skip = ids.length - list.length;
  if (!list.length) return toast('고른 것 중에 편집할 수 있는 사진이 없어요 · 표지와 분석 · 카드는 한 장씩 골라 편집해요');
  toast(`사진 ${list.length}장을 차례로 편집해요` + (skip ? ` · 표지·분석·카드 ${skip}장은 빼요` : ''));
  // 편집 화면 위 ‹ › 로 앞뒤 사진을 오가고, 저장하면 다음 사진으로 넘어간다. 뒤로(<)를 누르면 끝
  let n = 0;
  while (n >= 0 && n < list.length) {
    const i = S.items.findIndex((x) => x.id === list[n].id);
    if (i < 0) { n++; continue; }
    S.idx = i; renderStage(); scrollTrackTo(i, false);
    const r = await editPhoto([n + 1, list.length]);
    if (r && r.go) { n += r.go; continue; }
    if (r && r.saved && n < list.length - 1) { n++; continue; }
    break;
  }
}
async function editPhoto(step) {
  const it = currentItem();
  if (!it || S.busy || S.preview) return;
  if (!EDITABLE.includes(it.kind)) return toast('분석 이미지는 고칠 수 없어요');
  if (!(it.blob instanceof Blob) || !it.blob.size) return toast('이 사진 파일을 열 수 없어서 편집할 수 없어요');
  const bookId = S.book.id;
  setBusy(true);
  try {
    return await openEditor(it, {
      toast, step: Array.isArray(step) ? step : null,
      onExcerpt: (text, source) => addExcerpt(bookId, text, it.id, source),
      onCard: async (text, source) => { // 읽은 문장을 고친 뒤 발췌에 담는다. 바로 카드로 만들 수도 있다
        const r = await askExcerpt(String(text || '').replace(/\s*\n\s*/g, ' ').trim(), source);
        if (!r) return false;
        const id = await addExcerpt(bookId, r.text, it.id, r.source);
        if (r.card) return deckSheet(bookId, id, 'one', null, Array.isArray(step) ? `사진 ${step[0]}/${step[1]}` : null);
        const n = ((S.book && S.book.excerpts) || []).length;
        toast(`발췌에 담았어요 · 모두 ${n}개`, 4200, { label: '카드 만들기', run: () => deckSheet(bookId, id) });
        return false; // 같은 사진에서 문장을 더 뽑을 수 있게 편집 화면은 그대로 둔다
      },
      onSave: async (canvas, mode) => {
        if (mode === 'replace') {
          it.blob = await canvasToJpeg(canvas); it.thumb = await makeThumb(canvas, 320); it.mime = 'image/jpeg'; it.w = canvas.width; it.h = canvas.height;
          it.status = 'ok'; it.rev = (it.rev || 0) + 1;
          it.meta = { ...(it.meta || {}), edited: true }; delete it.meta.ocrText; delete it.meta.ocrAt;
          if (it.kind === 'cover') { delete it.meta.style; it.meta.from = 'photo'; it.bg = null; }
          await DB.putItem(it); dropUrls(it.id + ':');
          await reloadItems(it.id);
        } else {
          const rec = await saveCanvasItem(bookId, canvas, { kind: it.kind === 'cover' ? 'photo' : it.kind, meta: { from: 'edited', source: it.id } });
          await reloadItems(rec.id);
        }
        renderStage();
        toast(mode === 'replace' ? '편집한 사진으로 바꿨어요' : '편집한 사진을 새로 보관했어요');
      },
    });
  } catch (e) { toast('편집을 열지 못했어요: ' + (e.message || e)); } finally { setBusy(false); }
}
async function excerptsSheet(bookId, { pick = false } = {}) {
  const book = await DB.getBook(bookId);
  if (!book) return;
  const list = book.excerpts || [];
  if (pick) return excerptsPickSheet(bookId, list);
  const have = new Set((await DB.listItems(bookId)).map((x) => x.id));
  const deckIds = ((book.deck && book.deck.cards) || []).map((c) => c.itemId).filter((id) => id && have.has(id)); // 만들어 둔 카드 페이지
  const rows = list.length ? list.map((x, i) => el('div', { class: 'ex-item' },
    el('p', { class: 'ex-text', text: x.text, style: 'white-space:pre-line' }),
    x.source ? el('p', { class: 'ex-source' }, `— ${x.source} `, el('button', { class: 'ex-x', 'aria-label': '화자·출처 지우기', text: '✕', onclick: async () => {
      const b = await DB.getBook(bookId); b.excerpts = (b.excerpts || []).map((e) => (e.id === x.id ? { ...e, source: '' } : e)); await DB.putBook(b);
      if (S.book && S.book.id === bookId) S.book = await DB.getBook(bookId);
      excerptsSheet(bookId);
    } })) : null,
    el('div', { class: 'row' },
      el('button', { class: 'btn accent', icon: 'cards', text: '카드뉴스', onclick: () => deckSheet(bookId, x.id) }),
      el('button', { class: 'btn sub', text: '고치기', onclick: async () => {
        const t = await askText('발췌한 문장 고치기', x.text, '고친 글은 이 문장으로 만든 카드에도 다음에 저장할 때 반영돼요', { multi: true });
        if (t == null || !t.trim() || t.trim() === x.text) return excerptsSheet(bookId);
        const b = await DB.getBook(bookId); b.excerpts = (b.excerpts || []).map((e) => (e.id === x.id ? { ...e, text: t.trim() } : e)); await DB.putBook(b);
        if (S.book && S.book.id === bookId) S.book = await DB.getBook(bookId);
        toast('문장을 고쳤어요'); excerptsSheet(bookId);
      } }),
      el('button', { class: 'btn sub', text: '복사', onclick: async () => { try { await navigator.clipboard.writeText(x.source ? `${x.text}\n— ${x.source}` : x.text); toast('복사했어요'); } catch (e) { toast('복사하지 못했어요'); } } }),
      el('button', { class: 'btn sub', text: '삭제', onclick: async () => {
        const b = await DB.getBook(bookId); b.excerpts = (b.excerpts || []).filter((e) => e.id !== x.id); await DB.putBook(b);
        if (S.book && S.book.id === bookId) S.book = await DB.getBook(bookId);
        excerptsSheet(bookId);
      } })))) : [el('p', { class: 'hint', text: '아직 없어요. 책장을 찍고 ‘편집 → 문장 추출’을 누르면 읽은 문장이 여기에 모여요.' }),
    !$('#bookView').hidden && canExtract(currentItem()) ? el('button', { class: 'btn accent', style: 'width:100%', icon: 'scissors', text: '지금 보는 사진에서 문장 뽑기', onclick: () => { closeSheet(true); editPhoto(); } }) : null];
  openSheet([
    el('div', { class: 'ex-head' }, el('h2', { text: `발췌한 문장 (${list.length})` }), // 모아보기처럼 오른쪽 「선택」 → 여러 문장을 골라 카드 한 장으로
      list.length > 1 ? el('button', { class: 'pg-sel', 'aria-label': '여러 문장 골라 카드 한 장으로 만들기', text: '선택', onclick: () => excerptsSheet(bookId, { pick: true }) }) : null),
    el('p', { class: 'hint', text: ANALYSIS ? '분석을 만들 때 내가 넣은 자료로 쓰이고, PDF에도 담겨요.' : '카드로 만들 수 있고, PDF에도 담겨요.' }),
    list.length ? el('div', { class: 'row', style: 'margin:4px 0 10px' },
      el('button', { class: 'btn accent', style: 'flex:1.4', icon: 'cards', text: `카드뉴스 만들기 (${list.length + 2}장)`, onclick: () => deckSheet(bookId) }),
      deckIds.length ? el('button', { class: 'btn sub', style: 'flex:1', icon: 'insta', text: '인스타로', onclick: () => { closeSheet(true); instaSheet(bookId, { only: deckIds }); } }) : null) : null,
    ...rows,
    el('div', { class: 'row', style: 'margin-top:12px' },
      el('button', { class: 'btn accent', text: '＋ 직접 추가', onclick: async () => { const t = await askText('발췌할 문장', '', '책에서 기억하고 싶은 문장을 적어요'); if (t && t.trim()) { await addExcerpt(bookId, t.trim()); } excerptsSheet(bookId); } })),
  ]);
}

// 발췌 문장 여러 개를 골라 카드 한 장으로: 고른 문장을 목록 순서대로 이어 새 발췌로 담고, 그 카드를 카드 편집기에서 연다
function excerptsPickSheet(bookId, list) {
  const sel = new Set();
  const go = el('button', { class: 'btn accent', style: 'flex:1.6', icon: 'cards', disabled: true, text: '카드 한 장으로', onclick: async () => {
    const picked = list.filter((x) => sel.has(x.id));
    if (picked.length < 2) return;
    const text = picked.map((x) => String(x.text || '').trim()).filter(Boolean).join('\n');
    const source = [...new Set(picked.map((x) => String(x.source || '').trim()).filter(Boolean))].join(' · ');
    const id = await addExcerpt(bookId, text, '', source);
    closeSheet(true);
    deckSheet(bookId, id, 'one');
  } });
  const head = el('b', { text: '두 개 이상 골라 주세요' });
  const sync = () => { go.disabled = sel.size < 2; go.lastChild.textContent = sel.size >= 2 ? `${sel.size}개를 카드 한 장으로` : '카드 한 장으로'; head.textContent = sel.size ? `${sel.size}개 골랐어요` : '두 개 이상 골라 주세요'; };
  openSheet([
    el('div', { class: 'ex-head' }, el('h2', { text: '카드 한 장에 넣을 문장' }), el('button', { class: 'pg-sel', text: '취소', onclick: () => excerptsSheet(bookId) })),
    el('p', { class: 'hint' }, head, ' · 고른 문장은 목록 순서대로 이어져요'),
    ...list.map((x) => {
      const row = el('button', { class: 'ex-item ex-pick', 'aria-pressed': 'false', onclick: () => {
        sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id);
        const on = sel.has(x.id); row.classList.toggle('on', on); row.setAttribute('aria-pressed', String(on)); sync();
      } }, el('i', { class: 'pg-check', 'aria-hidden': 'true' }), el('p', { class: 'ex-text', text: x.text, style: 'white-space:pre-line' }), x.source ? el('p', { class: 'ex-source', text: `— ${x.source}` }) : null);
      return row;
    }),
    el('div', { class: 'row ex-pickbar' }, go),
  ]);
}

// ───────────────────────── 인스타그램으로 보내기 (스토리·릴스·피드) ─────────────────────────
async function instaSheet(bookId, { only = null, pre = null } = {}) { // pre: 이 화면에서 쓰던 AI 인사이트 (가져온 글 · 고른 것)
  const book = await DB.getBook(bookId);
  if (!book) return;
  const all = (await DB.listItems(bookId)).filter((x) => x.blob instanceof Blob && x.blob.size);
  if (!all.length) return toast('보낼 이미지가 없어요');
  let handle = '', fmt = 'story';
  try { handle = (await DB.getMeta('igHandle', '')) || ''; fmt = (await DB.getMeta('igFormat', 'story')) || 'story'; } catch (e) { /* 기본값 */ }
  if (!IG_FORMATS.some((f) => f.id === fmt)) fmt = 'story';
  const byId = new Map(all.map((x) => [x.id, x]));
  const sel = new Set((only || []).filter((id) => byId.has(id))); // 누른 순서가 그대로 올라가는 순서
  const urls = [];
  const grid = el('div', { class: 'ig-grid' });
  const count = el('p', { class: 'hint', style: 'margin:8px 0' });
  const fmtRow = el('div', { class: 'card-chips' });
  // 릴스: 한 장이 머무는 시간 (글을 읽을 수 있게 기본 6초)
  const PERS = [4000, 6000, 8000];
  let per = 6000;
  try { per = +(await DB.getMeta('igPer', 6000)) || 6000; } catch (e) { /* 기본값 */ }
  if (!PERS.includes(per)) per = 6000;
  const perRow = el('div', { class: 'card-chips' });
  const drawPer = () => { perRow.hidden = fmt !== 'reel'; perRow.replaceChildren(...PERS.map((v) => el('button', { class: 'chip' + (v === per ? ' on' : ''), 'aria-pressed': String(v === per), onclick: () => { per = v; drawPer(); } }, `한 장 ${v / 1000}초`))); };
  const tiles = all.map((it) => {
    const u = URL.createObjectURL(it.thumb instanceof Blob && it.thumb.size ? it.thumb : it.blob); urls.push(u);
    // 아이폰은 여러 장을 빠르게 연달아 누르면 click을 빠뜨려서, 손을 뗄 때 바로 고른다 (click은 키보드·음성 안내용)
    let up = -1e9, at = null; // at: 손을 댄 자리 (움직였으면 화면을 민 것이라 고르지 않는다)
    const pick = () => { if (sel.has(it.id)) sel.delete(it.id); else sel.add(it.id); drawGrid(); };
    return el('button', { class: 'ig-tile', 'data-id': it.id, onpointerdown: (e) => { at = [e.clientX, e.clientY]; }, onpointercancel: () => { at = null; }, onpointerup: (e) => { const moved = !at || Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10; at = null; if (e.button || moved) return; up = performance.now(); pick(); }, onclick: () => { if (performance.now() - up > 700) pick(); } },
      el('img', { src: u, alt: '' }), el('span', { class: 'ig-n' }), el('small', { text: itemLabel(it) }));
  });
  grid.append(...tiles);
  const drawGrid = () => {
    const order = [...sel];
    for (const t of tiles) { const n = order.indexOf(t.dataset.id) + 1; t.classList.toggle('on', n > 0); t.setAttribute('aria-pressed', String(n > 0)); t.querySelector('.ig-n').textContent = n || ''; }
    count.textContent = sel.size ? `${sel.size}장 · 번호 순서대로 올라가요` : '올리고 싶은 순서대로 눌러 주세요';
    drawCheck();
  };
  // 올리기 전 점검: 정해진 규칙으로만 살핀다(저작권 판단이 아님). 책장 사진은 빼고 공개용으로 만들 수 있다
  const checkBox = el('div', { class: 'ins-box', id: 'igCheck' });
  const drawCheck = () => {
    const chosen = [...sel].map((id) => byId.get(id)).filter(Boolean);
    checkBox.hidden = !chosen.length;
    if (!chosen.length) return;
    const list = shareCheck(book, chosen), pages = chosen.filter((x) => x.kind === 'page' || x.kind === 'photo');
    checkBox.replaceChildren(el('b', { text: '올리기 전에 한 번 보기' }), el('small', { text: '앱이 정해진 규칙으로 살펴본 것이에요. 저작권 · 법률 판단은 아니에요.' }),
      ...list.map((c) => el('p', { class: 'ins-check' + (c.lv === 'warn' ? ' warn' : '') }, el('i', { text: c.lv === 'warn' ? '!' : '✓' }), el('span', { text: c.text }))),
      ...(pages.length && pages.length < chosen.length ? [el('button', { class: 'btn sub', style: 'margin-top:4px', text: '공개용: 책장 사진 빼기', onclick: () => { pages.forEach((x) => sel.delete(x.id)); drawGrid(); } })] : []));
  };
  const drawFmt = () => fmtRow.replaceChildren(...IG_FORMATS.map((f) => el('button', { class: 'chip' + (f.id === fmt ? ' on' : ''), 'data-fmt': f.id, onclick: () => { fmt = f.id; drawFmt(); drawPer(); } }, `${f.name} `, el('small', { text: f.sub }))));
  drawGrid(); drawFmt(); drawPer();
  const idIn = el('input', { type: 'text', class: 'card-source', value: handle, placeholder: '인스타그램 아이디 (예: reading_atlas)', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': '인스타그램 아이디' });
  const mark = el('input', { type: 'checkbox', id: 'igMark', checked: true });
  const fill = el('input', { type: 'checkbox', id: 'igFill' });
  // 표지 꾸미기: 색 배경 위에 책을 놓은 모양 (표지 이미지에만)
  let cv = { style: '', bg: '', line: '' };
  try { cv = { ...cv, ...((await DB.getMeta('igCover', {})) || {}) }; } catch (e) { /* 기본값 */ }
  const hasCover = all.some((x) => x.kind === 'cover');
  const cvRow = el('div', { class: 'card-chips', id: 'igCoverStyle' }), bgRow = el('div', { class: 'card-chips ig-bgs' });
  const lineIn = el('textarea', { class: 'card-source', rows: '2', placeholder: '표지 아래에 넣을 한 줄 (예: 상대의 긴장을 낮추는 말은 관계의 온도를 바꾼다.)', 'aria-label': '표지 아래 문장' });
  lineIn.value = cv.line || '';
  lineIn.addEventListener('input', () => { cv.line = lineIn.value; });
  const drawCv = () => {
    cvRow.replaceChildren(...COVER_STYLES.map(([k, n]) => el('button', { class: 'chip' + (k === cv.style ? ' on' : ''), onclick: () => { cv.style = k; drawCv(); } }, n)));
    bgRow.replaceChildren(el('button', { class: 'chip' + (!cv.bg ? ' on' : ''), onclick: () => { cv.bg = ''; drawCv(); } }, '표지 색'),
      ...COVER_BGS.map((c) => el('button', { class: 'ig-bg' + (c === cv.bg ? ' on' : ''), style: `background:${c}`, 'aria-label': `배경 ${c}`, onclick: () => { cv.bg = c; drawCv(); } })));
    bgRow.hidden = !cv.style; lineIn.hidden = cv.style !== 'title';
  };
  drawCv();
  // AI 인사이트 만들기: 이미지를 만들기 전에 이 화면에서도 쓴다 (릴스는 만드는 데 오래 걸려 다음 화면까지 가야 보이면 놓친다). 가져온 글은 다음 화면의 게시글 칸으로 넘긴다
  let preCap = (pre && pre.text) || '', preState = (pre && pre.panel) || null, preSaved = false;
  const PRE_NOTE = '가져온 글은 「만들기」를 누르면 다음 화면의 게시글 내용에 들어가요.';
  const preNote = el('p', { class: 'hint', style: 'margin:8px 0 0', 'aria-live': 'polite', hidden: !preCap, text: PRE_NOTE });
  const savePre = () => { preSaved = true; return saveDraft({ bookId, pre: true, ids: [...sel], text: preCap, panel: preState }); };
  const aiBox = aiPanel({ book, ids: [...sel], state: preState, save: savePre, capHint: PRE_NOTE,
    setCap: (t) => { preCap = t; preNote.hidden = false; if (preSaved) savePre(); return true; },
    onState: (p) => { preState = p; if (preSaved) savePre(); },
    onCards: async (cards) => { await clearDraft(); closeSheet(true); aiBox.cleanup(); deckSheet(book.id, null, 'one', null, null, { extra: cards }); } });
  const aiWrap = el('div', { id: 'igAiWrap', hidden: !pre });
  aiWrap.append(aiBox);
  const aiLabel = el('span', { text: 'AI 인사이트 만들기' });
  const aiToggle = el('button', { class: 'btn', id: 'igAiOpen', style: 'width:100%;justify-content:center', icon: 'sparkle', 'aria-expanded': String(!!pre), onclick: () => {
    aiWrap.hidden = !aiWrap.hidden; aiToggle.setAttribute('aria-expanded', String(!aiWrap.hidden)); aiLabel.textContent = aiWrap.hidden ? 'AI 인사이트 만들기' : 'AI 인사이트 만들기 접기';
    if (!aiWrap.hidden) aiWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } }, aiLabel);
  if (pre) aiLabel.textContent = 'AI 인사이트 만들기 접기';
  const status = el('p', { class: 'hint', style: 'margin:10px 0 0', 'aria-live': 'polite' });
  let stop = false, building = false;
  const make = async () => {
    if (building) return;
    const chosen = [...sel].map((id) => byId.get(id));
    if (!chosen.length) return toast('보낼 이미지를 골라 주세요');
    building = true; stop = false;
    const h = cleanHandle(idIn.value);
    try { await DB.setMeta('igHandle', h); await DB.setMeta('igFormat', fmt); await DB.setMeta('igCover', cv); await DB.setMeta('igPer', per); } catch (e) { /* 무시 */ }
    const f = IG_FORMATS.find((x) => x.id === fmt);
    makeBtn.disabled = true; makeBtn.textContent = '만드는 중…';
    const files = []; let canvases = [];
    // 게시글 내용: 이미지를 만드는 동안 함께 쓴다 (AI 키가 있으면 본문까지)
    let lastNo = 0; try { lastNo = +(await DB.getMeta('igPostNo', 0)) || 0; } catch (e) { /* 처음 */ }
    const cap = { no: lastNo + 1, book, core: [], connect: [], tags: [], err: '', text: captionForItems(book, chosen), ids: [...sel] }; // text: AI 인사이트 카드면 그 인사이트로 쓴 캡션
    const capP = !cap.text && !preCap && aiReady(S.keys.ai) ? aiCaption(S.keys.ai, book, captionSource(book, chosen)).then((r) => Object.assign(cap, r), (e) => { cap.err = e.message || String(e); }) : Promise.resolve();
    try {
      for (let i = 0; i < chosen.length; i++) {
        status.textContent = `이미지 ${i + 1} / ${chosen.length} 만드는 중…`;
        const c = await renderSlide(chosen[i], { w: f.w, h: f.h, handle: mark.checked ? h : '', book, fill: fill.checked, cover: cv });
        if (fmt === 'reel') canvases.push(c);
        else files.push(await slideFile(c, `${safeFileName(book.title || 'book')}-${f.name}-${String(i + 1).padStart(2, '0')}.jpg`));
      }
      if (fmt === 'reel') {
        status.textContent = `영상을 녹화하는 중… (약 ${Math.ceil((canvases.length * per) / 1000)}초 · 이 화면을 켜 두세요)`;
        const stopBtn = el('button', { class: 'btn sub', text: '중단', onclick: () => { stop = true; } });
        status.append(' ', stopBtn);
        const r = await buildReel(canvases, { perSlide: per, shouldStop: () => stop, onProgress: (p) => { status.firstChild.textContent = `영상을 녹화하는 중… ${Math.round(p * 100)}% (이 화면을 켜 두세요) `; } });
        files.push(new File([r.blob], `${safeFileName(book.title || 'book')}-릴스.${r.ext}`, { type: r.mime }));
      }
      if (stop) { building = false; makeBtn.disabled = false; makeBtn.textContent = '다시 만들기'; status.textContent = '중단했어요'; return; }
      status.textContent = '게시글 내용 쓰는 중…'; await capP;
      window.__igResult = { fmt, files: files.map((x) => ({ name: x.name, type: x.type, size: x.size })), handle: h };
      aiBox.cleanup();
      instaReady(book, files, f, h, () => instaSheet(bookId, { only: [...sel], pre: preCap || preState ? { text: preCap, panel: preState } : null }), { ...cap, src: captionSource(book, chosen) }, null, preCap || preState ? { text: preCap, panel: preState } : null);
    } catch (e) {
      building = false; makeBtn.disabled = false; makeBtn.textContent = '만들기';
      status.textContent = '만들지 못했어요: ' + (e.message || e);
    }
  };
  const makeBtn = el('button', { class: 'btn accent', id: 'igMake', text: '만들기', onclick: make });
  openSheet([
    el('h2', { text: '인스타그램으로 보내기' }),
    el('p', { class: 'hint', text: '누른 순서가 인스타에 올라가는 순서예요.' }),
    grid, count,
    el('div', { class: 'row', style: 'margin:0 0 6px' },
      el('button', { class: 'btn sub', text: '전체 선택', onclick: () => { all.forEach((x) => sel.add(x.id)); drawGrid(); } }),
      el('button', { class: 'btn sub', text: '선택 해제', onclick: () => { sel.clear(); drawGrid(); } })),
    el('h3', { class: 'menu-h', text: '비율 (모두 한 번에 바뀌어요)' }), fmtRow, perRow,
    el('label', { class: 'ig-check', for: 'igFill' }, fill, ' 사진을 여백 없이 꽉 채우기 (가장자리가 잘려요)'),
    ...(hasCover ? [el('h3', { class: 'menu-h', text: '책 표지 꾸미기' }), cvRow, bgRow, lineIn] : []),
    el('h3', { class: 'menu-h', text: '내 인스타그램 아이디 (선택)' }), idIn,
    el('label', { class: 'ig-check', for: 'igMark' }, mark, ' 이미지 아래쪽에 @아이디 넣기'),
    checkBox,
    el('h3', { class: 'menu-h', text: 'AI로 게시글 쓰기 (선택)' }),
    el('p', { class: 'hint', style: 'margin:0 0 8px', text: 'ChatGPT · Claude로 게시글 · 카드뉴스 내용을 만들어 가져와요. 이미지를 만들기 전에 해 두면 다음 화면의 게시글에 들어가요.' }),
    aiToggle, aiWrap, preNote,
    el('div', { class: 'row', style: 'margin-top:14px' }, makeBtn), status,
  ], { onClose: () => { aiBox.cleanup(); if (preSaved) clearDraft(); } });
}
// 다 만든 뒤: 공유 버튼은 사용자가 누른 직후에 공유 창을 열어야 해서(아이폰 규칙) 한 단계 더 둔다
function instaReady(book, files, f, handle, back, cap, draft = null, pre = null) { // pre: 앞 화면에서 미리 가져온 AI 인사이트 글 · 고른 것 // draft: ChatGPT · Claude에 다녀오는 사이 앱이 다시 시작됐을 때 이어 여는 임시 저장
  const isVideo = files[0] && files[0].type.startsWith('video/');
  const prevUrl = URL.createObjectURL(files[0]); libUrls.push(prevUrl);
  const media = isVideo ? el('video', { src: prevUrl, class: 'ig-prev', controls: true, playsinline: true, muted: true, loop: true }) : el('img', { src: prevUrl, class: 'ig-prev', alt: '' });
  // 게시글 내용 (가이드 형식). 공유하기를 누르면 먼저 복사해 두어, 인스타그램 문구 칸에 붙여넣기만 하면 된다
  const noIn = el('input', { type: 'number', class: 'card-source ig-no', min: '0', inputmode: 'numeric', value: String(cap.no), 'aria-label': '게시물 번호' });
  const capTa = el('textarea', { class: 'card-source ig-cap', rows: '12', 'aria-label': '게시글 내용', spellcheck: 'false' });
  const capNote = el('p', { class: 'hint', style: 'margin:6px 0 0', 'aria-live': 'polite' });
  // autoText: 앱이 마지막으로 채운 글. 지금 글이 이것과 다르면 사용자가 손으로 고친 글이다(null 이면 고친 글로 본다)
  let autoText = '';
  const edited = () => !!capTa.value.trim() && (autoText === null || capTa.value.trim() !== autoText.trim());
  const fill = () => { capTa.value = cap.text || buildCaption({ ...cap, no: noIn.value }); autoText = capTa.value; };
  fill();
  if (draft) { if (draft.no != null) noIn.value = String(draft.no); if (typeof draft.text === 'string') { capTa.value = draft.text; autoText = draft.edited ? null : draft.text; } }
  // 작업 임시 저장: 이미지는 처음 한 번, 글 · 번호 · AI 결과 고르기는 바뀔 때마다
  let panelState = (draft && draft.panel) || (pre && pre.panel) || null, saveT = 0;
  const persist = () => saveDraft({ bookId: book.id, fmt: f.id, handle, ids: cap.ids || (draft && draft.ids) || [], capText: cap.text || null, no: noIn.value, text: capTa.value, edited: edited(), panel: panelState });
  const persistSoon = () => { clearTimeout(saveT); saveT = setTimeout(persist, 600); };
  if (!draft) saveDraftFiles(files).then(persist);
  capTa.addEventListener('input', persistSoon);
  noIn.addEventListener('input', () => { const mine = edited(); capTa.value = capTa.value.replace(/^READING ATLAS\. \d*/, buildCaption({ ...cap, no: noIn.value }).split('\n')[0]); if (!mine) autoText = capTa.value; persistSoon(); });
  if (!draft && pre && pre.text) { capTa.value = cap.text ? pre.text : pre.text.replace(/^READING ATLAS\.[^\n]*/, buildCaption({ ...cap, no: noIn.value }).split('\n')[0]); autoText = capTa.value; }
  capNote.textContent = !draft && pre && pre.text ? '앞 화면에서 가져온 AI 결과로 채웠어요. 고쳐서 써도 돼요.' : cap.text ? 'AI 인사이트로 만든 캡션이에요. 고쳐서 써도 돼요.' : cap.err ? `AI가 본문을 쓰지 못했어요 (${cap.err}). 본문은 직접 적어 주세요.` : cap.core.length ? 'AI가 쓴 본문이에요. 고쳐서 써도 돼요.' : '현재 이용 중인 ChatGPT 또는 Claude에서 인사이트를 생성하고 가져올 수 있습니다. 별도의 API 키가 필요하지 않습니다.';
  const panel = aiPanel({ book, ids: cap.ids || (draft && draft.ids) || [], state: panelState, save: persist,
    setCap: (t, { quiet = false } = {}) => {
      const next = cap.text ? t : t.replace(/^READING ATLAS\.[^\n]*/, buildCaption({ ...cap, no: noIn.value }).split('\n')[0]);
      if (edited() && capTa.value.trim() !== next.trim() && (quiet || !confirm('쓰던 게시글이 있어요.\n가져온 내용으로 바꿀까요? 지금 글은 사라져요.'))) return false;
      capTa.value = next; autoText = next; capNote.textContent = '가져온 결과로 채웠어요. 고쳐서 써도 돼요.'; persistSoon(); return true;
    },
    onState: (p) => { panelState = p; persistSoon(); },
    onCards: async (cards) => { clearTimeout(saveT); await clearDraft(); closeSheet(true); panel.cleanup(); deckSheet(book.id, null, 'one', null, null, { extra: cards }); } });
  const copyCap = async (quiet) => {
    try { await navigator.clipboard.writeText(capTa.value); await DB.setMeta('igPostNo', +noIn.value || cap.no); if (!quiet) toast('게시글 내용을 복사했어요'); return true; }
    catch (e) { if (!quiet) toast('복사하지 못했어요'); return false; }
  };
  const again = aiReady(S.keys.ai) ? el('button', { class: 'btn sub', icon: 'sparkle', text: 'AI로 다시 쓰기', onclick: async (e) => {
    const b = e.currentTarget; b.disabled = true; capNote.textContent = 'AI가 쓰는 중…';
    try { Object.assign(cap, await aiCaption(S.keys.ai, book, cap.src), { err: '', text: '' }); fill(); capNote.textContent = 'AI가 새로 썼어요. 고쳐서 써도 돼요.'; }
    catch (err) { capNote.textContent = '쓰지 못했어요: ' + (err.message || err); }
    b.disabled = false;
  } }) : null;
  openSheet([
    el('h2', { text: '보낼 준비가 됐어요' }),
    el('p', { class: 'hint', text: isVideo ? `릴스 영상 1개 (${(files[0].size / 1048576).toFixed(1)}MB)` : `${f.name} 이미지 ${files.length}장 (${f.w}×${f.h})` }),
    el('div', { class: 'ig-prev-wrap' }, media),
    el('div', { class: 'row', style: 'margin-top:12px;flex-wrap:wrap' },
      el('button', { class: 'btn accent', id: 'igShare', icon: 'share', text: isNative ? '공유하기' : '공유 창 열기 (Instagram 선택)', onclick: async () => {
        try {
          const copied = await copyCap(true);
          const r = await shareFiles(files, { title: book.title || '' });
          toast(r === 'shared' ? (copied ? '게시글 내용은 복사해 뒀어요. 인스타 문구 칸에 붙여넣기 하세요' : '공유 창을 닫았어요') : '파일로 내려받았어요. 인스타그램에서 사진·영상을 골라 올려 주세요');
        } catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했어요: ' + (e.message || e)); }
      } }),
      isNative ? null : el('a', { class: 'btn', id: 'igOpen', href: handle ? `https://www.instagram.com/${handle}/` : 'https://www.instagram.com/', target: '_blank', rel: 'noopener', icon: 'insta', text: '인스타그램 열기' }),
      el('button', { class: 'btn sub', text: '다시 고르기', onclick: () => { clearDraft(); panel.cleanup(); back(); } })),
    el('p', { class: 'hint', style: 'margin-top:10px', text: '공유 창에서 Instagram → 스토리 / 릴스 / 피드를 고르면 돼요. 인스타그램 앱이 공유 창에 안 보이면 ‘더 보기’에서 켜 주세요.' }),
    panel,
    el('h3', { class: 'menu-h', text: '게시글 내용 (공유하기를 누르면 복사돼요)' }),
    el('label', { class: 'ig-norow', hidden: !!cap.text }, '게시물 번호', noIn), // AI 인사이트 캡션은 정해진 첫 줄(READING ATLAS.)을 쓴다
    capTa, capNote,
    el('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap' }, el('button', { class: 'btn', icon: 'copy', text: '내용 복사', onclick: () => copyCap(false) }), again),
  ], { onClose: () => { clearTimeout(saveT); clearDraft(); panel.cleanup(); } }); // 사용자가 닫으면 임시 저장도 지운다
  // 공유 창은 「공유하기」를 눌렀을 때만 연다: 저절로 뜨면 아래의 ‘AI 인사이트 만들기’와 게시글 칸을 가린다. ‘인스타그램 열기’(사진 없이 인스타만 여는 링크)는 공유로 잘못 누르기 쉬워 앱에서는 뺐다
}

// ───────────────────────── 카드뉴스 (발췌한 문장 → 페이지) ─────────────────────────
// 카드뉴스 묶음: 표지 · 발췌 문장마다 한 장 · 마무리 카드를 한 화면에서 꾸미고, 저장하면 카드마다 페이지 한 장으로 담는다
// 카드 페이지 하나의 묶음 속 이름: 묶음에서 만든 카드는 그 이름, 예전 한 장짜리 카드는 'item:페이지id'
const cardKeyOf = (it) => { const m = it.meta || {}; return m.from === 'deck' && m.key ? m.key : 'item:' + it.id; };
// 카드 편집기에 올릴 카드 목록: 책에 이미 있는 카드 페이지 전부(페이지 순서대로) + 아직 카드가 없는 발췌 문장
function deckCardsOf(book, items) {
  const exs = book.excerpts || [], exById = new Map(exs.map((x) => [x.id, x]));
  const out = [], seen = new Set(), texts = new Set();
  for (const it of items) {
    if (it.kind !== 'card') continue;
    const m = it.meta || {}; let key = cardKeyOf(it);
    if (seen.has(key)) key = 'item:' + it.id;
    if (seen.has(key)) continue;
    const kind = key === 'intro' ? 'intro' : key === 'cover' ? 'cover' : key === 'end' ? 'end' : 'quote';
    const ex = exById.get(key), text = String((ex && ex.text) || m.text || '').trim();
    if (kind === 'quote' && !text) continue; // 글이 없는 카드는 이 편집기로 고칠 수 없다
    seen.add(key); if (text) texts.add(text);
    out.push({ key, kind, text, source: (ex && ex.source) || m.source || '', itemId: it.id, hasBg: it.bg instanceof Blob && it.bg.size > 0, ph: (m.deck && m.deck.ph) || null });
  }
  if (!out.length) return null; // 카드가 하나도 없으면 편집기가 표지 + 발췌 + 끝 카드로 새로 만든다
  const hid = new Set((book.deck && book.deck.hidden) || []); // 편집기에서 뺀 문장 카드는 다시 넣지 않는다
  const fresh = exs.filter((x) => !seen.has(x.id) && !hid.has(x.id) && !texts.has(String(x.text || '').trim())).map((x) => ({ key: x.id, kind: 'quote', text: x.text, source: x.source || '' }));
  const endAt = out.findIndex((c) => c.kind === 'end');
  out.splice(endAt < 0 ? out.length : endAt, 0, ...fresh);
  const ia = out.findIndex((c) => c.kind === 'intro'); if (ia > 0) out.unshift(...out.splice(ia, 1)); // 첫 화면 카드는 늘 맨 앞
  return out;
}
// 첫 화면 사진 틀의 「앱 사진」: 모든 책의 사진(표지·찍은 사진·페이지)과 만든 카드. 작은 그림만
async function appPhotoList(bookId) {
  const books = (await DB.listBooks()).sort((a, b) => (a.id === bookId ? -1 : b.id === bookId ? 1 : (b.createdAt || 0) - (a.createdAt || 0)));
  const out = [];
  for (const b of books) for (const x of await DB.listItems(b.id)) {
    if (!(x.blob instanceof Blob && x.blob.size)) continue;
    const card = x.kind === 'card';
    if (card && cardKeyOf(x) === 'intro') continue; // 첫 화면 자기 자신은 칸에 넣지 않는다
    if (card || ['cover', 'photo', 'page', 'barcode'].includes(x.kind)) out.push({ id: x.id, bookId: b.id, card, thumb: x.thumb instanceof Blob && x.thumb.size ? x.thumb : x.blob });
  }
  return out;
}
async function deckSheet(bookId, startKey = null, mode = startKey ? 'one' : 'all', focus = null, from = null, { addIntro = false, extra = null } = {}) {
  const book = await DB.getBook(bookId);
  if (!book) return;
  const items = await DB.listItems(bookId);
  const coverIt = items.find((x) => x.kind === 'cover' && x.blob instanceof Blob && x.blob.size);
  const coverPhoto = coverIt ? coverPhotoOf(coverIt) : null; // 꾸민 표지(카드)를 또 넣지 않고 그 안의 진짜 표지 사진만
  let handle = '';
  try { handle = cleanHandle((await DB.getMeta('igHandle', '')) || ''); } catch (e) { /* 없음 */ }
  let no = 1;
  try { const all = (await DB.listBooks()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); no = Math.max(1, all.findIndex((b) => b.id === bookId) + 1); } catch (e) { /* 1 */ }
  let cards = deckCardsOf(book, items);
  if (extra && extra.length) { // AI 인사이트에서 고른 카드: 카드 묶음 끝 카드 앞에 더하고, 고른 카드만 편집한다 (처음이면 표지 · 인사이트 · 끝 카드로)
    const have = new Set((cards || []).map((c) => c.key)), add = extra.filter((c) => !have.has(c.key));
    if (!cards) cards = [{ key: 'cover', kind: 'cover' }, ...add, { key: 'end', kind: 'end' }];
    else { const endAt = cards.findIndex((c) => c.kind === 'end'); cards.splice(endAt < 0 ? cards.length : endAt, 0, ...add); }
    focus = extra.map((c) => c.key); startKey = focus[0]; mode = 'one';
  }
  if (cards && startKey && !cards.some((c) => c.key === startKey)) { // 발췌 문장으로 열었는데 그 문장 카드가 예전 카드로 있으면 그 카드로
    const ex = (book.excerpts || []).find((x) => x.id === startKey), t = ex && String(ex.text || '').trim();
    const hit = t && cards.find((c) => c.text === t); if (hit) startKey = hit.key;
  }
  closeSheet(true);
  const r = await openDeckEditor({
    book, excerpts: book.excerpts || [], cards, saved: book.deck || null, startKey, mode, handle, no, toast, focus, from, addIntro, startTool: addIntro ? 'intro' : null,
    itemBlob: async (id) => { const it = await DB.getItem(id); return it && it.blob instanceof Blob && it.blob.size ? it.blob : null; }, appPhotos: () => appPhotoList(bookId),
    startView: mode === 'all' && !startKey ? 'grid' : null, // 카드 전체 편집은 모아 보기에서 골라 시작한다
    photoOf: async (id) => { try { const it = await DB.getItem(id); return it && it.bg instanceof Blob ? it.bg : null; } catch (e) { return null; } },
    bookPhotos: await bookPhotoList(bookId), coverBlob: coverPhoto,
  });
  if (!r) return false;
  setBusy(true);
  let firstId = null;
  const savedIds = [];
  try {
    for (let i = 0; i < r.cards.length; i++) {
      const c = r.cards[i];
      const canvas = await r.render(i);
      const blob = await canvasToJpeg(canvas), thumb = await makeThumb(canvas, 320);
      const meta = { from: 'deck', key: c.key, text: c.text, source: c.source, deck: c.spec };
      let it = c.itemId ? await DB.getItem(c.itemId) : null;
      if (it && it.bookId === bookId) {
        Object.assign(it, { blob, thumb, mime: blob.type, w: canvas.width, h: canvas.height, bg: c.bgBlob || null, status: 'ok', rev: (it.rev || 0) + 1, meta: { ...(it.meta || {}), ...meta } });
        await DB.putItem(it); dropUrls(it.id + ':');
      } else it = await DB.addItem(bookId, { kind: 'card', blob, thumb, bg: c.bgBlob || null, w: canvas.width, h: canvas.height, mime: blob.type, meta });
      r.deck.cards[i].itemId = it.id; savedIds.push(it.id);
      if (!firstId) firstId = it.id;
    }
    // 첫 화면 사진 틀에 앨범·카메라로 새로 넣은 사진은 이 책의 사진으로 저장하고, 틀에는 그 사진의 번호만 남긴다
    for (const dc of r.deck.cards || []) {
      if (!Array.isArray(dc.ph)) continue;
      for (let k = 0; k < dc.ph.length; k++) {
        const e = dc.ph[k];
        if (!e || typeof e !== 'object' || !(e.file instanceof Blob)) { if (e && typeof e === 'object') dc.ph[k] = e.c ? { c: e.c } : null; continue; } // 색으로 채운 칸은 그대로
        const rec = await saveCanvasItem(bookId, await photoCanvas(e.file), { kind: 'photo', meta: { from: 'album', name: e.file.name || '', for: 'intro' } });
        dc.ph[k] = rec.id;
      }
    }
    for (const id of r.removed || []) { if (savedIds.includes(id)) continue; try { await DB.trashItem(id); dropUrls(id); } catch (e) { /* 이미 없음 */ } } // 편집기에서 뺀 카드(첫 화면)는 휴지통으로
    const b = await DB.getBook(bookId); b.deck = r.deck;
    // 카드에서 고친 글은 발췌한 문장에도 반영
    const byKey = new Map(r.cards.map((c) => [c.key, c]));
    b.excerpts = (b.excerpts || []).map((e) => { const c = byKey.get(e.id); return c && c.kind === 'quote' && (c.text !== e.text || (c.source || '') !== (e.source || '')) ? { ...e, text: c.text, source: c.source || '' } : e; });
    await DB.putBook(b);
  } catch (e) { toast('카드를 저장하지 못했어요: ' + (e.message || e)); return false; } finally { setBusy(false); }
  if (S.book && S.book.id === bookId) { S.book = await DB.getBook(bookId); await reloadItems(firstId); renderStage(); }
  if (r.after && r.after.insta) { const want = new Set(r.after.insta), ids = r.cards.map((c, i) => (want.has(c.key) ? savedIds[i] : null)).filter(Boolean); if (ids.length) { instaSheet(bookId, { only: ids }); return true; } }
  const sendIds = extra && extra.length ? r.cards.map((c, i) => (extra.some((x) => x.key === c.key) ? savedIds[i] : null)).filter(Boolean) : savedIds; // 인사이트로 만든 카드면 그 카드만 골라 둔다
  toast(`카드 ${r.cards.length}장을 저장했어요`, 5200, { label: '인스타로 보내기', run: () => instaSheet(bookId, { only: sendIds }) });
  return true;
}
async function cardSheet(bookId, text, { back = false, source = '', onExcerpt = null, reextract = false } = {}) {
  const book = await DB.getBook(bookId);
  if (!book) return false;
  let style = { ...DEFAULT_CARD };
  try { style = { ...style, ...(await DB.getMeta('cardStyle', {})) }; } catch (e) { /* 기본값 */ }
  delete style.photo; delete style.usePhoto;
  // 책에 표지 테마·색이 있으면 카드뉴스도 같은 색으로 시작한다
  const bcol = bookColors(book);
  if (bcol) {
    const th = THEME_BY_ID[bcol.theme];
    style = { ...style, color: bcol.c1, color2: bcol.c2 || '', accent: bcol.accent, tid: bcol.theme, ...(th ? { theme: th.bg } : {}) };
  }
  closeSheet(true);
  const r = await openCardEditor({ book, text, source, style, onExcerpt, canReextract: reextract, bookPhotos: await bookPhotoList(bookId), toast });
  if (!r) { if (back) excerptsSheet(bookId); return false; }
  try { const keep = { ...r.style }; delete keep.photo; delete keep.usePhoto; delete keep.fontPct; delete keep.inkColor; delete keep.seed; delete keep.marks; await DB.setMeta('cardStyle', keep); } catch (e) { /* 무시 */ }
  const rec = await saveCardItem(bookId, r);
  if (S.book && S.book.id === bookId) { await reloadItems(rec.id); renderStage(); }
  toast('카드뉴스를 페이지로 추가했어요');
  return true;
}
// 카드 편집기에서 고를 수 있는 이 책의 사진(표지·찍은 사진·페이지)
async function bookPhotoList(bookId) {
  try { return (await DB.listItems(bookId)).filter((x) => ['cover', 'photo', 'page', 'barcode'].includes(x.kind) && x.blob instanceof Blob && x.blob.size).map((x) => ({ id: x.id, blob: x.blob, thumb: x.thumb })); } catch (e) { return []; }
}
async function saveCardItem(bookId, r) {
  const blob = await canvasToJpeg(r.canvas);
  const thumb = await makeThumb(r.canvas, 320);
  return DB.addItem(bookId, { kind: 'card', blob, thumb, bg: r.bgBlob || null, w: r.canvas.width, h: r.canvas.height, mime: blob.type, meta: { from: 'excerpt', text: r.text, source: r.source, style: r.style } });
}
// 이미 만든 카드뉴스 다시 고치기: 같은 편집기가 저장된 글·색·사진 배경 그대로 열린다
async function editCard(it) {
  const bookId = S.book.id;
  const m = it.meta || {};
  // 묶음에서 만든 카드도, 예전 한 장짜리 카드도 같은 카드 편집기에서 그 카드를 연다
  if (m.from === 'deck' || String(m.text || '').trim()) return deckSheet(bookId, cardKeyOf(it), 'one');
  setBusy(true);
  let r;
  try {
    r = await openCardEditor({ book: S.book, text: m.text || '', source: m.source || '', style: m.style || {}, bgBlob: it.bg || null, bookPhotos: await bookPhotoList(bookId), editing: true, toast });
  } finally { setBusy(false); }
  if (!r) return;
  if (r.action === 'update') {
    it.blob = await canvasToJpeg(r.canvas); it.thumb = await makeThumb(r.canvas, 320); it.mime = it.blob.type; it.w = r.canvas.width; it.h = r.canvas.height;
    it.bg = r.bgBlob || null; it.status = 'ok'; it.rev = (it.rev || 0) + 1;
    it.meta = { ...m, from: 'excerpt', text: r.text, source: r.source, style: r.style, edited: true };
    await DB.putItem(it); dropUrls(it.id + ':');
    await reloadItems(it.id); renderStage();
    toast('카드를 고쳐서 저장했어요');
  } else {
    const rec = await saveCardItem(bookId, r);
    await reloadItems(rec.id); renderStage();
    toast('새 카드로 추가했어요');
  }
}

// ───────────────────────── 표지 바꾸기 · 편집 ─────────────────────────
const coverItem = () => { const it = currentItem(); return it && it.kind === 'cover' ? it : S.items.find((x) => x.kind === 'cover') || null; };
const okBlob = (it) => !!it && it.blob instanceof Blob && it.blob.size > 0;
// 표지 자리의 진짜 책 사진: 꾸민 표지면 그 안에 넣었던 사진, 찍은 사진이면 그대로, 앱이 그린 표지면 없음
const coverPhotoOf = (it) => { const m = (it && it.meta) || {}; return m.from === 'design' ? (it.bg instanceof Blob && it.bg.size ? it.bg : null) : (isShot(it) ? it.blob : null); };
const isShot = (it) => okBlob(it) && !(it.meta && (it.meta.from === 'generated-card' || it.meta.from === 'design' || it.meta.style)); // 앱이 그린 표지가 아니라 사진인 표지

// 표지로 할 수 있는 일: 다시 찍기 · 앨범에서 고르기 · 글씨와 배경 편집 · (사진이면) 자르기
function coverSheet() {
  if (!S.book || S.busy || S.preview) return;
  const it = coverItem();
  const item = (key, label, sub, fn, ic) => el('button', { class: 'menu-item', 'data-cover': key, onclick: () => { closeSheet(true); fn(); } }, el('span', {}, el('b', { icon: ic, text: label }), el('small', { text: sub })));
  openSheet([
    el('h2', { text: '표지' }),
    el('div', { class: 'menu-list' },
      item('shoot', '다시 찍기', '새로 찍은 사진으로 표지를 바꿔요', () => $('#inReshoot').click(), 'camera'),
      item('album', '앨범에서 고르기', '갖고 있는 사진으로 표지를 바꿔요', () => openAlbum($('#inCoverAlbum'), (f) => reshootCover(f[0])), 'photo'),
      item('fetch', '책 정보에서 표지 가져오기', '도서 검색에서 찾은 표지 그림으로 바꿔요', () => fetchPublicCover(), 'refresh'),
      item('design', '표지 꾸미기', '카드 편집기에서 테마 · 색 · 사진을 골라요', () => designCover(), 'design'),
      canRestoreCover(it) ? item('restore', '원래 표지로 되돌리기', '꾸미기 전의 표지 사진으로 돌아가요', () => restoreCover(), 'undo') : null,
      isShot(it) ? item('crop', '자르기 · 형광펜', '사진에서 표지만 남기고 잘라요', () => { goTo(S.items.indexOf(it)); editPhoto(); }, 'crop') : null),
  ]);
}
// 꾸민 표지를 걷어 내고 그 안에 넣었던 표지 사진으로 돌아간다. 꾸민 모양(deck)은 남겨 두어, 다시 꾸미기를 열면 이어서 고칠 수 있다
const canRestoreCover = (it) => !!it && it.meta && it.meta.from === 'design' && it.bg instanceof Blob && it.bg.size > 0;
async function restoreCover() {
  const it = coverItem();
  if (!S.book || S.busy || !canRestoreCover(it)) return;
  setBusy(true);
  try {
    const c = await fileToCanvas(it.bg, 2200);
    it.blob = it.bg; it.thumb = await makeThumb(c, 320); it.mime = it.bg.type || 'image/jpeg'; it.w = c.width; it.h = c.height;
    it.meta = { from: 'photo', lastDeck: it.meta.deck || null }; it.bg = null; it.status = 'ok'; it.rev = (it.rev || 0) + 1;
    await DB.putItem(it); dropUrls(it.id + ':');
    await reloadItems(it.id); renderStage();
    toast('원래 표지로 되돌렸어요');
  } catch (e) { toast('되돌리지 못했어요: ' + (e.message || e)); } finally { setBusy(false); }
}
// 바꾸기 전의 표지 사진은 ‘삭제한 사진’에 남겨 두어 되돌릴 수 있게 한다
async function keepOldCover(it) {
  if (!isShot(it)) return;
  const rec = await DB.addItem(it.bookId, { kind: 'cover', blob: it.blob, thumb: it.thumb, w: it.w, h: it.h, mime: it.mime, meta: { ...(it.meta || {}) } });
  await DB.trashItem(rec.id);
}
// 표지 자리에 그림을 넣는다. 표지가 없던 책이면 맨 앞에 새로 만든다
async function putCover(it, canvas, meta, bg = null) {
  const bookId = S.book.id;
  if (!it) {
    const first = S.items[0];
    it = await saveCanvasItem(bookId, canvas, { kind: 'cover', meta });
    if (first) it.seq = first.seq - 1;
  } else {
    await keepOldCover(it);
    it.blob = await canvasToJpeg(canvas); it.thumb = await makeThumb(canvas, 320); it.mime = it.blob.type; it.w = canvas.width; it.h = canvas.height;
  }
  it.meta = meta; it.bg = bg; it.status = 'ok'; it.rev = (it.rev || 0) + 1;
  await DB.putItem(it); dropUrls(it.id + ':');
  await reloadItems(it.id); renderStage();
  return it;
}
// 책 정보를 다시 조회해, 거기서 알려 준 표지 그림으로 표지를 바꾼다. ISBN이 없는 책은 제목으로 찾은 후보에서 고르게 한다
async function fetchPublicCover() {
  const b = S.book;
  if (!b || S.busy) return;
  const fail = (errors) => showStatus({ kind: 'err', title: '표지 그림을 찾지 못했어요', sub: (errSummary(errors) || '도서 정보에 표지 그림이 없어요. 「다시 찍기」나 「앨범에서 고르기」로 넣을 수 있어요') + keyHint(), actions: keyActions() });
  const use = async (url, errors) => {
    const c = await coverCanvasFrom(url);
    if (!c) return fail(errors);
    const old = coverItem(), kept = isShot(old); // 사진이던 표지만 ‘삭제한 사진’에 남는다
    await putCover(old, c, { from: 'public-cover' });
    if (url !== b.cover) { b.cover = url; await DB.putBook(b); S.book = await DB.getBook(b.id); }
    showStatus({ kind: 'ok', title: '표지를 가져왔어요', sub: kept ? '앞의 표지 사진은 메뉴 → 삭제한 사진에 30일 동안 남아 있어요' : '도서 정보에 있는 표지 그림으로 바꿨어요', hideAfter: 6000 });
  };
  setBusy(true);
  try {
    showStatus({ kind: 'busy', title: '표지 찾는 중…', sub: '책 정보를 다시 받아 표지 그림을 가져와요' });
    if (b.isbn) {
      let found = null, errors = [];
      try { const r = await lookupByIsbn(b.isbn, { keys: S.keys }); found = r.book; errors = r.errors || []; } catch (e) { /* 저장해 둔 주소로 */ }
      return await use((found && found.cover) || b.cover || '', errors);
    }
    const sr = await searchCandidates([b.title], { keys: S.keys });
    const withCover = sr.candidates.filter((c) => c.cover).slice(0, 6);
    if (!withCover.length) return b.cover ? await use(b.cover, sr.errors) : fail(sr.errors);
    hideStatus(); setBusy(false);
    openSheet([
      el('h2', { text: '이 책이 맞나요?' }),
      el('p', { class: 'hint', text: `‘${b.title}’에 해당하는 책을 골라 주세요. 고른 책의 표지 그림을 가져와요.` }),
      el('div', { class: 'list' }, withCover.map((c) => candRow(c, { onPick: async (cand) => {
        closeSheet(true); setBusy(true);
        try { showStatus({ kind: 'busy', title: '표지 가져오는 중…' }); await use(cand.cover, sr.errors); }
        catch (e) { showStatus({ kind: 'err', title: '표지를 바꾸지 못했어요', sub: String(e.message || e) }); }
        finally { setBusy(false); }
      } }))),
    ]);
  } catch (e) { showStatus({ kind: 'err', title: '표지를 바꾸지 못했어요', sub: String(e.message || e) }); }
  finally { setBusy(false); }
}
async function reshootCover(file) {
  if (!S.book || !file || S.busy) return;
  setBusy(true);
  try {
    showStatus({ kind: 'busy', title: '표지 바꾸는 중…' });
    await putCover(coverItem(), await photoCanvas(file), { from: 'photo' });
    hideStatus();
  } catch (e) { return showStatus({ kind: 'err', title: '표지를 바꾸지 못했어요', sub: String(e.message || e) }); } finally { setBusy(false); }
  openSheet([
    el('h2', { text: '표지를 바꿨어요' }),
    el('p', { class: 'menu-note', text: '앞의 표지 사진은 메뉴 → 삭제한 사진에 30일 동안 남아 있어요.' }),
    el('div', { class: 'menu-list' },
      el('button', { class: 'menu-item', 'data-cover': 'keep', onclick: () => closeSheet(true) }, el('span', {}, el('b', { icon: 'check', text: '이대로 쓰기' }))),
      el('button', { class: 'menu-item', 'data-cover': 'crop', onclick: () => { closeSheet(true); editPhoto(); } }, el('span', {}, el('b', { icon: 'crop', text: '자르기' }), el('small', { text: '사진에서 표지만 남겨요' }))),
      el('button', { class: 'menu-item', 'data-cover': 'design', onclick: () => { closeSheet(true); designCover(); } }, el('span', {}, el('b', { icon: 'design', text: '글씨 넣기' }), el('small', { text: '사진 위에 제목을 얹어요' })))),
  ]);
}
// 카드 편집기를 표지 모드로 연다. 꾸민 표지는 글 · 색 · 배경이 저장돼 있어 다시 고칠 수 있다
async function designCover() { // 표지 꾸미기도 카드 편집기와 같은 화면에서 한다
  if (!S.book || S.busy) return;
  const it = coverItem(), m = (it && it.meta) || {}, b = S.book;
  const photo = it ? coverPhotoOf(it) : null; // 꾸민 표지 안에 놓일 진짜 표지 사진
  setBusy(true);
  let r;
  try {
    r = await openDeckEditor({ book: b, only: 'cover', saved: m.deck || m.lastDeck || null, coverBlob: photo, no: 1, toast, bookPhotos: await bookPhotoList(b.id),
      photoOf: async () => (m.deck && it.bg instanceof Blob ? it.bg : null) });
  } finally { setBusy(false); }
  if (!r) return;
  setBusy(true);
  try {
    const canvas = await r.render(0);
    await putCover(it, canvas, { from: 'design', deck: r.deck }, photo || null);
    toast('표지를 저장했어요');
  } catch (e) { toast('표지를 저장하지 못했어요: ' + (e.message || e)); } finally { setBusy(false); }
}

// ───────────────────────── PDF로 내보내기 ─────────────────────────
async function exportSheet(bookId) {
  const book = await DB.getBook(bookId);
  if (!book) return;
  const items = await DB.listItems(bookId);
  const photos = items.filter((x) => PAGE_KINDS.includes(x.kind));
  const needOcr = photos.filter((x) => !(x.meta && typeof x.meta.ocrText === 'string')).length;
  const has = (v) => (v && String(v).trim() ? '✓' : '—');
  openSheet([
    el('h2', { text: 'PDF로 저장' }),
    el('p', { class: 'hint', text: `‘${book.title}’에 모은 자료를 한 파일로 묶어요.` }),
    el('ul', { class: 'pdf-list' },
      el('li', { text: `${has(book.title)} 책 정보 (제목·저자·출판사·ISBN)` }),
      el('li', { text: `${has(book.description)} 책 소개 · ${(book.toc || []).length ? '✓' : '—'} 목차 · ${has(book.notes)} 내 메모` }),
      el('li', { text: `${photos.length ? '✓' : '—'} 찍은 페이지 사진 ${photos.length}장${needOcr ? ` (글자를 아직 안 읽은 ${needOcr}장은 같이 읽어 담아요)` : ''}` }),
      el('li', { text: `이미지 전체 ${items.length}장` })),
    el('div', { class: 'row', style: 'margin-top:14px' },
      el('button', { class: 'btn accent', id: 'pdfGo', text: 'PDF 만들기', onclick: () => runExport(book.id) })),
  ]);
}
async function runExport(bookId) {
  if (S.busy) return;
  closeSheet(true); setBusy(true);
  try {
    const book = await DB.getBook(bookId);
    let items = await DB.listItems(bookId);
    await ocrItems(items, 'PDF에 글자도 함께 담아요');
    items = await DB.listItems(bookId);
    const res = await exportBookPdf(book, items, (t) => showStatus({ kind: 'busy', title: 'PDF 만드는 중…', sub: t }));
    hideStatus();
    const name = `${safeFileName(book.title || 'book')}-독서정리.pdf`;
    const url = URL.createObjectURL(res.blob); libUrls.push(url);
    const file = new File([res.blob], name, { type: 'application/pdf' });
    const mb = (res.blob.size / 1048576).toFixed(1);
    openSheet([
      el('h2', { text: 'PDF가 준비됐어요' }),
      el('p', { class: 'hint', text: `${res.pages}쪽 · ${mb}MB (정리 ${res.infoPages}쪽 + 이미지 ${res.pages - res.infoPages}장)${res.skipped ? ` · 읽지 못한 이미지 ${res.skipped}장 제외` : ''}` }),
      el('div', { class: 'row', style: 'margin-top:12px;flex-wrap:wrap' },
        el('a', { class: 'btn accent', id: 'pdfDl', href: url, download: name, icon: 'download', text: 'PDF 내려받기' }),
        el('button', { class: 'btn', id: 'pdfShare', icon: 'share', text: '파일 앱·공유', onclick: async () => {
          try {
            if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: book.title });
            else toast('이 브라우저는 공유를 지원하지 않아요. ‘PDF 내려받기’를 눌러 주세요');
          } catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했어요: ' + (e.message || e)); }
        } })),
    ]);
    window.__lastPdf = { name, size: res.blob.size, pages: res.pages, blob: res.blob };
  } catch (e) { showStatus({ kind: 'err', title: 'PDF를 만들지 못했어요', sub: String(e.message || e) }); } finally { setBusy(false); }
}

async function bookCard(b) {
  const [cnt, first] = await Promise.all([DB.countItems(b.id), DB.firstItem(b.id)]);
  const th = el('div', { class: 'th' }, ico('bookshut'));
  const src = first && (first.thumb || first.blob);
  if (src instanceof Blob && src.size) {
    const u = URL.createObjectURL(src); libUrls.push(u);
    const img = el('img', { src: u, alt: '' }); img.onerror = () => img.remove();
    th.replaceChildren(img);
  }
  const bcol = bookColors(b);
  const li = el('li', { class: 'book-card' + (bcol ? ' colored' : ''), 'data-book': b.id },
    el('button', { class: 'hit', 'aria-label': b.title, onclick: () => openBookFromLibrary(b.id) }),
    th,
    el('div', {}, el('small', { text: `${fmtDate(b.createdAt)} 추가${(b.authors || [])[0] ? ' · ' + b.authors[0] : ''}` }), el('h3', { text: b.title }), el('span', { class: 'cnt', text: `이미지 ${cnt}장` })),
    el('button', { class: 'more', 'aria-label': `${b.title} 더 보기`, onclick: (e) => { e.stopPropagation(); bookCardMenu(b, e.currentTarget); }, text: '⋯' }));
  if (bcol) { li.style.setProperty('--bc', bcol.accent); li.style.setProperty('--bc1', bcol.c1); li.style.setProperty('--bc2', bcol.c2 || bcol.c1); }
  return li;
}

function enterFolder(id) { S.openFolder = id; setHashFolder(id); renderLibrary(); $('#libBody').scrollTop = 0; }

async function newFolder(moveBookId) {
  const name = await askText('새 폴더 이름', '', '예: 소설, 경영, 읽는 중');
  if (!name) return null;
  const f = DB.newFolderRecord(name);
  await DB.putFolder(f);
  if (moveBookId) await DB.patchBook(moveBookId, { folderId: f.id });
  await renderLibrary();
  return f;
}
async function renameFolder(f) {
  const name = await askText('폴더 이름', f.name);
  if (!name) return;
  await DB.putFolder({ ...f, name });
  renderLibrary();
}
async function removeFolder(f, n) {
  if (!confirm(`「${f.name}」 폴더를 지울까요?\n${n ? `안에 있는 책 ${n}권은 지워지지 않고 서재 첫 화면으로 나와요.` : '비어 있는 폴더예요.'}`)) return;
  await DB.deleteFolder(f.id);
  enterFolder('');
}

// 책을 폴더로 옮기는 시트 (책 카드 ⋯ · 책 화면 ⋯ 에서 공통)
async function moveSheet(book, done) {
  const folders = await DB.listFolders();
  const pick = async (folderId) => { closeSheet(true); await DB.patchBook(book.id, { folderId }); if (done) await done(); if (S.view === 'library') renderLibrary(); };
  openSheet([
    el('h2', { text: '폴더로 이동' }),
    el('p', { class: 'hint', text: `「${book.title}」을(를) 담을 폴더를 골라요.` }),
    el('div', { class: 'list' },
      ...folders.map((f) => el('button', { class: 'menu-item', 'data-folder': f.id, onclick: () => pick(f.id) }, el('span', {}, el('b', { icon: 'folder', text: f.name + (f.id === book.folderId ? '  ✓' : '') })))),
      book.folderId ? el('button', { class: 'menu-item', onclick: () => pick('') }, el('span', {}, '↩︎ 폴더에서 빼기')) : null,
      el('button', { class: 'menu-item', id: 'moveNew', onclick: async () => { closeSheet(true); const f = await newFolder(book.id); if (f && done) await done(); } }, el('span', {}, '＋ 새 폴더 만들어 옮기기'))),
  ]);
}
async function bookCardMenu(b, anchor) {
  if (!(await loadBook(b.id, 0))) return; // 책 화면은 열지 않고 책만 불러 둔다
  openMenu({ lib: true, anchor });
}

async function openBookFromLibrary(id) {
  if (await loadBook(id, 0)) { hideStatus(); showView('book'); }
}
// 촬영 화면(검은 화면)으로 넘어간다
function startCapture() {
  if (S.busy) return;
  S.book = null; S.items = []; S.idx = 0; S.preview = null;
  hideStatus(); closeSheet(true);
  setMode('cover'); headerForBook(); renderStage();
  showView('book');
}
async function leaveBook() {
  if (S.busy) return;
  if (S.preview) { try { URL.revokeObjectURL(S.preview.url); } catch (e) { /* 무시 */ } S.preview = null; }
  hideStatus(); closeSheet(true); closeAnalyzeMenu();
  S.book = null; S.items = []; S.idx = 0; S.big = false; toggleGrid(false);
  await renderLibrary();
  showView('library');
}

// ───────────────────────── 이미지 보기: 확대·이동·넘기기를 책 화면 안에서 ─────────────────────────
// (예전의 별도 확대 화면을 없애고, 책 화면의 큰 이미지가 그대로 확대·이동·스와이프를 지원한다)
const Z = { scale: 1, x: 0, y: 0, base: 1, nw: 0, nh: 0, ptrs: new Map(), start: null, lastTap: 0, pinch: null };
const PAGER_H = 58, TOP_H = 8; // 아래 쪽 넘김 막대가 차지하는 높이를 비워 두고, 위쪽은 살짝만 띄운다 (예전엔 위 버튼 자리였다)
const zArea = () => { const f = $('#stageFrame'); return { cw: f.clientWidth, ch: Math.max(80, f.clientHeight - PAGER_H - TOP_H) }; };
function zApply() { $('#stageImg').style.transform = `translate(${Z.x}px, ${Z.y}px) scale(${Z.scale})`; }
function zFit() {
  const img = $('#stageImg');
  if (!img.naturalWidth) return;
  const { cw, ch } = zArea();
  Z.nw = img.naturalWidth; Z.nh = img.naturalHeight;
  Z.base = Math.min(cw / Z.nw, ch / Z.nh);
  Z.scale = Z.base; Z.x = (cw - Z.nw * Z.scale) / 2; Z.y = (ch - Z.nh * Z.scale) / 2 + TOP_H;
  img.style.width = Z.nw + 'px'; img.style.height = Z.nh + 'px';
  zApply();
}
function zClamp() {
  const { cw, ch } = zArea();
  const w = Z.nw * Z.scale, h = Z.nh * Z.scale;
  Z.x = w <= cw ? (cw - w) / 2 : Math.min(0, Math.max(cw - w, Z.x));
  Z.y = h <= ch ? (ch - h) / 2 + TOP_H : Math.min(TOP_H, Math.max(ch - h + TOP_H, Z.y));
}
function zZoomAt(f, cx, cy) {
  const ns = Math.max(Z.base * 0.9, Math.min(Z.base * 10, Z.scale * f));
  const k = ns / Z.scale;
  Z.x = cx - (cx - Z.x) * k; Z.y = cy - (cy - Z.y) * k; Z.scale = ns; zClamp(); zApply();
}
const zoomed = () => Z.scale > Z.base * 1.02;

function bindStage() {
  const st = $('#stageFrame');
  const onBtn = (e) => !!e.target.closest('button');
  st.addEventListener('pointerdown', (e) => {
    if (onBtn(e) || $('#stageImg').hidden) return;
    st.setPointerCapture(e.pointerId);
    Z.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    Z.start = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false }; Z.pinch = null;
  });
  st.addEventListener('pointermove', (e) => {
    const p = Z.ptrs.get(e.pointerId); if (!p) return;
    const rect = st.getBoundingClientRect();
    if (Z.ptrs.size === 2) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...Z.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2 - rect.left, cy = (a.y + b.y) / 2 - rect.top;
      if (Z.pinch) zZoomAt(d / Z.pinch.d, cx, cy);
      Z.pinch = { d };
      if (Z.start) Z.start.moved = true;
    } else {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (Z.start && Math.hypot(e.clientX - Z.start.x, e.clientY - Z.start.y) > 8) Z.start.moved = true;
      if (zoomed()) { Z.x += dx; Z.y += dy; zClamp(); zApply(); }
    }
  });
  const end = (e) => {
    const p = Z.ptrs.get(e.pointerId); if (!p) return;
    Z.ptrs.delete(e.pointerId);
    if (Z.ptrs.size === 0 && Z.start) {
      const dx = e.clientX - Z.start.x, dy = e.clientY - Z.start.y;
      if (!zoomed() && Math.abs(dx) > 50 && Math.abs(dy) < 80) go(dx < 0 ? 1 : -1); // 확대 전에는 좌우로 밀어 넘김
      else if (!Z.start.moved && Date.now() - Z.start.t < 300) {
        const now = Date.now(), rect = st.getBoundingClientRect();
        if (now - Z.lastTap < 320) { // 두 번 탭: 확대 ↔ 맞춤
          if (zoomed()) zFit(); else zZoomAt(2.6, e.clientX - rect.left, e.clientY - rect.top);
          Z.lastTap = 0;
        } else Z.lastTap = now;
      }
      Z.start = null;
    }
    Z.pinch = null;
  };
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  st.addEventListener('wheel', (e) => { if ($('#stageImg').hidden) return; e.preventDefault(); const r = st.getBoundingClientRect(); zZoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  $('#prev').onclick = () => go(-1); $('#next').onclick = () => go(1);
  $('#pageMore').onclick = (e) => pageMenu(e.currentTarget);
  $('#turnBtn').onclick = () => turnCurrent();
  window.addEventListener('resize', () => zFit());
  window.addEventListener('keydown', (e) => {
    if (S.view !== 'book' || e.target.closest('input,textarea')) return;
    if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1);
  });
}

// ───────────────────────── 시작 ─────────────────────────
function bindInputs() {
  const pick = (id, fn) => { const i = $(id); i.addEventListener('change', () => { const fs = [...i.files]; i.value = ''; if (fs.length) fn(fs); }); };
  pick('#inCover', (f) => runRecognition(f, 'cover'));
  pick('#inBarcode', (f) => runRecognition(f, 'barcode'));
  pick('#inPick1', (f) => runRecognition(f, 'pick'));
  pick('#inPick', (f) => runRecognition(f, 'pick'));
  pick('#inShoot', (f) => addPhotos(f, 'photo'));
  pick('#inAdd1', (f) => addPhotos(f, 'photo'));
  pick('#inAdd', (f) => addPhotos(f, 'photo'));
  pick('#inFile', (f) => addPhotos(f, 'photo')); // 파일 앱 등에서 고르기
  pick('#inReplace', (f) => replaceCurrent(f[0]));
  pick('#inReshoot', (f) => reshootCover(f[0]));
  pick('#inCoverAlbum', (f) => reshootCover(f[0]));
  pick('#inText', (f) => ocrTextPhoto(f[0]));
  $('#actCover').onclick = () => { setMode('cover'); $('#inCover').click(); };
  if (isNative) { $('#actBarcode span').textContent = '바코드 스캔'; MODES.barcode.empty = '뒷면 바코드에 카메라를 대면 바로 찾아요'; }
  $('#actBarcode').onclick = async () => {
    setMode('barcode');
    if (!isNative) return $('#inBarcode').click();
    const code = await scanBarcodeLive();
    if (code === 'photo') return $('#inBarcode').click();
    if (code === 'denied') return showStatus({ kind: 'err', title: '카메라를 쓸 수 없어요', sub: '아이폰 설정 → 독서 아틀라스 → 카메라를 켜 주세요', actions: [{ label: '사진으로 찍기', main: true, fn: () => $('#inBarcode').click() }] });
    if (code) searchByIsbn(code);
  };
  $('#actPick').onclick = () => { setMode('pick'); openAlbum($('#inPick1'), (f) => runRecognition(f, 'pick')); };
  $('#manualBtn').onclick = () => openManual({});
  $('#actShoot').onclick = () => $('#inShoot').click();
  $('#actEdit').onclick = () => editCurrent();
  $('#actAdd').onclick = () => openAlbum($('#inAdd'), (f) => addPhotos(f, 'photo'), true); // 앨범에서 여러 장을 한꺼번에
  $('#actAnalyze').onclick = () => toggleAnalyzeMenu();
  $('#actCoverMake').onclick = () => coverSheet();
  $('#actIntro').onclick = () => { if (!S.book) return; const has = hasIntro(); deckSheet(S.book.id, 'intro', 'one', null, null, { addIntro: !has }); };
  $('#actExcerpt').onclick = () => S.book && excerptsSheet(S.book.id);
  $('#actAnalyze').hidden = !ANALYSIS; $('#bookView').classList.toggle('no-analysis', !ANALYSIS);
  $('#menuBack').onclick = () => closeAnalyzeMenu();
  $('#btnSettings').onclick = openSettings;
  $('#btnBack').onclick = () => { if (!$('#pageGrid').hidden) return toggleGrid(false); leaveBook(); }; // 모아보기 · 크게 보기 → 카드 줄 → 서재
  $('#btnGrid').onclick = (e) => kindMenu(e.currentTarget);
  $('#viewSw').onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; const want = b.dataset.v === 'grid'; if (want !== !$('#pageGrid').hidden) toggleGrid(want); };
}

// 글자 인식 엔진 파일을 앱 저장소에 담아 둔다 → 이후 오프라인에서도 인식 가능
async function cacheOcrAssets() {
  if (!('caches' in window)) return;
  const conn = navigator.connection;
  if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
  const c = await caches.open('atlas-v1');
  const base = new URL('./vendor/', document.baseURI).href;
  for (const f of ['tesseract/tesseract-core-simd-lstm.wasm.js', 'tesseract/tesseract-core-lstm.wasm.js', 'tessdata/kor.traineddata.gz', 'tessdata/eng.traineddata.gz']) {
    try { if (!(await c.match(base + f))) await c.add(base + f); } catch (e) { /* 다음에 다시 */ }
  }
}

// ChatGPT · Claude에 다녀오는 사이 앱이 다시 시작됐으면, 쓰던 인스타 게시글 화면을 그대로 다시 연다
async function resumeInsta() {
  const d = await loadDraft();
  if (!d) return;
  const book = await DB.getBook(d.bookId);
  if (!book) return clearDraft();
  await openBookFromLibrary(book.id);
  if (d.pre) { await instaSheet(book.id, { only: d.ids || [], pre: { text: d.text || '', panel: d.panel || null } }); return toast('쓰던 인스타 보내기를 이어서 열었어요', 4200); }
  const f = IG_FORMATS.find((x) => x.id === d.fmt) || IG_FORMATS[0];
  const cap = { no: +d.no || 1, book, core: [], connect: [], tags: [], err: '', text: d.capText || null, ids: d.ids || [], src: '' };
  instaReady(book, d.files, f, d.handle || '', () => instaSheet(book.id, { only: d.ids || [] }), cap, d);
  toast('쓰던 인스타 게시글을 이어서 열었어요', 4200);
}
async function init() {
  applyTextSize();
  bindInputs(); bindStage(); bindTrack(); bindFab();
  setInsightDeps({ openSheet, closeSheet, toast, shareFiles, dropMenu,
    // 사진 한 장의 글자를 읽어 그 사진에 적어 둔다 (이미 읽은 사진은 그대로). AI 요청 글에 책 페이지 글을 넣을 때 쓴다
    ocrText: async (it) => {
      if (it.meta && typeof it.meta.ocrText === 'string') return it.meta.ocrText;
      let text = '';
      try { text = await readTextBlock(await fileToCanvas(it.blob, 2200)); } catch (e) { text = ''; }
      it.meta = { ...(it.meta || {}), ocrText: text, ocrAt: Date.now() };
      await DB.putItem(it);
      const mine = S.items.find((x) => x.id === it.id);
      if (mine && mine !== it) mine.meta = { ...(mine.meta || {}), ocrText: text, ocrAt: it.meta.ocrAt };
      return text;
    }, deckSheet: (bookId, cards) => deckSheet(bookId, null, 'one', null, null, { extra: cards }),
    onChange: async (bookId) => { if (S.book && S.book.id === bookId) S.book = await DB.getBook(bookId); } });
  // 되돌리기 알림은 다른 곳을 만지면 바로 사라진다
  document.addEventListener('pointerdown', (e) => { const t = $('#toast'); if (!t.hidden && t.classList.contains('has-act') && !t.contains(e.target)) t.hidden = true; }, true);
  S.openFolder = hashFolder();
  // 서재: 책 카드를 꾹 눌러 폴더 아이콘으로 끌어 넣기(폴더를 연 화면에서는 폴더 아이콘이 없어 쓰지 않는다)
  enableBookDrag($('#libBody'), {
    canDrag: () => S.view === 'library',
    idleText: () => (S.openFolder ? '‘서재’ 위에 놓으면 폴더에서 꺼내요' : '폴더 위에서 손을 떼세요'),
    info: (id) => {
      const b = libBooks.find((x) => x.id === id);
      const img = document.querySelector(`.book-card[data-book="${CSS.escape(id)}"] .th img`);
      return b ? { title: b.title || '', thumb: img ? img.src : '' } : null;
    },
    folderName: (fid) => (libFolders.find((f) => f.id === fid) || {}).name || '',
    onDrop: async (id, to) => {
      const b = libBooks.find((x) => x.id === id);
      if (!b) return;
      if (to === '__new') { await newFolder(id); return; }
      if (to === '__root') { // 폴더 안에서 ‘서재’로 끌어 꺼내기
        if (!b.folderId) return;
        try { await DB.patchBook(id, { folderId: '' }); } catch (e) { return toast('옮기지 못했어요'); }
        await renderLibrary();
        return toast(`「${(b.title || '').length > 24 ? b.title.slice(0, 24) + '…' : b.title}」을(를) 폴더에서 꺼냈어요`);
      }
      const f = libFolders.find((x) => x.id === to);
      if (!f || b.folderId === to) return;
      try { await DB.patchBook(id, { folderId: to }); } catch (e) { return toast('폴더에 넣지 못했어요'); }
      await renderLibrary();
      toast(`「${(b.title || '').length > 24 ? b.title.slice(0, 24) + '…' : b.title}」을(를) 「${f.name}」 폴더에 넣었어요`);
    },
  });
  setMode('cover'); headerForBook(); renderStage();
  try { const k = await DB.getMeta('keys', null); const g = await DB.getMeta('googleKey', ''); S.keys = { google: g || '', kakao: '', nl: '', ...(k || {}) }; S.keys.ai = { provider: 'gemini', key: '', model: '', baseUrl: '', ...(S.keys.ai || {}) }; } catch (e) { /* 무시 */ }
  DB.requestPersistence();
  let moved = 0, moveFailed = false;
  if (isNative) {
    try { moved = await moveLegacy(); const k = await DB.getMeta('keys', null); if (k) Object.assign(S.keys, { google: k.google || S.keys.google, kakao: k.kakao || S.keys.kakao, nl: k.nl || S.keys.nl }); } catch (e) { moveFailed = true; console.warn('예전 자료 옮기기 실패', e); }
  }
  try { await DB.purgeOldTrash(30); } catch (e) { /* 무시 */ }
  try { await DB.migrateBlobs(); } catch (e) { console.warn('이미지 저장 방식 이전 실패', e); }
  try { await renderLibrary(); } catch (e) { console.warn(e); }
  showView('library');
  resumeInsta().catch((e) => console.warn('인스타 작업 이어 열기 실패', e));
  if (moved) toast(`예전 앱에 있던 책 ${moved}권을 옮겨 왔어요`, 7000);
  if (moveFailed) toast('예전 앱의 책을 다 옮기지 못했어요. 예전 자료는 그대로 있으니 앱을 다시 열면 이어서 옮겨요', 9000);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  setTimeout(() => { checkVersionOnce().catch(() => {}); }, 4000);
  setTimeout(() => { autoSync(true); }, 1500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(true); });
  setInterval(() => { autoSync(); }, 20000);
  // 글자 인식 엔진은 첫 촬영 전에 미리 데워 둔다 (실패해도 무방)
  setTimeout(() => {
    warmUpOcr().then(cacheOcrAssets).catch(() => {});
  }, 2500);
  window.__atlas.ready = true;
}
init();
