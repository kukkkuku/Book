// 발췌한 문장을 카드뉴스 한 장(배경 + 색 + 문장 + 책 정보)으로 그린다
import { newCanvas, fitText, drawLines, fontOf, wrapLines, FONT_UI, FONT_HAND } from './draw.js';
import { rng } from './util.js';
import { ensureFonts } from './render.js';

export const CARD_THEMES = [
  ['solid', '단색'], ['gradient', '그라데이션'], ['paper', '종이'], ['marker', '형광펜'], ['night', '밤·금빛'], ['split', '위아래'],
];
export const CARD_COLORS = ['#2d4a5b', '#1f5c46', '#6b2f3a', '#8a5a1f', '#3b3a73', '#a14a6a', '#2f6f73', '#2b2b2b'];
export const CARD_RATIOS = [['4:5', 1080, 1350], ['1:1', 1080, 1080], ['9:16', 1080, 1920]];
export const CARD_FONTS = [['gothic', '고딕'], ['hand', '손글씨']];
export const DEFAULT_CARD = { theme: 'gradient', color: '#2d4a5b', color2: '', accent: '', tid: '', ratio: '4:5', font: 'gothic' };

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb = (a) => `rgb(${a.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
const mix = (h, to, t) => { const a = hex(h), b = hex(to); return rgb(a.map((v, i) => v + (b[i] - v) * t)); };
const lum = (h) => { const [r, g, b] = hex(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const rgba = (h, a) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };

// 한 줄씩 끊긴 글을 흐르는 글로 만든다 (빈 줄만 문단 나눔)
export const flowText = (t) => String(t || '').trim().split(/\n{2,}/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean).join('\n');

export async function renderCardNews(book, text, opts = {}) {
  await ensureFonts();
  const o = { ...DEFAULT_CARD, ...opts };
  const [, W, H] = CARD_RATIOS.find((r) => r[0] === o.ratio) || CARD_RATIOS[0];
  const c = newCanvas(W, H), g = c.getContext('2d');
  const okc = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const col = okc(o.color) ? o.color : DEFAULT_CARD.color;
  const col2 = okc(o.color2) ? o.color2 : '';
  const acc = okc(o.accent) ? o.accent : col;       // 선·따옴표·테두리
  const lightBg = (lum(col) + lum(col2 || col)) / 2 > 0.6;
  const M = 96;
  const rand = rng((book.title || 'card') + text.length);

  // ── 배경과 글자색 ──
  let ink = '#fff', sub = 'rgba(255,255,255,.78)', accent = 'rgba(255,255,255,.28)', rule = 'rgba(255,255,255,.35)';
  let bandH = 0; // 위아래 테마의 윗칸 높이
  const darkInk = () => { ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; rule = 'rgba(38,35,29,.25)'; };
  switch (o.theme) {
    case 'solid':
      g.fillStyle = col; g.fillRect(0, 0, W, H);
      if (lum(col) > 0.62) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    case 'gradient': {
      const gr = g.createLinearGradient(0, 0, W * 0.45, H);
      if (col2) { gr.addColorStop(0, col); gr.addColorStop(1, col2); } else { gr.addColorStop(0, mix(col, '#ffffff', 0.12)); gr.addColorStop(1, mix(col, '#000000', 0.55)); }
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = lightBg ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.06)'; g.beginPath(); g.arc(W * 0.9, H * 0.1, W * 0.5, 0, Math.PI * 2); g.fill();
      if (lightBg) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    }
    case 'paper': {
      g.fillStyle = '#f4ecd9'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(120,95,50,${0.02 + rand() * 0.04})`; g.fillRect(rand() * W, rand() * H, 2 + rand() * 3, 2 + rand() * 3); }
      g.strokeStyle = acc; g.lineWidth = 6; g.strokeRect(44, 44, W - 88, H - 88);
      g.strokeStyle = rgba(acc, 0.35); g.lineWidth = 2; g.strokeRect(58, 58, W - 116, H - 116);
      if (col2) { g.fillStyle = col2; g.fillRect(44, H - 44 - 12, W - 88, 12); }
      ink = '#2b2620'; sub = 'rgba(43,38,32,.7)'; accent = rgba(acc, 0.85); rule = rgba(acc, 0.45);
      break;
    }
    case 'marker': {
      g.fillStyle = '#fbf7ec'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,.1)';
      for (let y = 60; y < H; y += 48) for (let x = 60; x < W; x += 48) { g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill(); }
      ink = '#25221c'; sub = 'rgba(37,34,28,.7)'; accent = rgba(acc, 0.9); rule = rgba(acc, 0.5);
      break;
    }
    case 'night':
      g.fillStyle = '#121211'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#e8d39a'; g.lineWidth = 3; g.strokeRect(48, 48, W - 96, H - 96);
      ink = '#f3ead2'; sub = 'rgba(232,211,154,.85)'; accent = lum(acc) > 0.5 ? acc : '#e8d39a'; rule = 'rgba(232,211,154,.5)';
      g.fillStyle = rgba(col2 || col, 0.7); g.fillRect(48, H - 48 - 14, W - 96, 14);
      break;
    case 'split':
      bandH = Math.round(H * 0.3);
      g.fillStyle = '#fffdf8'; g.fillRect(0, 0, W, H);
      { const bg2 = g.createLinearGradient(0, 0, W, bandH); bg2.addColorStop(0, col); bg2.addColorStop(1, col2 || col); g.fillStyle = bg2; g.fillRect(0, 0, W, bandH); }
      ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; rule = rgba(acc, 0.5); accent = lightBg ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.85)';
      break;
    default: g.fillStyle = col; g.fillRect(0, 0, W, H);
  }

  // ── 큰 따옴표 ──
  const qy = o.theme === 'split' ? bandH - 150 : M - 10;
  g.font = fontOf(260, 800, FONT_UI); g.fillStyle = accent; g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillText('“', M - 8, qy);

  // ── 아래쪽: 책 이름·저자 ──
  const footH = 150;
  const footY = H - M - footH + 40;
  g.strokeStyle = rule; g.lineWidth = 2; g.beginPath(); g.moveTo(M, footY - 24); g.lineTo(W - M, footY - 24); g.stroke();
  const title = book.title || '';
  const tl = fitText(g, title, { maxW: W - M * 2, maxH: 90, size: 40, min: 26, weight: 800, lh: 1.2, maxLines: 2 });
  drawLines(g, tl, M, footY, { color: ink, weight: 800 });
  const au = (book.authors || []).join(', ');
  if (au) { g.font = fontOf(28, 500); g.fillStyle = sub; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(au.slice(0, 40), M, footY + tl.h + 8); }
  g.font = fontOf(22, 500); g.fillStyle = sub; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText('독서 아틀라스', W - M, H - M + 6);

  // ── 본문 ──
  const top = (o.theme === 'split' ? bandH + 70 : qy + 230);
  const bottom = footY - 70;
  const maxH = Math.max(200, bottom - top);
  const hand = o.font === 'hand';
  const family = hand ? FONT_HAND : FONT_UI;
  const body = flowText(text) || ' ';
  // 화자·출처: 주된 글보다 작게, 글 아래에 '— 이름'으로 따로 보여 준다
  const srcText = String(o.source || '').replace(/\s+/g, ' ').trim().replace(/^[—–-]\s*/, '');
  let srcLay = null, srcH = 0;
  const srcSize = hand ? 50 : 38;
  if (srcText) {
    g.font = fontOf(srcSize, 700, family);
    const sl = wrapLines(g, '— ' + srcText, W - M * 2);
    const lines = sl.slice(0, 2); if (sl.length > 2) lines[1] = lines[1].replace(/.{0,2}$/, '…');
    srcLay = { size: srcSize, lines, h: lines.length * srcSize * 1.4, lh: srcSize * 1.4 };
    srcH = srcLay.h + 70; // 글과 화자 사이 간격(구분 선 포함)
  }
  const lay = fitText(g, body, { maxW: W - M * 2, maxH: Math.max(160, maxH - srcH), size: (hand ? 96 : 80) + (H > 1500 ? 12 : 0), min: hand ? 44 : 38, weight: hand ? 700 : 700, lh: hand ? 1.4 : 1.5, family, maxLines: 40 });
  const blockH = lay.h + srcH;
  const y0 = top + Math.max(0, (maxH - blockH) / 2);
  if (o.theme === 'marker') {
    g.save(); g.globalCompositeOperation = 'multiply';
    g.font = fontOf(lay.size, 700, family);
    lay.lines.forEach((ln, i) => {
      const w = g.measureText(ln).width;
      g.fillStyle = mix(col, '#ffffff', lum(col) > 0.6 ? 0.35 : 0.6);
      g.fillRect(M - 8, y0 + i * lay.lh + lay.size * 0.3, w + 16, lay.size * 0.7);
    });
    g.restore();
  }
  drawLines(g, lay, M, y0, { color: ink, weight: 700, family });
  if (srcLay) {
    const sy = y0 + lay.h + 34;
    g.fillStyle = accent; g.fillRect(M, sy, 84, 5); // 글과 화자를 나누는 짧은 선
    drawLines(g, srcLay, M, sy + 30, { color: sub, weight: 700, family });
  }
  c.__truncated = !!lay.truncated; c.__size = lay.size;
  return c;
}
