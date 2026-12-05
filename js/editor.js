// 사진 편집: 자르기 · 형광펜 · 문장 추출 (모두 기기 안에서 처리)
import { el, fileToCanvas, scaleCanvas } from './util.js';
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

// 큰 글(주된 글)과 작은 글(화자·출처)을 글자 크기로 나눈다: 위나 아래에 붙은 작은 글 1~3줄을 화자·출처로 본다
export function splitSource(lines) {
  const ls = (lines || []).filter((l) => l && l.text && l.h > 0);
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
  const main = ls.slice(a, b);
  const avg = (arr) => arr.reduce((s, l) => s + l.h, 0) / Math.max(1, arr.length);
  const source = [...lead, ...trail];
  // 작은 글 전체의 평균이 주된 글보다 충분히 작을 때만 인정 (본문처럼 줄 크기가 비슷하면 나누지 않는다)
  if (!source.length || avg(main) < avg(source) * 1.25) return { main: ls, source: [] };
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
    let base = src, strokes = [], history = [], tool = 'crop';
    let sel = null, color = HL_COLORS[0][0], brushIdx = 1, busy = false, cur = null, drag = null;
    const view = el('canvas', { class: 'ed-view' }), over = el('canvas', { class: 'ed-over' });
    const stage = el('div', { class: 'ed-stage' }, view, over);
    const bar = el('div', { class: 'ed-bar' });
    const panel = el('div', { class: 'ed-panel', hidden: true });
    const panelX = el('button', { class: 'x-btn ed-panel-x', type: 'button', 'aria-label': '닫기', text: '✕', onclick: () => { panel.hidden = true; } });
    const setPanel = (...nodes) => panel.replaceChildren(panelX, ...nodes); // 글자 읽기 결과 창도 같은 ✕로 닫는다
    const saveBtn = el('button', { class: 'ed-save', text: '저장', onclick: () => askSave() });
    const undoBtn = el('button', { class: 'ed-undo', text: '↶ 되돌리기', onclick: () => undo() });
    const tabs = [['crop', '✂️ 자르기'], ['mark', '🖍 형광펜'], ['text', '🔤 문장 추출']].map(([t, label]) =>
      el('button', { class: 'ed-tab', 'data-tool': t, text: label, onclick: () => setTool(t) }));
    const root = el('div', { id: 'editor', role: 'dialog', 'aria-label': '사진 편집' },
      el('div', { class: 'ed-top' }, el('b', { text: '사진 편집' }), el('div', { class: 'ed-top-r' }, saveBtn, el('button', { class: 'x-btn ed-close', type: 'button', 'aria-label': '닫기', text: '✕', onclick: () => close() }))),
      el('div', { class: 'ed-tabs' }, ...tabs),
      stage, panel, bar);
    document.body.append(root); document.body.classList.add('editing');

    const dirty = () => history.length > 0;
    const snap = () => { history.push({ base, strokes: strokes.map((s) => ({ ...s, pts: s.pts.slice() })) }); if (history.length > HISTORY) history.shift(); };
    function undo() {
      const h = history.pop(); if (!h) return;
      base = h.base; strokes = h.strokes; sel = defaultSel(); layout(); refresh();
    }
    function defaultSel() {
      if (tool !== 'crop') return null;
      const m = 0.08; return { x: base.width * m, y: base.height * m, w: base.width * (1 - 2 * m), h: base.height * (1 - 2 * m) };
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
      g.strokeStyle = '#e8d39a'; g.lineWidth = 2 * s; g.strokeRect(x, y, w, h);
      g.strokeStyle = 'rgba(232,211,154,.35)'; g.lineWidth = 1 * s;
      for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x + (w * i) / 3, y); g.lineTo(x + (w * i) / 3, y + h); g.moveTo(x, y + (h * i) / 3); g.lineTo(x + w, y + (h * i) / 3); g.stroke(); }
      g.fillStyle = '#e8d39a';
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
      tabs.forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
      saveBtn.disabled = !dirty() || busy;
      undoBtn.disabled = !dirty() || busy;
      if (tool === 'crop') {
        bar.replaceChildren(
          el('p', { class: 'ed-hint', text: '모서리를 끌어 영역을 맞추고, 안쪽을 끌면 옮길 수 있어요' }),
          el('div', { class: 'ed-row' }, undoBtn, btn('✂️ 이 영역으로 자르기', () => applyCrop(), { class: 'ed-btn gold' })));
      } else if (tool === 'mark') {
        bar.replaceChildren(
          el('p', { class: 'ed-hint', text: '글줄을 따라 손가락으로 칠해 보세요 (거의 직선이면 곧게 펴져요)' }),
          el('div', { class: 'ed-row' },
            ...HL_COLORS.map(([c, name]) => el('button', { class: 'ed-dot' + (c === color ? ' on' : ''), style: `background:${c}`, 'aria-label': name, onclick: () => { color = c; refresh(); } })),
            ...BRUSHES.map(([name], i) => el('button', { class: 'ed-chip' + (i === brushIdx ? ' on' : ''), text: name, onclick: () => { brushIdx = i; refresh(); } }))),
          el('div', { class: 'ed-row' }, undoBtn, btn('형광펜 모두 지우기', () => { if (!strokes.length) return; snap(); strokes = []; redraw(); refresh(); }, { disabled: !strokes.length })));
      } else {
        bar.replaceChildren(
          el('p', { class: 'ed-hint', text: sel ? '선택한 영역의 글자를 읽어요' : '드래그해서 글이 있는 부분만 고르면 가장 정확해요 (고르지 않으면 사진 전체)' }),
          el('div', { class: 'ed-row' },
            btn(sel ? '📖 선택 영역 읽기' : '📖 사진 전체 읽기', () => extract(sel ? [{ ...sel }] : [{ x: 0, y: 0, w: base.width, h: base.height }]), { class: 'ed-btn gold' }),
            btn('🖍 내가 칠한 곳 읽기', () => extract(strokeRegions(strokes, base.width, base.height), { skipSplit: true }), { disabled: !strokes.length }),
            (() => { const hl = hlFound(); return btn(`🟨 사진 속 형광 읽기${hl.length ? ` (${hl.length}곳)` : ''}`, () => extract(hl, { skipSplit: true, isolate: true }), { disabled: !hl.length }); })()));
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
        let source = '', auto = false, mainText = out.join('\n');
        if (regions.length === 1 && lastLines && !skipSplit) {
          const sp = splitSource(lastLines);
          if (sp.source.length) { source = sp.source.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim(); mainText = sp.main.map((l) => l.text).join('\n'); auto = true; }
        }
        const text = toSentences(mainText);
        if (!text) { setPanel(el('p', { class: 'ed-hint', text: '글자를 읽지 못했어요. 글줄이 있는 부분만 영역으로 골라 다시 읽어 보세요.' })); return; }
        showResult(text, { low, source, auto });
      } catch (e) {
        setPanel(el('p', { class: 'ed-hint', text: '글자를 읽지 못했어요: ' + (e.message || e) }));
      } finally { busy = false; refresh(); }
    }
    const plainBase = () => base; // base 에는 형광펜이 합쳐지지 않는다 (획은 따로 보관)

    function showResult(text, { low = false, source = '', auto = false } = {}) {
      const ta = el('textarea', { class: 'ed-text', 'aria-label': '읽은 문장' }, text);
      const src = el('input', { type: 'text', class: 'ed-source', placeholder: '화자·출처 (있으면)', value: source, 'aria-label': '화자 또는 출처' });
      panel.hidden = false;
      const hint = low ? '글자가 잘 안 읽혔어요. 글줄이 있는 부분만 영역으로 골라 다시 읽으면 더 정확해요. 아래 글은 직접 고쳐 쓸 수 있어요.'
        : auto ? '작은 글씨 줄을 화자·출처로 나눴어요. 잘못 나뉘었으면 ‘서로 바꾸기’나 직접 고쳐 주세요.'
          : '틀린 글자는 고쳐서 저장하세요. 한 줄이 한 문장이에요. 말한 사람·출처가 있으면 아래 칸에 적어요.';
      const swap = () => { const a = ta.value, b = src.value; ta.value = b; src.value = a; };
      setPanel(
        el('p', { class: low ? 'ed-hint warn' : 'ed-hint', text: hint }),
        el('label', { class: 'ed-label', text: '문장' }), ta,
        el('label', { class: 'ed-label', text: '화자 · 출처 (선택)' }),
        el('div', { class: 'ed-row', style: 'flex-wrap:nowrap' },
          el('div', { class: 'ed-inwrap' }, src, el('button', { class: 'ed-x', 'aria-label': '화자·출처 지우기', text: '✕', onclick: () => { src.value = ''; src.focus(); } })),
          btn('⇅ 서로 바꾸기', swap)),
        el('div', { class: 'ed-row' },
          btn('📌 발췌로 저장', async () => {
            const v = ta.value.trim(); if (!v) return;
            try { await ctx.onExcerpt(v, src.value.trim()); ctx.toast('발췌한 문장에 저장했어요 (메뉴 → 발췌한 문장)'); panel.hidden = true; } catch (e) { ctx.toast('저장하지 못했어요: ' + (e.message || e)); }
          }, { class: 'ed-btn gold' }),
          ctx.onCard ? btn('🖼 카드뉴스', async () => { const v = ta.value.trim(); if (!v) return; try { const added = await ctx.onCard(v, src.value.trim()); if (added && !dirty()) done(false); /* 카드 페이지를 만들었으면 편집 화면을 닫고 그 페이지를 보여 준다 (편집한 내용이 남아 있으면 그대로 둔다) */ } catch (e) { ctx.toast('카드를 열지 못했어요: ' + (e.message || e)); } }) : null,
          btn('복사', async () => { try { await navigator.clipboard.writeText(src.value.trim() ? `${ta.value}\n— ${src.value.trim()}` : ta.value); ctx.toast('복사했어요'); } catch (e) { ta.select(); ctx.toast('길게 눌러 복사하세요'); } }),
          ));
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
          btn('➕ 새 사진으로 저장 (원본은 그대로)', () => doSave('copy'), { class: 'ed-btn gold' }),
          btn('✏️ 이 사진을 덮어쓰기', () => doSave('replace')),
          btn('취소', () => { panel.hidden = true; })));
    }
    function close() {
      if (busy) return;
      if (dirty() && !confirm('저장하지 않은 편집이 있어요. 닫을까요?')) return;
      done(false);
    }
    function done(saved) {
      window.removeEventListener('resize', onResize);
      root.remove(); document.body.classList.remove('editing');
      resolve({ saved });
    }
    const onResize = () => layout();
    window.addEventListener('resize', onResize);
    window.__editor = { get strokes() { return strokes; }, get sel() { return sel; }, get base() { return base; }, setTool, snap };
    setTool('crop');
  });
}
