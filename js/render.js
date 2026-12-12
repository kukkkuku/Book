// 분석 결과를 "한 장짜리 이미지"(캔버스 → PNG)로 그린다. 유형마다 구성이 확연히 다르다.
import { newCanvas, rr, fitText, layoutText, drawLines, fontOf, drawIcon, curvedArrow, FONT_UI, FONT_HAND, wrapLines } from './draw.js';
import { rng } from './util.js';
import { SRC_LABEL } from './textproc.js';
import { CMD_BY_ID } from './analysis.js';
import { bookColors } from './themes.js';

const W = 1200;
const srcTag = (s) => SRC_LABEL[s] || s;

export async function ensureFonts() {
  if (!document.fonts) return;
  const loads = [document.fonts.load('700 40px "Single Day"', '손글씨 한글')];
  loads.push(document.fonts.load(`700 40px ${FONT_UI}`, '한글 Aa'));
  loads.push(document.fonts.load(`500 40px ${FONT_UI}`, '한글 Aa'));
  try { await Promise.all(loads); await document.fonts.ready; } catch (e) { /* 시스템 글꼴 사용 */ }
}

function pill(ctx, text, x, y, { size = 24, bg = '#000', fg = '#fff', pad = 16, weight = 700, family = FONT_UI, h } = {}) {
  ctx.font = fontOf(size, weight, family);
  const w = ctx.measureText(text).width + pad * 2;
  const hh = h || size * 1.7;
  rr(ctx, x, y, w, hh, hh / 2);
  ctx.fillStyle = bg; ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + pad, y + hh / 2 + 1);
  return { w, h: hh };
}

function authorsLine(m) { return (m.authors || []).slice(0, 3).join(', '); }

function footer(ctx, H, m, { color = '#8a7f6a', note = '' } = {}) {
  ctx.fillStyle = color;
  ctx.font = fontOf(22, 500);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const cmd = CMD_BY_ID[m.type];
  const basis = m.basis ? `근거: ${m.basis}` : '';
  const noteText = m.ai ? 'AI가 자료 안에서 정리했고 항목마다 원문 인용을 확인했어요' : note; // AI로 만든 분석은 안내 문구도 그에 맞게
  const lines = wrapLines(ctx, [basis, noteText].filter(Boolean).join('  ·  '), W - 120);
  lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, 60, H - 62 + i * 28));
  ctx.textAlign = 'right';
  ctx.fillText(`독서 아틀라스 · ${cmd ? cmd.cmd : ''}`, W - 60, H - 34);
}

// ─────────────────────────── /themes ───────────────────────────
function renderThemes(m) {
  const n = m.themes.length;
  const H = Math.max(1600, 800 + n * 196 + 130);
  const c = newCanvas(W, H), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#fff6e5'); g.addColorStop(1, '#ffdcb4');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 장식 원
  ctx.globalAlpha = 0.35;
  [[1080, 120, 220, '#ffc971'], [80, 760, 120, '#ff9d7a'], [1120, 900, 150, '#ffe08a']].forEach(([x, y, r, col]) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); });
  ctx.globalAlpha = 1;

  pill(ctx, '/themes · 핵심 주제', 60, 56, { bg: '#2b2118', fg: '#ffd88a', size: 26 });
  const t = fitText(ctx, m.title, { maxW: W - 120, maxH: 200, size: 78, min: 44, lh: 1.18, weight: 800, maxLines: 3 });
  drawLines(ctx, t, 60, 130, { color: '#2b2118', weight: 800 });
  let y = 130 + t.h + 10;
  const au = authorsLine(m);
  if (au) { ctx.font = fontOf(30, 500); ctx.fillStyle = '#6b5a45'; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillText(au, 62, y); y += 46; }

  // 히어로 패널: 그림 + 중심 메시지
  const hy = Math.max(y + 24, 340), hh = 380;
  rr(ctx, 60, hy, W - 120, hh, 44);
  const hg = ctx.createLinearGradient(60, hy, W - 60, hy + hh);
  hg.addColorStop(0, '#0f5c63'); hg.addColorStop(1, '#17837c');
  ctx.fillStyle = hg; ctx.fill();
  ctx.save(); rr(ctx, 60, hy, W - 120, hh, 44); ctx.clip();
  ctx.globalAlpha = 0.14; ctx.fillStyle = '#fff';
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(60 + i * 220, hy + hh + 30, 120, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.restore();
  // 그림
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.arc(250, hy + hh / 2, 150, 0, Math.PI * 2); ctx.fill();
  drawIcon(ctx, m.heroIcon, 110, hy + hh / 2 - 140, 280, { lw: 3.4, ink: '#10333a', fills: [null, '#ffb454', '#8fd3f4', '#ffe27a', '#ffffff', '#10333a'] });
  // 메시지
  ctx.fillStyle = '#ffd88a'; ctx.font = fontOf(26, 800); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('중심 메시지', 440, hy + 44);
  const msg = m.message.text ? fitText(ctx, '“' + m.message.text + '”', { maxW: 680, maxH: 230, size: 40, min: 26, lh: 1.4, weight: 700, maxLines: 6 }) : null;
  if (msg) drawLines(ctx, msg, 440, hy + 90, { color: '#fff', weight: 700 });
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = fontOf(22, 500);
  ctx.fillText(`출처: ${srcTag(m.message.src)}`, 440, hy + hh - 52);

  // 핵심 주제 카드
  const palette = [['#ffffff', '#e8590c'], ['#ffffff', '#1c7ed6'], ['#ffffff', '#2f9e44'], ['#ffffff', '#ae3ec9'], ['#ffffff', '#d6336c']];
  let cy = hy + hh + 56;
  ctx.fillStyle = '#2b2118'; ctx.font = fontOf(34, 800); ctx.textBaseline = 'top'; ctx.fillText('핵심 주제', 60, cy - 6);
  cy += 52;
  m.themes.forEach((th, i) => {
    const [bg, ac] = palette[i % palette.length];
    ctx.save();
    ctx.shadowColor = 'rgba(80,50,10,.18)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    rr(ctx, 60, cy, W - 120, 172, 30); ctx.fillStyle = bg; ctx.fill();
    ctx.restore();
    rr(ctx, 60, cy, 16, 172, 8); ctx.fillStyle = ac; ctx.fill();
    // 아이콘 원
    ctx.fillStyle = ac + '22'; ctx.beginPath(); ctx.arc(170, cy + 86, 62, 0, Math.PI * 2); ctx.fill();
    drawIcon(ctx, th.icon, 122, cy + 38, 96, { lw: 2.6, ink: '#2b2118', fills: [null, ac, '#9ad0f5', '#ffd75e', '#ffffff', '#2b2118'] });
    // 라벨/문장
    const lb = fitText(ctx, th.label, { maxW: 700, maxH: 52, size: 40, min: 28, weight: 800, lh: 1.15, maxLines: 1 });
    drawLines(ctx, lb, 262, cy + 20, { color: ac, weight: 800 });
    const tx = fitText(ctx, th.text, { maxW: 840, maxH: 96, size: 28, min: 21, weight: 500, lh: 1.35, maxLines: 3 });
    drawLines(ctx, tx, 262, cy + 20 + lb.h + 6, { color: '#3b3226' });
    ctx.fillStyle = '#9a8c75'; ctx.font = fontOf(19, 500); ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(srcTag(th.src), W - 84, cy + 14);
    cy += 196;
  });
  footer(ctx, H, m, { color: '#8a7455', note: '주제와 문장은 위 자료에서 추려 옮긴 것이에요' });
  return c;
}

// ─────────────────────────── /chaptermap ───────────────────────────
function renderChapterMap(m, { cover } = {}) {
  const items = m.chapters;
  const NODE_W = 430, FS = 29, PAD = 20, GAP = 26;
  const meas = newCanvas(10, 10).getContext('2d');
  const nodes = items.map((it, i) => {
    const lay = layoutText(meas, it.title, { maxW: NODE_W - 118, size: FS, lh: 1.28, weight: 700 });
    const labelH = it.label ? 28 : 0;
    const h = Math.max(92, lay.h + PAD * 2 + labelH);
    return { ...it, i, lay, h, side: i % 2 === 0 ? 'L' : 'R', labelH, row: Math.floor(i / 2) };
  });
  // 같은 줄(row)의 왼쪽·오른쪽 노드는 높이를 맞춰 가운데 정렬 (읽는 순서: 왼쪽 → 오른쪽, 위 → 아래)
  const rowCount = Math.ceil(nodes.length / 2);
  const rowH = Array.from({ length: rowCount }, (_, r) => Math.max(...nodes.filter((n) => n.row === r).map((n) => n.h)));
  const bodyH = Math.max(rowH.reduce((s, h) => s + h + GAP, -GAP), 400);
  const H = Math.round(Math.max(1180, bodyH + 470));
  const c = newCanvas(W, H), ctx = c.getContext('2d');
  // 검은 바탕 + 은은한 중앙 광택
  ctx.fillStyle = '#08080a'; ctx.fillRect(0, 0, W, H);
  const rg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * 0.6);
  rg.addColorStop(0, 'rgba(214,169,59,.16)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

  const GOLD = '#d9ac3e', GOLD2 = '#f3d27a';
  ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  pill(ctx, '/chaptermap · 장별 지도', 60, 54, { bg: GOLD, fg: '#1a1405', size: 26 });
  const cy0 = 120 + (H - 120 - 130) / 2 - 10; // 책 중심 y
  const cx = W / 2, bw = 230, bh = 330;
  const top = cy0 - bh / 2;
  {
    let y = cy0 - bodyH / 2;
    for (let r = 0; r < rowCount; r++) {
      for (const n of nodes.filter((q) => q.row === r)) { n.y = y + (rowH[r] - n.h) / 2; n.x = n.side === 'R' ? W - 30 - NODE_W : 30; }
      y += rowH[r] + GAP;
    }
  }

  // 금빛 연결선 (뒤에 먼저)
  ctx.save();
  ctx.shadowColor = 'rgba(243,210,122,.55)'; ctx.shadowBlur = 14;
  nodes.forEach((n) => {
    const ay = cy0 + ((n.y + n.h / 2 - cy0) * 0.28);
    const sx = n.side === 'R' ? cx + bw / 2 - 4 : cx - bw / 2 + 4;
    const ex = n.side === 'R' ? n.x : n.x + NODE_W;
    const ey = n.y + n.h / 2;
    const mx = (sx + ex) / 2;
    const gr = ctx.createLinearGradient(sx, 0, ex, 0);
    gr.addColorStop(0, GOLD2); gr.addColorStop(1, GOLD);
    ctx.strokeStyle = gr; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, ay); ctx.bezierCurveTo(mx, ay, mx, ey, ex, ey); ctx.stroke();
    ctx.fillStyle = GOLD2; ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx, ay, 4.5, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();

  // 가운데 책
  ctx.save();
  ctx.shadowColor = 'rgba(243,210,122,.6)'; ctx.shadowBlur = 40;
  rr(ctx, cx - bw / 2, top, bw, bh, 14); ctx.fillStyle = '#111'; ctx.fill();
  ctx.restore();
  if (cover) {
    ctx.save(); rr(ctx, cx - bw / 2, top, bw, bh, 14); ctx.clip();
    const k = Math.max(bw / cover.width, bh / cover.height);
    ctx.drawImage(cover, cx - (cover.width * k) / 2, cy0 - (cover.height * k) / 2, cover.width * k, cover.height * k);
    ctx.restore();
  } else {
    const bg = ctx.createLinearGradient(cx - bw / 2, top, cx + bw / 2, top + bh);
    bg.addColorStop(0, '#2a2208'); bg.addColorStop(1, '#0e0b02');
    rr(ctx, cx - bw / 2, top, bw, bh, 14); ctx.fillStyle = bg; ctx.fill();
    drawIcon(ctx, 'book', cx - 50, top + 34, 100, { ink: GOLD2, lw: 2.6, fills: [null, '#6b4f12', '#8a6a1c', '#d9ac3e', '#0e0b02', GOLD2] });
    const t = fitText(ctx, m.title, { maxW: bw - 40, maxH: 150, size: 34, min: 20, weight: 800, lh: 1.25, maxLines: 5 });
    drawLines(ctx, t, cx, top + 160, { align: 'center', color: GOLD2, weight: 800 });
  }
  rr(ctx, cx - bw / 2, top, bw, bh, 14); ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.stroke();
  rr(ctx, cx - bw / 2 + 9, top + 9, bw - 18, bh - 18, 9); ctx.strokeStyle = 'rgba(243,210,122,.45)'; ctx.lineWidth = 1.5; ctx.stroke();

  // 책 제목/저자 (책 아래)
  const tt = fitText(ctx, m.title, { maxW: 250, maxH: 130, size: 28, min: 18, weight: 800, lh: 1.25, maxLines: 4 });
  const au = authorsLine(m);
  const plateH = tt.h + (au ? 36 : 0) + 24;
  rr(ctx, cx - 135, top + bh + 18, 270, plateH, 16); ctx.fillStyle = '#08080a'; ctx.fill();
  drawLines(ctx, tt, cx, top + bh + 30, { align: 'center', color: '#fff4d2', weight: 800 });
  if (au) { ctx.font = fontOf(21, 500); ctx.fillStyle = '#bfae80'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(au.length > 18 ? au.slice(0, 17) + '…' : au, cx, top + bh + 34 + tt.h); }

  // 장 노드
  nodes.forEach((n) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12;
    rr(ctx, n.x, n.y, NODE_W, n.h, 20); ctx.fillStyle = '#14120b'; ctx.fill();
    ctx.restore();
    rr(ctx, n.x, n.y, NODE_W, n.h, 20); ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.stroke();
    // 번호 배지
    const bx = n.x + 46, by = n.y + n.h / 2;
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(bx, by, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1405'; ctx.font = fontOf(n.i >= 99 ? 20 : 26, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(n.i + 1), bx, by + 1);
    // 글자
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    let ty = n.y + (n.h - n.lay.h - n.labelH) / 2;
    if (n.label) { ctx.font = fontOf(21, 700); ctx.fillStyle = GOLD2; ctx.fillText(n.label, n.x + 92, ty); ty += n.labelH; }
    drawLines(ctx, n.lay, n.x + 92, ty, { color: '#fff7e0', weight: 700 });
  });
  ctx.fillStyle = '#7d7358'; ctx.font = fontOf(22, 500); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const note = `목차 출처: ${m.source} · 확인된 목차의 순서와 제목 그대로 (${items.length}개 장)` + (m.hiddenSub ? ` · 소제목 ${m.hiddenSub}개는 생략` : '');
  wrapLines(ctx, note, W - 120).slice(0, 2).forEach((l, i) => ctx.fillText(l, 60, H - 62 + i * 28));
  ctx.textAlign = 'right'; ctx.fillText('독서 아틀라스 · /chaptermap', W - 60, H - 34);
  return c;
}

// ─────────────────────────── /visualnote ───────────────────────────
function renderVisualNote(m) {
  const n = m.scenes.length;
  const rows = Math.ceil(n / 2);
  const PW = 500, PH = 560;
  const H = 290 + rows * (PH + 100) + 100;
  const c = newCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#faf8f1'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(120,110,80,.08)'; ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  pill(ctx, '/visualnote · 비주얼 노트', 60, 56, { bg: '#1d1d22', fg: '#fff', size: 26 });
  const t = fitText(ctx, m.title, { maxW: W - 120, maxH: 120, size: 64, min: 36, lh: 1.15, weight: 800, maxLines: 2 });
  drawLines(ctx, t, 60, 128, { color: '#1d1d22', weight: 800 });
  const au = authorsLine(m);
  if (au) { ctx.font = fontOf(28, 500); ctx.fillStyle = '#6a6a6f'; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillText(au, 62, 128 + t.h + 6); }

  const SKY = [['#cfe8ff', '#8cc4f5', '#8fd18a'], ['#ffe6c7', '#ffc27a', '#d9b27a'], ['#e6dcff', '#b9a4f2', '#9ccf9c'], ['#d6f5e4', '#8fdcb8', '#e8cf9a']];
  const ACC = ['#e8590c', '#1c7ed6', '#7048e8', '#2f9e44'];
  const pos = m.scenes.map((s, i) => {
    const row = Math.floor(i / 2), col = row % 2 === 0 ? i % 2 : 1 - (i % 2);
    return { x: 60 + col * (PW + 80), y: 290 + row * (PH + 100) };
  });
  // 화살표 먼저
  for (let i = 0; i < n - 1; i++) {
    const a = pos[i], b = pos[i + 1];
    let p0, p1, bend;
    if (a.y === b.y) { const right = b.x > a.x; p0 = [right ? a.x + PW + 10 : a.x - 10, a.y + 200]; p1 = [right ? b.x - 10 : b.x + PW + 10, b.y + 200]; bend = 0; }
    else { p0 = [a.x + PW / 2, a.y + PH + 6]; p1 = [b.x + PW / 2, b.y - 8]; bend = 0; }
    curvedArrow(ctx, p0, p1, { bend, color: ACC[i % 4], lw: 9, head: 28, seed: 'vn' + i });
  }
  m.scenes.forEach((s, i) => {
    const { x, y } = pos[i];
    const [sky, hill, ground] = SKY[i % 4];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.14)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
    rr(ctx, x, y, PW, PH, 34); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
    // 삽화 영역
    ctx.save(); rr(ctx, x, y, PW, 330, 34); ctx.clip();
    ctx.fillStyle = sky; ctx.fillRect(x, y, PW, 330);
    ctx.fillStyle = hill; ctx.beginPath(); ctx.ellipse(x + 120, y + 330, 260, 110, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ground; ctx.beginPath(); ctx.ellipse(x + PW - 60, y + 340, 300, 90, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    [[x + 80, y + 70, 34], [x + 112, y + 62, 28], [x + 50, y + 76, 24], [x + PW - 120, y + 60, 30], [x + PW - 86, y + 70, 24]].forEach(([cx, cy, r]) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
    drawIcon(ctx, s.icon, x + PW / 2 - 105, y + 60, 210, { lw: 3.2, ink: '#1d1d22', fills: [null, ACC[i % 4], '#ffffffcc', '#ffd75e', '#ffffff', '#1d1d22'] });
    // 번호 배지
    ctx.fillStyle = ACC[i % 4]; ctx.beginPath(); ctx.arc(x + 52, y + 52, 32, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = fontOf(34, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(s.n), x + 52, y + 54);
    // 태그
    if (s.tag) pill(ctx, s.tag.length > 14 ? s.tag.slice(0, 14) + '…' : s.tag, x + 26, y + 346, { bg: ACC[i % 4] + '22', fg: ACC[i % 4], size: 22, pad: 14 });
    // 설명
    const tx = fitText(ctx, s.text, { maxW: PW - 56, maxH: 140, size: 30, min: 21, lh: 1.36, weight: 600, maxLines: 4 });
    drawLines(ctx, tx, x + 28, y + 396, { color: '#26262b', weight: 600 });
    ctx.fillStyle = '#a0a0a8'; ctx.font = fontOf(18, 500); ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(srcTag(s.src), x + PW - 22, y + PH - 16);
  });
  footer(ctx, H, m, { color: '#8a8a8f', note: '장면 문장은 자료에서 가져왔고, 그림은 이해를 돕는 장식이에요' });
  return c;
}

// ─────────────────────────── /mentalmodel ───────────────────────────
function renderMentalModel(m) {
  const nQ = m.questions.length;
  const cardRows = Math.ceil(m.concepts.length / 2);
  const H = 140 + 80 + 64 + cardRows * 300 + 20 + 64 + 280 + 40 + (110 + nQ * 104) + 150;
  const c = newCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#0f2540'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(120,170,230,.12)'; ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 30) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 30) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(120,170,230,.22)';
  for (let x = 0; x < W; x += 150) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 150) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  pill(ctx, '/mentalmodel · 사고 모델', 60, 56, { bg: '#5ec2ff', fg: '#06223b', size: 26 });
  const t = fitText(ctx, m.title, { maxW: W - 120, maxH: 150, size: 64, min: 36, lh: 1.15, weight: 800, maxLines: 2 });
  drawLines(ctx, t, 60, 126, { color: '#fff', weight: 800 });
  let y = 126 + t.h + 36;

  // A. 책에서 확인된 개념
  const tagA = pill(ctx, '책 자료에서 확인된 개념', 60, y, { bg: '#2bb673', fg: '#052a18', size: 26 });
  ctx.fillStyle = '#9fc6ee'; ctx.font = fontOf(22, 500); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('아래 문장은 위 자료에서 옮긴 것', 60 + tagA.w + 18, y + tagA.h / 2);
  y += tagA.h + 26;
  const CW = 510, CH = 270;
  m.concepts.forEach((cn, i) => {
    const x = 60 + (i % 2) * (CW + 60), yy = y + Math.floor(i / 2) * (CH + 30);
    rr(ctx, x, yy, CW, CH, 26); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill();
    ctx.strokeStyle = '#2bb673'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(43,182,115,.18)'; ctx.beginPath(); ctx.arc(x + 76, yy + 76, 54, 0, Math.PI * 2); ctx.fill();
    drawIcon(ctx, cn.icon, x + 34, yy + 34, 84, { lw: 2.6, ink: '#e8f3ff', fills: [null, '#2bb673', '#5ec2ff', '#ffd75e', '#14375e', '#e8f3ff'] });
    const nm = fitText(ctx, cn.name, { maxW: CW - 170, maxH: 56, size: 38, min: 24, weight: 800, lh: 1.15, maxLines: 1 });
    drawLines(ctx, nm, x + 150, yy + 48, { color: '#fff', weight: 800 });
    const ev = fitText(ctx, cn.evidence, { maxW: CW - 48, maxH: 108, size: 25, min: 19, lh: 1.38, weight: 500, maxLines: 4 });
    drawLines(ctx, ev, x + 24, yy + 144, { color: '#cfe2f7' });
    ctx.fillStyle = '#7fa6cf'; ctx.font = fontOf(18, 500); ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(srcTag(cn.src), x + CW - 20, yy + CH - 14);
  });
  y += cardRows * (CH + 30) + 20;

  // B. 작은 도식: 자료에 나타나는 순서
  ctx.fillStyle = '#e8f3ff'; ctx.font = fontOf(34, 800); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('작은 도식', 60, y);
  ctx.fillStyle = '#9fc6ee'; ctx.font = fontOf(22, 500); ctx.fillText('개념이 자료에 나오는 순서대로 이어 본 것 (인과 관계를 뜻하지 않아요)', 230, y + 10);
  y += 64;
  const dn = m.ordered.length;
  const slot = (W - 120) / dn;
  const dy = y + 110;
  m.ordered.forEach((cn, i) => {
    const cx = 60 + slot * i + slot / 2;
    if (i < dn - 1) curvedArrow(ctx, [cx + 84, dy - (i % 2 ? 10 : -10)], [cx + slot - 84, dy + (i % 2 ? -10 : 10)], { bend: i % 2 ? 0.18 : -0.18, color: '#5ec2ff', lw: 5, head: 20, seed: 'mm' + i });
    ctx.fillStyle = '#16406d'; ctx.beginPath(); ctx.arc(cx, dy, 80, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5ec2ff'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#5ec2ff'; ctx.beginPath(); ctx.arc(cx - 58, dy - 58, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#06223b'; ctx.font = fontOf(22, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), cx - 58, dy - 57);
    const nm = fitText(ctx, cn.name, { maxW: 128, maxH: 100, size: 28, min: 17, weight: 800, lh: 1.15, maxLines: 3 });
    drawLines(ctx, nm, cx, dy - nm.h / 2, { align: 'center', color: '#fff', weight: 800 });
  });
  y = dy + 104;

  // C. 내 판단에 적용 (독자용 예시)
  const boxY = y + 10, boxH = 110 + nQ * 104;
  rr(ctx, 50, boxY, W - 100, boxH, 30);
  ctx.fillStyle = 'rgba(255,196,77,.09)'; ctx.fill();
  ctx.setLineDash([14, 10]); ctx.strokeStyle = '#ffc44d'; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
  const tagC = pill(ctx, '내 판단에 적용하기', 80, boxY + 26, { bg: '#ffc44d', fg: '#3a2600', size: 26 });
  ctx.fillStyle = '#ffd98a'; ctx.font = fontOf(22, 600); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('독자를 위한 적용 예시 · 책에 쓰인 내용이 아니에요', 80 + tagC.w + 18, boxY + 26 + tagC.h / 2);
  const qh = 104;
  m.questions.forEach((q, i) => {
    const qy = boxY + 100 + i * qh;
    ctx.strokeStyle = '#ffc44d'; ctx.lineWidth = 3.5; rr(ctx, 84, qy + 8, 38, 38, 8); ctx.stroke();
    ctx.fillStyle = '#ffc44d'; ctx.font = fontOf(24, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), 103, qy + 28);
    const ql = fitText(ctx, q, { maxW: W - 260, maxH: qh - 16, size: 31, min: 22, lh: 1.4, weight: 600, maxLines: 3 });
    drawLines(ctx, ql, 146, qy + 6, { color: '#fff3d6', weight: 600 });
  });
  footer(ctx, H, m, { color: '#7fa6cf' });
  return c;
}

// ─────────────────────────── /mindmap ───────────────────────────
function marker(ctx, x, y, w, h, color, seed) {
  const r = rng(seed);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 6, y + h * 0.15 + (r() - 0.5) * 6);
  ctx.lineTo(x + w * 0.5, y + (r() - 0.5) * 6);
  ctx.lineTo(x + w + 8, y + h * 0.1 + (r() - 0.5) * 6);
  ctx.lineTo(x + w + 2, y + h * 0.95 + (r() - 0.5) * 6);
  ctx.lineTo(x + w * 0.45, y + h + (r() - 0.5) * 6);
  ctx.lineTo(x - 8, y + h * 0.9 + (r() - 0.5) * 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function wobblyBox(ctx, x, y, w, h, seed, { color = '#3a3328', lw = 4, dash = null } = {}) {
  const r = rng(seed);
  const j = () => (r() - 0.5) * 7;
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    ctx.moveTo(x + j(), y + j());
    ctx.quadraticCurveTo(x + w / 2 + j(), y + j(), x + w + j(), y + j());
    ctx.quadraticCurveTo(x + w + j(), y + h / 2 + j(), x + w + j(), y + h + j());
    ctx.quadraticCurveTo(x + w / 2 + j(), y + h + j(), x + j(), y + h + j());
    ctx.quadraticCurveTo(x + j(), y + h / 2 + j(), x + j(), y + j());
    ctx.stroke();
    ctx.lineWidth = lw * 0.55;
  }
  ctx.restore();
}

function renderMindmap(m) {
  const n = m.branches.length;
  const H = 1700;
  const c = newCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#fbf3da'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(150,135,95,.38)';
  for (let y = 36; y < H; y += 36) for (let x = 36; x < W; x += 36) { ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill(); }
  const INK = '#2f2a20';
  const BW = 500, BH = 340;
  // 가지 자리: [x, y, 화살표가 닿는 가장자리('b' 아래 / 't' 위)]
  const slots = {
    4: [[50, 90, 'b'], [650, 90, 'b'], [50, 880, 't'], [650, 880, 't']],
    3: [[50, 90, 'b'], [650, 90, 'b'], [350, 880, 't']],
    2: [[50, 150, 'b'], [650, 150, 'b']],
  }[Math.min(4, Math.max(2, n))];
  const cy = 640; // 제목 중심

  // 가운데 제목: 크게 쓰고 노란 형광펜
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const tl = fitText(ctx, m.title, { maxW: 620, maxH: 300, size: 116, min: 56, lh: 1.08, weight: 400, family: FONT_HAND, maxLines: 4 });
  const au = authorsLine(m);
  const blockH = tl.h + (au ? 56 : 0);
  const titleTop = cy - blockH / 2;
  tl.lines.forEach((ln, i) => {
    ctx.font = fontOf(tl.size, 400, FONT_HAND);
    const w = ctx.measureText(ln).width;
    marker(ctx, W / 2 - w / 2 - 14, titleTop + i * tl.lh + tl.size * 0.22, w + 28, tl.size * 0.78, 'rgba(255,225,60,.92)', 'hl' + i + ln);
  });
  ctx.fillStyle = INK;
  tl.lines.forEach((ln, i) => { ctx.font = fontOf(tl.size, 400, FONT_HAND); ctx.fillText(ln, W / 2, titleTop + i * tl.lh); });
  if (au) { ctx.font = fontOf(40, 400, FONT_HAND); ctx.fillStyle = '#6b604a'; ctx.fillText(au, W / 2, titleTop + tl.h + 6); }
  const tTop = titleTop - 14, tBot = titleTop + blockH + 10;

  m.branches.forEach((b, i) => {
    const [bx, by, edge] = slots[i];
    const left = bx < W / 2;
    // 화살표: 제목 가장자리 → 가지 가장자리 (글자를 가로지르지 않는 바깥쪽 곡선)
    const from = [W / 2 + (left ? -170 : 170) * (n === 3 && i === 2 ? 0 : 1), edge === 'b' ? tTop : tBot];
    const to = [bx + BW / 2 + (n === 3 && i === 2 ? 0 : left ? 40 : -40), edge === 'b' ? by + BH + 6 : by - 12];
    curvedArrow(ctx, from, to, { bend: (edge === 'b' ? 1 : -1) * (left ? -0.22 : 0.22), color: INK, lw: 5, head: 26, wobble: 4, seed: 'mmarrow' + i });
    // 손그림
    drawIcon(ctx, b.icon, bx + 6, by + 10, 130, { ink: INK, lw: 3.4, wobble: 1.3, seed: 'sk' + i + b.icon, fills: [null, '#ff9e80', '#8ecae6', '#ffe14d', '#fffaf0', INK] });
    // 핵심 생각 제목 + 형광펜
    const hd = fitText(ctx, b.heading, { maxW: BW - 160, maxH: 110, size: 64, min: 38, lh: 1.05, weight: 400, family: FONT_HAND, maxLines: 2 });
    hd.lines.forEach((ln, k) => {
      ctx.font = fontOf(hd.size, 400, FONT_HAND);
      const w = ctx.measureText(ln).width;
      marker(ctx, bx + 150 - 6, by + 18 + k * hd.lh + hd.size * 0.3, w + 14, hd.size * 0.62, 'rgba(255,225,60,.85)', 'h' + i + k);
    });
    ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    hd.lines.forEach((ln, k) => { ctx.font = fontOf(hd.size, 400, FONT_HAND); ctx.fillText(ln, bx + 150, by + 18 + k * hd.lh); });
    const nt = fitText(ctx, b.note, { maxW: BW - 10, maxH: 170, size: 44, min: 33, lh: 1.22, weight: 400, family: FONT_HAND, maxLines: 4 });
    drawLines(ctx, nt, bx + 4, by + 164, { color: '#3b3529', weight: 400, family: FONT_HAND });
  });

  // 맨 아래 성찰 질문
  const qY = 1290, qH = 250;
  wobblyBox(ctx, 60, qY, W - 120, qH, 'q-box', { color: '#d9480f', lw: 5 });
  ctx.fillStyle = '#d9480f'; ctx.font = fontOf(44, 400, FONT_HAND); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('? 성찰 질문', 100, qY + 22);
  const ql = fitText(ctx, m.question, { maxW: W - 220, maxH: 140, size: 58, min: 38, lh: 1.2, weight: 400, family: FONT_HAND, maxLines: 2 });
  drawLines(ctx, ql, 100, qY + 84, { color: INK, weight: 400, family: FONT_HAND });
  ctx.fillStyle = '#9a8e72'; ctx.font = fontOf(20, 500); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  wrapLines(ctx, `근거: ${m.basis} · 질문은 독자를 위한 예시예요`, W - 120).slice(0, 2).forEach((l, i) => ctx.fillText(l, 60, H - 74 + i * 26));
  ctx.textAlign = 'right'; ctx.fillText('독서 아틀라스 · /mindmap', W - 60, H - 30);
  return c;
}

// ─────────────────────────── 표지 카드 (표지 사진이 없을 때) ───────────────────────────
function mixHex(hex, to, t) {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), b = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16));
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}
// 앱이 만든 표지 카드의 색을 카드 편집기가 쓰는 값(#rrggbb)으로 돌려준다: 편집을 열었을 때 같은 색으로 시작한다
export function coverCardColors(book) {
  const bc = bookColors(book);
  if (bc) return { c1: bc.c1, c2: bc.c2 || '', accent: bc.accent || '', theme: bc.theme || '' };
  const hues = [210, 160, 20, 280, 340], r = rng(book.title || 'book'), hh = hues[Math.floor(r() * hues.length)];
  const hex = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
  return { c1: hex(hh, 0.45, 0.26), c2: hex(hh + 24, 0.5, 0.14), accent: '', theme: '' };
}
export async function renderCoverCard(book) {
  await ensureFonts();
  const w = 900, h = 1200;
  const c = newCanvas(w, h), ctx = c.getContext('2d');
  const r = rng(book.title || 'book');
  const hues = [[210, 45], [160, 30], [20, 35], [280, 30], [340, 30]];
  const [hh] = hues[Math.floor(r() * hues.length)];
  const bc = bookColors(book);
  const g = ctx.createLinearGradient(0, 0, w, h);
  if (bc) {
    g.addColorStop(0, bc.c2 ? bc.c1 : mixHex(bc.c1, '#ffffff', 0.04));
    g.addColorStop(1, bc.c2 || mixHex(bc.c1, '#000000', 0.5));
  } else { g.addColorStop(0, `hsl(${hh},45%,26%)`); g.addColorStop(1, `hsl(${hh + 24},50%,14%)`); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const dark = !!(bc && bc.light); // 밝은 색 테마는 글자를 어둡게
  const ink = dark ? '#26231d' : '#fff';
  ctx.strokeStyle = dark ? 'rgba(38,35,29,.28)' : 'rgba(255,255,255,.18)'; ctx.lineWidth = 3; rr(ctx, 40, 40, w - 80, h - 80, 20); ctx.stroke();
  const t = fitText(ctx, book.title || '제목 없음', { maxW: w - 200, maxH: 520, size: 100, min: 44, weight: 800, lh: 1.2, maxLines: 6 });
  drawLines(ctx, t, w / 2, 260, { align: 'center', color: ink, weight: 800 });
  const au = (book.authors || []).join(', ');
  if (au) { ctx.font = fontOf(40, 500); ctx.fillStyle = dark ? 'rgba(38,35,29,.75)' : 'rgba(255,255,255,.8)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(au, w / 2, 260 + t.h + 60); }
  ctx.fillStyle = dark ? 'rgba(38,35,29,.55)' : 'rgba(255,255,255,.5)'; ctx.font = fontOf(26, 500); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(book.isbn ? `ISBN ${book.isbn}` : '', w / 2, h - 120);
  ctx.fillText('표지 사진 없음 · 앱이 만든 표지 카드', w / 2, h - 80);
  return c;
}

export async function renderAnalysis(model, opts = {}) {
  await ensureFonts();
  switch (model.type) {
    case 'themes': return renderThemes(model);
    case 'chaptermap': return renderChapterMap(model, opts);
    case 'visualnote': return renderVisualNote(model);
    case 'mentalmodel': return renderMentalModel(model);
    case 'mindmap': return renderMindmap(model);
    default: throw new Error('알 수 없는 분석 유형');
  }
}
