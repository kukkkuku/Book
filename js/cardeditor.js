// 카드뉴스 편집기: 한 화면(위 미리보기 + 아래 조작판)에서 색·모양·사진 배경·글을 고치고 저장한다.
// 새로 만들 때와 이미 만든 카드를 다시 고칠 때 같은 화면을 쓴다.
import { renderCardNews, CARD_THEMES, CARD_RATIOS, COVER_RATIO, ratioOf, CARD_FONTS, DEFAULT_CARD, DEFAULT_PHOTO, DEFAULT_FADE, fontSpec, flowText, PHOTO_FILTER_LIST, CARD_LAYOUTS, LAYOUT_ALIGN, shiftMarks, flowMarks, mergeMarks, markStyle, PHOTO_FILTERS } from './cardnews.js';
import { THEMES } from './themes.js';
import { fileToCanvas, canvasToBlob, rng } from './util.js';
import { PAINTS } from './paint.js';
import { icon } from './icons.js';
import { openAlbum, uprightPhoto } from './native.js';

const T = Object.fromEntries(THEMES.map((t) => [t.id, t]));
const NAME = Object.fromEntries(CARD_THEMES);
const FAMS = [['초록', ['sprout', 'mint', 'sage', 'olive', 'teal', 'moss', 'forest', 'pine']], ['파랑', ['ice', 'sky', 'cobalt', 'denim', 'ocean', 'slate', 'navy', 'ink']], ['빨강·노랑', ['wine', 'sunset', 'amber', 'coral', 'lemon', 'cherry', 'cocoa', 'cream', 'gold']], ['보라·분홍', ['sakura', 'rose', 'mist', 'lilac', 'grape', 'berry', 'plum', 'aubergine']], ['커스텀', []]];
const CUSTOM = '커스텀', CUSTOM_KEY = 'atlas.customColors', CUSTOM_MAX = 12; // 내가 만든 색은 이 기기에 모아 둔다
const loadCustom = () => { try { const a = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); return Array.isArray(a) ? a.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map((c) => c.toLowerCase()).slice(0, CUSTOM_MAX) : []; } catch (e) { return []; } };
const saveCustom = (a) => { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(a)); } catch (e) { /* 저장이 막혀도 이번 편집에는 쓸 수 있다 */ } };
const SHAPE_GROUPS = [['기본', ['solid', 'gradient', 'split', 'aurora', 'glow']], ['종이', ['paper', 'notebook', 'kraft', 'tape', 'grid']], ['무늬', ['stripe', 'wave', 'bokeh', 'spine', 'dots']], ['장식', ['marker', 'frame', 'night', 'chalk', 'ribbon']]];
const BG_MAX = 1600; // 사진 배경은 긴 변 1600px 로 줄여서 보관한다

const h = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (v) => Math.round(v * 100) + '%';

// cover: true 면 책 표지를 꾸민다(글 = 제목, 출처 = 저자, 비율 3:4 고정)
// opts: { cover, book, text, source, style, bgBlob, bookPhotos:[{id, blob, thumb}], editing, toast, onExcerpt(text, source) }
// 돌려주는 값: null(그냥 닫음) | { action:'new'|'update', canvas, text, source, style, bgBlob }
// 글 고치기 칸: 아이폰은 입력칸(input·textarea)이 둘 이상이면 키보드 위에 ∧ ∨ ✓ 막대를 띄운다.
// 막대가 뜨지 않는 contenteditable 칸을 입력칸처럼 쓰도록 value · selectionStart/End · setSelectionRange · placeholder 를 붙여 준다.
function mkEd(multi) {
  const el = document.createElement('div');
  try { el.contentEditable = 'plaintext-only'; } catch (e) { /* 아래에서 보정 */ }
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.className = 'ce-ed' + (multi ? '' : ' one'); el.spellcheck = false;
  el.setAttribute('role', 'textbox'); el.setAttribute('autocapitalize', 'off'); el.setAttribute('autocorrect', 'off'); el.setAttribute('enterkeyhint', multi ? 'enter' : 'done');
  if (multi) el.setAttribute('aria-multiline', 'true');
  const flat = (root) => {
    let out = '';
    const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) out += c.data; else if (c.nodeName === 'BR') out += '\n'; else if (c.nodeType === 1) { if (out && !out.endsWith('\n') && /^(DIV|P)$/.test(c.nodeName)) out += '\n'; walk(c); } } };
    walk(root); return out;
  };
  const read = () => { if (el.childNodes.length === 1 && el.firstChild.nodeName === 'BR') return ''; const v = flat(el); return multi ? v : v.replace(/\n/g, ' '); };
  const toOff = (c, o) => { const r = document.createRange(); r.selectNodeContents(el); r.setEnd(c, o); const d = document.createElement('div'); d.append(r.cloneContents()); return flat(d).length; };
  const pos = (n) => {
    let count = 0;
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { if (n <= count + c.data.length) return [c, n - count]; count += c.data.length; }
        else if (c.nodeName === 'BR') { if (n <= count) return [node, Array.prototype.indexOf.call(node.childNodes, c)]; count += 1; }
        else if (c.nodeType === 1) { const r = walk(c); if (r) return r; }
      }
      return null;
    };
    return walk(el) || [el, el.childNodes.length];
  };
  let last = null;
  const sel = () => {
    const s = window.getSelection();
    if (s && s.rangeCount && el.contains(s.anchorNode) && el.contains(s.focusNode)) { const r = s.getRangeAt(0); last = [toOff(r.startContainer, r.startOffset), toOff(r.endContainer, r.endOffset)]; }
    const n = read().length; return last ? [Math.min(last[0], n), Math.min(last[1], n)] : [n, n];
  };
  const mark = () => el.classList.toggle('is-empty', !read());
  Object.defineProperties(el, {
    value: { get: read, set(v) { el.textContent = v == null ? '' : String(v); last = null; mark(); } },
    selectionStart: { get: () => sel()[0] }, selectionEnd: { get: () => sel()[1] },
    placeholder: { set(v) { el.setAttribute('data-ph', v); }, get: () => el.getAttribute('data-ph') || '' },
  });
  el.rangeOf = (a, b) => { const r = document.createRange(), p = pos(a), q = pos(b); r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]); return r; }; // 글자 번호 → 화면의 범위 (강조 보이기용)
  el.setSelectionRange = (a, b) => {
    const s = window.getSelection(); if (!s) return;
    const r = document.createRange(), p = pos(a), q = b === a ? p : pos(b);
    r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]); s.removeAllRanges(); s.addRange(r); last = [a, b];
  };
  el.addEventListener('input', mark);
  if (!multi) {
    el.addEventListener('beforeinput', (e) => { if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') e.preventDefault(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
  }
  mark();
  return el;
}

export function openCardEditor(opts) {
  const { book, bookPhotos = [], editing = false, cover = false, toast = () => {} } = opts;
  const TXT = cover ? { body: '제목', src: '저자', srcPh: '저자 (선택)' } : { body: '글', src: '화자 또는 출처', srcPh: '화자·출처 (선택)' };
  return new Promise((resolve) => {
    const st = {
      style: { ...DEFAULT_CARD, ...(opts.style || {}) },
      text: opts.text || '', source: opts.source || '', marks: (opts.style && Array.isArray(opts.style.marks) ? opts.style.marks : []).map((m) => [...m]),
      usePhoto: false, img: null, bgBlob: opts.bgBlob || null,
      ph: { ...DEFAULT_PHOTO, ...((opts.style && opts.style.photo) || {}) },
      tab: 'text', open: false, sub: {}, view: '', cfam: '', sgrp: '종이', shapePicked: !!opts.shapePicked || editing, showBook: false, showIll: false, illust: '',
    };
    st.style.photo = undefined; delete st.style.marks;
    // 모양이 적혀 있지 않은 예전 강조는 지금 보이는 모양을 그대로 적어 둔다 (다른 강조를 바꿔도 따라 바뀌지 않게)
    st.marks = st.marks.map((m) => { if (m[2]) return m; const c = markStyle(m, st.style.em); return [m[0], m[1], { m: c.m === 'none' ? '' : c.m, k: c.k }]; });
    if (st.style.usePhoto && st.ph.mode === 'grad') { // 예전의 ‘사진 그라데이션’은 이제 모든 배경에 쓰는 ‘흐리기’가 맡는다 (보이는 모양은 같다)
      st.style.fade = { ...DEFAULT_FADE, kind: 'color', color: st.ph.tone === 'white' ? '#ffffff' : '#000000', dir: st.ph.dir, str: st.ph.str };
      st.ph.mode = 'orig'; st.ph.dark = 0;
    }
    if (cover) st.style.ratio = COVER_RATIO[0];
    if (!Number.isFinite(st.style.seed)) st.style.seed = st.text.length; // 글을 고쳐도 배경 무늬는 그대로
    if (opts.style && opts.style.usePhoto) st.usePhoto = true;
    const urls = [];
    let seq = 0, timer = 0, shapeSeq = 0, dirty = false, closed = false, saving = false, truncated = false;
    let inline = null, lastBox = null, inlineEndedAt = 0, autoOpened = false;
    const inlineRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => placeInlineSoon()) : null; // 조작판이 접히며 카드 크기가 바뀔 때마다 입력칸 자리를 다시 잡는다
    const placeInlineSoon = () => requestAnimationFrame(() => placeInline()); // 미리보기에서 글 직접 고치기

    const prev = h('<canvas class="ce-prev" aria-label="카드뉴스 미리보기"></canvas>');
    const note = h('<p class="ce-note" hidden></p>');
    const panel = h('<div class="ce-panel"></div>');
    const root = h(`<div id="cardEditor" role="dialog" aria-label="${cover ? '표지 편집' : `카드뉴스 ${editing ? '편집' : '만들기'}`}">
      <div class="ce-top"><b>${cover ? '표지 편집' : editing ? '카드 편집' : '카드뉴스 만들기'}</b><span class="ce-save"></span></div>
      <main class="ce-stage"></main>
      <section class="ce-dock">
        <div class="ce-tabs" role="tablist">
          ${(cover ? [] : [['ratio', 'ratio', '비율']]).concat([['theme', 'theme', '테마'], ['color', 'palette', '색'], ['photo', 'camera', '사진'], ['text', 'text', '글']]).map(([k, ic, n]) => `<button class="ce-tab" role="tab" data-tab="${k}" aria-label="${n}">${icon(ic)}<span>${n}</span></button>`).join('')}
        </div>
      </section></div>`);
    root.querySelector('.ce-stage').append(prev);
    root.querySelector('.ce-stage').append(note);
    root.querySelector('.ce-dock').append(panel);
    const saveBox = root.querySelector('.ce-save');
    // 위 줄: 제목 | (다시 추출 또는 새 카드로) | 저장 | ✕  (사진 편집 화면과 같은 배치)
    saveBox.innerHTML = (cover ? '' : '<button class="ce-btn ghost" id="ceEm" type="button" hidden>강조</button>')
      + (cover ? '' : editing
      ? '<button class="ce-btn ghost" data-do="new" type="button">새 카드로</button>'
      : (opts.canReextract ? '<button class="ce-btn ghost" id="ceRe" type="button">다시 추출</button>' : ''))
      + (editing ? '<button class="ce-btn" data-do="update" type="button" id="cardSave">저장</button>' : '<button class="ce-btn" data-do="new" type="button" id="cardSave">저장</button>')
      + '<button class="x-btn ce-x" type="button" aria-label="닫기">✕</button>';
    root.querySelector('.ce-top').prepend(saveBox.querySelector('.ce-x')); // 닫기는 왼쪽, 제목은 가운데, 저장은 오른쪽
    const scrollY0 = window.scrollY; // 편집 중에는 뒤 화면을 고정해 두고(키보드가 올라올 때 화면이 따로 밀리지 않게), 닫을 때 원래 자리로 돌려놓는다
    document.body.append(root); document.body.classList.add('editing', 'ce-open');
    // 뒤에 깔린 책 화면은 숨기고 입력칸·버튼이 선택되지 않게 막는다 (키보드 위쪽 ∧∨ 이동 막대에 뒤 화면의 입력칸이 끼지 않고, 키보드 사이로 뒤 화면이 비치지 않는다)
    const appEl = document.getElementById('app'); const wasInert = appEl ? appEl.inert : false; if (appEl) appEl.inert = true;

    // ── 그리기 ──
    const rOpts = (extra = {}) => {
      const s = st.style;
      const o = { emK: s.emK, theme: s.theme, color: s.color, color2: s.color2, accent: s.accent, tid: s.tid, ratio: s.ratio, font: s.font, source: st.source, showBook: s.showBook !== false, fontPct: s.fontPct, inkColor: s.inkColor, align: s.align, vpos: s.vpos, seed: s.seed, fade: s.fade, sizeRel: s.sizeRel, layout: s.layout, em: s.em, emColor: s.emColor, marks: st.marks, cover, ...extra };
      if (!('photo' in extra) && st.usePhoto && st.img) o.photo = { ...st.ph, img: st.img }; // 모양 미리보기는 extra.photo=undefined 로 사진을 빼고 그린다
      return o;
    };
    function draw(delay = 0) {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const my = ++seq;
        const c = await renderCardNews(book, inline ? typingText() : st.text, rOpts(inline ? { hideText: true } : {}));
        if (my !== seq || closed) return;
        lastBox = c.__box || null;
        if (inline) requestAnimationFrame(placeInline); // 글이 길어지면 카드에 맞게 줄어든 크기·자리로 입력칸도 다시 맞춘다
        else { if (!cover && !st.text.trim() && !autoOpened && lastBox) { autoOpened = true; setTimeout(startInline, 0); } } // 빈 카드는 바로 글 입력칸을 연다
        prev.width = c.width; prev.height = c.height; prev.getContext('2d').drawImage(c, 0, 0);
        prev.style.aspectRatio = `${c.width} / ${c.height}`;
        prev.classList.toggle('photo', st.usePhoto && !!st.img);
        if (view.s > 1) { if (hasPh() && !inline) resetView(); else applyView(); } // 크기가 바뀌어도(키보드·비율) 크게 보던 자리를 이어 간다
        truncated = !!c.__truncated;
        const small = c.__size < 46 && (+st.style.fontPct || 100) >= 100; // 일부러 줄인 글씨에는 안내하지 않는다
        note.hidden = !(truncated || c.__atMax || small);
        note.textContent = truncated ? '문장이 길어서 잘렸어요. 문장을 줄이거나 두 장으로 나눠 보세요.' : c.__atMax ? '지금 글에서는 이 크기가 가장 커요. 문장을 줄이면 더 커져요.' : '글씨가 작아졌어요. 짧게 줄이면 더 보기 좋아요.';
      }, delay);
    }
    const touch = () => { dirty = true; };
    // ── 글자 강조: 글을 고치는 중에 글자를 골라 위쪽 「강조」를 누르면 칠해지고, 이미 강조한 글자를 골라 누르면 풀린다 ──
    const emBtn = root.querySelector('#ceEm');
    const subtractRange = (marks, a, b) => marks.flatMap(([s0, e0, ...x]) => (e0 <= a || s0 >= b) ? [[s0, e0, ...x]] : [...(s0 < a ? [[s0, a, ...x]] : []), ...(e0 > b ? [[b, e0, ...x]] : [])]);
    const covered = (marks, a, b) => { let at = a; for (const [s0, e0] of [...marks].sort((x, y) => x[0] - y[0])) { if (s0 <= at && e0 > at) at = e0; } return at >= b; };
    // 붓: 새로 칠할 강조의 모양·크기 (글 탭에서 고른 것). emSel: 글 탭에서 고친 강조 (-1 은 모두)
    const pen = () => { const s = st.style, c = markStyle([0, 0], s.em); return { m: c.m === 'none' ? '' : c.m, k: +s.emK || c.k }; };
    const same = (x, y) => x.m === y.m && Math.abs(x.k - y.k) < 0.01;
    let emSel = -1;
    function toggleEm() {
      if (!inline) return;
      const ta = inline.ta; let a = ta.selectionStart, b = ta.selectionEnd; const v = ta.value;
      if (a === b) { // 글자를 고르지 않았으면 커서가 놓인 강조를 푼다
        const hit = st.marks.find(([s0, e0]) => a >= s0 && a <= e0);
        if (!hit) return toast('강조할 낱말을 두 번 눌러 고른 뒤 눌러 주세요');
        a = hit[0]; b = hit[1];
      }
      while (a < b && /\s/.test(v[a])) a++; while (b > a && /\s/.test(v[b - 1])) b--; // 앞뒤 빈칸은 칠하지 않는다
      if (a >= b) return;
      const p = pen(), inside = st.marks.filter(([s0, e0]) => e0 > a && s0 < b);
      // 이미 같은 모양으로 칠한 곳이면 풀고, 아니면 지금 붓으로 칠한다 (다른 모양이었으면 바뀐다)
      const on = !(covered(st.marks, a, b) && inside.every((m) => same(markStyle(m, st.style.em), p)));
      st.marks = on ? mergeMarks([...subtractRange(st.marks, a, b), [a, b, { ...p }]]) : subtractRange(st.marks, a, b);
      emSel = on ? st.marks.findIndex((m) => m[0] <= a && m[1] >= b) : -1;
      touch(); draw(0); paintMarks();
      ta.setSelectionRange(b, b); // 고른 표시를 풀어야 칠한 색이 바로 보인다
      toast(on ? '강조했어요' : '강조를 풀었어요');
    }
    // 글을 고치는 동안에도 강조한 글자에 색을 깔아 보여 준다 (카드 글은 고치는 동안 숨겨지므로)
    function paintMarks() {
      if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
      if (!inline || !st.marks.length) { CSS.highlights.delete('ce-em'); return; }
      const n = inline.ta.value.length;
      try { CSS.highlights.set('ce-em', new Highlight(...mergeMarks(st.marks).filter(([s, e]) => e > s && s < n).map(([s, e]) => inline.ta.rangeOf(s, Math.min(e, n))))); } catch (e) { /* 무시 */ }
    }
    if (emBtn) {
      emBtn.addEventListener('pointerdown', (e) => e.preventDefault()); // 글 입력칸에서 포커스(와 고른 글자)를 빼앗지 않는다
      emBtn.addEventListener('click', toggleEm);
    }

    // ── 손가락 동작: 한 손가락 끌기 = 사진 위치 옮기기 / 두 손가락 모으고 벌리기 = 확대·축소(+두 손가락으로 끌어 이동) ──
    // 사진 배경이 있으면 사진을 확대·이동하고(저장되는 값), 없으면 카드를 크게 보며 살펴본다(보기만, 저장되지 않음).
    const ptrs = new Map(); // 지금 화면에 닿아 있는 손가락
    let drag = null, pinch = null, tapOk = false;
    let tap = null; // 가볍게 누르면 글을 그 자리에서 고친다 (끌면 사진 위치 옮기기)
    const view = { s: 1, x: 0, y: 0 }; // 사진 없이 크게 볼 때의 확대 배율과 이동
    const hasPh = () => st.usePhoto && !!st.img;
    const applyView = () => {
      const w = prev.offsetWidth, hh = prev.offsetHeight, mx = (view.s - 1) * w / 2, my = (view.s - 1) * hh / 2;
      view.x = Math.max(-mx, Math.min(mx, view.x)); view.y = Math.max(-my, Math.min(my, view.y));
      prev.style.transform = view.s > 1 ? `translate(${view.x}px, ${view.y}px) scale(${view.s})` : '';
      prev.classList.toggle('zoomed', view.s > 1);
      root.classList.toggle('zoom', view.s > 1);
      placeInlineView();
    };
    const resetView = () => { view.s = 1; view.x = 0; view.y = 0; applyView(); };
    const movePhoto = (base, dx, dy) => { // base: 시작할 때의 사진 위치, dx·dy: 손가락이 움직인 거리(화면 픽셀)
      const [, W, H] = ratioOf(st.style.ratio);
      const sc = W / prev.offsetWidth, iw = st.img.width, ih = st.img.height, k = Math.max(W / iw, H / ih) * Math.max(1, st.ph.zoom);
      const ox = iw * k - W, oy = ih * k - H;
      if (ox > 1) st.ph.x = Math.max(0, Math.min(1, base.px - dx * sc / ox));
      if (oy > 1) st.ph.y = Math.max(0, Math.min(1, base.py - dy * sc / oy));
    };
    const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
    prev.addEventListener('pointerdown', (e) => {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { prev.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
      if (ptrs.size === 2) { // 두 번째 손가락이 닿으면 모으고 벌리기 시작
        const t = two(); tap = null; drag = null; tapOk = false;
        pinch = { d0: t.d, mx0: t.mx, my0: t.my, zoom0: st.ph.zoom, px0: st.ph.x, py0: st.ph.y, s0: view.s, vx0: view.x, vy0: view.y, photo: hasPh() };
        return;
      }
      if (ptrs.size > 2) return;
      tap = { x: e.clientX, y: e.clientY, t: Date.now() };
      if (hasPh()) drag = { x: e.clientX, y: e.clientY, px: st.ph.x, py: st.ph.y };
    });
    prev.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        const t = two(), ratio = t.d / pinch.d0;
        if (pinch.photo) {
          st.ph.zoom = Math.max(1, Math.min(3, pinch.zoom0 * ratio));
          movePhoto({ px: pinch.px0, py: pinch.py0 }, t.mx - pinch.mx0, t.my - pinch.my0);
          touch(); draw(0);
        } else {
          view.auto = false; view.s = Math.max(1, Math.min(4, pinch.s0 * ratio));
          if (view.s < 1.04) view.s = 1;
          view.x = pinch.vx0 + (t.mx - pinch.mx0); view.y = pinch.vy0 + (t.my - pinch.my0);
          applyView();
        }
        return;
      }
      if (view.s > 1 && ptrs.size === 1 && tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) { // 크게 본 상태에서는 한 손가락으로 끌어 옮긴다
        if (!view.drag) view.drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        view.x = view.drag.vx + (e.clientX - view.drag.x); view.y = view.drag.vy + (e.clientY - view.drag.y); applyView(); return;
      }
      if (!drag) return;
      movePhoto(drag, e.clientX - drag.x, e.clientY - drag.y); touch(); draw(0);
    });
    const endPtr = (e, cancel) => {
      const was = ptrs.has(e.pointerId); ptrs.delete(e.pointerId);
      view.drag = null;
      if (pinch && ptrs.size < 2) { // 모으고 벌리기가 끝났다: 남은 손가락이 있으면 거기서 이어서 끌 수 있게 기준을 새로 잡는다
        const photo = pinch.photo; pinch = null; tap = null; tapOk = false;
        if (photo && ptrs.size === 1) { const [r] = [...ptrs.values()]; drag = { x: r.x, y: r.y, px: st.ph.x, py: st.ph.y }; } else drag = null;
        if (photo && st.open && st.tab === 'photo' && st.sub.photo === 'src') setTab('photo'); // 조작판의 확대 막대 값도 맞춘다
        return;
      }
      if (cancel || !was) { drag = null; return; }
      drag = null;
      tapOk = !!tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && Date.now() - tap.t < 600;
      tap = null;
    };
    // 가볍게 눌렀는지는 손을 뗄 때 정하고, 글 입력칸은 이어서 오는 click 안에서 연다 (아이폰은 누른 동작 안에서 바로 포커스를 줘야 키보드가 뜬다)
    prev.addEventListener('pointerup', (e) => endPtr(e, false));
    prev.addEventListener('pointercancel', (e) => endPtr(e, true));
    prev.addEventListener('click', (e) => { if (tapOk) { tapOk = false; startInline({ x: e.clientX, y: e.clientY }); } }); // 누른 자리에 있는 글(본문·출처)부터 고친다
    prev.addEventListener('dblclick', (e) => { e.preventDefault(); if (view.s > 1) resetView(); }); // 크게 본 상태에서 두 번 누르면 원래 크기로

    // ── 미리보기에서 바로 글 고치기: 카드 위에 글 자리 그대로 입력칸을 겹쳐 보여 준다 ──
    const stage = root.querySelector('.ce-stage');
    function placeInline() {
      if (!inline || !lastBox) return;
      const b = lastBox, sc = prev.clientWidth / b.W, { box, ta, sep, src } = inline;
      box.style.left = (prev.offsetLeft + b.x * sc) + 'px'; box.style.top = (prev.offsetTop + b.y * sc) + 'px'; box.style.width = (b.w * sc) + 'px';
      const f = `${b.weight} ${b.size * sc}px ${b.family}`;
      ta.style.font = f; ta.style.lineHeight = (b.lh * sc) + 'px'; ta.style.textAlign = b.align; ta.style.color = b.ink; ta.style.caretColor = b.ink;
      ta.style.height = '0'; const full = Math.max(b.lh * sc, ta.scrollHeight), room = Math.max(b.lh * sc, b.room * sc);
      ta.style.height = Math.min(full, room) + 'px'; ta.style.overflowY = full > room + 2 ? 'auto' : 'hidden'; // 아주 긴 글은 카드 밖으로 넘치지 않고 칸 안에서 밀어 본다
      sep.style.margin = `${34 * sc}px 0 ${25 * sc}px ${b.align === 'left' ? 0 : b.align === 'center' ? 'auto' : 'auto'}`; sep.style.marginLeft = b.align === 'left' ? '0' : 'auto'; sep.style.marginRight = b.align === 'right' ? '0' : 'auto';
      sep.style.width = (84 * sc) + 'px'; sep.style.height = Math.max(2, 5 * sc) + 'px'; sep.style.background = b.accent;
      src.style.font = `${b.weight} ${b.srcSize * sc}px ${b.family}`; src.style.lineHeight = (b.srcSize * 1.4 * sc) + 'px'; src.style.height = (b.srcSize * 1.4 * sc + 4) + 'px'; src.style.textAlign = b.align; src.style.color = b.sub;
      placeInlineView(); reveal();
    }
    // 크게 보는 중이면 입력칸도 카드와 같은 배율·자리로 겹친다 (카드 가운데를 기준으로 같이 확대)
    function placeInlineView() {
      if (!inline) return;
      const { box } = inline;
      if (view.s > 1) {
        box.style.transformOrigin = `${prev.offsetLeft + prev.offsetWidth / 2 - box.offsetLeft}px ${prev.offsetTop + prev.offsetHeight / 2 - box.offsetTop}px`;
        box.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
      } else { box.style.transform = ''; box.style.transformOrigin = ''; }
    }
    // 크게 본 채로 글을 쓸 때: 글자를 치는 자리(커서)가 키보드·가장자리에 가리면 화면을 그쪽으로 옮긴다
    function caretBox() { // 입력칸 안 커서의 자리(확대 전 크기 기준): { el, x, y, h }
      const { ta, src } = inline;
      if (document.activeElement === src) {
        const g = (caretBox.cv || (caretBox.cv = document.createElement('canvas'))).getContext('2d'); g.font = src.style.font || '16px sans-serif';
        const w = g.measureText(src.value).width, W = src.clientWidth, al = src.style.textAlign;
        return { el: src, x: Math.min(W, al === 'center' ? (W + w) / 2 : al === 'right' ? W : w), y: 0, h: src.offsetHeight };
      }
      const m = document.createElement('div'), mk = document.createElement('span');
      m.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;white-space:pre-wrap;word-break:keep-all;overflow-wrap:break-word;width:${ta.clientWidth}px;font:${ta.style.font};line-height:${ta.style.lineHeight};text-align:${ta.style.textAlign}`;
      m.textContent = ta.value.slice(0, ta.selectionStart); mk.textContent = '\u200b'; m.append(mk); document.body.append(m);
      const r = { el: ta, x: mk.offsetLeft, y: mk.offsetTop, h: parseFloat(ta.style.lineHeight) || mk.offsetHeight }; m.remove();
      return r;
    }
    function reveal() {
      if (!inline || view.s <= 1 || !inline.box.isConnected) return;
      if (!root.contains(document.activeElement) || !inline.box.contains(document.activeElement)) return;
      const c = caretBox(), r = c.el.getBoundingClientRect(), sr = stage.getBoundingClientRect(), s = view.s, M = 14;
      const top = r.top + c.y * s, bot = top + c.h * s, x = r.left + c.x * s;
      const lo = sr.top + M, hi = sr.bottom - M - (root.classList.contains('kb') ? 8 : 0);
      let dy = 0, dx = 0;
      if (bot > hi) dy = hi - bot; if (top + dy < lo) dy = lo - top;
      if (x > sr.right - M) dx = sr.right - M - x; else if (x < sr.left + M) dx = sr.left + M - x;
      if (!dx && !dy) return;
      view.x += dx; view.y += dy; applyView();
    }
    // 키보드가 올라와 카드가 작아졌을 때: 글 칸이 화면 폭을 채우도록 자동으로 확대해, 글이 크게 보이고 바로 고칠 수 있게 한다 (손으로 줄이면 그대로 둔다)
    function autoZoom() {
      if (!inline || !lastBox || view.s > 1 || !kbOn() || !inline.box.isConnected) return;
      const sc = prev.clientWidth / lastBox.W, bw = lastBox.w * sc, bh = inline.box.offsetHeight;
      const sw = stage.clientWidth, sh = stage.clientHeight, s = Math.min(2.6, (sw - 28) / Math.max(40, bw));
      if (!(s >= 1.15)) return;
      const pcx = prev.offsetLeft + prev.offsetWidth / 2, pcy = prev.offsetTop + prev.offsetHeight / 2;
      const bl = prev.offsetLeft + lastBox.x * sc, bt = prev.offsetTop + lastBox.y * sc;
      const L = (sw - bw * s) / 2, T = bh * s <= sh - 32 ? (sh - bh * s) / 2 : 16;
      view.s = s; view.x = L - pcx - s * (bl - pcx); view.y = T - pcy - s * (bt - pcy); view.auto = true;
      applyView(); reveal();
    }
    function autoUnzoom() { if (view.auto) { view.auto = false; if (view.s > 1) resetView(); } }
    // 쓰는 중인 글의 크기를 잴 때는 빈 줄도 한 줄로 센다(입력칸에는 빈 줄이 보이므로)
    const typingText = () => (inline ? inline.ta.value : st.text).split('\n').map((l) => (l.trim() ? l : '\u200b')).join('\n');
    // 누른 자리의 글자 사이에 커서를 둔다: 입력칸과 똑같은 모양의 글을 잠깐 겹쳐 놓고 몇 번째 글자인지 읽는다
    function caretAt(el, at) {
      const end = el.value.length;
      if (!at || !document.caretRangeFromPoint || !el.value) return end;
      const m = document.createElement('div');
      m.style.cssText = `position:absolute;left:${el.offsetLeft}px;top:${el.offsetTop - el.scrollTop}px;z-index:9;opacity:0;-webkit-user-select:text;user-select:text;white-space:pre-wrap;word-break:keep-all;overflow-wrap:break-word;width:${el.clientWidth}px;font:${el.style.font};line-height:${el.style.lineHeight};text-align:${el.style.textAlign}`;
      m.textContent = el.value; el.parentNode.append(m);
      const r = document.caretRangeFromPoint(at.x, at.y), ok = r && r.startContainer === m.firstChild;
      const n = ok ? r.startOffset : end; m.remove();
      return n;
    }
    // 아이폰은 입력칸을 누르면 커서를 낱말 끝으로만 보내서, 붙어 읽힌 글자 사이를 띄울 수 없다. 누른 글자 사이로 직접 옮긴다.
    // 길게 눌러 끌기 · 두 번 눌러 낱말 고르기는 아이폰 동작 그대로 둔다
    function tapCaret(el) {
      let down = null;
      el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
      el.addEventListener('click', (e) => {
        const d = down; down = null;
        if (!d || e.detail > 1 || Date.now() - d.t > 400 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
        const n = caretAt(el, { x: e.clientX, y: e.clientY }), v = el.value;
        const put = () => { if (document.activeElement === el && el.value === v && el.selectionStart === el.selectionEnd && el.selectionStart !== n) el.setSelectionRange(n, n); };
        put(); setTimeout(put, 0); setTimeout(put, 80); // 아이폰이 낱말 끝으로 옮긴 뒤에도 다시 맞춘다
      });
    }
    function startInline(at) {
      if (inline || !lastBox || closed || saving || Date.now() - inlineEndedAt < 500) return;
      closeTray(); // 글을 고칠 때는 조작판을 접어 카드가 화면을 채운다
      const box = h('<div class="ce-inline"></div>');
      const ta = mkEd(true); ta.setAttribute('aria-label', '카드 글 고치기'); ta.placeholder = `${TXT.body}을 입력하세요`; ta.value = flowText(st.text); // 카드에 보이는 대로(글줄 끝 줄바꿈은 이어 붙인 모양)
      { const fl = flowText(st.text); if (fl !== st.text) { st.marks = flowMarks(st.text, st.marks); st.text = fl; } } // 입력칸에는 정리된 글이 들어가므로 강조 자리도 그 글 기준으로
      let edited = false, prevVal = ta.value;
      const sep = h('<div class="ce-inl-sep"></div>');
      const src = mkEd(false); src.setAttribute('aria-label', TXT.src); src.placeholder = TXT.srcPh; src.value = st.source;
      box.append(ta, sep, src); stage.append(box);
      enablePan(box);
      inline = { box, ta, sep, src, wasEdited: () => edited };
      const sync = () => { edited = true; if (st.marks.length) st.marks = shiftMarks(st.marks, prevVal, ta.value); prevVal = ta.value; st.text = ta.value; st.source = src.value; touch(); st.exSaved = ''; placeInline(); draw(0); paintMarks(); };
      ta.addEventListener('input', sync); src.addEventListener('input', sync);
      tapCaret(ta); tapCaret(src);
      const follow = () => requestAnimationFrame(reveal);
      for (const el of [ta, src]) { el.addEventListener('focus', follow); el.addEventListener('keyup', follow); el.addEventListener('click', follow); }
      inline.follow = follow; document.addEventListener('selectionchange', follow);
      box.addEventListener('focusout', () => setTimeout(() => { if (inline && !box.contains(document.activeElement)) endInline(); }, 0));
      placeInline(); // 아직 조작판이 보이는 크기로 먼저 자리를 잡고, 누른 동작 안에서 바로 포커스를 준다
      // 작은 출처 글씨를 눌렀으면 출처 칸에, 그 밖에는 본문 칸에 바로 커서를 둔다
      const sr = src.getBoundingClientRect();
      const onSrc = !!at && at.y >= sr.top - 10 && at.y <= sr.bottom + 10 && at.x >= sr.left - 10 && at.x <= sr.right + 10;
      const first = onSrc ? src : ta;
      first.focus({ preventScroll: true }); const pos = caretAt(first, at); first.setSelectionRange(pos, pos);
      root.classList.add('inl'); if (emBtn) emBtn.hidden = false;
      paintMarks();
      if (inlineRO) inlineRO.observe(prev);
      draw(0); requestAnimationFrame(() => { placeInline(); autoZoom(); });
    }
    function endInline() {
      if (!inline) return;
      const { box, ta, src, wasEdited } = inline; if (wasEdited()) { st.text = ta.value; st.source = src.value.trim(); }
      document.removeEventListener('selectionchange', inline.follow); inline = null; paintMarks(); stage.style.transform = ''; inlineEndedAt = Date.now(); box.remove(); root.classList.remove('inl'); if (emBtn) emBtn.hidden = true; if (inlineRO) inlineRO.disconnect();
      autoUnzoom(); touch(); if (st.tab === 'text') setTab('text');
      draw(0);
    }
    // 카드 밖(빈 곳)을 가볍게 누르면 글 고치기를 마친다. 크게 보는 중에는 끌어서 화면을 옮기는 손동작과 구분하려고 손을 뗄 때 정한다
    let blurTap = null;
    const blurNow = () => { if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur(); };
    root.addEventListener('pointerdown', (e) => {
      if (!inline) return;
      if (blurTap) { blurTap = null; return; } // 두 번째 손가락: 확대·축소 중
      if (inline.box.contains(e.target)) return;
      if (e.target.closest('.ce-top button')) return; // 저장 · 닫기: 여기서 키보드를 내리면 아이폰이 이어지는 누름을 버려서 저장이 안 된다
      if (view.s > 1) blurTap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() }; else blurNow();
    }, true);
    root.addEventListener('pointerup', (e) => {
      const b = blurTap; if (!b || e.pointerId !== b.id) return; blurTap = null;
      if (inline && Math.hypot(e.clientX - b.x, e.clientY - b.y) < 8 && Date.now() - b.t < 600) blurNow();
    }, true);
    root.addEventListener('pointercancel', () => { blurTap = null; }, true);
    // 글 쓰는 중에도 입력칸 위에서 끌면 화면을 옮긴다 (가볍게 누르면 그대로 커서 이동)
    function enablePan(box) {
      let p = null;
      box.addEventListener('pointerdown', (e) => { p = view.s > 1 && e.isPrimary !== false ? { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, on: false } : null; });
      box.addEventListener('pointermove', (e) => {
        if (!p || e.pointerId !== p.id) return;
        if (!p.on && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) { p.on = true; try { box.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } }
        if (p.on) { view.x = p.vx + (e.clientX - p.x); view.y = p.vy + (e.clientY - p.y); applyView(); }
      });
      const end = () => { p = null; };
      box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    }
    window.addEventListener('resize', placeInline);

    // ── 조작판 ──
    // 도구 줄에서 도구를 누르면 그 도구의 조작판만 아래에서 올라온다. 같은 도구를 다시 누르거나 ✕, 카드 둘레의 빈 곳을 누르면 접힌다.
    function openTab(t) { if (st.open && st.tab === t) return closeTray(); st.open = true; setTab(t); }
    function closeTray() { st.open = false; root.classList.remove('tray'); root.querySelectorAll('.ce-tab').forEach((b) => b.setAttribute('aria-selected', 'false')); fitTray(); }
    function fitTray() { requestAnimationFrame(() => { root.style.setProperty('--tray', (st.open ? panel.offsetHeight : 0) + 'px'); placeInline(); }); }
    function setTab(t) {
      st.tab = t;
      root.querySelectorAll('.ce-tab').forEach((b) => b.setAttribute('aria-selected', st.open && b.dataset.tab === t));
      root.classList.toggle('tray', st.open);
      panel.replaceChildren();
      ({ theme: buildTheme, color: buildColor, photo: buildPhotoTab, text: buildText, ratio: buildRatio })[t]();
      panel.append(foldBtn());
      panel.querySelectorAll('input[type=range]').forEach(rangeFill);
      fitTray();
    }
    const foldBtn = () => { const b = h('<button class="ce-fold" type="button" aria-label="접기"><svg class="ln" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>'); b.addEventListener('click', closeTray); return b; };
    // 얇은 막대: 지나온 쪽만 진하게 칠한다
    const rangeFill = (inp) => { const a = +inp.min || 0, b = +inp.max || 1; inp.style.setProperty('--p', Math.round(((+inp.value - a) / (b - a || 1)) * 100) + '%'); };
    panel.addEventListener('input', (e) => { if (e.target.type === 'range') rangeFill(e.target); });
    const back = (name, to) => { const b = h(`<button class="ce-back" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>${name}</button>`); b.addEventListener('click', to); return b; };
    const icBtn = (id, ic, name) => h(`<button class="ce-ic" type="button" id="${id}" aria-label="${name}" title="${name}">${icon(ic)}</button>`);
    function buildColor() {
      const s = st.style;
      const mine = loadCustom();
      const curCol = (s.color || '').toLowerCase();
      // 색은 한 줄로 모두 늘어놓고 옆으로 밀어 본다. 끝에는 내가 만든 색과 + (직접 고르기)
      const swatches = FAMS.flatMap((m) => m[1]).map((id) => { const t = T[id]; return `<button class="ce-sw theme-sw" type="button" data-theme-id="${id}" aria-label="${t.name}" aria-pressed="${s.tid === id}"><i style="background:linear-gradient(135deg,${t.c1},${t.c2})"></i></button>`; }).join('')
        + mine.map((c) => `<button class="ce-sw" type="button" data-cc="${c}" aria-label="내 색 ${c}" aria-pressed="${!s.tid && curCol === c}"><i style="background:${c}"></i></button>`).join('')
        + `<label class="ce-sw ce-add" aria-label="내 색 추가"><i>+</i><input type="color" id="ceCustom" value="${/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#2d4a5b'}" aria-label="내 색 추가"></label>`;
      const top = h(`<div class="ce-blk"><div class="ce-scroll" id="ceSw">${swatches}</div></div>`);
      panel.append(top);
      top.addEventListener('click', (e) => {
        const m = e.target.closest('[data-cf]'); if (m) { st.cfam = m.dataset.cf; return setTab(st.tab); }
        const cc = e.target.closest('[data-cc]');
        if (cc) { if (cc.dataset.skip) { delete cc.dataset.skip; return; } Object.assign(st.style, { color: cc.dataset.cc, color2: '', accent: '', tid: '' }); st.usePhoto = false; touch(); setTab(st.tab); draw(); return; }
        const b = e.target.closest('[data-theme-id]'); if (!b) return;
        const t = T[b.dataset.themeId];
        // 모양을 직접 고른 뒤에는 색을 바꿔도 모양은 그대로 둔다
        Object.assign(st.style, { color: t.c1, color2: t.c2, accent: t.accent, tid: t.id, ...(st.shapePicked ? {} : { theme: t.bg }) });
        st.usePhoto = false; touch(); setTab(st.tab); draw();
      });
      requestAnimationFrame(() => { const on = top.querySelector('[aria-pressed="true"]'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' }); });
      const cust = top.querySelector('#ceCustom');
      if (cust) {
        cust.addEventListener('input', (e) => { // 고르는 동안은 카드에 바로 보여 주고
          Object.assign(st.style, { color: e.target.value, color2: '', accent: '', tid: '' }); st.usePhoto = false; touch(); draw(200);
        });
        // 아이폰의 색 선택창은 색을 하나 누를 때마다 change가 오고, 그때 조작판을 다시 그리면 입력칸이 사라져 선택창이 바로 닫힌다.
        // 그래서 여기서는 조작판을 다시 그리지 않고, 내 색 칩만 그 자리에서 바꾼다. 선택창을 여는 동안 고른 색은 칩 하나로만 남긴다.
        let base = loadCustom();
        const open = () => { base = loadCustom(); };
        cust.addEventListener('focus', open); cust.addEventListener('click', open);
        const refreshChips = () => {
          const row = top.querySelector('#ceSw'); if (!row) return;
          row.querySelectorAll('[data-cc]').forEach((x) => x.remove());
          const cur = (st.style.color || '').toLowerCase();
          const add = row.querySelector('.ce-add'); loadCustom().forEach((c) => row.insertBefore(h(`<button class="ce-sw" type="button" data-cc="${c}" aria-label="내 색 ${c}" aria-pressed="${!st.style.tid && cur === c}"><i style="background:${c}"></i></button>`), add));
        };
        cust.addEventListener('change', (e) => {
          const c = e.target.value.toLowerCase();
          saveCustom([c, ...base.filter((x) => x !== c)].slice(0, CUSTOM_MAX)); refreshChips();
        });
      }
      // 내 색 칩을 길게 누르면 지운다
      let lp = 0;
      top.addEventListener('pointerdown', (e) => { const cc = e.target.closest('[data-cc]'); if (!cc) return; lp = setTimeout(() => { lp = 0; cc.dataset.skip = '1'; saveCustom(loadCustom().filter((x) => x !== cc.dataset.cc)); toast('내 색을 지웠어요'); setTab(st.tab); }, 600); });
      ['pointerup', 'pointercancel', 'pointermove', 'pointerleave'].forEach((n) => top.addEventListener(n, () => { if (lp) { clearTimeout(lp); lp = 0; } }));
    }
    // 테마 탭: 글 놓는 모양(작은 미리보기) + 배경 모양
    function buildTheme() { if (!cover) buildLayout(); buildShape(); }
    function buildShape() {
      const s = st.style;
      const shapes = h('<div class="ce-blk" style="min-height:0"><span class="ce-cap">배경 모양</span><div class="ce-scroll" id="ceShapes"></div></div>');
      const box = shapes.querySelector('#ceShapes');
      SHAPE_GROUPS.flatMap((g) => g[1]).forEach((id) => box.append(h(`<button class="ce-shape" type="button" data-theme="${id}" aria-label="${NAME[id]}" aria-pressed="${!st.usePhoto && s.theme === id}"><canvas width="128" height="160"></canvas></button>`)));
      panel.append(shapes);
      paintShapes();
      shapes.addEventListener('click', (e) => {
        const g = e.target.closest('[data-gf]'); if (g) { st.sgrp = g.dataset.gf; st.sgrpPicked = true; return setTab(st.tab); }
        const b = e.target.closest('[data-theme]'); if (!b) return;
        st.style.theme = b.dataset.theme; st.shapePicked = true; st.usePhoto = false; touch();
        box.querySelectorAll('.ce-shape').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw();
        panel.querySelectorAll('[data-sub="glass"], [data-sub="fx"]').forEach((x) => x.remove()); // 사진을 쓸 때만 있는 조절
      });
    }
    // 모양 미리보기는 실제 카드와 같은 그림 방식으로 작게 만든다
    async function paintShapes() {
      const my = ++shapeSeq;
      for (const b of root.querySelectorAll('.ce-shape')) {
        if (my !== shapeSeq || closed) return;
        const c = await renderCardNews(book, NAME[b.dataset.theme], rOpts({ theme: b.dataset.theme, photo: undefined, fade: undefined, source: '' }));
        if (my !== shapeSeq || closed) return;
        b.querySelector('canvas').getContext('2d').drawImage(c, 0, 0, 128, 160);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    function slider(key, label, min, max, step, fmt = (v) => v, obj = st.ph) {
      const v = obj[key];
      const d = h(`<div class="ce-sl"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${label}"><output>${fmt(v)}</output></div>`);
      const inp = d.querySelector('input'), out = d.querySelector('output');
      inp.addEventListener('input', () => { obj[key] = +inp.value; out.textContent = fmt(+inp.value); touch(); draw(0); });
      return d;
    }
    function seg(items, cur, onPick) {
      const d = h(`<div class="ce-seg">${items.map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${k === cur}">${n}</button>`).join('')}</div>`);
      d.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; d.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); onPick(b.dataset.k); });
      return d;
    }
    // 흐려지는 쪽을 아이콘 버튼으로 고른다 (진하게 보이는 쪽이 흐려진다)
    const DIR_ICON = (k) => {
      const lin = { bottom: [0, 0, 0, 1], top: [0, 1, 0, 0], left: [1, 0, 0, 0], right: [0, 0, 1, 0] }[k];
      const grad = lin
        ? `<linearGradient id="dg-${k}" x1="${lin[0]}" y1="${lin[1]}" x2="${lin[2]}" y2="${lin[3]}"><stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset="1" stop-color="currentColor" stop-opacity=".85"/></linearGradient>`
        : `<radialGradient id="dg-${k}" cx=".5" cy=".5" r=".72"><stop offset="${k === 'center' ? 0 : 0.25}" stop-color="currentColor" stop-opacity="${k === 'center' ? '.85' : '0'}"/><stop offset="1" stop-color="currentColor" stop-opacity="${k === 'center' ? '0' : '.85'}"/></radialGradient>`;
      return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><defs>${grad}</defs><rect x="3" y="3" width="18" height="18" rx="4" fill="url(#dg-${k})" stroke="currentColor" stroke-width="1.5"/></svg>`;
    };
    const DIRS = [['bottom', '아래'], ['top', '위'], ['left', '왼쪽'], ['right', '오른쪽'], ['center', '가운데'], ['edge', '주변']];
    function dirSeg(cur, onPick) {
      const d = h(`<div class="ce-seg ce-iseg" role="group" aria-label="흐려지는 쪽">${DIRS.map(([k, n]) => `<button type="button" data-k="${k}" aria-label="${n}" aria-pressed="${k === cur}">${DIR_ICON(k)}</button>`).join('')}</div>`);
      d.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; d.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); onPick(b.dataset.k); });
      return d;
    }
    const ILL = ['wash', 'papercut', 'dusk', 'sunroom', 'mist'].map((id) => [id, PAINTS[id].name]);
    const paintIllust = (key, W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; PAINTS[key].draw(c.getContext('2d'), W, H, rng((book.title || 'card') + key)); return c; };
    const cardSize = () => { const [, W, H] = ratioOf(st.style.ratio); return [W, H]; };
    async function useIllust(key) { // 일러스트는 사진 배경처럼 쓴다: 위치·확대·필터·글라스 박스를 그대로 고를 수 있다
      const c = paintIllust(key, ...cardSize());
      st.img = c; st.usePhoto = true; st.illust = key; Object.assign(st.ph, { x: 0.5, y: 0.5, zoom: 1, mode: 'orig', dark: 0, filter: '', soft: 0, contrast: 0 }); st.sub.photo = '';
      try { st.bgBlob = await canvasToBlob(c, 'image/jpeg', 0.92); } catch (e) { st.bgBlob = null; }
      touch(); setTab(st.tab); draw();
    }
    async function regenIllust() { // 화면 비율을 바꾸면 새 비율에 맞춰 같은 그림을 다시 그린다
      if (!(st.usePhoto && st.illust)) return;
      st.img = paintIllust(st.illust, ...cardSize());
      try { st.bgBlob = await canvasToBlob(st.img, 'image/jpeg', 0.92); } catch (e) { st.bgBlob = null; }
    }
    async function useCanvas(canvas) {
      st.img = canvas; st.usePhoto = true; st.illust = ''; st.ph.x = 0.5; st.ph.y = 0.5; st.ph.zoom = 1; st.sub.photo = '';
      try { st.bgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9); } catch (e) { st.bgBlob = null; }
      touch(); st.showBook = false; setTab(st.tab); draw();
    }
    // 사진을 고른 뒤 불러오는 동안 카드 위에 ‘불러오는 중’을 보여 준다 (아무 반응이 없는 것처럼 보이지 않게)
    const busy = h('<div class="ce-busy" hidden role="status" aria-live="polite"><i></i><span></span></div>');
    root.querySelector('.ce-stage').append(busy);
    const setBusy = (msg) => { busy.hidden = !msg; if (msg) busy.querySelector('span').textContent = msg; };
    async function useFile(f) {
      if (!f) return;
      setBusy('사진 불러오는 중…');
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); // 안내가 먼저 그려지게
      try { await useCanvas(await uprightPhoto(await fileToCanvas(f, BG_MAX))); } catch (e) { toast('사진을 열지 못했어요'); }
      setBusy('');
    }
    function buildPhoto() {
      const file = h('<input type="file" accept="image/*" hidden id="ceFile">'), cam = h('<input type="file" accept="image/*" capture="environment" hidden id="ceCam">');
      file.addEventListener('change', () => useFile(file.files[0])); cam.addEventListener('change', () => useFile(cam.files[0]));
      const has = st.usePhoto && st.img;
      const pb = (id, ic, n, on) => `<button class="ce-pbtn" type="button" id="${id}"${on === undefined ? '' : ` aria-pressed="${on}"`}>${icon(ic)}<span>${n}</span></button>`;
      const src = h(`<div class="ce-src">${pb('ceCamBtn', 'camera', '찍기')}${pb('ceAlbum', 'photo', '앨범')}${bookPhotos.length ? pb('ceBook', 'book', '이 책', st.showBook) : ''}${pb('ceIll', 'brush', '그림', st.showIll)}${has ? pb('ceOff', 'trash', '빼기') : ''}</div>`);
      if (has) src.querySelector('#ceOff').onclick = () => { st.usePhoto = false; st.img = null; st.bgBlob = null; st.illust = ''; st.sub.photo = ''; touch(); setTab(st.tab); draw(); closeTray(); }; // 사진을 정말 치운다
      src.querySelector('#ceAlbum').onclick = () => openAlbum(file, (f) => useFile(f[0]));
      src.querySelector('#ceCamBtn').onclick = () => cam.click();
      const bb = src.querySelector('#ceBook'); if (bb) bb.onclick = () => { st.showBook = !st.showBook; st.showIll = false; setTab(st.tab); };
      src.querySelector('#ceIll').onclick = () => { st.showIll = !st.showIll; st.showBook = false; setTab(st.tab); };
      const pick = h('<div class="ce-ctl"></div>'); pick.append(src);
      if (st.showBook) {
        const strip = h('<div class="ce-scroll ce-bookphotos"></div>');
        bookPhotos.forEach((p, i) => {
          const u = URL.createObjectURL(p.thumb || p.blob); urls.push(u);
          const b = h(`<button type="button" class="ce-bp" aria-label="이 책 사진 ${i + 1}"><img alt="" src="${u}"></button>`);
          b.onclick = async () => { try { await useCanvas(await fileToCanvas(p.blob, BG_MAX)); } catch (e) { toast('사진을 열지 못했어요'); } };
          strip.append(b);
        });
        pick.append(strip);
      }
      if (st.showIll) {
        const strip = h('<div class="ce-scroll ce-bookphotos ce-ills"></div>');
        ILL.forEach(([id, n]) => {
          const b = h(`<button type="button" class="ce-shape" data-ill="${id}" aria-label="${n}" aria-pressed="${st.illust === id && st.usePhoto}"><canvas width="128" height="160"></canvas></button>`);
          const t = document.createElement('canvas'); t.width = 270; t.height = 338; const g = t.getContext('2d'); g.scale(0.25, 0.25); PAINTS[id].draw(g, 1080, 1350, rng('thumb' + id));
          b.querySelector('canvas').getContext('2d').drawImage(t, 0, 0, 128, 160);
          b.onclick = () => useIllust(id);
          strip.append(b);
        });
        pick.append(strip);
      }
      panel.append(file, cam, pick);
      if (has) pick.append(slider('zoom', '확대', 1, 3, 0.05, (v) => Math.round(v * 100) + '%')); // 위치는 카드 위에서 손가락으로 끌어 옮긴다
    }
    // 흐리기: 배경의 한쪽(또는 가운데·둘레)이 점점 흐릿해지거나 한 색으로 번져 사라진다. 사진·색·모양 어디에나 쓴다
    function buildFade() {
      const s = st.style, f = s.fade || null, box = h('<div class="ce-ctl"></div>');
      box.append(seg([['', '없음'], ['blur', '흐릿하게'], ['color', '색으로 번지게']], f ? f.kind : '', (k) => {
        s.fade = k ? { ...DEFAULT_FADE, ...(s.fade || st.fade0 || {}), kind: k } : (st.fade0 = s.fade, undefined); touch(); setTab(st.tab); draw(); // 껐다 켜도 고른 값이 남는다
      }));
      panel.append(box); if (!f) return;
      const dir = dirSeg(f.dir, (k) => { f.dir = k; touch(); draw(); });
      box.append(dir);
      if (f.kind === 'color') {
        const base = ['#000000', '#ffffff', s.color, s.color2, ...loadCustom()].map((c) => (c || '').toLowerCase()).filter((c, i, a) => /^#[0-9a-f]{6}$/.test(c) && a.indexOf(c) === i).slice(0, 8);
        const row = h(`<div class="ce-scroll ce-inks" id="ceFadeInk" role="group" aria-label="번지는 색">${base.map((c) => `<button class="ce-ink" type="button" data-fc="${c}" aria-label="${{ '#000000': '검정', '#ffffff': '흰색' }[c] || '색 ' + c}" aria-pressed="${f.color === c}" style="background:${c}"></button>`).join('')}<label class="ce-ink ce-inkcust" aria-label="번지는 색 직접 고르기"><input type="color" value="${f.color}"></label></div>`);
        const mark = () => row.querySelectorAll('[data-fc]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.fc === f.color));
        row.addEventListener('click', (e) => { const b = e.target.closest('[data-fc]'); if (!b) return; f.color = b.dataset.fc; touch(); mark(); draw(); });
        row.querySelector('input').addEventListener('input', (e) => { f.color = e.target.value.toLowerCase(); touch(); mark(); draw(150); });
        box.append(row);
      }
      const sl = slider('str', '세기', 0.1, 1, 0.02, pct, f); // 세기를 올리면 번지는 범위도 함께 넓어진다
      sl.querySelector('input').addEventListener('input', () => { f.range = Math.min(1, 0.35 + f.str * 0.6); });
      box.append(sl);
    }
    // 글 상자: 글 뒤에 깔리는 반투명 유리 상자
    function buildGlass() {
      const box = h('<div class="ce-ctl"></div>'), on = st.ph.mode === 'glass';
      box.append(seg([['', '없음'], ['light', '밝게'], ['dark', '어둡게']], on ? st.ph.glassTone : '', (k) => { st.ph.mode = k ? 'glass' : 'orig'; if (k) st.ph.glassTone = k; touch(); setTab(st.tab); draw(); }));
      if (on) {
        box.append(seg([['top', '위'], ['center', '가운데'], ['bottom', '아래']], st.ph.pos, (k) => { st.ph.pos = k; touch(); draw(); }));
        const two = h('<div class="ce-two"></div>'); two.append(slider('blur', '흐림', 0, 30, 1), slider('op', '진하기', 0, 0.7, 0.02, pct)); box.append(two);
      }
      panel.append(box);
    }
    // 필터: 지금 사진에 필터를 입힌 작은 그림으로 보여 준다
    function buildFilters() {
      const cur = st.ph.filter || (st.ph.gray ? 'gray' : '');
      const row = h(`<div class="ce-scroll ce-fxs" role="group" aria-label="사진 필터">${PHOTO_FILTER_LIST.map(([k, n]) => `<button class="ce-fxt" type="button" data-fx="${k}" aria-pressed="${k === cur}"><canvas width="56" height="70"></canvas><span>${n}</span></button>`).join('')}</div>`);
      row.addEventListener('click', (e) => { const bt = e.target.closest('[data-fx]'); if (!bt) return; st.ph.filter = bt.dataset.fx; st.ph.gray = false; row.querySelectorAll('.ce-fxt').forEach((x) => x.setAttribute('aria-pressed', x === bt)); touch(); draw(0); });
      panel.append(row);
      try {
        const W = 56, H = 70, im = st.img, k = Math.max(W / im.width, H / im.height);
        const base = document.createElement('canvas'); base.width = W; base.height = H;
        const g = base.getContext('2d'); g.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
        const src = g.getImageData(0, 0, W, H);
        row.querySelectorAll('.ce-fxt').forEach((b) => {
          const fx = PHOTO_FILTERS[b.dataset.fx], d = new ImageData(new Uint8ClampedArray(src.data), W, H), p = [0, 0, 0];
          if (fx) for (let i = 0; i < d.data.length; i += 4) { p[0] = d.data[i]; p[1] = d.data[i + 1]; p[2] = d.data[i + 2]; fx(p); d.data[i] = p[0]; d.data[i + 1] = p[1]; d.data[i + 2] = p[2]; }
          b.querySelector('canvas').getContext('2d').putImageData(d, 0, 0);
        });
      } catch (e) { /* 그림이 없으면 이름만 */ }
    }
    function buildDark() { const box = h('<div class="ce-ctl"></div>'); box.append(slider('dark', '세기', 0, 0.6, 0.02, pct)); panel.append(box); }
    function buildSoft() { const box = h('<div class="ce-ctl"></div>'); box.append(slider('soft', '뿌옇게', 0, 1, 0.05, pct), slider('contrast', '대비', 0, 1, 0.05, pct)); panel.append(box); }
    // 사진 탭: 사진이 없으면 넣을 곳부터, 있으면 도구 줄 → 도구를 누르면 그 조절만 한 단계 들어가서 보인다
    const PTOOLS = [['src', 'photo', '바꾸기'], ['fx', 'filter', '필터'], ['dark', 'dark', '어둡게'], ['soft', 'soft', '뿌옇게'], ['fade', 'fade', '번짐'], ['glass', 'glass', '글 상자']];
    function buildPhotoTab() {
      if (!hasPh()) { panel.append(h('<p class="ce-cap">먼저 사진을 넣어 주세요</p>')); buildPhoto(); return; }
      const step = st.sub.photo || '';
      if (!step) {
        const p = st.ph, used = { fx: !!(p.filter || p.gray), dark: p.mode !== 'glass' && p.dark > 0.01, soft: p.soft > 0 || p.contrast > 0, fade: !!st.style.fade, glass: p.mode === 'glass' };
        const row = h(`<div class="ce-tools">${PTOOLS.map(([k, ic, n]) => `<button class="ce-tool" type="button" data-step="${k}" aria-pressed="${!!used[k]}"><i>${icon(ic)}</i><span>${n}</span></button>`).join('')}</div>`);
        row.addEventListener('click', (e) => { const b = e.target.closest('[data-step]'); if (!b) return; st.sub.photo = b.dataset.step; setTab('photo'); });
        panel.append(row); return;
      }
      panel.append(back((PTOOLS.find((x) => x[0] === step) || ['', '', ''])[2], () => { st.sub.photo = ''; setTab('photo'); }));
      ({ src: buildPhoto, fx: buildFilters, dark: buildDark, soft: buildSoft, fade: buildFade, glass: buildGlass })[step]();
    }

    // 글 탭: 크기 · 글꼴 · 정렬 · 색을 한 판에 모았다. 글 자체는 카드를 눌러 그 자리에서 고친다
    const INK_COLORS = [['#ffffff', '흰색'], ['#1f1d1a', '검정'], ['#f6d860', '노랑'], ['#ff6b5b', '빨강'], ['#7ec8f2', '하늘'], ['#a6e07a', '연두']];
    const VPOS = [['top', 'vtop', '위'], ['', 'vmid', '가운데'], ['bottom', 'vbottom', '아래']];
    const ALIGN_NAME = { left: '왼쪽 정렬', center: '가운데 정렬', right: '오른쪽 정렬' };
    function buildText() {
      const s = st.style;
      const write = icBtn('ceWrite', 'write', cover ? '제목 고치기' : '글 고치기'); write.addEventListener('click', () => startInline());
      const copyBtn = icBtn('ceCopy', 'copy', '문장 복사');
      const saveEx = opts.onExcerpt ? icBtn('ceExcerpt', 'bookmark', '발췌로 저장') : null;
      const swap = icBtn('ceSwap', 'swap', cover ? '제목과 저자 서로 바꾸기' : '문장과 출처 서로 바꾸기');
      const setSaved = (on) => { if (!saveEx) return; saveEx.classList.toggle('done', on); saveEx.setAttribute('aria-pressed', on); saveEx.innerHTML = icon(on ? 'check' : 'bookmark'); };
      setSaved(st.exSaved === st.text.trim() + '\n' + st.source.trim() && !!st.text.trim());
      copyBtn.addEventListener('click', async () => {
        const v = st.text.trim(); if (!v) return toast('복사할 문장이 없어요');
        const full = st.source.trim() ? `${v}\n— ${st.source.trim()}` : v;
        try { await navigator.clipboard.writeText(full); toast('문장을 복사했어요'); } catch (e) { toast('복사하지 못했어요'); }
      });
      if (saveEx) saveEx.addEventListener('click', async () => {
        const v = st.text.trim(); if (!v) return toast('저장할 문장이 없어요');
        if (saveEx.classList.contains('done')) return toast('이미 발췌에 저장했어요');
        try { await opts.onExcerpt(v, st.source.trim()); st.exSaved = v + '\n' + st.source.trim(); setSaved(true); toast('발췌한 문장에 저장했어요 (메뉴 → 발췌한 문장)'); } catch (e) { toast('저장하지 못했어요: ' + (e.message || e)); }
      });
      swap.addEventListener('click', () => { const t = st.text; st.text = st.source; st.source = t; st.marks = []; touch(); draw(); setSaved(false); });
      const fonts = h(`<div class="ce-scroll" id="ceFonts">${CARD_FONTS.map(([k, n]) => `<button class="ce-chip" type="button" data-font="${k}" aria-pressed="${k === s.font}" style="font-family:${fontSpec(k).fam};font-weight:${fontSpec(k).w};font-size:15px">${n}</button>`).join('')}</div>`);
      fonts.addEventListener('click', (e) => { const b = e.target.closest('[data-font]'); if (!b) return; s.font = b.dataset.font; touch(); fonts.querySelectorAll('.ce-chip').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); });
      // 크기: 끌어서 바꾸는 막대 + 정렬·높이는 누를 때마다 다음 것으로 바뀌는 아이콘
      const pctV = Math.round(+s.fontPct || 100);
      const sz = h(`<div class="ce-sz"><i class="s">가</i><input type="range" id="ceSize" min="60" max="150" step="5" value="${pctV}" aria-label="글씨 크기"><i class="l">가</i></div>`);
      const szIn = sz.querySelector('input');
      szIn.addEventListener('input', () => { s.fontPct = +szIn.value; s.sizeRel = true; touch(); draw(0); });
      const cycle = (id, list, get, set) => {
        const b = h(`<button class="ce-ic" type="button" id="${id}"></button>`);
        const show = () => { const c = list.find((x) => x[0] === get()) || list[0]; b.innerHTML = icon(c[1]); b.setAttribute('aria-label', c[2]); b.dataset.v = c[0]; };
        b.addEventListener('click', () => { const n = (list.findIndex((x) => x[0] === get()) + 1) % list.length; set(list[n][0]); show(); touch(); draw(); });
        show(); return b;
      };
      const al = cycle('ceAlign', ['left', 'center', 'right'].map((k) => [k, k, ALIGN_NAME[k]]), () => s.align || 'left', (v) => { s.align = v; });
      const vp = cycle('ceVpos', VPOS.map(([k, ic, n]) => [k, ic, `글 높이: ${n}`]), () => s.vpos || '', (v) => { s.vpos = v; });
      // 글자색
      const cur = /^#[0-9a-f]{6}$/i.test(s.inkColor || '') ? s.inkColor.toLowerCase() : '';
      const ink = h(`<div class="ce-scroll ce-inks" id="ceInk" role="group" aria-label="글자색">
        <button class="ce-ink auto" type="button" data-ink="" aria-label="자동 (배경에 맞춤)" aria-pressed="${!cur}">A</button>
        ${INK_COLORS.map(([c, n]) => `<button class="ce-ink" type="button" data-ink="${c}" aria-label="${n}" aria-pressed="${cur === c}" style="background:${c}"></button>`).join('')}
        <label class="ce-ink ce-inkcust" aria-label="글자색 직접 고르기"><input type="color" id="ceInkCustom" value="${cur || '#ffffff'}"></label></div>`);
      const paintInk = () => ink.querySelectorAll('[data-ink]').forEach((x) => x.setAttribute('aria-pressed', (x.dataset.ink || '') === (s.inkColor || '').toLowerCase()));
      ink.addEventListener('click', (e) => { const b = e.target.closest('[data-ink]'); if (!b) return; s.inkColor = b.dataset.ink; touch(); paintInk(); draw(); });
      ink.querySelector('#ceInkCustom').addEventListener('input', (e) => { s.inkColor = e.target.value; touch(); ink.querySelectorAll('[data-ink]').forEach((x) => x.setAttribute('aria-pressed', 'false')); draw(150); });
      // 강조: 모양을 「가」 글자에 미리 입혀 보여 주고, 고르면 이 카드의 강조가 모두 그 모양이 된다
      const EM_TILES = [['', '없음'], ['hl', '형광펜'], ['bold', '굵게+색'], ['ul', '밑줄'], ['wavy', '물결 밑줄'], ['box', '글상자']];
      const EM_COLORS = ['', '#f6d860', '#ff6b5b', '#ffffff', '#1f1d1a', '#7ec8f2', '#a6e07a'];
      let emRow = null, emcRow = null;
      if (!cover) {
        const curM = () => { const ms = st.marks; const c = ms.length ? markStyle(ms[0], s.em) : pen(); return c.m === 'none' ? '' : c.m; };
        const ec = () => (/^#[0-9a-f]{6}$/i.test(s.emColor || '') ? s.emColor.toLowerCase() : '');
        const tile = (k) => { const c = ec() || '#d9533f'; return { hl: `background:linear-gradient(transparent 52%, ${ec() || '#f6d860'} 52%)`, bold: `color:${c};font-weight:900`, ul: `border-bottom:2px solid ${c}`, wavy: `text-decoration:underline wavy ${c} 1.5px`, box: `background:${ec() || '#1f1d1a'};color:${ec() && ec() > '#999999' ? '#151515' : '#fff'};padding:0 4px` }[k] || ''; };
        const paintEm = () => {
          const m = curM();
          emRow.innerHTML = EM_TILES.map(([k, n]) => `<button class="ce-et" type="button" data-em="${k}" aria-label="${n}" aria-pressed="${m === k}"><b style="${tile(k)}">가</b></button>`).join('');
          emcRow.hidden = !m;
          emcRow.querySelectorAll('[data-ec]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.ec === ec()));
        };
        emRow = h('<div class="ce-ets" role="group" aria-label="강조 모양"></div>');
        emcRow = h(`<div class="ce-scroll ce-inks" role="group" aria-label="강조 색">${EM_COLORS.map((c) => c ? `<button class="ce-ink" type="button" data-ec="${c}" aria-label="강조 색 ${c}" style="background:${c}"></button>` : '<button class="ce-ink auto" type="button" data-ec="" aria-label="강조 색: 테마에 맞춤">A</button>').join('')}<label class="ce-ink ce-inkcust" aria-label="강조 색 직접 고르기"><input type="color" value="${ec() || '#d9533f'}"></label></div>`);
        emRow.addEventListener('click', (e) => {
          const b = e.target.closest('[data-em]'); if (!b) return;
          const m = b.dataset.em;
          s.em = m || 'none'; s.emK = 1;
          st.marks.forEach((mk) => { const c = markStyle(mk, s.em); mk[2] = { m, k: c.k }; });
          touch(); paintEm(); draw();
          if (m && !st.marks.length) toast('카드 글을 눌러 고치는 중에 낱말을 두 번 눌러 고르고 위쪽 「강조」를 누르세요');
        });
        emcRow.addEventListener('click', (e) => { const b = e.target.closest('[data-ec]'); if (!b) return; s.emColor = b.dataset.ec; touch(); paintEm(); draw(); });
        emcRow.querySelector('input').addEventListener('input', (e) => { s.emColor = e.target.value.toLowerCase(); touch(); paintEm(); draw(150); });
        paintEm();
      }
      const top = h('<div class="ce-row"></div>'); top.append(sz, al, vp);
      const lab = (n, el) => { const r = h(`<div class="ce-row ce-lrow"><span class="ce-cap">${n}</span></div>`); r.append(el); return r; };
      if (emcRow) { const r = lab('강조색', emcRow); r.hidden = emcRow.hidden; emcRow.hidden = false; emcRow = r; } // 이제부터 paintEm 은 이름표째 숨기고 보인다
      const low = lab('글자색', ink); low.append(write, copyBtn, ...(saveEx ? [saveEx] : []), swap);
      panel.append(top, fonts, ...(emRow ? [emRow, emcRow] : []), low);
    }

    // 배치 탭: 글이 놓이는 모양을 배경·색·글꼴과 따로 고른다. 작은 그림은 지금 글·배경 그대로 그려서 보여 준다
    const thumbCache = new Map();
    function buildLayout() {
      const s = st.style, cur = s.layout || '';
      const row = h(`<div class="ce-scroll ce-los" role="group" aria-label="글 놓는 모양">${CARD_LAYOUTS.map(([k, n]) => `<button class="ce-lo" type="button" data-lo="${k}" aria-pressed="${k === cur}" aria-label="${n}"><i></i><span>${n}</span></button>`).join('')}</div>`);
      const top = h('<div class="ce-blk"><span class="ce-cap">글 놓는 모양</span></div>'); top.append(row);
      row.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lo]'); if (!b) return;
        const was = s.layout || ''; s.layout = b.dataset.lo; if (LAYOUT_ALIGN[s.layout]) s.align = LAYOUT_ALIGN[s.layout]; else if (LAYOUT_ALIGN[was]) s.align = 'left'; touch(); // 가운데 맞춤 배치에서 나올 때만 왼쪽으로 돌려놓고, 그 밖에는 고른 정렬을 그대로 둔다
        row.querySelectorAll('.ce-lo').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(0);
      });
      panel.append(top);
      // 작은 그림은 하나씩 그려서 채운다 (지금 카드 모양이 바뀌면 다시 그린다)
      const key = JSON.stringify([st.text, st.source, st.marks, { ...s, layout: '', align: '' }, st.usePhoto && st.img ? [st.img.width, st.ph] : 0]);
      if (thumbCache.key !== key) { thumbCache.clear(); thumbCache.key = key; }
      (async () => {
        for (const [k] of CARD_LAYOUTS) {
          if (!row.isConnected || closed) return;
          const slot = row.querySelector(`[data-lo="${k}"] i`); if (!slot) continue;
          let img = thumbCache.get(k);
          if (!img) {
            try {
              const c = await renderCardNews(book, st.text, rOpts({ layout: k, align: LAYOUT_ALIGN[k] || (LAYOUT_ALIGN[s.layout || ''] ? 'left' : (s.align || 'left')) }));
              img = document.createElement('canvas'); img.width = 96; img.height = Math.round(96 * c.height / c.width); img.getContext('2d').drawImage(c, 0, 0, img.width, img.height);
              thumbCache.set(k, img);
            } catch (err) { continue; }
          }
          if (!row.isConnected) return;
          slot.replaceChildren(img.cloneNode ? (() => { const d = document.createElement('canvas'); d.width = img.width; d.height = img.height; d.getContext('2d').drawImage(img, 0, 0); return d; })() : img);
          await new Promise((r) => setTimeout(r, 0));
        }
        fitTray();
      })();
    }

    // 화면비율 탭: 비율 + 아래 책 정보
    function buildRatio() {
      const s = st.style;
      const label = { '4:5': '4:5 피드', '1:1': '1:1', '9:16': '9:16 스토리' };
      const tiles = h(`<div class="ce-ratios" role="group" aria-label="화면 비율">${CARD_RATIOS.map(([r, w, hh]) => `<button type="button" class="ce-rt" data-ratio="${r}" data-k="${r}" aria-pressed="${r === s.ratio}"><i style="aspect-ratio:${w} / ${hh}"></i><b>${label[r] || r}</b></button>`).join('')}</div>`);
      tiles.addEventListener('click', (e) => { const b = e.target.closest('[data-ratio]'); if (!b) return; s.ratio = b.dataset.ratio; touch(); tiles.querySelectorAll('.ce-rt').forEach((x) => x.setAttribute('aria-pressed', x === b)); regenIllust().then(() => draw()); });
      const top = h(`<div class="ce-row"><button class="ce-chip" type="button" id="ceBook" aria-pressed="${s.showBook !== false}">카드 아래에 책 정보 넣기</button><span style="flex:1"></span></div>`);
      top.querySelector('#ceBook').addEventListener('click', (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', on); s.showBook = on; touch(); draw(); });
      panel.append(top, tiles);
    }

    // ── 닫기·저장 ──
    const vv = window.visualViewport;
    // 글을 고칠 때: 키보드 위에 남는 공간에 카드가 통째로 들어가도록 크기만 맞춘다.
    // 카드를 밀어 올리거나 겹쳐 가리지 않고, 키보드가 움직이는 동안 들어오는 크기 변화는 한 번으로 모아서 화면이 출렁이지 않게 한다.
    const kbOn = () => !!vv && window.innerHeight - vv.height > 120;
    let kbKey = '', fitRaf = 0;
    const applyKeyboard = () => {
      fitRaf = 0; if (closed) return;
      const on = kbOn(), key = on ? Math.round(vv.height) + '|' + Math.round(vv.offsetTop) : '';
      if (key === kbKey) return; // 값이 그대로면 아무것도 바꾸지 않는다
      kbKey = key;
      if (on) { root.style.bottom = 'auto'; root.style.top = vv.offsetTop + 'px'; root.style.height = vv.height + 'px'; root.classList.add('kb'); }
      else { root.style.bottom = ''; root.style.height = ''; root.style.top = ''; root.classList.remove('kb'); }
      requestAnimationFrame(() => { placeInline(); if (on) autoZoom(); else autoUnzoom(); });
      setTimeout(reveal, 80);
    };
    const fitKeyboard = () => { if (!fitRaf) fitRaf = requestAnimationFrame(applyKeyboard); };
    if (vv) { vv.addEventListener('resize', fitKeyboard); vv.addEventListener('scroll', fitKeyboard); }
    function close(result) {
      if (closed) return;
      if (vv) { vv.removeEventListener('resize', fitKeyboard); vv.removeEventListener('scroll', fitKeyboard); }
      closed = true; clearTimeout(timer); if (window.CSS && CSS.highlights) CSS.highlights.delete('ce-em'); window.removeEventListener('resize', placeInline);
      urls.forEach((u) => URL.revokeObjectURL(u));
      root.remove(); document.body.classList.remove('ce-open'); if (appEl) appEl.inert = wasInert; if (!document.getElementById('editor')) document.body.classList.remove('editing');
      try { window.scrollTo(0, scrollY0); } catch (e) { /* 무시 */ }
      resolve(result);
    }
    root.querySelector('.ce-x').addEventListener('click', () => {
      if (dirty && !confirmLeave()) return;
      close(null);
    });
    const re = root.querySelector('#ceRe'); // 사진 편집 화면으로 돌아가 영역을 다시 골라 추출한다
    if (re) re.addEventListener('click', () => { if (dirty && !confirmLeave('고친 내용이 사라져요. 다시 추출하려면 한 번 더 누르세요')) return; toast('영역을 다시 골라 ‘문장 추출’을 눌러 주세요'); close(null); });
    let leaveArmed = 0;
    function confirmLeave(msg = '고친 내용이 저장되지 않아요. 닫으려면 ✕를 한 번 더 누르세요') { // 시트 안의 confirm 대신, 한 번 더 누르면 닫는 방식
      if (Date.now() - leaveArmed < 3000) return true;
      leaveArmed = Date.now(); toast(msg); return false;
    }
    saveBox.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-do]'); if (!b || saving) return;
      if (!st.text.trim() && !(cover && st.usePhoto && st.img)) return toast(cover ? '표지에 넣을 제목을 적어 주세요' : '카드에 넣을 문장을 적어 주세요');
      saving = true; b.disabled = true;
      try {
        clearTimeout(timer);
        const c = await renderCardNews(book, st.text, rOpts());
        const style = { ...st.style, photo: undefined };
        delete style.photo; delete style.usePhoto;
        if (st.usePhoto && st.img) { style.usePhoto = true; style.photo = { ...st.ph }; }
        { const lead = st.text.length - st.text.trimStart().length, len = st.text.trim().length; style.marks = st.marks.map(([s0, e0, x]) => [Math.max(0, s0 - lead), Math.min(len, e0 - lead), ...(x ? [x] : [])]).filter(([s0, e0]) => e0 > s0); if (!style.marks.length) delete style.marks; }
        close({ action: b.dataset.do, canvas: c, text: st.text.trim(), source: st.source.trim(), style, bgBlob: st.usePhoto && st.img ? st.bgBlob : null });
      } catch (err) { saving = false; b.disabled = false; toast('저장하지 못했어요: ' + (err.message || err)); }
    });
    root.querySelectorAll('.ce-tab').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));
    stage.addEventListener('pointerdown', (e) => { if (st.open && (e.target === stage || e.target === note)) closeTray(); }); // 카드 둘레 빈 곳을 누르면 접힌다

    // 저장된 사진 배경 불러오기
    (async () => {
      if (st.bgBlob && st.usePhoto) {
        try { st.img = await fileToCanvas(st.bgBlob, BG_MAX); } catch (e) { st.usePhoto = false; }
      }
      setTab('text'); draw();
    })();
    window.__cardEditor = { st, draw, setTab, openTab, closeTray, get box() { return lastBox; } }; // 시험용
  });
}
