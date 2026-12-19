// 발췌한 문장을 카드뉴스 한 장(배경 + 색 + 문장 + 책 정보)으로 그린다
import { softBlurCanvas, newCanvas, fitText, drawLines, fontOf, wrapLines, rr, FONT_UI, FONT_HAND } from './draw.js';
import { rng } from './util.js';
import { ensureFonts } from './render.js';
import { PAINTS } from './paint.js';

export const CARD_THEMES = [
  ['solid', '단색'], ['gradient', '그라데이션'], ['paper', '종이'], ['marker', '형광펜'], ['night', '밤·금빛'], ['split', '위아래'],
  ['stripe', '줄무늬'], ['notebook', '줄노트'], ['bokeh', '보케'], ['wave', '물결'], ['frame', '액자'],
  ['aurora', '오로라'], ['tape', '포스트잇'], ['spine', '책등'], ['kraft', '크라프트'], ['chalk', '칠판'],
  ['glow', '빛'], ['grid', '모눈종이'], ['dots', '점무늬'], ['ribbon', '리본'],
  ...Object.entries(PAINTS).filter(([, p]) => p.app).map(([id, p]) => [id, p.name]), // 일러스트 배경 5종
];
export const CARD_COLORS = [
  '#2d4a5b', '#1f5c46', '#6b2f3a', '#8a5a1f', '#3b3a73', '#a14a6a', '#2f6f73', '#2b2b2b',
  '#c4512b', '#5d4b9e', '#e58fb0', '#5bbfae', '#e0b43c', '#7a8f3f', '#4f94d6', '#efe3c6',
];
export const CARD_RATIOS = [['4:5', 1080, 1350], ['1:1', 1080, 1080], ['9:16', 1080, 1920]];
export const COVER_RATIO = ['3:4', 1080, 1440]; // 책 표지
export const ratioOf = (r) => [...CARD_RATIOS, COVER_RATIO].find((x) => x[0] === r) || CARD_RATIOS[0];
export const CARD_FONTS = [['gothic', '고딕'], ['batang', '고운바탕'], ['dodum', '고운돋움'], ['hand', '싱글데이'], ['yeon', '연성'], ['gamja', '감자꽃']];
// 글꼴마다 굵기·크기·줄 간격이 달라서 한꺼번에 정해 둔다 (fam: 캔버스 글꼴 목록, w: 굵기, size/min: 본문 크기 범위, src: 화자 크기)
export const CARD_FONT_SPEC = {
  gothic: { fam: FONT_UI, w: 700, size: 80, min: 38, lh: 1.5, src: 38 },
  batang: { fam: `"Gowun Batang",${FONT_UI}`, w: 700, size: 80, min: 38, lh: 1.55, src: 38 },
  dodum: { fam: `"Gowun Dodum",${FONT_UI}`, w: 400, size: 82, min: 38, lh: 1.55, src: 38 },
  hand: { fam: FONT_HAND, w: 700, size: 96, min: 44, lh: 1.4, src: 50 },
  yeon: { fam: `"Yeon Sung",${FONT_UI}`, w: 400, size: 90, min: 42, lh: 1.4, src: 46 },
  gamja: { fam: `"Gamja Flower",${FONT_UI}`, w: 400, size: 100, min: 46, lh: 1.4, src: 52 },
};
export const fontSpec = (id) => CARD_FONT_SPEC[id] || CARD_FONT_SPEC.gothic;
export async function loadCardFont(id) {
  if (!document.fonts) return;
  const sp = fontSpec(id);
  try { await document.fonts.load(`${sp.w} 40px ${sp.fam}`, '한글 Aa'); } catch (e) { /* 대체 글꼴 */ }
}
export const DEFAULT_CARD = { theme: 'gradient', color: '#2d4a5b', color2: '', accent: '', tid: '', ratio: '4:5', font: 'gothic', showBook: true, fontPct: 100, inkColor: '', align: 'left', layout: '', em: 'hl' };
// 사진 필터: 각 함수는 [r,g,b] 배열을 그 자리에서 바꾼다
const lumOf = (p) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
const sat = (p, k) => { const l = lumOf(p); p[0] = l + (p[0] - l) * k; p[1] = l + (p[1] - l) * k; p[2] = l + (p[2] - l) * k; };
export const PHOTO_FILTERS = {
  gray: (p) => { const l = lumOf(p); p[0] = p[1] = p[2] = l; },
  sepia: (p) => { const [r, g2, b] = p; p[0] = 0.393 * r + 0.769 * g2 + 0.189 * b; p[1] = 0.349 * r + 0.686 * g2 + 0.168 * b; p[2] = 0.272 * r + 0.534 * g2 + 0.131 * b; },
  warm: (p) => { p[0] = p[0] * 1.08 + 10; p[1] = p[1] * 1.0 + 3; p[2] = p[2] * 0.88 - 4; },
  cool: (p) => { p[0] = p[0] * 0.9; p[1] = p[1] * 1.0 + 2; p[2] = p[2] * 1.1 + 10; },
  fade: (p) => { sat(p, 0.78); p[0] = p[0] * 0.8 + 42; p[1] = p[1] * 0.8 + 42; p[2] = p[2] * 0.8 + 46; },
  vivid: (p) => { sat(p, 1.45); p[0] = (p[0] - 128) * 1.08 + 128; p[1] = (p[1] - 128) * 1.08 + 128; p[2] = (p[2] - 128) * 1.08 + 128; },
};
export const PHOTO_FILTER_LIST = [['', '원본'], ['gray', '흑백'], ['sepia', '세피아'], ['warm', '따뜻하게'], ['cool', '차갑게'], ['fade', '빛바랜'], ['vivid', '선명하게']];

// 사진 배경 기본값: mode orig(원본) | grad(한쪽에서 번지는 그라데이션) | glass(글라스 박스)
export const DEFAULT_PHOTO = { mode: 'orig', zoom: 1, x: 0.5, y: 0.5, dark: 0.18, dir: 'bottom', tone: 'black', str: 0.7, pos: 'center', blur: 14, op: 0.28, radius: 36, glassTone: 'light', filter: '', soft: 0, contrast: 0 };

// 배경 흐리기: kind blur(점점 흐릿하게) | color(한 색으로 번지게), dir 흐려지는 쪽, str 세기, range 번지는 범위. 값이 없으면 쓰지 않는다
export const DEFAULT_FADE = { kind: 'blur', color: '#000000', dir: 'bottom', str: 0.7, range: 0.75 };

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb = (a) => `rgb(${a.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
const mix = (h, to, t) => { const a = hex(h), b = hex(to); return rgb(a.map((v, i) => v + (b[i] - v) * t)); };
const lum = (h) => { const [r, g, b] = hex(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const rgba = (h, a) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };

// 카드에 올릴 글: 적은 줄바꿈을 그대로 살리고 줄 안의 공백만 정리한다
// 줄바꿈은 적은 그대로 카드에 나타난다. 빈 줄로 띄운 곳도 한 줄 띄움으로 살린다 (빈 줄이 여럿이면 하나로, 맨 앞·끝 빈 줄은 없앤다)
export const flowText = (t) => {
  const out = [];
  for (const l of String(t || '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim())) {
    if (l) out.push(l); else if (out.length && out[out.length - 1] !== '') out.push('');
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n');
};

// ── 배치(글 놓는 모양)와 글자 강조 ──
// 배치는 배경·색·글꼴과 따로 고른다. '' 은 예전 그대로의 모양.
export const CARD_LAYOUTS = [['', '기본'], ['center', '가운데'], ['big', '큰 글'], ['bigbot', '큰 글 아래'], ['bigc', '큰 글 가운데'], ['split', '위아래'], ['cap', '위 띠'], ['bottom', '아래로'], ['quote', '따옴표'], ['lq', '왼쪽 따옴표'], ['note', '줄 노트'], ['frame', '테두리'], ['news', '신문'], ['bar', '세로선'], ['side', '옆 나누기'], ['band', '가운데 띠'], ['circle', '동그라미'], ['tag', '이름표'], ['topbar', '윗띠']];
export const LAYOUT_ALIGN = { center: 'center', bigc: 'center', quote: 'center', frame: 'center' }; // 이 배치를 고르면 정렬도 함께 맞춘다
export const EM_MODES = [['hl', '형광펜'], ['bold', '굵게+색'], ['ul', '밑줄'], ['big', '크게']];
const LAYOUT_SPEC = {
  '': {}, center: { quote: 'none' }, big: { big: 1, quote: 'none' }, bigbot: { big: 1, vpos: 'bottom', quote: 'none' }, bigc: { big: 1, quote: 'none' },
  split: { quote: 'none', deco: 'split' }, cap: { quote: 'none', deco: 'cap' }, bottom: { quote: 'none', vpos: 'bottom' },
  quote: { quote: 'center' }, lq: { quote: 'left' }, note: { quote: 'none', deco: 'note', padL: 56 }, frame: { quote: 'none', deco: 'frame' },
  news: { quote: 'none', deco: 'news' }, bar: { quote: 'none', deco: 'bar', padL: 64 }, side: { quote: 'none', deco: 'side' },
  band: { quote: 'none', deco: 'band' }, circle: { quote: 'none', deco: 'circle', vpos: 'bottom' }, tag: { quote: 'none', deco: 'tag' }, topbar: { quote: 'none', deco: 'topbar' },
};
// 강조 표시([시작, 끝) 글자 번호)는 적은 글(raw) 기준으로 저장한다. 카드에 그릴 때는 공백·빈 줄을 정리한 글(flowText) 기준으로 옮긴다.
export function flowMarks(text, marks) {
  const raw = String(text || ''), map = new Array(raw.length + 1).fill(0);
  let out = 0, pos = 0, first = true, blank = false;
  for (const ln of raw.split('\n')) {
    const t = ln.replace(/\s+/g, ' ').trim();
    if (!t) { if (!first) blank = true; for (let i = 0; i <= ln.length; i++) map[pos + i] = out; pos += ln.length + 1; continue; }
    if (!first) out += blank ? 2 : 1; // 띄운 빈 줄은 줄바꿈 하나를 더 남긴다 (flowText 와 같게)
    first = false; blank = false;
    let a = 0; while (a < ln.length && /\s/.test(ln[a])) a++;
    let b = ln.length; while (b > a && /\s/.test(ln[b - 1])) b--;
    for (let i = 0; i < a; i++) map[pos + i] = out;
    let prevSp = false;
    for (let i = a; i < b; i++) {
      const sp = /\s/.test(ln[i]);
      map[pos + i] = out;
      if (sp && prevSp) { /* 겹친 공백은 한 칸으로 */ } else out += 1;
      prevSp = sp;
    }
    for (let i = b; i <= ln.length; i++) map[pos + i] = out;
    pos += ln.length + 1;
  }
  return (marks || []).map(([s, e, st]) => [map[Math.max(0, Math.min(raw.length, s))], map[Math.max(0, Math.min(raw.length, e))], ...(st ? [st] : [])]).filter(([s, e]) => e > s);
}
// 글을 고칠 때 강조 자리를 따라 옮긴다: 앞쪽·뒤쪽에서 같은 부분을 빼고 바뀐 곳만 본다
export function shiftMarks(marks, a, b) {
  if (!marks || !marks.length || a === b) return marks || [];
  let p = 0; const m = Math.min(a.length, b.length);
  while (p < m && a[p] === b[p]) p++;
  let q = 0; while (q < m - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const oldEnd = a.length - q, delta = b.length - a.length, ins = b.length - q - p;
  const out = [];
  for (const [s, e, st] of marks) {
    const x = st ? [st] : [];
    if (e <= p) out.push([s, e, ...x]);
    else if (s >= oldEnd) out.push([s + delta, e + delta, ...x]);
    else if (s < p && e > oldEnd) out.push([s, e + delta, ...x]);          // 강조 한가운데를 고침
    else if (s < p) out.push([s, p + ins, ...x]);                           // 뒤쪽이 바뀜
    else if (e > oldEnd) out.push([p + ins, e + delta, ...x]);              // 앞쪽이 바뀜
    // 강조가 통째로 바뀐 곳 안에 들어 있으면 지운다
  }
  return out.filter(([s, e]) => e > s);
}
// 겹치거나 맞닿은 강조를 하나로 합친다
// (모양이 같은 것끼리만. 모양이 다른 강조는 겹치면 뒤의 것이 앞의 것을 덮는다)
const sameSt = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
export const mergeMarks = (marks) => { const a = [...marks].sort((x, y) => x[0] - y[0]), out = []; for (const m of a) { const l = out[out.length - 1]; if (l && m[0] <= l[1] && sameSt(l[2], m[2])) l[1] = Math.max(l[1], m[1]); else out.push([...m]); } return out; };
// 강조 하나의 모양: 표시 [시작, 끝, {m, k}] 의 m 은 'hl'·'bold'·'ul'·'' (없음), k 는 글자 크기 배율(1 = 그대로).
// 모양이 적혀 있지 않은 예전 강조는 카드 전체 강조 모양(em: 'hl+big' 처럼)을 따른다
export function markStyle(mark, em) {
  const st = mark && mark[2];
  if (st && typeof st === 'object') return { m: st.m || '', k: Math.max(1, Math.min(3, +st.k || 1)) };
  const ms = String(em || 'hl').split('+');
  return { m: ms.find((x) => x !== 'big') || '', k: ms.includes('big') ? 1.3 : 1 };
}
const inkLum = (c) => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c || ''); if (m) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&'); return lum('#' + h); } const r = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return r ? (0.299 * r[1] + 0.587 * r[2] + 0.114 * r[3]) / 255 : 0; };

// 강조가 있는 글: 강조마다 모양·크기가 다를 수 있어 글자 크기가 섞인 채로 줄을 나눈다
// 반환: { lines: [{ runs: [{ t, st|null, w, size }], w, h, asc }], h }
function richLayout(g, body, marks, { size, lh, weight, family, maxW, em }) {
  const sty = new Array(body.length).fill(null);
  marks.forEach((mk) => { const st = markStyle(mk, em); for (let i = Math.max(0, mk[0]); i < Math.min(body.length, mk[1]); i++) sty[i] = st; });
  const fontFor = (st) => fontOf(size * (st ? st.k : 1), st && st.m === 'bold' ? 900 : weight, family);
  const meas = (s, st) => { g.font = fontFor(st); return g.measureText(s).width; };
  // 글자를 같은 모양끼리 묶은 조각들로 (i..j)
  const pieces = (i, j) => { const out = []; let a = i; for (let k = i + 1; k <= j; k++) if (k === j || sty[k] !== sty[a]) { const s = body.slice(a, k); out.push({ t: s, st: sty[a], w: meas(s, sty[a]), size: size * (sty[a] ? sty[a].k : 1), font: fontFor(sty[a]) }); a = k; } return out; };
  const lines = [];
  const finish = (runs) => {
    while (runs.length && runs[runs.length - 1].space) runs.pop();
    const big = Math.max(size, ...runs.map((r) => r.size));
    lines.push({ runs, w: runs.reduce((s0, r) => s0 + r.w, 0), h: lh * size + (big - size) * 1.05, asc: big });
  };
  let pos = 0;
  for (const para of body.split('\n')) {
    const words = []; const re = /\S+/g; let m;
    while ((m = re.exec(para))) words.push([pos + m.index, pos + m.index + m[0].length]);
    if (!words.length) lines.push({ runs: [], w: 0, h: lh * size, asc: size });
    let cur = [], curW = 0;
    for (let wi = 0; wi < words.length; wi++) {
      const [a, b] = words[wi], ps = pieces(a, b), ww = ps.reduce((s0, r) => s0 + r.w, 0);
      const spSt = cur.length && sty[a - 1] && sty[a] === sty[a - 1] ? sty[a] : null; // 강조 안의 빈칸은 강조와 같은 크기로
      const sp = cur.length ? { t: ' ', st: spSt, w: meas(' ', spSt), size: size * (spSt ? spSt.k : 1), font: fontFor(spSt) } : null;
      if (cur.length && curW + sp.w + ww > maxW) { finish(cur); cur = []; curW = 0; }
      if (cur.length) { cur.push({ ...sp, space: !spSt }); curW += sp.w; }
      cur.push(...ps); curW += ww;
    }
    if (cur.length) finish(cur);
    pos += para.length + 1;
  }
  return { lines, h: lines.reduce((s0, l) => s0 + l.h, 0) };
}
function drawRich(g, rich, x, y, { align, color, emColor, hlColor, boxBg = '#ffffff', boxInk = '#151515' }) {
  let top = y;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const ln of rich.lines) {
    const bl = top + (ln.h - ln.asc) * 0.5 + ln.asc * 0.92; // 글줄 바닥: 가장 큰 글자에 맞춘다
    let cx = align === 'left' ? x : align === 'center' ? x - ln.w / 2 : x - ln.w;
    ln.runs.forEach((r, i) => {
      const st = r.st, sz = r.size;
      if (st && st.m === 'hl') {
        const pre = i > 0 && ln.runs[i - 1].st === st ? 0 : 6, post = ln.runs[i + 1] && ln.runs[i + 1].st === st ? 0 : 6;
        g.fillStyle = hlColor; g.fillRect(cx - pre, bl - sz * 0.4, r.w + pre + post, sz * 0.46);
      }
      if (st && st.m === 'box') { // 글상자: 글자 뒤에 네모 판을 깐다
        const pre = i > 0 && ln.runs[i - 1].st === st ? 0 : sz * 0.3, post = ln.runs[i + 1] && ln.runs[i + 1].st === st ? 0 : sz * 0.3;
        g.fillStyle = boxBg; g.fillRect(cx - pre, bl - sz * 0.98, r.w + pre + post, sz * 1.3);
      }
      if (r.t.trim()) { g.font = r.font; g.fillStyle = st && st.m === 'bold' ? emColor : st && st.m === 'box' ? boxInk : color; g.fillText(r.t, cx, bl); }
      if (st && st.m === 'ul') { g.fillStyle = emColor; g.fillRect(cx, bl + sz * 0.12, r.w, Math.max(4, sz * 0.07)); }
      if (st && st.m === 'wavy') { // 물결 밑줄
        const amp = Math.max(2.5, sz * 0.045), wl = Math.max(14, sz * 0.32), yb = bl + sz * 0.16;
        g.strokeStyle = emColor; g.lineWidth = Math.max(3, sz * 0.05); g.lineCap = 'round'; g.beginPath();
        for (let px = 0; px <= r.w; px += 2) { const yy = yb + Math.sin(((cx + px) / wl) * Math.PI * 2) * amp; if (px === 0) g.moveTo(cx + px, yy); else g.lineTo(cx + px, yy); }
        g.stroke();
      }
      cx += r.w;
    });
    top += ln.h;
  }
}

export async function renderCardNews(book, text, opts = {}) {
  await ensureFonts();
  const o = { ...DEFAULT_CARD, ...opts };
  await loadCardFont(o.font);
  const [, W, H] = o.size ? [0, o.size[0], o.size[1]] : ratioOf(o.ratio); // size: 비율표 밖의 크기(표지 등)
  const c = newCanvas(W, H), g = c.getContext('2d');
  const okc = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const col = okc(o.color) ? o.color : DEFAULT_CARD.color;
  const col2 = okc(o.color2) ? o.color2 : '';
  const acc = okc(o.accent) ? o.accent : col;       // 선·따옴표·테두리
  const lightBg = (lum(col) + lum(col2 || col)) / 2 > 0.6;
  const M = 96;
  const L = o.cover ? {} : (LAYOUT_SPEC[o.layout] || {}); // 표지에는 배치를 쓰지 않는다
  const rand = rng((book.title || 'card') + (Number.isFinite(o.seed) ? o.seed : text.length)); // seed: 글을 고치는 동안 배경 무늬가 바뀌지 않게 정해 둔 값

  // ── 배경과 글자색 ──
  let ink = '#fff', sub = 'rgba(255,255,255,.78)', accent = 'rgba(255,255,255,.28)', rule = 'rgba(255,255,255,.35)';
  let bandH = 0; // 위아래 테마의 윗칸 높이
  const ph = o.photo && o.photo.img ? { ...DEFAULT_PHOTO, ...o.photo } : null;
  let onPhoto = false; // 사진 위에 직접 쓰는 글자엔 그림자를 얹어 읽기 쉽게 한다
  // 흐려지는 쪽(0)에서 반대쪽(1)으로 가는 그라데이션. stops: [자리, 진하기]
  const fadeGradient = (dir, range, paint, stops) => {
    const k = Math.max(0.05, Math.min(1, range));
    let gr, st2 = stops;
    if (dir === 'edge') { // 가운데는 살리고 둘레만
      const r0 = Math.hypot(W, H) / 2; gr = g.createRadialGradient(W / 2, H / 2, r0 * (1 - k * 0.96), W / 2, H / 2, r0);
      st2 = [...stops].reverse().map(([p, v]) => [1 - p, v]); // 바깥이 가장 진하다
    } else if (dir === 'center') gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * k);
    else {
      const v = { bottom: [0, H, 0, H * (1 - k)], top: [0, 0, 0, H * k], left: [0, 0, W * k, 0], right: [W, 0, W * (1 - k), 0] }[dir] || [0, H, 0, H * (1 - k)];
      gr = g.createLinearGradient(v[0], v[1], v[2], v[3]);
    }
    for (const [p, v] of st2) gr.addColorStop(p, paint(v));
    return gr;
  };
  // 색으로 번지는 자리마다의 진하기 (가운데는 끝에서도 조금 남고, 둘레는 조금 더 천천히 옅어진다)
  const colorStops = (dir, a) => (dir === 'center' ? [[0, a], [1, a * 0.12]] : [[0, a], [dir === 'edge' ? 0.45 : 0.55, a * 0.45], [1, 0]]);
  const paintPhoto = () => {
    const img = ph.img, iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
    const k = Math.max(W / iw, H / ih) * Math.max(1, ph.zoom);
    const dw = iw * k, dh = ih * k;
    g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (W - dw) * ph.x, (H - dh) * ph.y, dw, dh);
    onPhoto = true;
    // 사진 보정(흐려짐·흑백·대비): 글자와 어둡게 칠하는 층을 얹기 전에 사진에만 적용한다
    if (ph.soft > 0) { g.drawImage(softBlurCanvas(c, ph.soft * 44), 0, 0); }
    const flt = ph.filter || (ph.gray ? 'gray' : ''), FX = PHOTO_FILTERS[flt];
    if (FX || ph.contrast > 0) {
      const id = g.getImageData(0, 0, W, H), d = id.data, k = 1 + Math.max(0, ph.contrast) * 0.9;
      const px = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        px[0] = d[i]; px[1] = d[i + 1]; px[2] = d[i + 2];
        if (FX) FX(px);
        let r = px[0], gg = px[1], b = px[2];
        if (k !== 1) { r = (r - 128) * k + 128; gg = (gg - 128) * k + 128; b = (b - 128) * k + 128; }
        d[i] = r < 0 ? 0 : r > 255 ? 255 : r; d[i + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg; d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      }
      g.putImageData(id, 0, 0);
    }
    if (ph.mode === 'grad') {
      const a = Math.max(0, Math.min(1, ph.str));
      g.fillStyle = fadeGradient(ph.dir, 0.75, (v) => rgba(ph.tone === 'white' ? '#ffffff' : '#000000', v), colorStops(ph.dir, a)); g.fillRect(0, 0, W, H);
      if (ph.tone === 'white' && a > 0.45) { ink = '#26231d'; sub = 'rgba(38,35,29,.72)'; accent = 'rgba(38,35,29,.45)'; rule = 'rgba(38,35,29,.3)'; onPhoto = false; }
    } else if (ph.mode === 'orig' && ph.dark > 0) { g.fillStyle = `rgba(0,0,0,${ph.dark})`; g.fillRect(0, 0, W, H); }
  };
  const darkInk = () => { ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; rule = 'rgba(38,35,29,.25)'; };
  if (ph) paintPhoto(); else switch (o.theme) {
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
    case 'stripe': {
      const gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, col); gr.addColorStop(1, col2 || mix(col, '#000000', 0.4));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.save(); g.translate(W / 2, H / 2); g.rotate(-Math.PI / 6);
      g.fillStyle = lightBg ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.07)';
      for (let x = -H; x < H; x += 150) g.fillRect(x, -H, 70, H * 2);
      g.restore();
      if (lightBg) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    }
    case 'notebook': {
      g.fillStyle = '#fbf8ee'; g.fillRect(0, 0, W, H);
      g.strokeStyle = rgba(acc, 0.22); g.lineWidth = 2;
      for (let y = 190; y < H - 40; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      g.strokeStyle = 'rgba(214,90,90,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(78, 0); g.lineTo(78, H); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.1)';
      for (const y of [H * 0.2, H * 0.5, H * 0.8]) { g.beginPath(); g.arc(34, y, 14, 0, Math.PI * 2); g.fill(); }
      ink = '#25221c'; sub = 'rgba(37,34,28,.7)'; accent = rgba(acc, 0.9); rule = rgba(acc, 0.5);
      break;
    }
    case 'bokeh': {
      const gr = g.createLinearGradient(0, 0, W * 0.6, H);
      gr.addColorStop(0, col); gr.addColorStop(1, col2 || mix(col, '#000000', 0.5));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 16; i++) {
        const r = 70 + rand() * 230, x = rand() * W, y = rand() * H;
        const rg = g.createRadialGradient(x, y, r * 0.2, x, y, r);
        rg.addColorStop(0, `rgba(255,255,255,${0.08 + rand() * 0.12})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      if (lightBg) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    }
    case 'wave': {
      g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, W, H);
      const wave = (base, amp, phase, color) => {
        g.fillStyle = color; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, base);
        for (let x = 0; x <= W; x += 10) g.lineTo(x, base + Math.sin(x / W * Math.PI * 2 + phase) * amp);
        g.lineTo(W, 0); g.closePath(); g.fill();
      };
      const topH = Math.round(H * 0.2);
      wave(topH + 60, 34, 0.5, rgba(col2 || col, 0.45));
      wave(topH + 28, 30, 2.4, rgba(col, 0.62));
      wave(topH - 6, 26, 4.2, col);
      ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; rule = rgba(acc, 0.5);
      accent = lum(col) > 0.62 ? 'rgba(38,35,29,.55)' : 'rgba(255,255,255,.8)';
      break;
    }
    case 'frame': {
      const gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, col); gr.addColorStop(1, col2 || mix(col, '#000000', 0.35));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
      g.fillStyle = '#fffdf8'; rr(g, 54, 54, W - 108, H - 108, 30); g.fill(); g.restore();
      g.strokeStyle = rgba(acc, 0.4); g.lineWidth = 3; rr(g, 78, 78, W - 156, H - 156, 18); g.stroke();
      ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; accent = rgba(acc, 0.85); rule = rgba(acc, 0.45);
      break;
    }
    case 'aurora': {
      const base = lightBg ? mix(col, '#ffffff', 0.55) : mix(col, '#000000', 0.62);
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      const hexOf = (rgbStr) => '#' + rgbStr.match(/\d+/g).slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join('');
      const blob = (x, y, r, hx, a) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, rgba(hx, a)); rg.addColorStop(1, rgba(hx, 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
      blob(W * 0.15, H * 0.12, W * 0.95, col2 || hexOf(mix(col, '#ffffff', 0.4)), 0.85);
      blob(W * 0.95, H * 0.62, W * 0.85, acc, 0.5);
      blob(W * 0.4, H * 1.0, W * 0.9, col, 0.75);
      if (lightBg) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    }
    case 'tape': {
      g.fillStyle = mix(col, '#000000', 0.45); g.fillRect(0, 0, W, H);
      g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 36; g.shadowOffsetY = 16;
      g.fillStyle = col2 && lum(col2) > 0.6 ? col2 : '#fff3a8'; g.fillRect(60, 84, W - 120, H - 150); g.restore();
      g.save(); g.translate(W / 2, 84); g.rotate(-0.04);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-130, -34, 260, 70); g.strokeStyle = 'rgba(0,0,0,.08)'; g.strokeRect(-130, -34, 260, 70); g.restore();
      ink = '#2b2618'; sub = 'rgba(43,38,24,.7)'; accent = rgba(acc, 0.8); rule = 'rgba(43,38,24,.3)';
      break;
    }
    case 'spine': {
      g.fillStyle = '#faf6ec'; g.fillRect(0, 0, W, H);
      const sg = g.createLinearGradient(0, 0, 76, 0); sg.addColorStop(0, col); sg.addColorStop(1, col2 || mix(col, '#000000', 0.25));
      g.fillStyle = sg; g.fillRect(0, 0, 76, H);
      g.fillStyle = 'rgba(255,255,255,.4)'; for (const y of [120, 140, H - 140, H - 120]) g.fillRect(0, y, 76, 4);
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(76, 0, 8, H);
      ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; accent = rgba(acc, 0.85); rule = rgba(acc, 0.45);
      break;
    }
    case 'glow': {
      const base = lightBg ? mix(col, '#000000', 0.2) : mix(col, '#000000', 0.55);
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      const rg = g.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.78);
      rg.addColorStop(0, col2 || mix(col, '#ffffff', 0.3)); rg.addColorStop(0.55, col); rg.addColorStop(1, base);
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
      if (lightBg) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    }
    case 'grid': {
      g.fillStyle = '#fbf8ee'; g.fillRect(0, 0, W, H);
      const step = 54;
      for (let i = 0, x = 0; x <= W; x += step, i++) { g.strokeStyle = rgba(acc, i % 5 === 0 ? 0.3 : 0.14); g.lineWidth = i % 5 === 0 ? 3 : 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let i = 0, y = 0; y <= H; y += step, i++) { g.strokeStyle = rgba(acc, i % 5 === 0 ? 0.3 : 0.14); g.lineWidth = i % 5 === 0 ? 3 : 2; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      ink = '#25221c'; sub = 'rgba(37,34,28,.7)'; accent = rgba(acc, 0.9); rule = rgba(acc, 0.5);
      break;
    }
    case 'dots': {
      const gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, col); gr.addColorStop(1, col2 || mix(col, '#000000', 0.4));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = lightBg ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.09)';
      for (let r = 0, y = 40; y < H + 60; y += 110, r++) for (let x = (r % 2 ? 55 : 0); x < W + 60; x += 110) { g.beginPath(); g.arc(x, y, 30, 0, Math.PI * 2); g.fill(); }
      if (lightBg) { darkInk(); accent = rgba(acc, 0.55); }
      break;
    }
    case 'ribbon': {
      g.fillStyle = '#fbf7ec'; g.fillRect(0, 0, W, H);
      g.fillStyle = col; g.beginPath(); g.moveTo(W - 330, 0); g.lineTo(W - 190, 0); g.lineTo(W, 190); g.lineTo(W, 330); g.closePath(); g.fill();
      g.fillStyle = col2 || mix(col, '#ffffff', 0.45); g.beginPath(); g.moveTo(W - 150, 0); g.lineTo(W - 110, 0); g.lineTo(W, 110); g.lineTo(W, 150); g.closePath(); g.fill();
      g.strokeStyle = rgba(acc, 0.4); g.lineWidth = 3; rr(g, 40, 40, W - 80, H - 80, 12); g.stroke();
      ink = '#26231d'; sub = 'rgba(38,35,29,.7)'; accent = rgba(acc, 0.85); rule = rgba(acc, 0.45);
      break;
    }
    case 'kraft': {
      g.fillStyle = mix('#c9a074', col, 0.22); g.fillRect(0, 0, W, H);
      for (let i = 0; i < 4200; i++) { g.fillStyle = `rgba(90,60,30,${0.03 + rand() * 0.07})`; g.fillRect(rand() * W, rand() * H, 2 + rand() * 4, 1 + rand() * 3); }
      g.strokeStyle = 'rgba(255,248,230,.8)'; g.lineWidth = 5; g.setLineDash([22, 16]); rr(g, 46, 46, W - 92, H - 92, 22); g.stroke(); g.setLineDash([]);
      ink = '#37281a'; sub = 'rgba(55,40,26,.75)'; accent = 'rgba(55,40,26,.4)'; rule = 'rgba(55,40,26,.35)';
      break;
    }
    case 'chalk': {
      g.fillStyle = mix('#1f3a30', col, 0.3); g.fillRect(0, 0, W, H);
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(255,255,255,${rand() * 0.05})`; g.fillRect(rand() * W, rand() * H, 2 + rand() * 6, 2 + rand() * 3); }
      g.strokeStyle = '#8a6a45'; g.lineWidth = 34; g.strokeRect(17, 17, W - 34, H - 34);
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3; g.strokeRect(36, 36, W - 72, H - 72);
      ink = '#f4f1e6'; sub = 'rgba(244,241,230,.78)'; accent = 'rgba(255,255,255,.4)'; rule = 'rgba(255,255,255,.35)';
      break;
    }
    default:
      if (PAINTS[o.theme]) ({ ink, sub, accent, rule } = PAINTS[o.theme].draw(g, W, H, rand));
      else { g.fillStyle = col; g.fillRect(0, 0, W, H); }
  }

  // ── 배경 흐리기 ── (사진·색·모양 위에, 글자를 얹기 전에)
  const fade = o.fade && o.fade.kind ? { ...DEFAULT_FADE, ...o.fade } : null;
  let footInk = null;
  if (fade && fade.kind === 'blur') { // 약한 흐림을 넓게, 센 흐림을 안쪽에 겹쳐 점점 흐려지게 한다
    const layer = (radius, stops) => {
      const l = newCanvas(W, H), lg = l.getContext('2d');
      lg.imageSmoothingQuality = 'high'; lg.drawImage(softBlurCanvas(c, radius), 0, 0, W, H);
      lg.globalCompositeOperation = 'destination-in'; lg.fillStyle = fadeGradient(fade.dir, fade.range, (v) => `rgba(0,0,0,${v})`, stops); lg.fillRect(0, 0, W, H);
      return l;
    };
    const weak = layer(4 + fade.str * 16, [[0, 1], [0.6, 1], [1, 0]]), strong = layer(10 + fade.str * 70, [[0, 1], [0.35, 0.9], [0.85, 0]]);
    g.drawImage(weak, 0, 0); g.drawImage(strong, 0, 0);
  } else if (fade) {
    const a = Math.max(0, Math.min(1, fade.str)), fc = okc(fade.color) ? fade.color : '#000000';
    g.fillStyle = fadeGradient(fade.dir, fade.range, (v) => rgba(fc, v), colorStops(fade.dir, a)); g.fillRect(0, 0, W, H);
    if (ph) { if (lum(fc) > 0.62 && a > 0.45) { darkInk(); accent = 'rgba(38,35,29,.45)'; rule = 'rgba(38,35,29,.3)'; onPhoto = false; } }
    else { // 번진 색 위에서도 글이 읽히도록 글이 놓이는 곳의 밝기를 재서 글자색을 고른다
      const bright = (y, hh) => { const m = newCanvas(16, 16), mg = m.getContext('2d'); mg.drawImage(c, M, y, W - M * 2, hh, 0, 0, 16, 16); const d = mg.getImageData(0, 0, 16, 16).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; return t / (d.length / 4) / 255; };
      const isDark = (v) => lum('#' + (v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i) ? v.slice(1).replace(/./g, '$&$&') : v.slice(1))) < 0.5;
      const mid = bright(H * 0.28, H * 0.44), foot = bright(H - M - 120, 130);
      if (isDark(ink) ? mid < 0.44 : mid > 0.58) { if (mid > 0.5) darkInk(); else { ink = '#fff'; sub = 'rgba(255,255,255,.78)'; rule = 'rgba(255,255,255,.35)'; } accent = mid > 0.5 ? 'rgba(38,35,29,.45)' : 'rgba(255,255,255,.5)'; }
      if (isDark(ink) ? foot < 0.44 : foot > 0.58) footInk = foot > 0.5 ? ['#26231d', 'rgba(38,35,29,.7)', 'rgba(38,35,29,.25)'] : ['#fff', 'rgba(255,255,255,.78)', 'rgba(255,255,255,.35)'];
    }
  }

  // 배경만 필요할 때(표지 등): 어떤 글자색이 어울리는지 함께 돌려준다
  if (o.bgOnly) { c.__ink = ink; c.__sub = sub; c.__onPhoto = onPhoto; return c; }

  // ── 큰 따옴표 ──
  const qy = o.theme === 'split' && !ph ? bandH - 150 : M - 10;
  const shade = (on) => { if (on && onPhoto) { g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 16; g.shadowOffsetY = 2; } else { g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0; } };
  shade(true);
  const align = ['left', 'center', 'right'].includes(o.align) ? o.align : 'left';
  // ── 배치: 장식(띠·선·틀)을 먼저 깔고, 글이 놓일 자리를 정한다 ──
  const effInk = okc(o.inkColor) ? o.inkColor : ink;
  const inkLight = inkLum(effInk) > 0.6;
  const panelCol = inkLight ? 'rgba(0,0,0,.30)' : 'rgba(255,255,255,.45)';
  const lineCol = inkLight ? 'rgba(255,255,255,.72)' : 'rgba(38,35,29,.66)';
  const emC = okc(o.emColor) ? o.emColor : ''; // 강조 색을 직접 골랐으면 밑줄·형광펜·굵게·글상자 모두 그 색으로
  const emAcc = emC || (inkLight ? '#f2d58f' : (lum(acc) < 0.6 ? acc : '#b4552b'));
  const hlColor = emC ? rgba(emC, 0.6) : inkLight ? 'rgba(245,180,50,.72)' : 'rgba(255,205,90,.62)';
  const footY0 = H - M - 110;
  const spec = { top: null, bottom: null, padL: L.padL || 0, padR: 0, src: 'below' };
  if (!o.cover && L.deco) {
    g.save();
    if (L.deco === 'split') { const pt = footY0 - 24 - 200; g.fillStyle = panelCol; g.fillRect(0, pt, W, H - pt); spec.bottom = pt - 50; spec.panelTop = pt; spec.src = 'panel'; }
    else if (L.deco === 'cap') { const ch = 230; g.fillStyle = panelCol; g.fillRect(0, 0, W, ch); spec.top = ch + 60; spec.capH = ch; spec.src = 'cap'; }
    else if (L.deco === 'band') { const bt = Math.round(H * 0.24), bb = Math.round(H * 0.66); g.fillStyle = panelCol; g.fillRect(0, bt, W, bb - bt); spec.top = bt + 30; spec.bottom = bb - 30; spec.bandBottom = bb; spec.src = 'band'; }
    else if (L.deco === 'side') { const sw = Math.round(W * 0.22); g.fillStyle = panelCol; g.fillRect(0, 0, sw, H); spec.padL = sw + 60 - M; }
    else if (L.deco === 'circle') { g.fillStyle = panelCol; g.beginPath(); g.arc(W - 110, 110, 330, 0, 7); g.fill(); }
    else if (L.deco === 'topbar') { g.fillStyle = emAcc; g.fillRect(0, 0, W, 26); spec.top = M + 60; }
    else if (L.deco === 'bar') { g.fillStyle = emAcc; g.fillRect(M, M + 50, 10, footY0 - 24 - (M + 50) - 40); }
    else if (L.deco === 'frame') { g.strokeStyle = lineCol; g.lineWidth = 4; g.strokeRect(48, 48, W - 96, H - 96); spec.top = M + 60; spec.padL = 36; spec.padR = 36; }
    else if (L.deco === 'note') {
      g.strokeStyle = inkLight ? 'rgba(255,255,255,.2)' : 'rgba(80,95,120,.22)'; g.lineWidth = 2;
      for (let yy = M + 50; yy < footY0 - 40; yy += 108) { g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
      g.fillStyle = emAcc; g.globalAlpha = 0.55; g.fillRect(M - 28, 0, 4, H); g.globalAlpha = 1;
    } else if (L.deco === 'news') {
      g.fillStyle = effInk; g.font = fontOf(28, 500, FONT_UI); g.textAlign = 'left'; g.textBaseline = 'top';
      let nx = M; for (const ch of 'BOOK NOTE') { g.fillText(ch, nx, M); nx += g.measureText(ch).width + 14; }
      g.fillRect(M, M + 52, W - M * 2, 4); spec.top = M + 130;
    } else if (L.deco === 'tag') spec.src = 'tag';
    g.restore();
  }
  const tw = W - M * 2 - spec.padL - spec.padR; // 글이 쓰는 너비
  const ax = align === 'left' ? M + spec.padL : align === 'center' ? M + spec.padL + tw / 2 : W - M - spec.padR; // 글이 놓이는 기준 x
  g.font = fontOf(260, 800, FONT_UI); g.fillStyle = accent; g.textAlign = align; g.textBaseline = 'top';
  const quoteMode = L.quote || 'top';
  if (!o.cover && quoteMode !== 'none') {
    g.textAlign = quoteMode === 'center' ? 'center' : quoteMode === 'left' ? 'left' : align;
    g.fillText('“', quoteMode === 'center' ? W / 2 : quoteMode === 'left' ? M - 8 : (align === 'left' ? M - 8 : align === 'right' ? W - M + 8 : W / 2), qy);
  }
  const [fInk, fSub, fRule] = footInk || [ink, sub, rule];

  // ── 아래쪽: 책 이름·저자 ──
  const showBook = !o.cover && o.showBook !== false; // 표지에는 제목·저자만 있다.
  // 책 이름·저자·앱 이름 영역은 넣고 뺄 수 있다
  const footH = 150;
  const footY = H - M - footH + 40;
  if (showBook) {
    g.strokeStyle = fRule; g.lineWidth = 2; g.beginPath(); g.moveTo(M, footY - 24); g.lineTo(W - M, footY - 24); g.stroke();
    const title = book.title || '';
    const tl = fitText(g, title, { maxW: W - M * 2, maxH: 90, size: 40, min: 26, weight: 800, lh: 1.2, maxLines: 2 });
    drawLines(g, tl, M, footY, { color: fInk, weight: 800 });
    const au = (book.authors || []).join(', ');
    if (au) { g.font = fontOf(28, 500); g.fillStyle = fSub; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(au.slice(0, 40), M, footY + tl.h + 8); }
    g.font = fontOf(22, 500); g.fillStyle = fSub; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText('독서 아틀라스', W - M, H - M + 6);
  }
  shade(false);

  // ── 본문 ──
  const top = spec.top != null ? spec.top : (o.theme === 'split' && !ph ? bandH + 70 : o.cover ? M + 40 : L.quote === 'none' ? M + 50 : qy + 230);
  const bottom = spec.bottom != null ? spec.bottom : (showBook ? footY - 70 : H - M - (o.cover ? 40 : 10));
  const maxH = Math.max(200, bottom - top);
  const fs = fontSpec(o.font);
  const family = fs.fam;
  const body = flowText(text) || ' ';
  // 화자·출처: 주된 글보다 작게, 글 아래에 '— 이름'으로 따로 보여 준다
  const srcText = String(o.source || '').replace(/\s+/g, ' ').trim().replace(/^[—–-]\s*/, '');
  let srcLay = null, srcH = 0;
  const fpct = Math.max(0.5, Math.min(1.6, (+o.fontPct || 100) / 100)); // 글씨 크기 배율 (100 = 자동 맞춤의 기본 크기)
  const srcSize = Math.round(fs.src * Math.max(0.8, Math.min(1.2, fpct)));
  if (srcText) {
    g.font = fontOf(srcSize, fs.w, family);
    const sl = wrapLines(g, (o.cover || spec.src === 'tag' ? '' : '— ') + srcText, tw);
    const lines = sl.slice(0, 2); if (sl.length > 2) lines[1] = lines[1].replace(/.{0,2}$/, '…');
    srcLay = { size: srcSize, lines, h: lines.length * srcSize * 1.4, lh: srcSize * 1.4 };
    srcH = spec.src === 'below' ? srcLay.h + 70 : spec.src === 'tag' ? srcSize + 36 + 28 : 0; // 글과 화자 사이 간격(구분 선 포함). 위아래·띠 배치는 화자가 따로 놓인다
  }
  const fit = (size, min, keepLines = true) => fitText(g, body, { maxW: tw, maxH: Math.max(160, maxH - srcH), size: Math.round(size), min: Math.round(min), weight: fs.w, lh: fs.lh, family, maxLines: 40, keepLines });
  const full = fs.size + (H > 1500 ? 12 : 0);
  let lay = fit(full * (o.sizeRel && fpct < 1 ? 1 : fpct), fs.min * Math.min(1, fpct));
  // sizeRel: 글이 길어 이미 줄어든 카드에서도 크기 막대를 내리면 그만큼 더 작아진다
  if (o.sizeRel && fpct < 1) lay = fit(lay.size * fpct, Math.min(fs.min * fpct, lay.size * fpct), false);
  const atMax = fpct > 1 && lay.size < Math.round(full * fpct) - 1; // 더 키우면 카드에 다 들어가지 않는다
  const marks = o.hideText ? [] : flowMarks(text, o.marks);
  // 큰 글 배치: 강조한 글(없으면 첫 줄)만 아주 크게, 나머지는 작게 쌓는다 (글을 고치는 동안에는 쓰지 않는다)
  let stack = null;
  if (L.big && !o.hideText && body.trim()) {
    const mk0 = flowMarks(text, o.marks)[0] || (() => { const n = body.indexOf('\n'); return [0, n < 0 ? body.length : n]; })();
    const parts = [[body.slice(0, mk0[0]).trim(), 0], [body.slice(mk0[0], mk0[1]).trim(), 1], [body.slice(mk0[1]).trim(), 0]].filter((x) => x[0]);
    const base = full * fpct, avail = Math.max(160, maxH - srcH);
    for (let k = 1, tries = 0; tries < 16; k *= 0.93, tries++) {
      const built = parts.map(([t, big]) => ({ big, lay: fitText(g, t, { maxW: tw, maxH: avail, size: Math.round(base * (big ? 1.55 : 0.62) * k), min: Math.round(fs.min * 0.5), weight: fs.w, lh: fs.lh, family, maxLines: 40, keepLines: true }) }));
      const total = built.reduce((a, b) => a + b.lay.h, 0) + 34 * (built.length - 1);
      if (total <= avail || tries === 15) { stack = built; stack.h = total; break; }
    }
  }
  // 강조가 있으면 강조마다의 모양·크기로 줄을 다시 나눈다. 넘치면 글자를 조금씩 줄인다
  let rich = null;
  if (marks.length && !stack) {
    const avail = Math.max(160, maxH - srcH);
    for (let sz = lay.size; ; sz -= 1) {
      rich = richLayout(g, body, marks, { size: sz, lh: fs.lh, weight: fs.w, family, maxW: tw, em: o.em });
      if (rich.h <= avail || sz <= 14) break;
    }
  }
  const tagH = spec.src === 'tag' && srcLay ? srcH : 0;
  const blockH = (stack ? stack.h : rich ? rich.h : lay.h) + srcH;
  const glassMode = !!ph && ph.mode === 'glass';
  const slack = Math.max(0, maxH - blockH);
  let y0 = top + (glassMode ? (ph.pos === 'top' ? Math.min(slack, 40) : ph.pos === 'bottom' ? Math.max(0, slack - 40) : slack / 2) : (L.vpos || o.vpos) === 'top' ? 0 : (L.vpos || o.vpos) === 'bottom' ? slack : slack / 2); // vpos: 표지 글이 놓이는 높이
  if (glassMode) {
    const bx = M - 40, bw = W - bx * 2, by = y0 - 44, bh = blockH + 88;
    // 뒤 사진을 작게 줄였다 늘려 흐리게 만들어 상자 안에만 보여 준다 (캔버스 blur 필터가 없는 브라우저에서도 같은 모양)
    const blurred = softBlurCanvas(c, 1 + ph.blur * 0.9);
    g.save(); rr(g, bx, by, bw, bh, ph.radius); g.clip();
    g.drawImage(blurred, 0, 0, W, H);
    g.fillStyle = ph.glassTone === 'dark' ? `rgba(10,10,10,${Math.min(0.85, ph.op + 0.12)})` : `rgba(255,255,255,${ph.op})`; g.fillRect(bx, by, bw, bh);
    g.restore();
    g.strokeStyle = ph.glassTone === 'dark' ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.6)'; g.lineWidth = 3; rr(g, bx, by, bw, bh, ph.radius); g.stroke();
    if (ph.glassTone === 'dark' || ph.op < 0.5) { ink = '#ffffff'; sub = 'rgba(255,255,255,.82)'; accent = 'rgba(255,255,255,.5)'; onPhoto = false; }
    else { ink = '#26231d'; sub = 'rgba(38,35,29,.72)'; accent = 'rgba(38,35,29,.4)'; onPhoto = false; }
  } else shade(true);
  if (okc(o.inkColor)) { ink = o.inkColor; sub = rgba(o.inkColor, 0.78); } // 직접 고른 글자색
  if (o.theme === 'marker' && !ph && !o.hideText) {
    g.save(); g.globalCompositeOperation = 'multiply';
    g.font = fontOf(lay.size, fs.w, family);
    lay.lines.forEach((ln, i) => {
      const w = g.measureText(ln).width;
      g.fillStyle = mix(col, '#ffffff', lum(col) > 0.6 ? 0.35 : 0.6);
      const hx = align === 'left' ? M - 8 : align === 'center' ? ax - w / 2 - 8 : ax - w - 8;
      g.fillRect(hx, y0 + i * lay.lh + lay.size * 0.3, w + 16, lay.size * 0.7);
    });
    g.restore();
  }
  if (!o.hideText) { // hideText: 미리보기에서 글을 직접 고칠 때, 글은 빼고 배경만 그린다 (글 자리는 __box 로 알려 준다)
    let yy = y0;
    if (tagH) { // 이름표: 출처를 알약 모양으로 글 위에
      const label = srcLay.lines.join(' ');
      g.font = fontOf(srcSize, fs.w, family); const pw = g.measureText(label).width + 64, ph2 = srcSize + 36;
      const px = align === 'left' ? ax : align === 'center' ? ax - pw / 2 : ax - pw;
      g.fillStyle = emAcc; rr(g, px, yy, pw, ph2, ph2 / 2); g.fill();
      g.fillStyle = inkLight ? '#2a2418' : '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(label, px + 32, yy + 18);
      yy += tagH;
    }
    if (stack) { stack.forEach((it, i) => { drawLines(g, it.lay, ax, yy, { align, color: ink, weight: fs.w, family }); yy += it.lay.h + (i < stack.length - 1 ? 34 : 0); }); }
    else {
      if (rich) { drawRich(g, rich, ax, yy, { align, color: ink, emColor: emAcc, hlColor, boxBg: emC || (inkLight ? '#ffffff' : '#1d1d1f'), boxInk: emC ? (lum(emC) > 0.6 ? '#151515' : '#ffffff') : inkLight ? '#151515' : '#ffffff' }); yy += rich.h; }
      else { drawLines(g, lay, ax, yy, { align, color: ink, weight: fs.w, family }); yy += lay.h; }
    }
    if (srcLay && !tagH) {
      const ruleAt = (x, y) => { g.fillStyle = accent; g.fillRect(align === 'left' ? x : align === 'center' ? ax - 42 : ax - 84, y, 84, 5); };
      if (spec.src === 'panel') { const sy = spec.panelTop + 50; ruleAt(ax, sy); drawLines(g, srcLay, ax, sy + 30, { align, color: effInk, weight: fs.w, family }); }
      else if (spec.src === 'cap') drawLines(g, srcLay, ax, Math.max(24, (spec.capH - srcLay.h) / 2), { align, color: effInk, weight: fs.w, family });
      else if (spec.src === 'band') { const sy = spec.bandBottom + 50; ruleAt(ax, sy); drawLines(g, srcLay, ax, sy + 30, { align, color: sub, weight: fs.w, family }); }
      else { const sy = yy + 34; ruleAt(ax, sy); drawLines(g, srcLay, ax, sy + 30, { align, color: sub, weight: fs.w, family }); } // 글과 화자를 나누는 짧은 선
    }
  }
  shade(false);
  c.__truncated = !!lay.truncated; c.__size = lay.size; c.__atMax = atMax;
  c.__box = { W, H, x: M + spec.padL, y: y0 + tagH, w: tw, n: lay.lines.length, size: lay.size, lh: lay.lh, srcSize, align, ink, sub, accent, family, weight: fs.w, room: Math.max(lay.lh, top + maxH - srcH - y0) }; // room: 글이 쓸 수 있는 높이
  return c;
}
