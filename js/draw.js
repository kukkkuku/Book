// 캔버스 그리기 도구: 글자 맞춤, 둥근 사각형, 앱에서 직접 그리는 일러스트(아이콘) 라이브러리
import { rng } from './util.js';

export const FONT_UI = '"Apple SD Gothic Neo","Noto Sans KR","Pretendard","Malgun Gothic","Nanum Gothic",sans-serif';
export const FONT_HAND = '"Single Day","Nanum Pen Script","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

export const fontOf = (px, weight = 500, family = FONT_UI) => `${weight} ${px}px ${family}`;

export function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

// 공백 기준 줄바꿈, 한 단어가 너무 길면 글자 단위로 자른다 (자른 경우 info.broke = true)
export function wrapLines(ctx, text, maxW, info) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    const pushLine = () => { if (line) out.push(line); line = ''; };
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW) { line = t; continue; }
      pushLine();
      if (ctx.measureText(w).width <= maxW) { line = w; continue; }
      // 긴 단어 글자 단위
      if (info) info.broke = true;
      let part = '';
      for (const ch of w) {
        if (ctx.measureText(part + ch).width > maxW && part) { out.push(part); part = ch; } else part += ch;
      }
      line = part;
    }
    pushLine();
    if (!words.length) out.push('');
  }
  return out;
}

// 글자 크기를 줄여가며 박스(maxW × maxH)에 넣는다. 끝까지 안 들어가면 마지막 줄을 말줄임.
export function fitText(ctx, text, { maxW, maxH, size, min = 14, lh = 1.3, weight = 500, family = FONT_UI, maxLines = 99, keepLines = false }) {
  // keepLines: 적은 줄바꿈을 지키려고, 줄이 한 줄에 다 들어가는 크기를 (시작 크기의 60%까지) 먼저 찾아 본다
  const paras = String(text).split('\n').length; // 띄운 빈 줄도 한 줄로 센다
  if (keepLines && String(text).split('\n').filter((t) => t.trim()).length >= 2) {
    for (let k = size; k >= Math.max(min, size * 0.6); k -= 1) {
      ctx.font = fontOf(k, weight, family);
      const lines = wrapLines(ctx, text, maxW);
      if (lines.length <= paras && lines.length <= maxLines && lines.length * k * lh <= maxH) return { size: k, lines, h: lines.length * k * lh, lh: k * lh };
    }
  }
  let s = size;
  for (; s >= min; s -= 1) {
    ctx.font = fontOf(s, weight, family);
    const info = {};
    const lines = wrapLines(ctx, text, maxW, info);
    if (info.broke) continue; // 단어 한가운데서 끊기는 크기는 건너뛰고 더 작게
    if (lines.length <= maxLines && lines.length * s * lh <= maxH) return { size: s, lines, h: lines.length * s * lh, lh: s * lh };
  }
  ctx.font = fontOf(min, weight, family);
  let lines = wrapLines(ctx, text, maxW);
  const cap = Math.max(1, Math.min(maxLines, Math.floor(maxH / (min * lh))));
  if (lines.length > cap) {
    lines = lines.slice(0, cap);
    let last = lines[cap - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    lines[cap - 1] = last + '…';
  }
  return { size: min, lines, h: lines.length * min * lh, lh: min * lh, truncated: true };
}

// 줄 수를 제한하지 않고 지정한 폭에 줄바꿈한 결과 (장 제목처럼 줄이면 안 되는 글자용)
export function layoutText(ctx, text, { maxW, size, lh = 1.3, weight = 500, family = FONT_UI }) {
  ctx.font = fontOf(size, weight, family);
  const lines = wrapLines(ctx, text, maxW);
  return { size, lines, h: lines.length * size * lh, lh: size * lh };
}

export function drawLines(ctx, lay, x, y, { align = 'left', color, weight = 500, family = FONT_UI, baseline = 'top' } = {}) {
  ctx.font = fontOf(lay.size, weight, family);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (color) ctx.fillStyle = color;
  lay.lines.forEach((ln, i) => ctx.fillText(ln, x, y + i * lay.lh));
}

// ───────── 아이콘 정의 (0~100 좌표, 도형 = [종류, ...인자, 채움번호]) ─────────
// 채움 번호: 0 없음, 1~3 팔레트 색, 4 흰색/종이색, 5 잉크(꽉 채움)
const P = (d) => ({ t: 'path', d });
const C = (cx, cy, r, f = 0) => ({ t: 'circle', cx, cy, r, f });
const L = (x1, y1, x2, y2, w = 1) => ({ t: 'line', pts: [[x1, y1], [x2, y2]], w });
const Y = (pts, f = 0, close = true, w = 1) => ({ t: 'poly', pts, f, close, w });
const R = (x, y, w, h, f = 0) => ({ t: 'poly', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], f, close: true, w: 1 });

const star = (cx, cy, ro, ri) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? ri : ro;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
};
const waveTop = (y, amp, n) => {
  const pts = [];
  for (let i = 0; i <= 24; i++) pts.push([6 + (88 * i) / 24, y + amp * Math.sin((i / 24) * Math.PI * 2 * n)]);
  return pts;
};
const gearTeeth = () => {
  const out = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    out.push(L(50 + 28 * Math.cos(a), 50 + 28 * Math.sin(a), 50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a), 3.2));
  }
  return out;
};

export const ICONS = {
  book: [Y([[50, 30], [12, 22], [12, 78], [50, 86]], 1), Y([[50, 30], [88, 22], [88, 78], [50, 86]], 2), L(50, 30, 50, 86), L(21, 36, 41, 40), L(21, 47, 41, 51), L(59, 40, 79, 36), L(59, 51, 79, 47)],
  bulb: [C(50, 40, 24, 3), R(40, 64, 20, 12, 4), L(42, 82, 58, 82), Y([[42, 50], [46, 40], [50, 50], [54, 40], [58, 50]], 0, false), L(50, 6, 50, 11), L(22, 16, 26, 21), L(78, 16, 74, 21), L(8, 40, 14, 40), L(92, 40, 86, 40)],
  compass: [C(50, 50, 38, 4), Y([[50, 18], [60, 50], [40, 50]], 1), Y([[50, 82], [60, 50], [40, 50]], 2), C(50, 50, 4, 4), L(50, 6, 50, 12), L(50, 88, 50, 94)],
  road: [Y([[40, 12], [60, 12], [92, 90], [8, 90]], 2), L(50, 20, 50, 30), L(50, 42, 50, 54), L(50, 66, 50, 82), C(80, 20, 8, 3)],
  mountain: [Y([[5, 84], [36, 28], [52, 56], [66, 38], [95, 84]], 1), Y([[36, 28], [27, 45], [36, 40], [44, 47]], 4), C(80, 20, 9, 3)],
  plant: [Y([[34, 72], [66, 72], [60, 92], [40, 92]], 1), L(50, 72, 50, 38), Y([[50, 58], [24, 52], [20, 34], [46, 42]], 2), Y([[50, 48], [76, 42], [80, 24], [54, 32]], 2)],
  gear: [...gearTeeth(), C(50, 50, 28, 2), C(50, 50, 11, 4)],
  search: [C(42, 42, 27, 4), L(62, 62, 90, 90, 3.2), { t: 'arc', cx: 42, cy: 42, r: 18, a0: 3.5, a1: 4.6 }],
  people: [{ t: 'path', d: [['M', 8, 88], ['C', 8, 54, 56, 54, 56, 88], ['Z'], ], f: 1 }, C(32, 34, 15, 1), { t: 'path', d: [['M', 50, 90], ['C', 50, 62, 94, 62, 94, 90], ['Z']], f: 2 }, C(72, 42, 12, 2)],
  heart: [{ t: 'path', d: [['M', 50, 88], ['C', 8, 58, 6, 28, 28, 20], ['C', 40, 16, 50, 26, 50, 34], ['C', 50, 26, 60, 16, 72, 20], ['C', 94, 28, 92, 58, 50, 88], ['Z']], f: 1 }],
  clock: [C(22, 16, 9, 1), C(78, 16, 9, 1), C(50, 54, 36, 4), L(50, 54, 50, 30), L(50, 54, 68, 62), L(50, 22, 50, 27), L(86, 54, 81, 54), L(50, 86, 50, 81), L(14, 54, 19, 54)],
  flag: [L(28, 10, 28, 92, 1.2), Y([[28, 14], [58, 20], [84, 14], [74, 32], [84, 48], [58, 42], [28, 48]], 1), L(14, 92, 46, 92)],
  coin: [C(50, 50, 38, 3), C(50, 50, 28), Y([[33, 36], [41, 64], [50, 42], [59, 64], [67, 36]], 0, false, 1.2), L(29, 46, 71, 46), L(29, 55, 71, 55)],
  brain: [{ t: 'path', d: [['M', 50, 22], ['C', 42, 8, 16, 14, 16, 34], ['C', 4, 40, 6, 58, 18, 62], ['C', 18, 80, 40, 84, 50, 74], ['Z']], f: 1 }, { t: 'path', d: [['M', 50, 22], ['C', 58, 8, 84, 14, 84, 34], ['C', 96, 40, 94, 58, 82, 62], ['C', 82, 80, 60, 84, 50, 74], ['Z']], f: 3 }, { t: 'arc', cx: 34, cy: 40, r: 9, a0: 3.3, a1: 5.5 }, { t: 'arc', cx: 66, cy: 40, r: 9, a0: 3.9, a1: 6.1 }, { t: 'arc', cx: 32, cy: 60, r: 8, a0: 0.2, a1: 2.6 }, { t: 'arc', cx: 68, cy: 60, r: 8, a0: 0.5, a1: 2.9 }, L(50, 24, 50, 74), L(40, 86, 60, 86)],
  chat: [{ t: 'path', d: [['M', 20, 14], ['L', 80, 14], ['Q', 92, 14, 92, 26], ['L', 92, 50], ['Q', 92, 62, 80, 62], ['L', 50, 62], ['L', 30, 82], ['L', 32, 62], ['L', 20, 62], ['Q', 8, 62, 8, 50], ['L', 8, 26], ['Q', 8, 14, 20, 14], ['Z']], f: 4 }, C(30, 38, 4.5, 5), C(50, 38, 4.5, 5), C(70, 38, 4.5, 5)],
  question: [C(50, 50, 40, 3), { t: 'path', d: [['M', 35, 38], ['C', 35, 18, 67, 18, 67, 38], ['C', 67, 52, 50, 52, 50, 64]], f: 0, w: 1.4 }, C(50, 77, 4.5, 5)],
  shield: [{ t: 'path', d: [['M', 50, 8], ['L', 86, 22], ['L', 86, 50], ['C', 86, 72, 68, 86, 50, 94], ['C', 32, 86, 14, 72, 14, 50], ['L', 14, 22], ['Z']], f: 2 }, Y([[33, 50], [46, 64], [69, 36]], 0, false, 1.5)],
  star: [Y(star(50, 54, 42, 18), 3)],
  wave: [Y([...waveTop(46, 8, 2), [94, 88], [6, 88]], 2), Y(waveTop(66, 6, 2.5), 0, false), C(76, 20, 9, 3)],
  house: [Y([[6, 50], [50, 12], [94, 50]], 1), R(18, 50, 64, 40, 4), R(42, 62, 16, 28, 2), R(24, 58, 12, 12, 3), R(64, 58, 12, 12, 3)],
  tree: [R(44, 58, 12, 34, 1), C(50, 36, 28, 2), C(30, 54, 16, 2), C(70, 54, 16, 2)],
  balance: [L(50, 16, 50, 84), L(14, 28, 86, 28), L(14, 28, 6, 56), L(14, 28, 30, 56), L(86, 28, 70, 56), L(86, 28, 94, 56), { t: 'path', d: [['M', 4, 56], ['L', 32, 56], ['Q', 18, 74, 4, 56], ['Z']], f: 1 }, { t: 'path', d: [['M', 68, 56], ['L', 96, 56], ['Q', 82, 74, 68, 56], ['Z']], f: 2 }, Y([[32, 90], [68, 90], [50, 80]], 3), C(50, 14, 5, 4)],
  rocket: [{ t: 'path', d: [['M', 50, 6], ['C', 70, 22, 72, 54, 62, 74], ['L', 38, 74], ['C', 28, 54, 30, 22, 50, 6], ['Z']], f: 4 }, C(50, 38, 8, 3), Y([[38, 58], [20, 80], [38, 74]], 1), Y([[62, 58], [80, 80], [62, 74]], 1), Y([[43, 76], [50, 96], [57, 76]], 3)],
};

export const ICON_NAMES = Object.keys(ICONS);

// ───────── 펜: 흔들림(손글씨)과 깔끔한 선 모두 지원 ─────────
function flattenPath(cmds) {
  const pts = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  for (const c of cmds) {
    if (c[0] === 'M') { cx = c[1]; cy = c[2]; sx = cx; sy = cy; pts.push([cx, cy]); }
    else if (c[0] === 'L') { cx = c[1]; cy = c[2]; pts.push([cx, cy]); }
    else if (c[0] === 'Q') {
      for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; pts.push([u * u * cx + 2 * u * t * c[1] + t * t * c[3], u * u * cy + 2 * u * t * c[2] + t * t * c[4]]); }
      cx = c[3]; cy = c[4];
    } else if (c[0] === 'C') {
      for (let i = 1; i <= 12; i++) {
        const t = i / 12, u = 1 - t;
        pts.push([u * u * u * cx + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5], u * u * u * cy + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6]]);
      }
      cx = c[5]; cy = c[6];
    } else if (c[0] === 'Z') { pts.push([sx, sy]); }
  }
  return pts;
}

const subdivide = (pts, maxLen) => {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxLen));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  return out;
};

function strokePts(ctx, pts, close) {
  ctx.beginPath();
  if (pts.length < 3) { ctx.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach((p) => ctx.lineTo(p[0], p[1])); }
  else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
  if (close) ctx.closePath();
}

// style: { ink, lw, fills:[null,c1,c2,c3,paper,ink], wobble, seed }
export function drawIcon(ctx, name, x, y, size, style = {}) {
  const def = ICONS[name] || ICONS.star;
  const k = size / 100;
  const st = { ink: '#1d1d22', lw: 3, fills: [null, '#f2b134', '#5aa9e6', '#ffd75e', '#ffffff', '#1d1d22'], wobble: 0, seed: name, ...style };
  const rand = rng(st.seed + name);
  const jit = (v) => (st.wobble ? (rand() - 0.5) * 2 * st.wobble : 0) + v;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lwBase = st.lw / k;
  const draw = (pts, fill, close, w = 1, smooth = true) => {
    let p = pts;
    if (st.wobble) p = subdivide(pts, 7).map(([px, py]) => [jit(px), jit(py)]);
    if (fill && st.fills[fill]) { ctx.fillStyle = st.fills[fill]; strokePts(ctx, p, true); ctx.fill(); }
    ctx.strokeStyle = st.ink; ctx.lineWidth = lwBase * w;
    if (smooth && st.wobble) strokePts(ctx, p, close);
    else { ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); p.slice(1).forEach((q) => ctx.lineTo(q[0], q[1])); if (close) ctx.closePath(); }
    ctx.stroke();
  };
  for (const s of def) {
    if (s.t === 'circle') {
      const pts = [];
      const n = 28, off = st.wobble ? rand() * 0.6 : 0;
      for (let i = 0; i <= n; i++) { const a = off + (i / n) * Math.PI * 2 * (st.wobble ? 1.04 : 1); pts.push([s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)]); }
      draw(pts, s.f, false, 1, true);
    } else if (s.t === 'line') draw(s.pts, 0, false, s.w || 1);
    else if (s.t === 'poly') draw(s.pts, s.f, s.close, s.w || 1, false);
    else if (s.t === 'arc') {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const a = s.a0 + ((s.a1 - s.a0) * i) / 10; pts.push([s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)]); }
      draw(pts, 0, false, 1, true);
    } else if (s.t === 'path') draw(flattenPath(s.d), s.f || 0, s.d[s.d.length - 1][0] === 'Z', s.w || 1, true);
  }
  ctx.restore();
}

// 휘어진 화살표 (손글씨 느낌의 흔들림 지원)
export function curvedArrow(ctx, [x0, y0], [x1, y1], { bend = 0.25, color = '#222', lw = 4, head = 16, wobble = 0, seed = 'a' } = {}) {
  const rand = rng(seed + x0 + y0 + x1 + y1);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / len) * len * bend, cy = my + (dx / len) * len * bend;
  const pts = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([u * u * x0 + 2 * u * t * cx + t * t * x1 + (wobble ? (rand() - 0.5) * wobble : 0), u * u * y0 + 2 * u * t * cy + t * t * y1 + (wobble ? (rand() - 0.5) * wobble : 0)]);
  }
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  strokePts(ctx, pts, false); ctx.stroke();
  // 화살촉: 끝 접선 방향
  const [ex, ey] = pts[n], [px, py] = pts[n - 3];
  const ang = Math.atan2(ey - py, ex - px);
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - head * Math.cos(ang - 0.45), ey - head * Math.sin(ang - 0.45));
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - head * Math.cos(ang + 0.45), ey - head * Math.sin(ang + 0.45));
  ctx.stroke();
  ctx.restore();
}

export function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// 부드러운 흐림: 작게 줄여 상자(box) 흐림을 세 번 겹쳐(가우시안과 비슷) 바르고 다시 키운다. 줄였다 늘리기만 하면 네모 알갱이가 보여서 쓰지 않는다.
// radius: 원래 크기 기준 흐림 반경(px)
export function softBlurCanvas(src, radius) {
  const W = src.width, H = src.height;
  if (radius < 0.8) return src;
  const sc = Math.min(1, 360 / Math.max(W, H)), w = Math.max(4, Math.round(W * sc)), h = Math.max(4, Math.round(H * sc));
  const r = Math.max(1, Math.round(radius * sc));
  const small = newCanvas(w, h), sg = small.getContext('2d', { willReadFrequently: true });
  sg.imageSmoothingQuality = 'high'; sg.drawImage(src, 0, 0, w, h);
  const id = sg.getImageData(0, 0, w, h), a = id.data, b = new Uint8ClampedArray(a.length);
  const pass = (from, to, horiz) => {
    const len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 4 : w * 4, lstep = horiz ? w * 4 : 4, n = r * 2 + 1;
    for (let l = 0; l < lines; l++) {
      const base = l * lstep;
      for (let ch = 0; ch < 4; ch++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += from[base + Math.min(len - 1, Math.max(0, k)) * step + ch];
        for (let i = 0; i < len; i++) {
          to[base + i * step + ch] = sum / n;
          sum += from[base + Math.min(len - 1, i + r + 1) * step + ch] - from[base + Math.max(0, i - r) * step + ch];
        }
      }
    }
  };
  for (let i = 0; i < 3; i++) { pass(a, b, true); pass(b, a, false); }
  sg.putImageData(id, 0, 0);
  const out = newCanvas(W, H), og = out.getContext('2d');
  og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high'; og.drawImage(small, 0, 0, W, H);
  return out;
}
