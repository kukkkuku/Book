// 사진 편집: 자르기 · 형광펜 · 문장 추출 (모두 기기 안에서 처리)
import { el, fileToCanvas, scaleCanvas, rotateCanvas } from './util.js';
import { icon } from './icons.js';
import { readTextBlockQ } from './ocr.js';
import { highlightRegions, whitenHighlights, isolateHighlighted } from './imgproc.js';
import { reflowOcr } from './textproc.js';

export const HL_COLORS = [['#fff35c', '노랑'], ['#8ff08f', '연두'], ['#ff9ad5', '분홍'], ['#8fd3ff', '하늘']];
const BRUSHES = [['가늘게', 0.012], ['보통', 0.019], ['굵게', 0.03]];
const MAX_SIDE = 2200, VIEW_SIDE = 1500, HISTORY = 6;

// 형광펜 획: 직선에 가까우면 곧게 펴 준다 (글줄을 따라 칠할 때 삐뚤어지지 않게)
export function straighten(pts, width) {
  if (pts.length < 3) return pts;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sy = 0;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); sy += p.y; }
  const w = maxX - minX, h = maxY - minY;
  if (w > width * 2 && h < Math.max(w * 0.18, width * 0.9)) {
    const y = sy / pts.length, a = pts[0], b = pts[pts.length - 1];
    return [{ x: a.x, y }, { x: b.x, y }];
  }
  return pts;
}

// 형광펜 획들이 지나간 영역(여러 획이 겹치면 하나로 합침)
export function strokeRegions(strokes, iw, ih) {
  const boxes = strokes.map((s) => {
    const pad = s.width * 0.75 + 6;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of s.pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return { x0: Math.max(0, x0 - pad), y0: Math.max(0, y0 - pad), x1: Math.min(iw, x1 + pad), y1: Math.min(ih, y1 + pad) };
  });
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1) {
          boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
          boxes.splice(j, 1); merged = true; break outer;
        }
      }
    }
  }
  boxes.sort((a, b) => (Math.abs(a.y0 - b.y0) < 20 ? a.x0 - b.x0 : a.y0 - b.y0));
  return boxes.map((b) => ({ x: Math.round(b.x0), y: Math.round(b.y0), w: Math.round(b.x1 - b.x0), h: Math.round(b.y1 - b.y0) })).filter((r) => r.w > 8 && r.h > 8);
}

// 읽은 글자를 문장 단위로 줄바꿈해 돌려준다
export function toSentences(text) {
  const flat = reflowOcr(text) || String(text || '').replace(/\s+/g, ' ').trim();
  return flat.replace(/([.!?。？！…]["'”’)]?)\s+/g, '$1\n').replace(/(다\.)\s*/g, '$1\n').replace(/\n{2,}/g, '\n').trim();
}

// 한글 줄 끝에 붙은 짧은 영문 조각(그늘·먼지를 글자로 읽은 흔적: 'EY' 같은 것)을 떼어 낸다
export function cleanOcrLine(line) {
  let t = String(line || '').replace(/\s+/g, ' ').trim();
  if ((t.match(/[가-힣]/g) || []).length < 4) return t;
  const junk = (w) => /^[A-Za-z]{1,3}$/.test(w) && !/^(I|a|A|an|to|of|in|on|is|it)$/i.test(w);
  const ws = t.split(' ');
  while (ws.length > 2 && junk(ws[ws.length - 1])) ws.pop();
  while (ws.length > 2 && junk(ws[0])) ws.shift();
  return ws.join(' ');
}

// 짧은 글귀(줄이 적고 한 줄이 짧음)는 책에 인쇄된 줄 나눔 그대로 둔다. 긴 본문은 null 을 돌려 문장 단위로 다시 엮게 한다.
export function keepLines(text) {
  const ls = String(text || '').split('\n').map(cleanOcrLine).filter(Boolean);
  if (ls.length < 2 || ls.length > 8 || ls.some((l) => [...l].length > 24)) return null;
  return ls.join('\n');
}

// 큰 글(주된 글)과 작은 글(화자·출처)을 글자 크기로 나눈다: 위나 아래에 붙은 작은 글 1~3줄을 화자·출처로 본다
// 같은 줄이 조각으로 나뉘어 읽혔으면(쪽 아래의 ‘제목 | 저자’ 줄처럼) 한 줄로 이어 붙인다. 같은 자리를 두 번 읽은 조각은 더 긴 쪽만 남긴다.
function mergeRows(ls) {
  const top = (l) => l.y, bot = (l) => (l.yb != null ? l.yb : l.y + l.h * 1.44);
  const rows = [];
  for (const l of [...ls].sort((a, c) => top(a) - top(c))) {
    const r = rows.find((x) => Math.min(bot(x), bot(l)) - Math.max(top(x), top(l)) >= 0.5 * Math.min(bot(x) - top(x), bot(l) - top(l)));
    if (r) r.parts.push(l); else rows.push({ y: top(l), yb: bot(l), parts: [l] });
    if (r) { r.y = Math.min(r.y, top(l)); r.yb = Math.max(r.yb, bot(l)); }
  }
  return rows.map((r) => {
    if (r.parts.length === 1) return r.parts[0];
    const ps = r.parts.sort((a, c) => (a.x0 ?? 0) - (c.x0 ?? 0)), kept = [];
    for (const p of ps) {
      const d = kept.find((k) => k.x1 != null && p.x0 != null && Math.min(k.x1, p.x1) - Math.max(k.x0, p.x0) > 0.4 * Math.min(k.x1 - k.x0, p.x1 - p.x0));
      if (!d) kept.push({ ...p }); else if (p.text.length > d.text.length) Object.assign(d, p);
    }
    kept.sort((a, c) => (a.x0 ?? 0) - (c.x0 ?? 0));
    return { text: kept.map((k) => k.text).join(' ').replace(/\s+/g, ' ').trim(), h: Math.min(...kept.map((k) => k.h)), y: r.y, yb: r.yb, x0: kept[0].x0, x1: kept[kept.length - 1].x1 };
  });
}

// 맨 위 1~3줄이 본문과 크게 떨어져 있으면(줄 간격의 2.5배 넘게) 제목으로 보고 나눈다. 아니면 null
export function splitHeading(lines) {
  const ls = (lines || []).filter((l) => l && l.text && l.y != null).sort((a, b) => a.y - b.y);
  if (ls.length < 4) return null;
  const gaps = ls.slice(1).map((l, i) => l.y - ls[i].y);
  const pitch = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  for (let i = 0; i < Math.min(3, gaps.length); i++) {
    if (gaps[i] > Math.max(pitch * 2.5, ls[i].h * 2.2) && ls.length - (i + 1) >= 2) return { head: ls.slice(0, i + 1), body: ls.slice(i + 1) };
  }
  return null;
}

// 큰 글(주된 글)과 작은 글(화자·출처)을 글자 크기로 나눈다: 위나 아래에 붙은 작은 글 1~3줄을 화자·출처로 본다
export function splitSource(lines) {
  let ls = (lines || []).filter((l) => l && l.text && l.h > 0);
  if (ls.length >= 3) ls = ls.filter((l) => !/^[\d\s.,·-]{1,5}$/.test(l.text)); // 쪽 번호(숫자만 있는 짧은 줄)는 글이 아니라 버린다 (줄을 잇기 전에 빼야 아래 제목 줄에 붙지 않는다)
  if (ls.length >= 2 && ls.every((l) => l.y != null)) ls = mergeRows(ls);
  if (ls.length < 3) return { main: ls, source: [] };
  const hs = ls.map((l) => l.h).sort((a, b) => a - b);
  const big = hs[Math.floor(hs.length * 0.75)];
  // 영문은 글자 모양에 따라 줄 높이가 들쭉날쭉해서 더 작을 때만 화자·출처로 본다
  const text = ls.map((l) => l.text).join('');
  const latinText = (text.match(/[A-Za-z]/g) || []).length > (text.match(/[가-힣]/g) || []).length;
  const isSmall = (l) => l.h < big * (latinText ? 0.5 : 0.62);
  let a = 0, b = ls.length; // [a, b) = 주된 글
  const lead = [], trail = [];
  while (a < b - 1 && isSmall(ls[a]) && lead.length < 3) lead.push(ls[a++]);
  while (b - 1 > a && isSmall(ls[b - 1]) && trail.length < 3) trail.unshift(ls[--b]);
  // 글이 앉은 덩어리에서 멀리 떨어진 맨 아래(또는 맨 위) 한 줄이 조금이라도 작으면 쪽 아래·위의 제목·저자 줄로 본다 (글자 크기 차이가 크지 않아도)
  const gapOK = (arr, i, j) => { const rest = arr.filter((_, k) => k !== i); if (rest.length < 2) return false; const pitch = Math.max(1, ...rest.slice(1).map((l, k) => l.y - rest[k].y).filter((v) => v > 0).sort((x, y) => x - y).slice(0, 1)); return Math.abs(arr[i].y - arr[j].y) > pitch * 3.5; };
  const avgH = (arr) => arr.reduce((s2, l) => s2 + l.h, 0) / Math.max(1, arr.length);
  if (!trail.length && b - a >= 3 && ls.every((l) => l.y != null) && gapOK(ls, b - 1, b - 2) && ls[b - 1].h < avgH(ls.slice(a, b - 1)) * 0.85 && !latinText) trail.unshift(ls[--b]);
  if (!lead.length && b - a >= 3 && ls.every((l) => l.y != null) && gapOK(ls, a, a + 1) && ls[a].h < avgH(ls.slice(a + 1, b)) * 0.85 && !latinText) lead.push(ls[a++]);
  const main = ls.slice(a, b);
  const avg = (arr) => arr.reduce((s2, l) => s2 + l.h, 0) / Math.max(1, arr.length);
  const source = [...lead, ...trail];
  // 작은 글 전체의 평균이 주된 글보다 충분히 작을 때만 인정 (본문처럼 줄 크기가 비슷하면 나누지 않는다)
  if (!source.length || avg(main) < avg(source) * 1.1) return { main: ls, source: [] };
  // 위·아래에 모두 있으면 둘 중 더 작은(= 출처에 가까운) 쪽만 화자·출처로 본다
  if (lead.length && trail.length) {
    const keepLead = avg(lead) <= avg(trail);
    return keepLead ? { main: [...main, ...trail], source: lead, where: 'top' } : { main: [...lead, ...main], source: trail, where: 'bottom' };
  }
  return { main, source, where: lead.length ? 'top' : 'bottom' };
}

function cropCanvas(src, r, minSide = 0) {
  const k = minSide ? Math.min(3, Math.max(1, minSide / Math.max(r.w, r.h))) : 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(r.w * k)); c.height = Math.max(1, Math.round(r.h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return c;
}

function padRegion(r, cv, f) {
  if (!f) return r;
  const px = Math.round(r.w * f), py = Math.round(r.h * f);
  const x = Math.max(0, r.x - px), y = Math.max(0, r.y - py);
  return { x, y, w: Math.min(cv.width, r.x + r.w + px) - x, h: Math.min(cv.height, r.y + r.h + py) - y };
}

function drawStrokes(g, strokes, k) {
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const s of strokes) {
    g.strokeStyle = s.color; g.lineWidth = Math.max(1, s.width * k);
    g.beginPath();
    g.moveTo(s.pts[0].x * k, s.pts[0].y * k);
    if (s.pts.length === 1) g.lineTo(s.pts[0].x * k + 0.01, s.pts[0].y * k);
    for (let i = 1; i < s.pts.length; i++) g.lineTo(s.pts[i].x * k, s.pts[i].y * k);
    g.stroke();
  }
  g.restore();
}

// ctx: { title, toast(msg), onExcerpt(text) → Promise, onSave(canvas, 'copy'|'replace') → Promise }
export async function openEditor(item, ctx) {
  const src = await fileToCanvas(item.blob, MAX_SIDE);
  return new Promise((resolve) => {
    let base = src, strokes = [], history = [], tool = 'crop'; // crop = 영역 고르기(자르기·문장 추출), mark = 형광펜
    let sel = null, color = HL_COLORS[0][0], brushIdx = 1, busy = false, cur = null, drag = null;
    const view = el('canvas', { class: 'ed-view' }), over = el('canvas', { class: 'ed-over' });
    const stage = el('div', { class: 'ed-stage' }, view, over);
    const bar = el('div', { class: 'ed-bar' });
    const panel = el('div', { class: 'ed-panel', hidden: true });
    const panelX = el('button', { class: 'x-btn ed-panel-x', type: 'button', 'aria-label': '닫기', text: '✕', onclick: () => { panel.hidden = true; } });
    const setPanel = (...nodes) => panel.replaceChildren(panelX, ...nodes); // 글자 읽기 결과 창도 같은 ✕로 닫는다
    const saveBtn = el('button', { class: 'ed-save', text: '저장', onclick: () => askSave() });
    const backBtn = el('button', { class: 'ed-back', type: 'button', 'aria-label': '닫기', onclick: () => close() }); backBtn.innerHTML = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
    // 여러 장 편집: 위에 ‹ 2 / 6 › 를 두고 앞뒤 사진으로 넘긴다
    function stepEl() {
      if (!ctx.step) return null;
      const [i, n] = ctx.step;
      const go = (d) => { if (busy) return; if (dirty() && !confirm('저장하지 않은 편집이 있어요. 다른 사진으로 넘어갈까요?')) return; done(false, d); };
      const arrow = (d, on) => { const b = el('button', { class: 'ed-step-b', type: 'button', 'aria-label': d < 0 ? '앞 사진' : '다음 사진', disabled: !on, onclick: () => go(d) }); b.innerHTML = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`; return b; };
      return el('div', { class: 'ed-step', role: 'group', 'aria-label': `여러 장 편집 ${n}장 중 ${i}번째` }, arrow(-1, i > 1), el('span', {}, el('b', { text: String(i) }), ` / ${n}`), arrow(1, i < n));
    }
    let markSnap = null; // 형광펜을 켤 때의 상태: 취소하면 여기로 돌아간다
    const undoBtn = el('button', { class: 'ed-ic ed-undo', 'aria-label': '되돌리기', title: '되돌리기', onclick: () => undo() }); undoBtn.innerHTML = icon('undo');
    const root = el('div', { id: 'editor', role: 'dialog', 'aria-label': '사진 편집' },
      el('div', { class: 'ed-top' }, backBtn, el('b', { text: '사진 편집' }), saveBtn), // 카드 편집기와 같은 배치: 왼쪽 뒤로 · 가운데 제목 · 오른쪽 저장
      stepEl(), stage, panel, bar);
    document.body.append(root); document.body.classList.add('editing');

    const dirty = () => history.length > 0;
    const snap = () => { history.push({ base, strokes: strokes.map((s) => ({ ...s, pts: s.pts.slice() })) }); if (history.length > HISTORY) history.shift(); };
    function undo() {
      const h = history.pop(); if (!h) return;
      base = h.base; strokes = h.strokes; sel = defaultSel(); layout(); refresh();
    }
    function defaultSel() {
      if (tool !== 'crop') return null;
      const m = 0.04; return { x: base.width * m, y: base.height * m, w: base.width * (1 - 2 * m), h: base.height * (1 - 2 * m) };
    }

    // 화면 크기에 맞춰 캔버스를 배치
    let kView = 1; // 화면 캔버스 픽셀 / 이미지 픽셀
    function layout() {
      const r = stage.getBoundingClientRect();
      const fit = Math.min((r.width - 16) / base.width, (r.height - 16) / base.height);
      const cssW = Math.max(40, Math.floor(base.width * fit)), cssH = Math.max(40, Math.floor(base.height * fit));
      kView = Math.min(1, VIEW_SIDE / Math.max(base.width, base.height));
      for (const c of [view, over]) {
        c.width = Math.max(1, Math.round(base.width * kView)); c.height = Math.max(1, Math.round(base.height * kView));
        c.style.width = cssW + 'px'; c.style.height = cssH + 'px';
      }
      redraw();
    }
    function redraw() {
      const g = view.getContext('2d');
      g.clearRect(0, 0, view.width, view.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(base, 0, 0, view.width, view.height);
      if (cur) drawStrokes(g, [...strokes, cur], kView); else drawStrokes(g, strokes, kView);
      drawOver();
    }
    const cssScale = () => over.width / (parseFloat(over.style.width) || over.width); // 화면 캔버스 픽셀 / css 픽셀
    function drawOver() {
      const g = over.getContext('2d');
      g.clearRect(0, 0, over.width, over.height);
      if (!sel || tool === 'mark') return;
      const k = kView, s = cssScale();
      const x = sel.x * k, y = sel.y * k, w = sel.w * k, h = sel.h * k;
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.beginPath(); g.rect(0, 0, over.width, over.height); g.rect(x, y, w, h); g.fill('evenodd');
      g.strokeStyle = '#f0655b'; g.lineWidth = 2 * s; g.strokeRect(x, y, w, h);
      g.strokeStyle = 'rgba(240,101,91,.4)'; g.lineWidth = 1 * s;
      for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x + (w * i) / 3, y); g.lineTo(x + (w * i) / 3, y + h); g.moveTo(x, y + (h * i) / 3); g.lineTo(x + w, y + (h * i) / 3); g.stroke(); }
      g.fillStyle = '#f0655b';
      for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { g.beginPath(); g.arc(cx, cy, 11 * s, 0, Math.PI * 2); g.fill(); }
    }

    // 포인터 → 이미지 좌표
    function toImg(e) {
      const r = over.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * base.width, y: ((e.clientY - r.top) / r.height) * base.height };
    }
    const clampSel = () => {
      const minS = 24 / (parseFloat(over.style.width) / base.width);
      sel.w = Math.max(minS, Math.min(sel.w, base.width)); sel.h = Math.max(minS, Math.min(sel.h, base.height));
      sel.x = Math.max(0, Math.min(sel.x, base.width - sel.w)); sel.y = Math.max(0, Math.min(sel.y, base.height - sel.h));
    };
    over.addEventListener('pointerdown', (e) => {
      if (busy) return;
      over.setPointerCapture(e.pointerId);
      const p = toImg(e);
      if (tool === 'mark') {
        snap();
        const width = base.width * BRUSHES[brushIdx][1];
        cur = { color, width, pts: [p] };
        refresh(); return;
      }
      const thr = 34 / (parseFloat(over.style.width) / base.width); // 손가락으로 잡기 쉬운 반경
      if (sel) {
        const corners = [[sel.x, sel.y, 'nw'], [sel.x + sel.w, sel.y, 'ne'], [sel.x, sel.y + sel.h, 'sw'], [sel.x + sel.w, sel.y + sel.h, 'se']];
        const hit = corners.find(([cx, cy]) => Math.hypot(p.x - cx, p.y - cy) < thr);
        if (hit) { drag = { type: 'resize', c: hit[2], sel: { ...sel } }; return; }
        if (p.x > sel.x && p.x < sel.x + sel.w && p.y > sel.y && p.y < sel.y + sel.h) { drag = { type: 'move', p0: p, sel: { ...sel } }; return; }
      }
      drag = { type: 'new', p0: p };
      sel = { x: p.x, y: p.y, w: 1, h: 1 };
    });
    over.addEventListener('pointermove', (e) => {
      if (tool === 'mark' && cur) {
        const p = toImg(e), last = cur.pts[cur.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) > cur.width * 0.08) { cur.pts.push(p); redraw(); }
        return;
      }
      if (!drag) return;
      const p = toImg(e);
      if (drag.type === 'new') {
        sel = { x: Math.min(drag.p0.x, p.x), y: Math.min(drag.p0.y, p.y), w: Math.abs(p.x - drag.p0.x), h: Math.abs(p.y - drag.p0.y) };
      } else if (drag.type === 'move') {
        sel = { ...drag.sel, x: drag.sel.x + (p.x - drag.p0.x), y: drag.sel.y + (p.y - drag.p0.y) };
      } else {
        const s0 = drag.sel; let x0 = s0.x, y0 = s0.y, x1 = s0.x + s0.w, y1 = s0.y + s0.h;
        if (drag.c.includes('n')) y0 = p.y; else y1 = p.y;
        if (drag.c.includes('w')) x0 = p.x; else x1 = p.x;
        sel = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
      }
      sel.x = Math.max(0, sel.x); sel.y = Math.max(0, sel.y);
      sel.w = Math.min(sel.w, base.width - sel.x); sel.h = Math.min(sel.h, base.height - sel.y);
      drawOver();
    });
    const up = () => {
      if (tool === 'mark' && cur) {
        cur.pts = straighten(cur.pts, cur.width);
        strokes.push(cur); cur = null; redraw(); refresh(); return;
      }
      if (drag) { drag = null; if (sel && (sel.w < 20 || sel.h < 20)) sel = tool === 'crop' ? defaultSel() : null; else if (sel) clampSel(); drawOver(); refresh(); }
    };
    over.addEventListener('pointerup', up);
    over.addEventListener('pointercancel', up);

    // ── 도구 ──
    function setTool(t) {
      tool = t; cur = null; drag = null; sel = defaultSel();
      panel.hidden = true;
      layout(); refresh();
    }
    // 사진 속에 이미 칠해진 형광 표시 (캔버스가 바뀔 때만 다시 찾는다)
    let hlCache = null;
    const hlFound = () => {
      if (!hlCache || hlCache.base !== base) { let r = { regions: [] }; try { r = highlightRegions(base); } catch (e) { /* 무시 */ } hlCache = { base, bg: r.bg, regions: (r.regions || []).map((g) => ({ x: Math.round(g.x * base.width), y: Math.round(g.y * base.height), w: Math.round(g.w * base.width), h: Math.round(g.h * base.height) })) }; }
      return hlCache.regions;
    };
    const hlBg = () => (hlCache && hlCache.bg) || null;
    const btn = (text, onclick, attrs = {}) => el('button', { class: 'ed-btn', text, onclick, ...attrs });
    function refresh() {
      saveBtn.disabled = !dirty() || busy;
      undoBtn.disabled = !dirty() || busy;
      const ib = (ic, name, onclick, attrs = {}) => { const b = el('button', { class: 'ed-ic', 'aria-label': name, title: name, onclick, ...attrs }); b.innerHTML = icon(ic); return b; };
      const act = (ic, label, key, onclick, gold = false) => { const b = el('button', { class: 'ed-act' + (gold ? ' gold' : ''), 'data-act': key, onclick, disabled: busy }); b.innerHTML = icon(ic); b.append(label); return b; };
      if (tool === 'crop') {
        // 들어오면 영역이 먼저 보이고, 그 영역에 자르기 / 문장 추출을 한다
        const hl = hlFound();
        const opts = [];
        if (strokes.length) opts.push(btn('내가 칠한 곳 읽기', () => extract(strokeRegions(strokes, base.width, base.height), { skipSplit: true }), { icon: 'brush' }));
        if (hl.length) opts.push(btn(`사진 속 형광 읽기 (${hl.length}곳)`, () => extract(hl, { skipSplit: true, isolate: true }), { icon: 'highlight' }));
        bar.replaceChildren(
          ...(opts.length ? [el('div', { class: 'ed-row' }, ...opts)] : []),
          el('div', { class: 'ed-acts' },
            undoBtn, ib('turn', '오른쪽으로 돌리기', () => turn(), { 'data-act': 'turn', disabled: busy }), el('i', { class: 'ed-sep', 'aria-hidden': 'true' }),
            act('crop', '자르기', 'crop', () => applyCrop(), true),
            act('extract', '문장 추출', 'extract', () => extract(sel ? [{ ...sel }] : [{ x: 0, y: 0, w: base.width, h: base.height }])),
            act('marker', '형광펜', 'mark', () => { markSnap = { strokes: strokes.map((t) => ({ ...t, pts: t.pts.slice() })), hist: history.length }; setTool('mark'); })));
      } else {
        bar.replaceChildren(
          el('div', { class: 'ed-row one' },
            ...HL_COLORS.map(([c, name]) => el('button', { class: 'ed-dot' + (c === color ? ' on' : ''), style: `background:${c}`, 'aria-label': name, onclick: () => { color = c; refresh(); } })),
            ...BRUSHES.map(([name], i) => el('button', { class: 'ed-chip' + (i === brushIdx ? ' on' : ''), text: name, onclick: () => { brushIdx = i; refresh(); } })),
            el('i', { class: 'ed-sep', 'aria-hidden': 'true' }), undoBtn, ib('trash', '모두 지우기', () => { if (!strokes.length) return; snap(); strokes = []; redraw(); refresh(); }, { disabled: !strokes.length })),
          // 켜진 도구만 남기고 취소 · 완료 (카드 편집기와 같은 방식)
          el('div', { class: 'ed-acts' }, (() => { const b = act('marker', '형광펜', 'mark', () => {}); b.classList.add('on'); return b; })(), el('i', { class: 'ed-sep', 'aria-hidden': 'true' }),
            el('button', { class: 'ed-pill', text: '취소', onclick: () => { const m = markSnap; markSnap = null; if (m) { strokes = m.strokes; history.length = Math.min(history.length, m.hist); redraw(); } setTool('crop'); } }),
            el('button', { class: 'ed-pill ok', text: '완료', onclick: () => { markSnap = null; setTool('crop'); } })));
      }
    }

    function applyCrop() {
      if (!sel || busy) return;
      const r = { x: Math.round(sel.x), y: Math.round(sel.y), w: Math.round(sel.w), h: Math.round(sel.h) };
      if (r.w < 20 || r.h < 20) return ctx.toast('영역이 너무 작아요');
      snap();
      base = cropCanvas(base, r);
      strokes = strokes.map((s) => ({ ...s, pts: s.pts.map((p) => ({ x: p.x - r.x, y: p.y - r.y })) }));
      sel = defaultSel(); layout(); refresh();
      ctx.toast('잘랐어요. 저장을 눌러야 보관돼요');
    }

    // 오른쪽으로 90도: 칠한 형광펜도 같이 돌린다
    function turn() {
      if (busy) return;
      snap();
      const H = base.height;
      base = rotateCanvas(base, 90);
      strokes = strokes.map((s) => ({ ...s, pts: s.pts.map((p) => ({ x: H - p.y, y: p.x })) }));
      sel = defaultSel(); layout(); refresh();
    }

    async function extract(regions, { skipSplit = false, isolate = false } = {}) {
      if (busy || !regions.length) return;
      busy = true; refresh();
      let stop = false;
      const note = el('p', { class: 'ed-hint', text: '글자를 읽는 중… (처음엔 잠시 걸려요)' });
      panel.hidden = false;
      setPanel(note, btn('중단', () => { stop = true; note.textContent = '중단하는 중…'; }));
      try {
        const out = []; let low = false, bestQ = 0, lastLines = null;
        for (let i = 0; i < regions.length && !stop; i++) {
          const head = regions.length > 1 ? `${i + 1} / ${regions.length} · ` : '';
          note.textContent = `${head}글자를 읽는 중…`;
          // 형광펜이 입혀지지 않은 원래 화면에서 읽는다
          // 기울어진 글줄 끝이 영역 가장자리에서 잘리지 않도록 사방으로 조금 넉넉하게 잡는다
          const rg = padRegion(regions[i], plainBase(), regions.length === 1 && regions[0].w >= plainBase().width * 0.98 && regions[0].h >= plainBase().height * 0.98 ? 0 : 0.07);
          const crop = cropCanvas(plainBase(), rg, 1400);
          // 사진 속 형광 읽기: 형광 친 글만 남기고(칠하지 않은 이웃 글은 지움) 띠는 지운다. 그 밖에는 띠만 지우고 읽는다
          const c = isolate && hlBg() ? isolateHighlighted(crop, hlBg()) : whitenHighlights(crop);
          const r = await readTextBlockQ(scaleCanvas(c, MAX_SIDE), { shouldStop: () => stop, onStep: (label) => { note.textContent = `${head}${label === '기본' ? '글자를 읽는 중…' : `잘 안 읽혀서 다시 시도 중… (${label})`}`; } });
          if (r.text.trim()) out.push(r.text);
          lastLines = r.lines;
          if (r.low) low = true;
          bestQ = Math.max(bestQ, r.q);
        }
        if (stop && !out.length) { panel.hidden = true; return; }
        // 한 덩어리를 읽었을 때: 작은 글(화자·출처)과 주된 글을 나눈다
        let source = '', auto = false, mainText = out.join('\n'), head = '';
        if (regions.length === 1 && lastLines && !skipSplit) {
          const sp = splitSource(lastLines);
          if (sp.source.length) { source = sp.source.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim(); mainText = sp.main.map((l) => l.text).join('\n'); auto = true; }
          // 본문 위에 멀리 떨어진 제목 줄은 본문 문장에 붙이지 않고 따로 둔다
          const hb = splitHeading(sp.source.length ? sp.main : lastLines);
          if (hb) { head = hb.head.map((l) => cleanOcrLine(l.text)).filter(Boolean).join('\n'); mainText = hb.body.map((l) => l.text).join('\n'); }
        }
        const bodyText = keepLines(mainText) || toSentences(mainText.split('\n').map(cleanOcrLine).join('\n'));
        const text = [head, bodyText].filter(Boolean).join('\n');
        if (!text) { setPanel(el('p', { class: 'ed-hint', text: '글자를 읽지 못했어요. 글줄이 있는 부분만 영역으로 골라 다시 읽어 보세요.' })); return; }
        await openCard(text, { low, source, auto });
      } catch (e) {
        setPanel(el('p', { class: 'ed-hint', text: '글자를 읽지 못했어요: ' + (e.message || e) }));
      } finally { busy = false; refresh(); }
    }
    const plainBase = () => base; // base 에는 형광펜이 합쳐지지 않는다 (획은 따로 보관)

    // 읽은 문장은 중간 화면 없이 바로 카드 편집기(미리보기 + 글 고치기)로 보낸다
    async function openCard(text, { low = false, source = '', auto = false } = {}) {
      panel.hidden = true;
      try {
        const added = await ctx.onCard(text, source);
        if (added && !dirty() && !ctx.step) done(false); // 여러 장 편집 중이면 닫지 않고 카드 편집기에서 돌아오면 같은 사진·같은 순서(1/6)로 이어 간다. 아니면 카드 페이지를 만들었으면 편집 화면을 닫고 그 페이지를 보여 준다 (편집한 내용이 남아 있으면 그대로 둔다)
      } catch (err) { ctx.toast('카드를 열지 못했어요: ' + (err.message || err)); }
    }

    // ── 저장 / 닫기 ──
    function compose() {
      const c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
      const g = c.getContext('2d'); g.drawImage(base, 0, 0); drawStrokes(g, strokes, 1);
      return c;
    }
    function askSave() {
      if (!dirty() || busy) return;
      panel.hidden = false;
      const doSave = async (mode) => {
        busy = true; refresh();
        setPanel(el('p', { class: 'ed-hint', text: '저장하는 중…' }));
        try { await ctx.onSave(compose(), mode); done(true); } catch (e) { busy = false; refresh(); setPanel(el('p', { class: 'ed-hint', text: '저장하지 못했어요: ' + (e.message || e) })); }
      };
      setPanel(
        el('p', { class: 'ed-hint', text: '어떻게 저장할까요?' }),
        el('div', { class: 'ed-col' },
          btn('새 사진으로 저장 (원본은 그대로)', () => doSave('copy'), { class: 'ed-btn gold', icon: 'plus' }),
          btn('이 사진을 덮어쓰기', () => doSave('replace'), { icon: 'write' }),
          btn('취소', () => { panel.hidden = true; })));
    }
    function close() {
      if (busy) return;
      if (dirty() && !confirm('저장하지 않은 편집이 있어요. 닫을까요?')) return;
      done(false);
    }
    function done(saved, go = 0) {
      window.removeEventListener('resize', onResize);
      root.remove(); document.body.classList.remove('editing');
      resolve({ saved, go });
    }
    const onResize = () => layout();
    window.addEventListener('resize', onResize);
    window.__editor = { get strokes() { return strokes; }, get sel() { return sel; }, get base() { return base; }, setTool, snap };
    setTool('crop');
  });
}
