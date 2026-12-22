// 카드 묶음(표지 · 문장 카드들 · 마무리)의 카드 한 장을 캔버스에 그린다.
// 모든 길이는 폭 300 기준(설계 시안과 같은 값)으로 적고, 그릴 때 k = 실제 폭 / 300 을 곱한다.
import { newCanvas, softBlurCanvas, FONT_UI } from './draw.js';
import { PHOTO_FILTERS } from './cardnews.js';

export const PALS = [
  { id: 'dusk', name: '해질녘', c: ['#1A1B2E', '#42426F', '#6D5BA6', '#F08A8A', '#FFD6C9'], deco: ['', 'frost', 'number'] },
  { id: 'sage', name: '세이지', c: ['#2E4D3D', '#527F5B', '#A3C9A8', '#DCEAD9', '#F7F7F2'] },
  { id: 'ocean', name: '바다', c: ['#0D1B2A', '#1B4965', '#29ADB2', '#A8DADC', '#E6F4F1'] },
  { id: 'sunset', name: '노을', c: ['#E94F37', '#F9844A', '#F9C74F', '#FDD9B5', '#FFF2E7'] },
  { id: 'lavender', name: '라벤더', c: ['#5E4B8B', '#7D6CC4', '#B9A7E0', '#E7D6F7', '#F6F2FB'] },
  { id: 'mustard', name: '머스터드', c: ['#2B2B2B', '#D4A017', '#F0C94C', '#F7E7B5', '#FFFDF5'] },
  { id: 'teal', name: '틸 그레이', c: ['#263238', '#455A64', '#80CBC4', '#CFD8DC', '#ECEFF1'] },
  { id: 'berry', name: '베리', c: ['#6B0F3C', '#9D174D', '#E3356A', '#F7A1B3', '#FFE6EC'], deco: ['', 'bignum', 'band'] },
  { id: 'arctic', name: '아크틱', c: ['#102A43', '#1E88E5', '#64B5F6', '#BBDEFB', '#E3F2FD'] },
  { id: 'neutral', name: '뉴트럴', c: ['#333333', '#757575', '#BDBDBD', '#EEEEEE', '#FAFAFA'] },
  { id: 'lagoon', name: '라군', c: ['#CCABD8', '#8474A1', '#6EC6CA', '#08979D', '#055B5C'] },
  { id: 'pastel', name: '파스텔', c: ['#86E3CE', '#D0E6A5', '#FFDD94', '#FA897B', '#CCABD8'] },
  { id: 'blue', name: '블루', c: ['#001B48', '#02457A', '#018ABE', '#97CADB', '#D6E8EE'] },
  { id: 'vivid', name: '비비드', c: ['#E25B45', '#FF8357', '#FAC172', '#89D5C9', '#ADC865'] },
  { id: 'peach', name: '피치', c: ['#F5CEC7', '#E79796', '#FFC98B', '#FFB284', '#C6C09C'] },
  { id: 'forest', name: '숲', c: ['#54C0CC', '#1F4F59', '#7EA00E', '#DCD964', '#213502'] },
  { id: 'mocha', name: '모카', c: ['#2B2420', '#5E4E44', '#87715F', '#D8CBBE', '#F4EEE7'] },
  { id: 'cocoa', name: '코코아 낙서', c: ['#F0EEE8', '#DBE5EE', '#F4E2DC', '#E3EBDA', '#EFE6D4'], ink: '#6A4428', accent: '#5E8DBA' },
  { id: 'blush', name: '블러시', c: ['#FFFFFF', '#FDF1F4', '#F7C9D5', '#E46A8A', '#2A2326'], accent: '#E05C80' },
  { id: 'atelier', name: '아틀리에', c: ['#151413', '#6E6960', '#B9B3A8', '#EFEDE8', '#FFFFFF'], accent: '#B5473A' },
  { id: 'linen', name: '리넨', c: ['#151413', '#3A3733', '#A69E90', '#E7E3DA', '#F5F2EC'], accent: '#9C6B3C' },
];
export const DFONTS = { batang: `"Gowun Batang",${FONT_UI}`, sans: FONT_UI, dodum: `"Gowun Dodum",${FONT_UI}`, yeon: `"Yeon Sung",${FONT_UI}`, hand: `"Gamja Flower",${FONT_UI}` };
// 테마 = 비슷한 느낌의 레이아웃 묶음. 색 · 글꼴 · 포인트는 같고, 카드 순서대로 모양(deco)과 글 위치(| 뒤)가 번갈아 바뀐다
// 'grid+frost|center' = 격자 바탕 위에 반투명 판, 글은 가운데
export const THEMES = [
  { id: 'mini', name: '미니멀', set: true, pal: 'neutral', idx: 4, flow: 'alt', layout: 'center', emph: 'underline', font: 'batang',
    deco: ['|center', '|left', 'number|top-left', '|quote'] },
  { id: 'pinkdiary', name: '핑크 다이어리', set: true, soft: true, pal: 'blush', idx: 0, flow: 'one', layout: 'top-left', emph: 'marker', font: 'sans',
    deco: ['vsplit+pill|top-left', 'frost+number|top-left', 'vsplit2+bignum|top-left', 'band+pill|top-left'] },
  { id: 'paper', name: '종이 노트', set: true, pal: 'mustard', idx: 4, flow: 'one', layout: 'top-left', emph: 'marker', font: 'dodum', texture: true,
    deco: ['paper|top-left', 'grid|center-left', 'ticket|top-left', 'lined|top-left'] },
  { id: 'night', name: '밤바다', set: true, pal: 'ocean', idx: 0, flow: 'one', layout: 'quote', emph: 'gold', font: 'batang',
    deco: ['|quote', 'frost|center', 'bignum|top-left', '|bottom-left'] },
  { id: 'classic', name: '클래식 액자', set: true, pal: 'lavender', idx: 4, flow: 'one', layout: 'center', emph: 'underline', font: 'batang',
    deco: ['frame|center', 'corner|center', 'stamp|center', 'frame+number|center'] },
  { id: 'winegrid', name: '와인 격자', set: true, pal: 'berry', idx: 0, flow: 'one', layout: 'center', emph: 'gold', font: 'sans',
    deco: ['grid|center', 'grid+frost+number|center', 'grid+bignum|top-left', 'grid|bottom-left'] },
  { id: 'mag', name: '매거진', set: true, pal: 'blue', idx: 4, flow: 'one', layout: 'top-left', emph: 'gold', font: 'sans',
    deco: ['number|top-left', 'split|top-left', 'vsplit+number|top-left', '|bottom-left'] },
  { id: 'berry', name: '베리 포스터', set: true, pal: 'berry', idx: 1, flow: 'pal', layout: 'bottom', emph: 'box', font: 'sans',
    deco: ['|bottom', 'sun|bottom-left', 'split|top-left', 'bignum|top-left'] },
  { id: 'garden', name: '정원 손글씨', set: true, pal: 'sage', idx: 3, flow: 'alt', layout: 'center', emph: 'wavy', font: 'hand',
    deco: ['|center', 'arch|center', 'bubbles|center', 'frost|top-left'] },
  { id: 'pastel', name: '파스텔 낙서', set: true, pal: 'cocoa', idx: 0, flow: 'pal', layout: 'center', emph: 'underline', font: 'hand',
    deco: ['|center', 'bubbles|center', 'frost|top-left', '|top-left'] },
  { id: 'dusk', name: '해질녘', set: true, pal: 'dusk', idx: 4, flow: 'pal', layout: 'left', emph: 'underline', font: 'batang',
    deco: ['|left', 'sun|bottom-left', 'band|top-left', 'number|top-left'] },
  { id: 'desk', name: '책상 위 노트', set: true, pal: 'mocha', idx: 2, flow: 'one', layout: 'top-left', emph: 'marker', font: 'hand',
    deco: ['notebook|top-left', 'paper|top-left', 'notebook|top-left'] },
  // 매거진 지면처럼: 장식 없이 여백 · 가는 선 · 작은 글씨로만
  { id: 'hairq', name: '프레임 인용', set: true, pal: 'atelier', idx: 4, flow: 'one', layout: 'center', emph: 'underline', font: 'sans',
    deco: ['hair|center', 'hair|top-center', 'hair|center', 'hair|bottom-center'] },
  { id: 'column', name: '좌측 단', set: true, pal: 'atelier', idx: 3, flow: 'one', layout: 'bottom-left', emph: 'underline', font: 'sans',
    deco: ['col|bottom-left', 'col|top-left', 'col|center-left', 'col|bottom-left'] },
  { id: 'spine', name: '책등', set: true, pal: 'linen', idx: 3, flow: 'one', layout: 'center-left', emph: 'underline', font: 'sans',
    deco: ['spine|center-left', 'spine|bottom-left', 'spine|top-left', 'spine|center-left'] },
];
// 카드 한 장(pg번째)에 쓸 모양과 글 위치. 표지·끝 카드는 묶음의 첫 모양을 쓴다
export function setPart(t, pg, kind = 'quote') {
  const dd = t && t.deco;
  if (!Array.isArray(dd)) return { deco: (dd || '').split('|')[0], layout: t ? t.layout : 'center' };
  const e = String(dd[(kind === 'quote' ? Math.max(0, (pg || 1) - 1) : 0) % dd.length] || ''), [dc, ly] = e.split('|');
  return { deco: dc || '', layout: ly || t.layout };
}
export const RATIO_H = { '4:5': 375, '1:1': 300, '9:16': 533.33 };
// ── 첫 화면 사진 틀 ── 칸(cells)·제목(title)·작은 글(sub) 자리를 카드 크기의 0~1로 돌려준다
export const INTRO_LAYS = [['ring', '가장자리'], ['band16', '위아래 16'], ['band8', '위아래 8'], ['row3', '석 장'], ['four', '넉 장'], ['one', '한 장']];
export function introLayout(lay, ratio = '9:16') {
  const W = 300, H = RATIO_H[ratio] || 533.33, sf = SAFE[ratio] || [0, 0, 0], sx = sf[0], st = sf[1], sb = sf[2];
  const R = (x, y, w, h) => ({ x: x / W, y: y / H, w: w / W, h: h / H });
  const cells = [];
  if (lay === 'band16' || lay === 'band8') { // 제목 띠 위아래로 반씩
    const cols = lay === 'band16' ? 4 : 2, rows = 2, g = 5, in2 = 18;
    const ax = in2 + 12, ay0 = in2 + 14, ay1 = H - in2 - 26, b0 = H * 0.42, b1 = H * 0.58;
    let cw = (W - 2 * ax - (cols - 1) * g) / cols;
    const ch = Math.min(cw * 1.45, (b0 - g - ay0 - (rows - 1) * g) / rows, (ay1 - b1 - g - (rows - 1) * g) / rows);
    cw = Math.min(cw, ch / 1.45);
    const x0 = (W - (cols * cw + (cols - 1) * g)) / 2;
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) cells.push(R(x0 + q * (cw + g), b0 - g - (rows - r) * ch - (rows - 1 - r) * g, cw, ch));
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) cells.push(R(x0 + q * (cw + g), b1 + g + r * (ch + g), cw, ch));
    return { cells, title: R(36, b0 + 4, 228, b1 - b0 - 8), sub: null, frame: true, foot: 'brand' };
  }
  if (lay === 'ring') { // 책 표지가 바깥을 두른다: 위 5 · 양옆 1씩 · 아래 5 (12칸). 테두리 없이 카드 폭을 꽉 채운다. 양옆 칸도 위아래 칸과 같은 크기
    const g = 5, gv = 12, ax = 16, ay = 24, availH = H - 2 * ay;
    let cw = (W - 2 * ax - 4 * g) / 5, ch = cw / 0.7;
    if (3 * ch + 2 * gv > availH) { ch = (availH - 2 * gv) / 3; cw = ch * 0.7; }
    const midH = ch, tot = 2 * ch + 2 * gv + midH;
    const x0 = (W - (5 * cw + 4 * g)) / 2, y0 = (H - tot) / 2, ym = y0 + ch + gv, yb = ym + midH + gv;
    for (let q = 0; q < 5; q++) cells.push(R(x0 + q * (cw + g), y0, cw, ch));
    cells.push(R(x0, ym, cw, midH)); cells.push(R(x0 + 4 * (cw + g), ym, cw, midH));
    for (let q = 0; q < 5; q++) cells.push(R(x0 + q * (cw + g), yb, cw, ch));
    const tx = x0 + cw + g + 6, tw = 3 * cw + 2 * g - 12, th = midH * 0.6;
    return { cells, title: R(tx, ym + (midH - th) / 2, tw, th), sub: null, frame: false, foot: null };
  }
  // 위에 제목, 아래에 사진
  const mx = Math.max(sx, 16), ty = st + 22, th = 54, fy = H - Math.max(sb, 22);
  const title = R(mx + 8, ty, W - 2 * mx - 16, th);
  if (lay === 'row3') {
    const g = 6, cw = (W - 2 * mx - 2 * g) / 3, py = ty + th + 54, ch = Math.min(cw * 1.77, fy - 26 - py);
    for (let q = 0; q < 3; q++) cells.push(R(mx + q * (cw + g), py, cw, ch));
    return { cells, title, sub: R(mx + 24, ty + th + 6, W - 2 * mx - 48, 28), frame: false, foot: 'line' };
  }
  const g = 6, py = ty + th + 18, ah = fy - 22 - py, aw = W - 2 * mx;
  if (lay === 'four') { const cw = (aw - g) / 2, ch = (ah - g) / 2; for (let r = 0; r < 2; r++) for (let q = 0; q < 2; q++) cells.push(R(mx + q * (cw + g), py + r * (ch + g), cw, ch)); }
  else cells.push(R(mx, py, aw, ah));
  return { cells, title, sub: null, frame: false, foot: 'line' };
}
export const RATIO_PX = { '4:5': [1080, 1350], '1:1': [1080, 1080], '9:16': [1080, 1920] };
// 표지 카드 레이아웃: [id, 이름]
export const COVER_LAYS = [['center', '가운데'], ['book', '책만 크게'], ['full', '꽉 채움'], ['title', '큰 제목'], ['split', '반반']];
export const SAFE = { '4:5': [10, 0, 0], '1:1': [38, 0, 0], '9:16': [0, 70, 70] }; // [좌우, 위, 아래]

const rgbA = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lumW = (h) => { const [r, g, b] = rgbA(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const cr = (a, b) => { const x = lumW(a), y = lumW(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const satOf = (h) => { const v = rgbA(h); return Math.max(...v) - Math.min(...v); };
export const rgba = (h, a) => 'rgba(' + rgbA(h).join(',') + ',' + a + ')';
const mixHex = (a, b, t) => '#' + rgbA(a).map((v, i) => Math.round(v + (rgbA(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
export const palOf = (id) => PALS.find((p) => p.id === id) || PALS[0];
const THEME_ALIAS = { frame: 'classic', corner: 'classic', stamp: 'classic', memo: 'paper', ticket: 'paper', grid: 'paper', lined: 'paper', split: 'berry', sun: 'berry', arch: 'garden', navy: 'mag' };
export const themeOf = (id) => THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === THEME_ALIAS[id]) || THEMES[0]; // 예전 한 장짜리 테마는 비슷한 묶음으로

// 팔레트의 i번째 색을 바탕으로 쓸 때의 글자색·강조색·짝 색
export function colorOf(pal, i) {
  const bg = pal.c[i], dark = cr(bg, '#FFFFFF') > cr(bg, '#1E1C1A'), ink = dark ? '#FFFFFF' : pal.ink && cr(bg, pal.ink) >= 4 ? pal.ink : '#1E1C1A';
  const others = pal.c.filter((_, j) => j !== i);
  const pair = others.slice().sort((p, q) => cr(q, bg) - cr(p, bg))[0];
  const pDark = cr(pair, '#FFFFFF') > cr(pair, '#1E1C1A');
  const strong = others.filter((x) => cr(x, bg) >= 3).sort((p, q) => satOf(q) - satOf(p))[0];
  const accent = !dark && pal.accent && cr(pal.accent, bg) >= 2.4 ? pal.accent : strong || ink;
  const hl = others.filter((x) => (dark ? lumW(x) > 0.25 : true)).sort((p, q) => satOf(q) - satOf(p))[0] || pair;
  const nb = pal.c[i + 1] || pal.c[i - 1];
  return { bg, ink, sub: dark ? 'rgba(255,255,255,.8)' : ink !== '#1E1C1A' ? rgba(ink, 0.72) : 'rgba(30,28,26,.68)', accent, mark: rgba(hl, dark ? 0.5 : 0.55),
    g2: mixHex(bg, nb, 0.55), pairBg: pair, pairInk: pDark ? '#FFFFFF' : '#1E1C1A', pairSub: pDark ? 'rgba(255,255,255,.8)' : 'rgba(30,28,26,.68)', book: pair };
}
// 테마의 색 흐름(한 색 · 두 색 번갈아 · 팔레트 전체)대로 n장의 색 번호
export function flowIdx(th, n) {
  const pal = palOf(th.pal), pairIdx = pal.c.indexOf(colorOf(pal, th.idx).pairBg);
  return Array.from({ length: n }, (_, k) => (th.flow === 'one' ? th.idx : th.flow === 'alt' ? (k % 2 ? pairIdx : th.idx) : (th.idx + k) % 5));
}

// 강조 자리: 예전 [s,e] 하나 또는 [[s,e], …] 여러 개 → 겹치지 않게 정리한 목록
export function emSpans(em, len = Infinity) {
  if (!Array.isArray(em)) return [];
  const list = (Array.isArray(em[0]) ? em : [em]).map(([a, b]) => [Math.max(0, +a || 0), Math.min(len, +b || 0)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const sp of list) { const l = out[out.length - 1]; if (l && sp[0] <= l[1]) l[1] = Math.max(l[1], sp[1]); else out.push([...sp]); }
  return out;
}

// 고른 부분마다 준 모양: [[시작, 끝, { z: 크기 배수, b: 굵게, h: 하이라이트 모양, c: 색, br: 따로 한 줄 }], …] → 겹치지 않게 정리한 목록
export function spanList(sp, len = Infinity) {
  if (!Array.isArray(sp)) return [];
  const list = sp.filter((x) => Array.isArray(x) && x[2] && typeof x[2] === 'object').map(([a, b, o]) => [Math.max(0, +a || 0), Math.min(len, +b || 0), o]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const x of list) { const l = out[out.length - 1]; if (l && x[0] < l[1]) x[0] = l[1]; if (x[1] > x[0]) out.push(x); }
  return out;
}

// 문장에서 강조할 부분을 하나 고른다: 첫 문장의 마지막 구절(쉼표 뒤), 너무 길면 끝쪽 낱말 몇 개
export function pickEm(text) {
  const t = String(text || '');
  if (!t.trim()) return [0, 0];
  const m = /[^.!?。…\n]+[.!?。…]?/.exec(t);
  let s = m ? m.index : 0, e = m ? m.index + m[0].length : t.length;
  while (e > s && /[\s.!?。…"'”’)]/.test(t[e - 1])) e--;
  const c = Math.max(t.lastIndexOf(',', e - 1), t.lastIndexOf('，', e - 1));
  if (c >= s && e - c > 4) s = c + 1;
  while (s < e && /\s/.test(t[s])) s++;
  if (e - s > 22) { // 끝쪽 낱말들로 줄인다
    const words = t.slice(s, e).split(/(\s+)/); let acc = '';
    for (let i = words.length - 1; i >= 0; i--) { if ((words[i] + acc).length > 18 && acc.trim()) break; acc = words[i] + acc; }
    s = e - acc.length; while (s < e && /\s/.test(t[s])) s++;
  }
  return [s, e];
}

const FILT_CSS = ['gray', 'sepia', 'warm', 'cool', 'fade', 'vivid'];
// 사진만 그린 층: 꽉 채워 자르고(확대), 필터·대비를 입히고, 전체 흐리기
export function photoLayer(img, W, H, ph, k) {
  const c = newCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#1E1C1A'; g.fillRect(0, 0, W, H);
  const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
  const z = (ph.zoom || 1) * (ph.blurAll ? 1.08 : 1), s = Math.max(W / iw, H / ih) * z;
  g.imageSmoothingQuality = 'high';
  const cl = (v) => Math.max(-1, Math.min(1, +v || 0)); // 두 손가락으로 옮긴 자리: -1~1 (남는 만큼만 움직인다)
  g.drawImage(img, (W - iw * s) / 2 * (1 - cl(ph.ox)), (H - ih * s) / 2 * (1 - cl(ph.oy)), iw * s, ih * s);
  const FX = FILT_CSS.includes(ph.filter) ? PHOTO_FILTERS[ph.filter] : null, ck = 1 + (ph.contrast || 0) * 0.6;
  if (FX || ck !== 1) {
    const id = g.getImageData(0, 0, W, H), d = id.data, p = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      p[0] = d[i]; p[1] = d[i + 1]; p[2] = d[i + 2];
      if (FX) FX(p);
      for (let j = 0; j < 3; j++) { let v = ck !== 1 ? (p[j] - 128) * ck + 128 : p[j]; d[i + j] = v < 0 ? 0 : v > 255 ? 255 : v; }
    }
    g.putImageData(id, 0, 0);
  }
  return ph.blurAll ? softBlurCanvas(c, ph.blurAll * k) : c;
}
// CSS linear-gradient(각도)와 같은 선
function cssLinear(g, deg, W, H) {
  const a = (deg * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), L = Math.abs(W * dx) + Math.abs(H * dy);
  return g.createLinearGradient(W / 2 - (dx * L) / 2, H / 2 - (dy * L) / 2, W / 2 + (dx * L) / 2, H / 2 + (dy * L) / 2);
}
const dirGrad = (g, dir, W, H) => (dir === 'top' ? g.createLinearGradient(0, H, 0, 0) : dir === 'left' ? g.createLinearGradient(W, 0, 0, 0) : dir === 'right' ? g.createLinearGradient(0, 0, W, 0) : g.createLinearGradient(0, 0, 0, H));
// 번짐 그라데이션: 위·아래(선형), 가운데(가운데가 진하게), 외곽(가장자리가 진하게). stops는 '맑음 → 진함' 순서
const fadeGrad = (g, dir, W, H, stops) => {
  let gr = null, st = stops;
  if (dir === 'edge' || dir === 'center') { gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2); if (dir === 'center') st = stops.map(([p, c]) => [1 - p, c]).reverse(); } else gr = dirGrad(g, dir, W, H);
  st.forEach(([p, c]) => gr.addColorStop(Math.max(0, Math.min(1, p)), c));
  return gr;
};
const rrect = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
const font = (px, w, fam) => `${w} ${px}px ${fam}`;
// 글자 사이 간격이 있는 한 줄
function spaced(g, t, x, y, ls, align) {
  const ws = [...t].map((ch) => g.measureText(ch).width), tw = ws.reduce((a, b) => a + b, 0) + ls * Math.max(0, ws.length - 1);
  let cx = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
  g.textAlign = 'left';
  [...t].forEach((ch, i) => { g.fillText(ch, cx, y); cx += ws[i] + ls; });
}

// 강조가 섞인 글을 줄로 나눈다 (낱말 단위, 한 낱말이 너무 길면 글자 단위)
function layoutRich(g, segs, maxW, nb) {
  // 낱말: 빈칸 없이 붙은 조각들(강조 경계를 넘어도 한 낱말)
  const meas = (w, sg) => { g.font = sg.font; return g.measureText(w).width; };
  const words = []; let prevSp = true;
  segs.forEach((sg) => { const rx = /\n|[^\S\n]+|[^\s]+/g; let mm; const toks = []; while ((mm = rx.exec(sg.t))) toks.push([mm[0], (sg.o || 0) + mm.index]); toks.forEach(([w, at]) => {
    if (w === '\n') { words.push({ nl: true }); prevSp = true; return; }
    const sp = /^\s+$/.test(w), pc = { w, sg, wd: meas(w, sg), i: at };
    if (!sp && !prevSp && words.length && !words[words.length - 1].sp && !words[words.length - 1].nl) words[words.length - 1].ps.push(pc);
    else words.push({ sp, ps: [pc] });
    prevSp = sp;
  }); });
  const lines = []; let cur = [], cw = 0;
  const push = () => { while (cur.length && /^\s+$/.test(cur[cur.length - 1].w)) { cw -= cur[cur.length - 1].wd; cur.pop(); } lines.push({ runs: cur, w: cw }); cur = []; cw = 0; };
  for (const wd of words) {
    if (wd.nl) { push(); continue; }
    if (wd.sp && !cur.length) continue;
    const ww = wd.ps.reduce((a, p) => a + p.wd, 0);
    if (!wd.sp && cw + ww > maxW && cur.length) push();
    if (!wd.sp && ww > maxW) { // 긴 낱말은 글자 단위로
      for (const p of wd.ps) { let off = 0; for (const ch of p.w) { const cwd = meas(ch, p.sg); if (cw + cwd > maxW && cur.length) push(); cur.push({ w: ch, sg: p.sg, wd: cwd, i: p.i + off }); cw += cwd; off += ch.length; } }
      continue;
    }
    for (const p of wd.ps) cur.push({ ...p });
    cw += ww;
  }
  if (cur.length || !lines.length) push();
  // 같은 모양끼리 붙인다
  lines.forEach((ln) => { const out = []; ln.runs.forEach((r) => { const l = out[out.length - 1]; if (l && l.sg === r.sg) { l.w += r.w; l.wd += r.wd; } else out.push({ ...r }); }); ln.runs = out; const mn = segs.length ? Math.min(...segs.map((x) => x.size)) : 10; if (nb) { ln.size = out.length ? Math.max(...out.map((r) => r.sg.size)) : nb; ln.base = Math.min(nb, ln.size); } else { ln.base = mn; ln.size = Math.max(mn, ...out.map((r) => r.sg.size)); } }); // nb(본문 크기)를 주면 작게 고른 글만 있는 줄은 그만큼 줄 높이도 줄인다 // 줄 크기는 그 줄에 실제로 있는 글자로만 (글 첫머리가 강조여도 다른 줄이 벌어지지 않게)
  return lines;
}
// 줄 높이: 줄 간격은 본문 글자 크기로 정한다. 강조 글이 더 크면 그 차이만큼만 더한다 (강조를 키워도 행간이 덩달아 벌어지지 않게)
const lineH = (ln, lhK) => { const b = ln.base || ln.size; return b * lhK + Math.max(0, ln.size - b) * 1.1; };
function drawRich(g, lines, x, y, w, align, lhK, E0, ink, shadow, hits, ghost) {
  let top = y;
  for (const ln of lines) {
    const lh = lineH(ln, lhK), bl = top + lh / 2 + ln.size * 0.34;
    let cx = align === 'center' ? x + (w - ln.w) / 2 : align === 'right' ? x + w - ln.w : x;
    for (const r of ln.runs) {
      const E = r.sg.E || E0, em = (r.sg.em || r.sg.E) && !ghost, sz = r.sg.size; // ghost: 글 고치는 중 — 자리만 재고 그리지 않는다 · 고른 부분에 준 하이라이트(sg.E)가 카드 것보다 먼저
      if (em && E.bgBox) { g.save(); g.shadowColor = 'transparent'; g.fillStyle = E.bgBox; g.fillRect(cx - sz * 0.32, bl - sz * 0.98, r.wd + sz * 0.64, sz * 1.3); g.restore(); }
      if (em && E.marker) { g.save(); g.shadowColor = 'transparent'; g.fillStyle = E.marker; const t0 = bl - sz * 0.98, hh = sz * 1.3; g.fillRect(cx, t0 + hh * 0.52, r.wd, hh * 0.48); g.restore(); }
      g.font = r.sg.font; g.fillStyle = em && E.ink ? E.ink : ink;
      if (hits && !r.sg.nohit && Number.isFinite(r.i)) { let off = 0; for (const ch of r.w) { hits.push({ i: r.i + off, x: cx + g.measureText(r.w.slice(0, off)).width, y: top, w: g.measureText(ch).width, h: lh }); off += ch.length; } }
      if (shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = shadow; g.shadowOffsetY = shadow / 10; }
      if (!ghost) g.fillText(r.w, cx, bl);
      g.shadowColor = 'transparent';
      if (em && E.line) { g.fillStyle = E.line; g.fillRect(cx, bl + sz * 0.3, r.wd, Math.max(1, sz * 0.15)); }
      if (em && E.wavy) {
        const amp = sz * 0.07, wl = sz * 0.45, yb = bl + sz * 0.3;
        g.strokeStyle = E.wavy; g.lineWidth = Math.max(1, sz * 0.09); g.lineCap = 'round'; g.beginPath();
        for (let px = 0; px <= r.wd; px += 1) { const yy = yb + Math.sin(((cx + px) / wl) * Math.PI * 2) * amp; if (px === 0) g.moveTo(cx + px, yy); else g.lineTo(cx + px, yy); }
        g.stroke();
      }
      cx += r.wd;
    }
    top += lh;
  }
}

/**
 * 카드 한 장 그리기.
 * d: { kind: 'cover'|'quote'|'end', T(colorOf 결과 + font id + emph + layout + texture), layout, bgk, img, ph, fs, emc, ratio,
 *      text, em: [s,e], source, title, author, no, handle, coverImg, guide }
 * size: [W, H] (없으면 비율대로 1080 폭)
 */
export function renderDeckCard(d, size) {
  const ratio = RATIO_H[d.ratio] ? d.ratio : '4:5';
  const [W, H] = size || RATIO_PX[ratio];
  const k = W / 300, HP = H / k; // HP: 300 폭 기준 높이
  const c = newCanvas(Math.round(W), Math.round(H)), g = c.getContext('2d');
  const photo = d.bgk === 'photo' && !!d.img;
  const T0 = d.T;
  // 번짐·글 상자는 사진이 없는 카드에도 쓴다 (사진 효과만 사진이 있을 때)
  const ph = { zoom: 1, filter: '', dark: 0.18, soft: 0, contrast: 0, ...(d.ph || {}), fade: { kind: '', dir: 'bottom', str: 0.7, range: 0.75, color: '#000000', ...((d.ph && d.ph.fade) || {}) }, glass: { tone: '', pos: 'center', blur: 14, op: 0.28, shape: 'box', ...((d.ph && d.ph.glass) || {}) } };
  const G = ph.glass.tone ? ph.glass : null, F = ph.fade.kind && (photo || ph.fade.kind !== 'blur') ? ph.fade : null;
  let T = photo || (G && G.tone === 'dark') ? { ...T0, ink: '#FFFFFF', sub: 'rgba(255,255,255,.86)', accent: '#F2CF5B', mark: 'rgba(242,207,91,.55)' } : T0;
  const fam = DFONTS[T.font] || DFONTS.batang;
  const kind = d.kind || 'quote';
  const layout = d.layout || T.layout;
  const [sx, st, sb] = SAFE[ratio], ex = Math.max(0, sx + 6 - 30), gBand = !!(G && G.shape === 'band'), gx = gBand ? 0 : 34 + ex;
  const fs = d.fs || 1;
  // 글 카드 아래 책 정보 줄: 선 · 굵은 책 제목 · 저자 · 오른쪽 아래 독서 아틀라스
  const foot = kind === 'quote' && d.series !== false && !!(d.title || d.author), fh = foot ? 56 : 0;
  let usedFs = fs, usedFs1 = fs, usedEm = +d.emSize || 1; // 글이 길어 카드에 맞춰 줄인 실제 크기 (본문 · 강조)
  const hits = [];

  const drawFade = (canBlur) => {
    if (F) {
      const fB = canBlur && (F.kind === 'blur' || F.kind === 'both'), fC = F.kind === 'color' || F.kind === 'both'; // 흐릿하게·색 둘 다 켤 수 있다
      const fx0 = (1 - F.range), fe = fx0 + (1 - fx0) * (fB ? 0.45 : 0.6);
      if (fB) {
        const bl = softBlurCanvas(photoLayer(d.img, W, H, { ...ph, blurAll: 0 }, k), (6 + F.str * 30) * k);
        const m = newCanvas(W, H), mg = m.getContext('2d');
        mg.drawImage(bl, 0, 0); mg.globalCompositeOperation = 'destination-in';
        const gr = fadeGrad(mg, F.dir, W, H, [[0, 'rgba(0,0,0,0)'], [fx0, 'rgba(0,0,0,0)'], [fe, '#000'], [1, '#000']]);
        mg.fillStyle = gr; mg.fillRect(0, 0, W, H);
        g.drawImage(m, 0, 0);
      }
      if (fC) {
        const col = F.color || '#000000', gr = fadeGrad(g, F.dir, W, H, [[0, rgba(col, 0)], [fx0, rgba(col, 0)], [fe, rgba(col, F.str)], [1, rgba(col, Math.min(1, F.str + 0.1))]]);
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      }
    }
  };
  // ── 바탕 ──
  if (photo) {
    const base = photoLayer(d.img, W, H, ph, k);
    g.drawImage(base, 0, 0);
    if (ph.soft) { g.fillStyle = `rgba(255,255,255,${ph.soft * 0.45})`; g.fillRect(0, 0, W, H); }
    drawFade(true);
    if (!G && ph.dark) { g.fillStyle = `rgba(0,0,0,${ph.dark})`; g.fillRect(0, 0, W, H); }
  } else {
    if (d.bgk === 'grad') { const gr = cssLinear(g, 160, W, H); gr.addColorStop(0, T.bg); gr.addColorStop(1, T.g2 || T.bg); g.fillStyle = gr; } else g.fillStyle = T.bg;
    g.fillRect(0, 0, W, H);
    if (T.texture) { // 종이 결
      g.save(); g.globalAlpha = 0.55;
      g.fillStyle = 'rgba(120,90,50,.07)'; for (let y = 0; y < H; y += 3 * k) g.fillRect(0, y, W, k);
      g.fillStyle = 'rgba(120,90,50,.05)'; for (let x = 0; x < W; x += 4 * k) g.fillRect(x, 0, k, H);
      const rg = g.createRadialGradient(W * 0.2, H * 0.15, 0, W * 0.2, H * 0.15, Math.hypot(W * 0.8, H * 0.85) * 0.55);
      rg.addColorStop(0, 'rgba(255,255,255,.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
      g.restore();
    }
    drawFade(false);
  }

  // ── 테마 모양(deco): 액자 · 메모지 · 투톤 · 아치 · 매거진 번호 ──
  const dd = d.deco !== undefined ? d.deco : T0.deco, ddI = kind === 'quote' ? Math.max(0, (d.pg || 1) - 1) : 0;
  const deco0 = kind === 'intro' ? '' : String((Array.isArray(dd) ? dd[ddI % dd.length] : dd) || '').split('|')[0];
  // 바탕에만 그리는 모양은 글 상자와 함께 써도 되고, 표지에는 테두리·바탕 무늬만
  // 'grid+frost'처럼 + 로 이으면 바탕 무늬 위에 배치를 겹친다 (세트 테마)
  const okD = (x) => kind === 'cover' ? ['frame', 'corner', 'grid', 'sun', 'bubbles', 'hair'].includes(x) : G && !['frame', 'number', 'bignum', 'pill', 'corner', 'grid', 'lined', 'sun', 'bubbles', 'frost'].includes(x) ? false : !(kind === 'end' && ['number', 'bignum', 'pill'].includes(x));
  const decos = deco0.split('+').filter((x) => x && okD(x)), hasD = (x) => decos.includes(x);
  // 색면: 세트 테마(soft)는 바탕과 포인트 색을 섞은 옅은 색, 아니면 팔레트의 짝 색
  const tint = (a) => (/^#/.test(T0.bg) && /^#/.test(T0.accent) ? mixHex(T0.bg, T0.accent, a) : T0.pairBg);
  const blk = T0.soft ? { bg: tint(0.2), ink: T0.ink, sub: T0.sub } : { bg: T0.pairBg, ink: T0.pairInk, sub: T0.pairSub };
  let R = null, PT = null, splitY = 0, headInk = null, hyK = st + 16, hxK = Math.max(22, sx + 6); // hyK·hxK: 맨 위 작은 글씨 자리(폭 300 기준)
  for (const deco of decos) {
    const mxs = Math.max(14, sx + 4) * k;
    const inkA = (a) => rgba(/^#/.test(T.ink) ? T.ink : '#1E1C1A', a);
    const paperPT = () => ({ ...T0, bg: '#FFFDF8', ink: '#1E1C1A', sub: 'rgba(30,28,26,.6)', accent: cr(T0.accent, '#FFFDF8') >= 2.5 ? T0.accent : '#E0573F', mark: /^rgba/.test(T0.mark) && !/255,255,255/.test(T0.mark) ? T0.mark : 'rgba(246,216,96,.6)' });
    if (deco === 'grid') { // 원고지처럼 네모 칸
      const cs = 18 * k, ox = (W % cs) / 2; g.save(); g.strokeStyle = inkA(0.09); g.lineWidth = 0.6 * k; g.beginPath();
      for (let x = ox; x <= W; x += cs) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = (H % cs) / 2; y <= H; y += cs) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke(); g.restore();
    } else if (deco === 'lined') { // 줄노트: 가로줄 + 왼쪽 빨간 여백 선
      const mxl = mxs + 22 * k; g.save(); g.strokeStyle = inkA(0.13); g.lineWidth = 0.7 * k; g.beginPath();
      for (let y = (st + 40) * k; y < H - sb * k; y += 22 * k) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
      g.strokeStyle = 'rgba(232,90,80,.55)'; g.lineWidth = 1 * k; g.beginPath(); g.moveTo(mxl, 0); g.lineTo(mxl, H); g.moveTo(mxl + 3 * k, 0); g.lineTo(mxl + 3 * k, H); g.stroke(); g.restore();
      R = { x0: mxl, y0: (st + 22) * k, x1: W - mxs, y1: H - (sb + 6) * k, px: 14, pad: [22, 14, 12, 14] };
    } else if (deco === 'col') { // 좌측 단: 가는 세로선 왼쪽에 작은 글씨(번호 · 쪽), 글은 오른쪽
      const cx = Math.max(52, sx + 30) * k, ly0 = (hyK + 12) * k, ly1 = H - Math.max(14, sb * 0.5) * k;
      g.save(); g.fillStyle = inkA(0.55); g.fillRect(cx, ly0, Math.max(1, 0.6 * k), ly1 - ly0);
      const pgN = (String(d.source || '').match(/\d+/) || [''])[0], col = [];
      if (kind === 'quote') col.push(['NO.', String(d.num || d.pg || 1).padStart(2, '0')]);
      if (pgN) col.push(['P.', pgN]);
      g.fillStyle = (photo ? T : T0).sub; let yy = ly0 + 12 * k;
      for (const [a, b] of col) { g.font = font(8 * k, 700, FONT_UI); spaced(g, a, cx - 10 * k, yy, 1.4 * k, 'right'); g.font = font(13 * k, 500, FONT_UI); g.textAlign = 'right'; g.fillText(b, cx - 10 * k, yy + 16 * k); g.textAlign = 'left'; yy += 40 * k; }
      g.restore();
      R = { x0: cx, x1: W - Math.max(14, sx) * k, y0: (hyK + 10) * k, y1: H - sb * k, px: 16, pad: [14, 16, 10, 16] };
    } else if (deco === 'spine') { // 책등: 왼쪽 짙은 띠에 책 제목을 세로로
      const bw = Math.max(36, sx + 16) * k;
      g.fillStyle = photo ? 'rgba(20,19,18,.88)' : blk.bg; g.fillRect(0, 0, bw, H);
      const lab = [d.title, d.author].filter(Boolean).join(' — ').toUpperCase().slice(0, 48);
      g.save(); g.translate(bw / 2 - 3.2 * k, (st + 18) * k); g.rotate(Math.PI / 2); g.fillStyle = photo ? 'rgba(255,255,255,.86)' : blk.sub; g.font = font(9 * k, 700, FONT_UI); spaced(g, lab, 0, 0, 2.2 * k, 'left'); g.restore();
      hxK = Math.round(bw / k) + 18;
      R = { x0: bw, x1: W - Math.max(14, sx) * k, y0: (hyK + 10) * k, y1: H - sb * k, px: 18, pad: [14, 18, 10, 18] };
    } else if (deco === 'corner' || deco === 'ticket' || deco === 'stamp' || deco === 'frame' || deco === 'paper' || deco === 'frost' || deco === 'hair') {
      // 판·테두리는 카드 가장자리까지 크게 채우고, 글씨만 안전 영역 안에 둔다
      const m = { corner: [12, 12], ticket: [24, 12], stamp: [14, 14], frame: [10, 10], paper: [12, 12], frost: [16, 16], hair: [12, 12] }[deco];
      const P = { x0: m[0] * k, y0: m[1] * k, x1: W - m[0] * k, y1: H - m[1] * k };
      hyK = Math.max(st + 16, m[1] + 22); hxK = Math.max(22, sx + 6, m[0] + 16);
      R = { x0: Math.max(P.x0 + 4 * k, sx * k), x1: Math.min(P.x1 - 4 * k, W - sx * k), y0: (hyK + 8) * k, y1: Math.min(P.y1 - 8 * k, H - sb * k), px: 16, pad: [14, 18, 10, 18] };
      if (deco === 'corner') {
        const l = 26 * k, w = 1.8 * k; g.fillStyle = T.accent;
        [[P.x0, P.y0, 1, 1], [P.x1, P.y0, -1, 1], [P.x0, P.y1, 1, -1], [P.x1, P.y1, -1, -1]].forEach(([x, y, a, b]) => { g.fillRect(a > 0 ? x : x - l, b > 0 ? y : y - w, l, w); g.fillRect(a > 0 ? x : x - w, b > 0 ? y : y - l, w, l); });
      } else if (deco === 'hair') { // 가는 선 한 줄 테두리
        g.save(); g.strokeStyle = inkA(0.32); g.lineWidth = Math.max(1, 0.6 * k); g.strokeRect(P.x0, P.y0, P.x1 - P.x0, P.y1 - P.y0); g.restore();
      } else if (deco === 'frame') {
        g.save(); g.strokeStyle = inkA(0.5); g.lineWidth = 1 * k; g.strokeRect(P.x0, P.y0, P.x1 - P.x0, P.y1 - P.y0);
        g.lineWidth = 0.6 * k; g.globalAlpha = 0.7; g.strokeRect(P.x0 + 4 * k, P.y0 + 4 * k, P.x1 - P.x0 - 8 * k, P.y1 - P.y0 - 8 * k); g.restore();
      } else if (deco === 'frost') {
        if (!G) {
          const lite = photo || T.ink !== '#FFFFFF';
          g.fillStyle = photo ? 'rgba(255,255,255,.8)' : !lite ? 'rgba(255,255,255,.14)' : T0.soft ? tint(0.1) : 'rgba(255,255,255,.62)';
          const fy = Math.max(P.y0 + 30 * k, (hyK + 12) * k); g.fillRect(P.x0, fy, P.x1 - P.x0, P.y1 - fy); R.y0 = fy; R.pad = [20, 18, 10, 18]; // 위 작은 글씨 아래에서 판 시작
          if (photo) PT = { ...paperPT(), bg: '#FFFFFF' };
        }
      } else if (deco === 'paper') {
        g.save(); g.shadowColor = 'rgba(0,0,0,.2)'; g.shadowBlur = 18 * k; g.shadowOffsetY = 6 * k;
        rrect(g, P.x0, P.y0, P.x1 - P.x0, P.y1 - P.y0, 6 * k); g.fillStyle = '#FFFDF8'; g.fill(); g.restore();
        g.save(); g.translate((P.x0 + P.x1) / 2, P.y0); g.rotate(-0.06); g.fillStyle = 'rgba(243,227,181,.88)'; g.shadowColor = 'rgba(0,0,0,.12)'; g.shadowBlur = 3 * k; g.fillRect(-30 * k, -8 * k, 60 * k, 16 * k); g.restore(); // 마스킹 테이프
        PT = paperPT();
      } else if (deco === 'ticket') { // 영수증: 위아래가 톱니인 흰 종이
        const tw = 8 * k, th = 4 * k, n = Math.max(4, Math.round((P.x1 - P.x0) / tw)), st2 = (P.x1 - P.x0) / n;
        g.save(); g.beginPath(); g.moveTo(P.x0, P.y0);
        for (let i = 0; i < n; i++) { g.lineTo(P.x0 + (i + 0.5) * st2, P.y0 - th); g.lineTo(P.x0 + (i + 1) * st2, P.y0); }
        g.lineTo(P.x1, P.y1);
        for (let i = n - 1; i >= 0; i--) { g.lineTo(P.x0 + (i + 0.5) * st2, P.y1 + th); g.lineTo(P.x0 + i * st2, P.y1); }
        g.closePath(); g.shadowColor = 'rgba(0,0,0,.22)'; g.shadowBlur = 14 * k; g.shadowOffsetY = 5 * k; g.fillStyle = '#FFFDF8'; g.fill(); g.restore();
        g.save(); g.strokeStyle = 'rgba(30,28,26,.35)'; g.setLineDash([3 * k, 3 * k]); g.lineWidth = 0.8 * k; g.beginPath(); g.moveTo(R.x0 + 12 * k, (hyK + 8) * k); g.lineTo(R.x1 - 12 * k, (hyK + 8) * k); g.stroke(); g.restore();
        R.pad = [18, 18, 10, 18];
        PT = paperPT();
      } else if (deco === 'stamp') { // 우표: 가장자리에 구멍이 뚫린 흰 종이
        const pw = P.x1 - P.x0, phh = P.y1 - P.y0, o = newCanvas(Math.round(W), Math.round(H)), og = o.getContext('2d');
        og.fillStyle = '#FFFDF8'; og.fillRect(P.x0, P.y0, pw, phh); og.globalCompositeOperation = 'destination-out'; og.beginPath();
        const hr = 3.2 * k, gap = 10 * k, nx = Math.round(pw / gap), ny = Math.round(phh / gap);
        for (let i = 0; i <= nx; i++) { const x = P.x0 + (i * pw) / nx; og.moveTo(x + hr, P.y0); og.arc(x, P.y0, hr, 0, Math.PI * 2); og.moveTo(x + hr, P.y1); og.arc(x, P.y1, hr, 0, Math.PI * 2); }
        for (let j = 0; j <= ny; j++) { const y = P.y0 + (j * phh) / ny; og.moveTo(P.x0 + hr, y); og.arc(P.x0, y, hr, 0, Math.PI * 2); og.moveTo(P.x1 + hr, y); og.arc(P.x1, y, hr, 0, Math.PI * 2); }
        og.fill();
        g.save(); g.shadowColor = 'rgba(0,0,0,.2)'; g.shadowBlur = 12 * k; g.shadowOffsetY = 4 * k; g.drawImage(o, 0, 0); g.restore();
        g.save(); g.strokeStyle = 'rgba(30,28,26,.22)'; g.lineWidth = 0.8 * k; g.strokeRect(P.x0 + 10 * k, P.y0 + 10 * k, pw - 20 * k, phh - 20 * k); g.restore();
        hyK = Math.max(st + 16, m[1] + 28); hxK = Math.max(22, sx + 6, m[0] + 20); R.y0 = (hyK + 8) * k; R.x0 = Math.max(P.x0 + 12 * k, sx * k); R.x1 = Math.min(P.x1 - 12 * k, W - sx * k); R.y1 = Math.min(P.y1 - 14 * k, H - sb * k);
        PT = paperPT();
      }
      if (PT) headInk = PT.sub; // 판 위에 놓인 위 작은 글씨는 판 색에 맞춘다
    } else if (deco === 'arch') {
      const ax0 = 16 * k, P = { x0: ax0, y0: (st + 30) * k, x1: W - ax0, y1: H - 12 * k }; // 아치는 위만 머리글 아래에서 시작하고, 옆·아래는 카드 끝까지
      const r = (P.x1 - P.x0) / 2;
      g.save(); g.beginPath(); g.moveTo(P.x0, P.y1); g.lineTo(P.x0, P.y0 + r); g.arc((P.x0 + P.x1) / 2, P.y0 + r, r, Math.PI, 0); g.lineTo(P.x1, P.y1); g.closePath();
      g.fillStyle = T0.pairBg; g.shadowColor = 'rgba(0,0,0,.12)'; g.shadowBlur = 14 * k; g.shadowOffsetY = 4 * k; g.fill(); g.restore();
      R = { x0: Math.max(P.x0 + 4 * k, sx * k), x1: Math.min(P.x1 - 4 * k, W - sx * k), y0: P.y0, y1: Math.min(P.y1 - 8 * k, H - sb * k), px: 18, pad: [14, 20, 10, 20], top: r * 0.6 };
      const acc = cr(T0.bg, T0.pairBg) >= 2.2 ? T0.bg : T0.pairInk;
      PT = { ...T0, bg: T0.pairBg, ink: T0.pairInk, sub: T0.pairSub, accent: acc, mark: rgba(acc, 0.45) };
    } else if (deco === 'bubbles') { // 아래쪽에 크게 깔린 옅은 동그라미(사람 모양 셋) — 한 번에 칠해 겹친 곳도 같은 농도
      g.save(); g.fillStyle = T.ink === '#FFFFFF' ? 'rgba(255,255,255,.07)' : inkA(0.055); g.beginPath();
      const r1 = W * 0.19, r2 = W * 0.34, hy = H - r1 - r2 * 0.95;
      [0.17, 0.5, 0.83].forEach((fx) => { const cx = W * fx; g.moveTo(cx + r1, hy); g.arc(cx, hy, r1, 0, Math.PI * 2); const cy = hy + r1 + 8 * k + r2; g.moveTo(cx + r2, cy); g.arc(cx, cy, r2, 0, Math.PI * 2); });
      g.fill(); g.restore();
    } else if (deco === 'vsplit' || deco === 'vsplit2') { // 세로 반반: 한쪽은 색면(사진이면 사진), 글은 다른 쪽
      const left = deco === 'vsplit', tw = Math.round(W * 0.6), lm = Math.max(22, sx + 6);
      const tx0 = left ? 0 : W - tw, tx1 = left ? tw : W;
      if (photo) { g.fillStyle = /^#/.test(T0.bg) && lumW(T0.bg) > 0.6 ? T0.bg : '#FFFFFF'; g.fillRect(tx0, 0, tw, H); PT = { ...paperPT(), bg: '#FFFFFF' }; headInk = PT.sub; }
      else { g.fillStyle = blk.bg; g.fillRect(left ? tw : 0, 0, W - tw, H); }
      if (!left) hxK = Math.round((W - tw) / k) + 20;
      R = { x0: tx0, x1: tx1, y0: (hyK + 10) * k, y1: H - sb * k, px: left ? lm : 20, pad: [14, left ? 16 : lm, 10, left ? lm : 20] };
    } else if (deco === 'band') { // 위 색 띠 + 그 위에 걸친 흰 카드
      const by = (st + (HP - st - sb) * 0.3) * k;
      if (photo) { g.fillStyle = T0.soft ? tint(0.06) : '#F7F4F1'; g.fillRect(0, by, W, H - by); } else { g.fillStyle = blk.bg; g.fillRect(0, 0, W, by); if (T0.soft) { g.fillStyle = tint(0.05); g.fillRect(0, by, W, H - by); } }
      const P = { x0: 14 * k, y0: by - 34 * k, x1: W - 14 * k, y1: H - 12 * k };
      g.save(); g.shadowColor = 'rgba(0,0,0,.14)'; g.shadowBlur = 16 * k; g.shadowOffsetY = 4 * k; rrect(g, P.x0, P.y0, P.x1 - P.x0, P.y1 - P.y0, 4 * k); g.fillStyle = '#FFFFFF'; g.fill(); g.restore();
      R = { x0: Math.max(P.x0 + 4 * k, sx * k), x1: Math.min(P.x1 - 4 * k, W - sx * k), y0: P.y0, y1: Math.min(P.y1 - 8 * k, H - sb * k), px: 16, pad: [22, 18, 10, 18] };
      PT = { ...paperPT(), bg: '#FFFFFF' }; headInk = photo ? 'rgba(255,255,255,.9)' : blk.sub;
    } else if (deco === 'notebook') { // 펼친 노트: 검은 표지 위 흰 줄 종이, 카드마다 왼쪽 · 오른쪽으로 번갈아 넘친다
      const right = (d.pg || 0) % 2 === 1, py0 = (hyK + 16) * k, py1 = H - Math.max(16, sb * 0.4) * k;
      const P = right ? { x0: 26 * k, x1: W + 30 * k } : { x0: -30 * k, x1: W - 26 * k };
      g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 18 * k; g.shadowOffsetY = 6 * k; rrect(g, P.x0 - 9 * k, py0 - 9 * k, P.x1 - P.x0 + 18 * k, py1 - py0 + 18 * k, 9 * k); g.fillStyle = '#211E1C'; g.fill(); g.restore();
      rrect(g, P.x0, py0, P.x1 - P.x0, py1 - py0, 5 * k); g.fillStyle = '#FBFAF6'; g.fill();
      const sp = right ? P.x0 : P.x1, sg = g.createLinearGradient(sp, 0, sp + (right ? 18 : -18) * k, 0); sg.addColorStop(0, 'rgba(0,0,0,.10)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sg; g.fillRect(Math.min(sp, sp + (right ? 18 : -18) * k), py0, 18 * k, py1 - py0); // 묶인 쪽 그늘
      R = { x0: Math.max(P.x0 + 6 * k, sx * k), x1: Math.min(P.x1 - 6 * k, W - sx * k), y0: py0, y1: Math.min(py1 - 8 * k, H - sb * k), px: 16, pad: [20, 16, 10, 16] };
      PT = paperPT();
    } else if (deco === 'split') {
      splitY = st * k + (H - (st + sb) * k) * 0.3;
      g.fillStyle = blk.bg; g.fillRect(0, 0, W, splitY);
      headInk = blk.sub;
    }
  }

  // ── 위 · 아래 작은 글씨 ──
  g.textBaseline = 'alphabetic';
  if (d.series !== false && !(kind === 'intro' && d.intro === 'grid')) { // 모음 첫 화면은 자기 테두리·아래 글씨가 있어 위 번호를 빼둔다
  g.fillStyle = headInk || (photo ? T : T0).sub; g.font = font(9 * k, 700, FONT_UI); // 상자 밖 글씨는 바탕 색에 맞춘다
  spaced(g, 'READING ATLAS. ' + String(d.no || 1).padStart(3, '0'), hxK * k, hyK * k, 1.6 * k, 'left'); // 맨 위에 조금 더 붙인다
  if (d.handle) { g.font = font(9 * k, 400, FONT_UI); if (foot) spaced(g, '@' + d.handle, W - hxK * k, hyK * k, 1 * k, 'right'); else spaced(g, '@' + d.handle, W / 2, H - (14 + sb) * k - 2 * k, 1 * k, 'center'); }
  }
  if (foot) {
    const P = PT || (photo ? T : T0), mx = R ? R.x0 + R.px * k : Math.max(22, sx + 6) * k, fw = (R ? R.x1 + R.x0 : W) - 2 * mx, yb = R ? R.y1 - 14 * k : H - (sb + 12) * k; // 안전 영역 안쪽 맨 아래 (액자·메모지·아치면 그 안쪽)
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = font(8.5 * k, 500, FONT_UI); g.fillStyle = P.sub; g.textAlign = 'right'; g.fillText('독서 아틀라스', (R ? R.x1 + R.x0 : W) - mx, yb); const bw = g.measureText('독서 아틀라스').width + 12 * k; g.textAlign = 'left';
    const au = String(d.author || '');
    const ay = yb; // 저자와 독서 아틀라스를 같은 줄에
    if (au) { g.font = font(10.5 * k, 400, FONT_UI); g.fillStyle = P.sub; let a = au; while (a.length > 1 && g.measureText(a).width > fw - bw) a = a.slice(0, -2) + '…'; g.fillText(a, mx, ay); }
    let tz = 12.5, tt = String(d.title || '');
    g.font = font(tz * k, 800, FONT_UI);
    while (tz > 9 && g.measureText(tt).width > fw) { tz -= 0.5; g.font = font(tz * k, 800, FONT_UI); }
    while (tt.length > 1 && g.measureText(tt).width > fw) tt = tt.slice(0, -2) + '…';
    const ty = au ? ay - 15 * k : ay;
    g.fillStyle = P.ink; if (tt) g.fillText(tt, mx, ty);
    g.save(); g.globalAlpha = 0.35; g.fillStyle = P.sub; g.fillRect(mx, ty - (tz + 10) * k, fw, Math.max(1, 0.6 * k)); g.restore();
  }

  if (PT) T = PT; // 메모지·아치 안의 글은 그 판 색에 맞춘다
  // ── 강조 모양 ──
  const on = kind === 'quote' && T.emph !== 'none';
  const lumE = (h) => { const [r, gg, b] = rgbA(h); return (0.299 * r + 0.587 * gg + 0.114 * b) / 255; };
  const mkE = (emph, ec) => {
    const E = {}, acc = ec || T.accent, mk = ec ? rgba(ec, 0.6) : T.mark;
    if (emph === 'underline') E.line = acc;
    if (emph === 'marker') E.marker = mk;
    if (emph === 'gold') E.ink = acc;
    if (emph === 'box') { E.bgBox = ec || T.ink; E.ink = ec ? (lumE(ec) > 0.6 ? '#151515' : '#FFFFFF') : (photo && !PT ? '#151515' : T.bg); }
    if (emph === 'wavy') E.wavy = acc;
    return E;
  };
  const E = on ? mkE(T.emph, d.emc || '') : {};

  // ── 배치 ──
  const VH = String(layout).match(/^(top|center|bottom)-(left|center|right)$/);
  const lay = VH ? layout : (['center', 'left', 'bottom', 'quote'].includes(layout) ? layout : 'center');
  let L = { center: ['center', 'center', [34, 30, 44, 30]], left: ['center', 'left', [34, 30, 44, 30]], bottom: ['bottom', 'left', [34, 30, 54, 30]], quote: ['center', 'left', [34, 30, 44, 30]] }[lay];
  if (VH) L = [VH[1], VH[2], { top: [52, 30, 44, 30], center: [34, 30, 44, 30], bottom: [34, 30, 54, 30] }[VH[1]]];
  const [vj, ha] = L;
  const glass = !!G;
  const shadow = photo && !glass && !PT ? 10 * k : 0;

  if (kind === 'cover') {
    // 표지 레이아웃(d.cv): center 책 + 제목(처음 모양) · book 책만 크게 · full 표지를 꽉 채우고 아래 띠에 제목 · title 큰 제목 + 책 · split 반은 색 면에 제목, 반은 책
    const cv = COVER_LAYS.some((x) => x[0] === d.cv) ? d.cv : 'center';
    const img = d.coverImg, iar = img ? Math.min(1.7, Math.max(1.15, img.height / img.width)) : 160 / 112;
    const book = (bx, y, bw, bh, big) => { // 책 한 권: 그림자 · 표지 사진(없으면 제목을 적은 책 모양)
      const rr = [2 * k, 5 * k, 5 * k, 2 * k];
      g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = (big ? 34 : 24) * k; g.shadowOffsetY = (big ? 18 : 14) * k;
      rrect(g, bx, y, bw, bh, rr); g.fillStyle = T.book; g.fill(); g.restore();
      if (img) { g.save(); rrect(g, bx, y, bw, bh, rr); g.clip(); const iw = img.width, ih = img.height, s = Math.max(bw / iw, bh / ih); g.drawImage(img, bx + (bw - iw * s) / 2, y + (bh - ih * s) / 2, iw * s, ih * s); g.restore(); }
      else {
        const z = bw / (112 * k);
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(bx + 6 * k * z, y, 2 * k * z, bh);
        g.fillStyle = '#fff'; g.font = font(13 * k * z, 700, DFONTS.batang); g.textAlign = 'center';
        const bl = wrapPlain(g, d.title || '', bw - 28 * k * z).slice(0, 5), lh = 13 * 1.35 * k * z;
        bl.forEach((t, i) => g.fillText(t, bx + bw / 2, y + bh / 2 - ((bl.length - 1) * lh) / 2 + i * lh + 4.5 * k * z));
      }
    };
    const sh = () => { if (shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = shadow; } };
    // 제목 · 저자 글 덩이: 줄을 나눠 두고 (x, 윗선)에서 그린다
    const words = (px, apx, maxW, wt, maxLines, raw) => {
      const tf = font(px * fs * k, wt, fam), lh = px * fs * (px > 24 ? 1.22 : 1.3) * k;
      g.font = tf; let lines = wrapPlain(g, raw ? (d.title || '') : '《' + (d.title || '') + '》', maxW);
      if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, '…'); }
      const aH = d.author ? (6 + apx * fs * 1.4) * k : 0;
      return { h: lines.length * lh + aH, draw: (x, y, align, ink, sub) => {
        g.textAlign = align; g.fillStyle = ink; g.font = tf;
        lines.forEach((t, i) => g.fillText(t, x, y + (i + 0.78) * lh));
        if (d.author) { g.font = font(apx * fs * k, 400, fam); g.fillStyle = sub; g.fillText(d.author, x, y + lines.length * lh + (6 + apx * fs * 1.1) * k); }
      } };
    };
    const top = st * k, usable = H - (st + sb) * k; // 스토리 비율은 위아래 가려지는 곳을 뺀다
    if (cv === 'book') {
      const bw = Math.min(200 * k, (usable - 60 * k) / iar), bh = bw * iar;
      book((W - bw) / 2, top + (usable - bh) / 2, bw, bh, true);
    } else if (cv === 'full') {
      const tw = words(18, 11.5, W - 48 * k, 700, 3, true), bandH = 18 * k + tw.h + (16 + sb) * k, ah = H - bandH; // 표지는 띠 위쪽을 꽉 채운다 (띠에 가려 잘리는 부분이 없게)
      if (img) { const iw = img.width, ih = img.height, s = Math.max(W / iw, ah / ih); g.save(); g.beginPath(); g.rect(0, 0, W, ah); g.clip(); g.drawImage(img, (W - iw * s) / 2, (ah - ih * s) / 2, iw * s, ih * s); g.restore(); }
      else { g.fillStyle = T0.book; g.fillRect(0, 0, W, ah); }
      g.fillStyle = T0.bg; g.fillRect(0, ah, W, bandH);
      tw.draw(24 * k, H - bandH + 18 * k, 'left', T0.ink, T0.sub);
    } else if (cv === 'title') {
      const tw = words(30, 12.5, W - 48 * k, 800, 4, true), y0 = top + 54 * k;
      g.fillStyle = T.accent; g.fillRect(24 * k, y0 - 16 * k, 28 * k, 3 * k);
      sh(); tw.draw(24 * k, y0, 'left', T.ink, T.sub); g.shadowColor = 'transparent';
      const room = H - (sb + 30) * k - (y0 + tw.h + 20 * k), bw = Math.max(56 * k, Math.min(124 * k, room / iar)), bh = bw * iar;
      book(W - 24 * k - bw, H - (sb + 30) * k - bh, bw, bh);
    } else if (cv === 'split') {
      g.fillStyle = T0.ink; g.fillRect(0, 0, W / 2, H);
      const tw = words(16, 10.5, W / 2 - 34 * k, 700, 7, true);
      tw.draw(18 * k, H - (sb + 28) * k - tw.h, 'left', T0.bg, rgba(T0.bg, 0.78));
      const bw = Math.min(108 * k, (usable - 60 * k) / iar), bh = bw * iar;
      book(W * 0.75 - bw / 2, top + (usable - bh) / 2, bw, bh);
    } else {
      const coverH = VH ? VH[2] : (lay !== 'center' && lay !== 'quote' ? 'left' : 'center');
      const tw = words(20, 12, (300 - 56) * k, 700, 6, false);
      const bw = 112 * k, bh = 160 * k, total = bh + 18 * k + tw.h;
      const y = (H - total) / 2;
      book(coverH === 'left' ? 28 * k : coverH === 'right' ? W - 28 * k - bw : (W - bw) / 2, y, bw, bh);
      sh(); tw.draw(coverH === 'left' ? 28 * k : coverH === 'right' ? W - 28 * k : W / 2, y + bh + 18 * k, coverH, T.ink, T.sub);
    }
    g.shadowColor = 'transparent';
  } else if (kind !== 'intro') { // 첫 화면 카드는 바탕만 두고 직접 만든 글 상자만 그린다
    // 글 상자 자리
    const pad = glass ? (gBand ? [22, 30 + ex, 22, 30 + ex] : [18, 18, 18, 18]) : R ? R.pad : splitY ? [24, L[2][1], foot ? 14 : L[2][2], L[2][3]] : foot ? [L[2][0], L[2][1], Math.min(L[2][2], 14), L[2][3]] : L[2]; // 아래 책 정보 줄이 있으면 그 줄이 간격이 되니 아래 여백은 줄인다
    const boxX = R && !glass ? R.x0 : (glass ? gx : ex) * k, boxW = R && !glass ? R.x1 - R.x0 : W - 2 * boxX, innerW = boxW - (pad[1] + pad[3]) * k;
    // 유리 상자가 아닐 때 글 자리: 보통은 안전 영역 전체, 액자·메모지·아치면 그 안, 투톤이면 아래 칸
    const nbY = R ? R.y0 + (R.top || 0) : splitY || st * k, nbH = (R ? R.y1 : H - sb * k) - fh * k - nbY;
    const align = ha;
    let fsK = fs, emK = 1, emOne = false; // emK: 카드가 넘칠 때 강조 글을 먼저 줄이는 몫
    const build = (f) => {
      const items = [];
      if (kind === 'end') {
        items.push({ kind: 'rule', h: 3 * k });
        g.font = font(22 * f * k, 700, fam);
        const lines = ['읽고, 수집하고,', '연결하다.'];
        items.push({ kind: 'lines', lines, font: font(22 * f * k, 700, fam), lh: 22 * f * 1.4 * k, ink: T.ink, h: 2 * 22 * f * 1.4 * k });
        items.push({ kind: 'small', t: 'READ. COLLECT. CONNECT.', font: font(10 * k, 400, FONT_UI), ink: T.sub, ls: 2 * k, h: 14 * k });
        return { items, gap: 10 * k };
      }
      if ((hasD('number') || hasD('bignum')) && kind === 'quote') items.push({ kind: 'num', t: String(d.num || d.pg || 1).padStart(2, '0'), h: (hasD('bignum') ? 88 : 50) * k, big: hasD('bignum') });
      if (hasD('pill') && kind === 'quote') items.push({ kind: 'pill', t: String(d.num || d.pg || 1).padStart(2, '0'), h: 22 * k });
      if (lay === 'quote' || ((hasD('split') || hasD('hair')) && kind === 'quote')) items.push({ kind: 'mark', h: 34 * k });
      if (lay === 'left') items.push({ kind: 'rule', h: 3 * k });
      const txt = String(d.text || ''), spans = on ? emSpans(d.em, txt.length) : [];
      const base = 19 * f * k, em = on ? base * 1.12 * Math.max(0.5, Math.min(3, (emOne ? 1 : (+d.emSize || 1)) * emK)) : base;
      // 제목·서브로 고른 곳은 본문에서 빼서 따로 그린다. 글자 번호는 원래 글 그대로라 편집 화면에서 끌어 고르기가 이어진다
      const R = (Array.isArray(d.roles) ? d.roles : []).filter((r) => r && r[1] > r[0] && (r[2] === 'title' || r[2] === 'sub'));
      const roleAt = (p) => { for (let j = R.length - 1; j >= 0; j--) if (p >= R[j][0] && p < R[j][1]) return R[j][2]; return 'body'; };
      const pieces = (kind) => {
        const out = []; let a = -1;
        for (let p = 0; p <= txt.length; p++) { const hit = p < txt.length && roleAt(p) === kind; if (hit && a < 0) a = p; if (!hit && a >= 0) { out.push([a, p]); a = -1; } }
        return out.map(([x, y]) => { while (x < y && /[\s—–~·.,]/.test(txt[x])) x++; while (y > x && (kind !== 'body' ? /[\s—–~·,.。]/ : /[\s—–~·,]/).test(txt[y - 1])) y--; return [x, y]; }).filter(([x, y]) => y > x);
      };
      // 고른 부분마다 준 크기 · 굵게 · 하이라이트 (카드 하이라이트와 따로)
      const SP = spanList(d.spans, txt.length);
      const segsOf = (ps, sz, esz, wN, wE, useEm) => {
        const out = [];
        const one = (x, y, em, o) => {
          const size = (em ? esz : sz) * (o && o.z ? Math.max(0.4, Math.min(3, +o.z || 1)) : 1);
          const sg = { t: txt.slice(x, y), font: font(size, o && o.b ? 700 : em ? wE : wN, fam), size, o: x };
          if (em) sg.em = true;
          if (o && o.h && o.h !== 'none') sg.E = mkE(o.h, o.c || d.emc || '');
          out.push(sg);
        };
        const nl = () => out.push({ t: '\n', font: font(sz, wN, fam), size: sz, nohit: true });
        const put = (x, y, em) => {
          let at = x;
          for (const [sa, sb, o] of SP) {
            const p = Math.max(sa, x), q = Math.min(sb, y); if (q <= p) continue;
            if (p > at) one(at, p, em, null);
            if (o.br && p === sa && out.length && !SP.some((q2) => q2[1] === sa && q2[2].br) && !/\n[^\S\n]*$/.test(txt.slice(0, sa))) nl(); // 따로 한 줄: 앞뒤에서 줄을 바꾼다 (글은 그대로 · 이어진 조각 사이는 안 끊는다)
            one(p, q, em, o); at = q;
            if (o.br && q === sb && !SP.some((q2) => q2[0] === sb && q2[2].br) && !/^[^\S\n]*(\n|$)/.test(txt.slice(sb))) nl();
          }
          if (at < y) one(at, y, em, null);
        };
        ps.forEach(([a, b], n) => {
          if (n) out.push({ t: ' ', font: font(sz, wN, fam), size: sz, nohit: true });
          let at = a;
          if (useEm) for (const [es, ee] of spans) { const x = Math.max(es, a), y2 = Math.min(ee, b); if (y2 <= x) continue; if (x > at) put(at, x, false); put(x, y2, true); at = y2; }
          if (at < b) put(at, b, false);
        });
        return out;
      };
      const NB = (v) => (SP.length ? v : 0);
      const tp = pieces('title'), sp = pieces('sub'), bp = R.length ? pieces('body') : [[0, txt.length]];
      if (tp.length) { /* 제목 속 강조도 칸만이 아니라 글자까지 같이 커지게 */ const ts = base * 1.38, tes = ts * em / base, lines = layoutRich(g, segsOf(tp, ts, tes, 700, 700, on), innerW, NB(ts)); items.push({ kind: 'rich', lines, lhK: 1.45, h: lines.reduce((a, l) => a + lineH(l, 1.45), 0) }); }
      const nf = font(base, 400, fam);
      const segs = segsOf(bp, base, em, 400, on ? 700 : 400, true);
      if (segs.length || !tp.length) {
        const lines = layoutRich(g, segs.length ? segs : [{ t: '', font: nf, size: base, o: 0 }], innerW, NB(base));
        const blh = Math.max(1.2, Math.min(2.6, +d.lineH || 1.75)); // 본문 줄 사이
        items.push({ kind: 'rich', lines, lhK: blh, h: lines.reduce((a, l) => a + lineH(l, blh), 0) });
      }
      // 맨 아래 작은 글: 서브로 고른 글 + 출처·책 제목·저자
      const ssz = 11 * f * k, sf = font(ssz, 400, fam), tail = [d.source, ...(foot ? [] : [d.title ? '《' + d.title + '》' : '', d.author])].filter(Boolean).join(', '); // 책 정보 줄이 있으면 제목·저자는 아래 줄에만
      if (sp.length) {
        const lines = layoutRich(g, [{ t: '— ', font: sf, size: ssz, nohit: true }, ...segsOf(sp, ssz, ssz, 400, 400, false), ...(tail ? [{ t: ', ' + tail, font: sf, size: ssz, nohit: true }] : [])], innerW);
        items.push({ kind: 'rich', lines, lhK: 1.5, ink: T.sub, h: lines.reduce((a, l) => a + lineH(l, 1.5), 0) });
      } else if (tail) { g.font = sf; const sl = wrapPlain(g, '— ' + tail, innerW); items.push({ kind: 'lines', lines: sl, font: sf, lh: ssz * 1.5, ink: T.sub, h: sl.length * ssz * 1.5 }); }
      return { items, gap: 18 * k };
    };
    let B = build(fsK);
    const contentH = (b) => b.items.reduce((a, it) => a + it.h, 0) + b.gap * Math.max(0, b.items.length - 1);
    const availH = glass ? H - (30 + st + 44 + sb + fh) * k - (pad[0] + pad[2]) * k : nbH - (pad[0] + pad[2]) * k;
    while (contentH(B) > availH && fsK > 0.4) { fsK *= 0.93; B = build(fsK); } // 자리가 모자라면 강조는 고른 크기 그대로 두고 본문을 조금씩 줄인다 (행간 비율은 그대로)
    usedFs = fsK; usedEm = (+d.emSize || 1) * emK;
    // 강조를 키우기 전(강조 1배)이라면 본문이 얼마였을지: 편집기가 '본문이 너무 작아지는지'를 이것과 견준다
    if ((+d.emSize || 1) > 1) { emOne = true; let f1 = fs, B1 = build(f1); while (contentH(B1) > availH && f1 > 0.4) { f1 *= 0.93; B1 = build(f1); } usedFs1 = f1; emOne = false; } else usedFs1 = fsK;
    const ch = contentH(B);
    let boxY, boxH;
    if (glass) {
      boxH = ch + (pad[0] + pad[2]) * k;
      boxY = G.pos === 'top' ? (30 + st) * k : G.pos === 'bottom' ? H - (14 + sb + fh) * k - boxH : (H - boxH) / 2;
      // 뒤를 흐리게 비추는 유리 판
      const r = gBand ? 0 : 14 * k;
      const bl = softBlurCanvas(c, (G.blur || 14) * k);
      // 그림자: 상자 모양을 화면 밖에 그려 그림자만 상자 자리에 떨어뜨린다
      g.save(); g.shadowColor = 'rgba(0,0,0,.32)'; g.shadowBlur = 28 * k; g.shadowOffsetX = W * 3; g.shadowOffsetY = 10 * k;
      rrect(g, boxX - W * 3, boxY, boxW, boxH, r); g.fillStyle = '#000'; g.fill(); g.restore();
      g.save(); rrect(g, boxX, boxY, boxW, boxH, r); g.clip(); g.drawImage(bl, 0, 0);
      g.fillStyle = G.color ? rgba(G.color, G.op) : G.tone === 'dark' ? `rgba(0,0,0,${G.op})` : `rgba(255,255,255,${G.op})`; g.fillRect(boxX, boxY, boxW, boxH);
      const sh = g.createLinearGradient(0, boxY, 0, boxY + boxH); sh.addColorStop(0, 'rgba(255,255,255,.22)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(boxX, boxY, boxW, boxH); // 위쪽 반짝임
      g.restore();
      if (!gBand) { g.save(); rrect(g, boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1, r); g.strokeStyle = G.tone === 'dark' ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.5)'; g.lineWidth = (G.tone === 'dark' ? 1 : 1.5) * k; g.stroke(); g.restore(); }
    } else { boxY = nbY; boxH = nbH; }
    const inX = boxX + pad[3] * k, inTop = boxY + pad[0] * k, inH = boxH - (pad[0] + pad[2]) * k;
    let y = glass ? inTop : vj === 'top' ? inTop : vj === 'bottom' ? inTop + inH - ch : inTop + (inH - ch) / 2;
    const ix = (w) => (align === 'center' ? inX + (innerW - w) / 2 : align === 'right' ? inX + innerW - w : inX);
    for (const it of B.items) {
      if (it.kind === 'rule') { g.fillStyle = T.accent; g.fillRect(ix(32 * k), y, 32 * k, 3 * k); }
      if (it.kind === 'num' && it.big) { g.fillStyle = rgba(/^#/.test(T.accent) ? T.accent : '#F08A8A', 0.3); g.font = font(104 * k, 800, FONT_UI); g.textAlign = 'left'; const nw = g.measureText(it.t).width; g.fillText(it.t, ix(nw), y + 80 * k); }
      else if (it.kind === 'num') { g.fillStyle = T.accent; g.font = font(54 * k, 800, FONT_UI); g.textAlign = 'left'; const nw = g.measureText(it.t).width; g.fillText(it.t, ix(nw), y + 44 * k); g.fillRect(ix(nw) + (align === 'right' ? -40 * k : nw + 10 * k) * (align === 'center' ? 0 : 1), y + 30 * k, align === 'center' ? 0 : 28 * k, 2 * k); }
      if (it.kind === 'pill') { g.font = font(10 * k, 700, FONT_UI); const pw = g.measureText(it.t).width + 20 * k, px0 = ix(pw); rrect(g, px0, y, pw, 20 * k, 10 * k); g.fillStyle = /^#/.test(T.accent) ? T.accent : '#E05C80'; g.fill(); g.fillStyle = '#FFFFFF'; g.textAlign = 'center'; g.fillText(it.t, px0 + pw / 2, y + 14 * k); g.textAlign = 'left'; }
      if (it.kind === 'mark') { g.fillStyle = T.accent; g.font = font(72 * k, 700, DFONTS.batang); g.textAlign = 'left'; g.fillText('“', ix(30 * k), y + 52 * k); }
      if (it.kind === 'rich') drawRich(g, it.lines, inX, y, innerW, align, it.lhK || 1.75, E, it.ink || T.ink, shadow, hits, !!d.ghost);
      if (it.kind === 'lines' && !d.ghost) {
        g.font = it.font; g.fillStyle = it.ink; g.textAlign = align;
        if (shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = shadow; }
        const ax = align === 'center' ? inX + innerW / 2 : align === 'right' ? inX + innerW : inX;
        it.lines.forEach((t, i) => g.fillText(t, ax, y + i * it.lh + it.lh * 0.72));
        g.shadowColor = 'transparent';
      }
      if (it.kind === 'small') { g.font = it.font; g.fillStyle = it.ink; spaced(g, it.t, align === 'center' ? inX + innerW / 2 : align === 'right' ? inX + innerW : inX, y + it.h * 0.8, it.ls, align); }
      y += it.h + B.gap;
    }
    g.textAlign = 'left';
  }

  // ── 첫 화면 사진 틀: 틀(introLayout)의 칸마다 고른 사진을 꽉 차게. 빈 칸은 옅은 무채색 ──
  if (kind === 'intro' && d.intro === 'grid') {
    const L = introLayout(d.lay, d.ratio), pics = Array.isArray(d.pics) ? d.pics : [];
    const inkH = /^#/.test(T.ink) ? T.ink : '#1E1C1A'; // 포인트색 없이 글씨색만 옅게 쓴 무채색
    g.save();
    if (L.frame) {
      const ins = 14 * k, in2 = ins + 4 * k;
      g.strokeStyle = rgba(inkH, 0.45); g.lineWidth = 1 * k; g.strokeRect(ins, ins, W - 2 * ins, H - 2 * ins);
      g.strokeStyle = rgba(inkH, 0.25); g.strokeRect(in2, in2, W - 2 * in2, H - 2 * in2);
    }
    L.cells.forEach((c, j) => {
      const x = c.x * W, y = c.y * H, w = c.w * W, h = c.h * H, img = pics[j], col = Array.isArray(d.cols) ? d.cols[j] : null;
      if (col) { g.fillStyle = col; g.fillRect(x, y, w, h); }
      else if (img) { const sc = Math.max(w / img.width, h / img.height), sw = w / sc, sh = h / sc; g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h); }
      else {
        g.fillStyle = rgba(inkH, j % 2 ? 0.11 : 0.07); g.fillRect(x, y, w, h);
        if (d.plus) { const r = Math.min(w, h) * 0.16; g.strokeStyle = rgba(inkH, 0.35); g.lineWidth = 1.4 * k; g.beginPath(); g.moveTo(x + w / 2 - r, y + h / 2); g.lineTo(x + w / 2 + r, y + h / 2); g.moveTo(x + w / 2, y + h / 2 - r); g.lineTo(x + w / 2, y + h / 2 + r); g.stroke(); }
      }
      if (d.hl === j) { g.strokeStyle = '#D9533F'; g.lineWidth = 3 * k; g.strokeRect(x + 1.5 * k, y + 1.5 * k, w - 3 * k, h - 3 * k); }
    });
    if (L.foot === 'brand') { g.fillStyle = T.sub; g.font = font(8 * k, 400, FONT_UI); spaced(g, 'READING ATLAS', W / 2, H - 28 * k, 2 * k, 'center'); }
    if (L.foot === 'line') {
      const mx = Math.max(sx, 16) * k, fy = H - Math.max(sb, 22) * k;
      g.font = font(9 * k, 400, FONT_UI); g.fillStyle = T.sub;
      g.textAlign = 'left'; g.fillText([d.title, d.author].filter(Boolean).join(' · ').slice(0, 40), mx, fy);
      g.textAlign = 'right'; g.fillText('독서 아틀라스', W - mx, fy); g.textAlign = 'left';
    }
    g.restore();
  }

  // ── 직접 만든 글 상자: 카드 위 자리(0~1)에 적은 글을 상자 안에 꽉 차게 ──
  (Array.isArray(d.boxes) ? d.boxes : []).forEach((b, bi) => {
    if (!b || !String(b.t || '').trim() || bi === d.ghostBox) return;
    const bx = b.x * W, by = b.y * H, bw = b.w * W, bh = b.h * H, pad = 3 * k, wt = b.wt || 700;
    let sz = Math.min(44 * k, bh * 0.85), lines = [];
    for (let n = 0; n < 40; n++) { g.font = font(sz, wt, fam); lines = wrapPlain(g, String(b.t), bw - 2 * pad); if (lines.length * sz * 1.32 <= bh - 2 * pad || sz < 8 * k) break; sz *= 0.93; }
    const lh = sz * 1.32, al = b.al || 'center', ax = al === 'left' ? bx + pad : al === 'right' ? bx + bw - pad : bx + bw / 2;
    const y0 = by + (bh - lines.length * lh) / 2;
    g.textAlign = al; g.fillStyle = b.c || (photo ? T : T0).ink;
    if (photo) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 10 * k; }
    lines.forEach((t, j) => g.fillText(t, ax, y0 + j * lh + lh * 0.76));
    g.shadowColor = 'transparent'; g.textAlign = 'left';
  });
  c.__fs = usedFs; c.__fs1 = usedFs1; c.__em = usedEm;
  c.__hits = hits.map((h) => ({ i: h.i, x: h.x / W, y: h.y / H, w: h.w / W, h: h.h / H })); // 글자마다 자리(0~1): 편집 화면에서 끌어 고르기에 쓴다
  // ── 안전 영역 표시(편집 화면에서만) ──
  if (d.guide) {
    g.save(); g.fillStyle = 'rgba(20,18,16,.45)';
    g.beginPath(); g.rect(0, 0, W, H); g.rect(sx * k, st * k, W - 2 * sx * k, H - (st + sb) * k); g.fill('evenodd');
    g.setLineDash([5 * k, 4 * k]); g.strokeStyle = 'rgba(240,101,91,.95)'; g.lineWidth = 1.5 * k;
    g.strokeRect(sx * k, st * k, W - 2 * sx * k, H - (st + sb) * k); g.restore();
  }
  return c;
}
function wrapPlain(g, t, maxW) {
  const out = [];
  for (const para of String(t).split('\n')) {
    let cur = '';
    for (const w of para.split(/(\s+)/)) {
      if (!w) continue;
      if (cur && g.measureText(cur + w).width > maxW && w.trim()) { out.push(cur.trim()); cur = w.trimStart(); }
      else cur += w;
      while (g.measureText(cur).width > maxW && cur.length > 1) { let i = cur.length - 1; while (i > 1 && g.measureText(cur.slice(0, i)).width > maxW) i--; out.push(cur.slice(0, i)); cur = cur.slice(i); }
    }
    out.push(cur.trim());
  }
  return out;
}
export async function loadDeckFonts() {
  if (!document.fonts) return;
  try { await Promise.all([document.fonts.load(`700 40px "Gowun Batang"`, '한글 Aa'), document.fonts.load(`400 40px "Gamja Flower"`, '한글'), document.fonts.load(`400 40px "Gowun Dodum"`, '한글'), document.fonts.load(`400 40px "Yeon Sung"`, '한글'), document.fonts.load(`700 40px ${FONT_UI}`, '한글 Aa')]); } catch (e) { /* 대체 글꼴 */ }
}
