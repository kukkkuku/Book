// 사진 전처리: 기울기 보정, 세로쓰기 열 → 가로 한 줄 변환
import { rotateCanvas, scaleCanvas } from './util.js';

function grayOf(canvas, maxSide) {
  const c = scaleCanvas(canvas, maxSide);
  const g = c.getContext('2d', { willReadFrequently: true });
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  const gray = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    gray[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  }
  return { gray, w: width, h: height };
}

function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; }
  }
  return thr;
}

// 밝은 글자가 어두운 바탕에 놓인 사진(어두운 색지·표지·야간 사진)인지 본다.
// 가는 획(글자)만 남기는 탑햇 변환으로, 둘레보다 밝은 가는 획과 어두운 가는 획 중 어느 쪽이 더 많은지 비교한다.
function morph(src, w, h, r, pick) { // 가로·세로로 나눠 최소(침식)·최대(팽창)를 구한다
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = src[y * w + x]; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = pick(v, src[y * w + k]); tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = tmp[y * w + x]; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = pick(v, tmp[k * w + x]); out[y * w + x] = v; }
  return out;
}
export function lightRatio(canvas, maxSide = 800) { // 밝은 가는 획 ÷ 어두운 가는 획: 클수록 밝은 글자일 가능성이 크다 (1.5 이상이면 거의 확실)
  const { gray, w, h } = grayOf(canvas, maxSide);
  const r = Math.max(2, Math.round(Math.max(w, h) / 260)), mn = Math.min, mx = Math.max;
  const open = morph(morph(gray, w, h, r, mn), w, h, r, mx), close = morph(morph(gray, w, h, r, mx), w, h, r, mn);
  let white = 0, black = 0;
  for (let i = 0; i < gray.length; i++) { const a = gray[i] - open[i], c = close[i] - gray[i]; if (a > 18) white += a; if (c > 18) black += c; }
  return white > gray.length * 0.4 ? white / Math.max(1, black) : 0;
}
export const isLightOnDark = (canvas) => lightRatio(canvas) >= 1.5;

// 밝은 글자를 어두운 글자로 뒤집는다 (회색조 + 반전): 아래의 글자 읽기는 모두 흰 바탕의 검은 글자를 기준으로 한다
export function invertCanvas(canvas) {
  const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
  const g = out.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  const img = g.getImageData(0, 0, out.width, out.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = 255 - (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(img, 0, 0);
  return out;
}

// 잉크(글자) 마스크: 소수 쪽 색을 글자로 본다
export function inkMask(gray) {
  const thr = otsu(gray);
  let dark = 0;
  for (let i = 0; i < gray.length; i++) if (gray[i] <= thr) dark++;
  const inkIsDark = dark <= gray.length / 2;
  const mask = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) mask[i] = (gray[i] <= thr) === inkIsDark ? 1 : 0;
  return mask;
}

// 글자 줄이 기울어진 각도(시계 방향이 +)를 추정한다. 보정하려면 rotateCanvas(src, -angle)
// 주변 평균과 크게 다른 픽셀(글자 획·가장자리)만 잡는 마스크: 배경색·글자색에 상관없이 동작
function strokeMask(gray, w, h, r, thr) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; }
  }
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      mask[y * w + x] = Math.abs(gray[y * w + x] - mean) > thr ? 1 : 0;
    }
  }
  return mask;
}

export function estimateSkew(canvas, debug) {
  const { gray, w, h } = grayOf(canvas, 520);
  const mask = strokeMask(gray, w, h, Math.max(4, Math.round(w / 70)), 24);
  const pts = [];
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 70000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (mask[y * w + x]) pts.push(x, y);
  if (pts.length < 600) return 0;
  const diag = Math.ceil(Math.hypot(w, h));
  const score = (deg) => {
    const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
    const bins = new Float32Array(diag * 2 + 2);
    for (let i = 0; i < pts.length; i += 2) bins[Math.round(pts[i + 1] * c - pts[i] * s + diag)]++;
    let sc = 0;
    for (let i = 0; i < bins.length; i++) sc += bins[i] * bins[i];
    return sc;
  };
  const base = score(0);
  let best = 0, bestSc = base;
  for (let d = -20; d <= 20; d += 1) { const sc = score(d); if (sc > bestSc) { bestSc = sc; best = d; } }
  let fine = best;
  for (let d = best - 1; d <= best + 1; d += 0.25) { const sc = score(d); if (sc > bestSc) { bestSc = sc; fine = d; } }
  if (debug) return { fine, ratio: bestSc / base };
  if (Math.abs(fine) < 0.6 || Math.abs(fine) > 15 || bestSc / base < 1.06) return 0;
  return fine;
}

// 글줄 기울기 후보: 보정 한도(±15°)를 넘거나 확신이 낮아도 가장 그럴듯한 각도를 알려 준다 (±35°까지)
export function skewGuess(canvas) {
  const { gray, w, h } = grayOf(canvas, 520);
  const mask = strokeMask(gray, w, h, Math.max(4, Math.round(w / 70)), 24);
  const pts = [];
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 70000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (mask[y * w + x]) pts.push(x, y);
  if (pts.length < 600) return { angle: 0, ratio: 1 };
  const diag = Math.ceil(Math.hypot(w, h));
  const score = (deg) => {
    const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
    const bins = new Float32Array(diag * 2 + 2);
    for (let i = 0; i < pts.length; i += 2) bins[Math.round(pts[i + 1] * c - pts[i] * s + diag)]++;
    let sc = 0;
    for (let i = 0; i < bins.length; i++) sc += bins[i] * bins[i];
    return sc;
  };
  const base = score(0);
  let best = 0, bestSc = base;
  for (let d = -35; d <= 35; d += 1) { const sc = score(d); if (sc > bestSc) { bestSc = sc; best = d; } }
  let fine = best;
  for (let d = best - 1; d <= best + 1; d += 0.25) { const sc = score(d); if (sc > bestSc) { bestSc = sc; fine = d; } }
  return { angle: fine, ratio: bestSc / base };
}

// 그늘·조명 얼룩이 있어도 글자만 남기는 이진화: 주변 평균보다 확실히 어두운 곳을 글자로 본다 (글자는 검정, 바탕은 흰색)
export function binarize(canvas, maxSide = 2200) {
  const src = scaleCanvas(canvas, maxSide);
  const { gray, w, h } = grayOf(src, maxSide);
  const r = Math.max(10, Math.round(Math.min(w, h) / 24));
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; }
  }
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d');
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const v = gray[y * w + x] < mean * 0.86 ? 0 : 255;
      const o = (y * w + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255;
    }
  }
  // 종이 가장자리·그늘이 만든 굵고 긴 검은 덩어리(한 글자보다 훨씬 큼)는 글자가 아니므로 지운다
  const black = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) black[i] = img.data[i * 4] === 0 ? 1 : 0;
  const seen = new Uint8Array(w * h), queue = new Int32Array(w * h);
  const limW = w * 0.35, limH = h * 0.35, edgeLen = Math.min(w, h) * 0.15;
  for (let i = 0; i < w * h; i++) {
    if (!black[i] || seen[i]) continue;
    let head = 0, tail = 0, minX = w, maxX = 0, minY = h, maxY = 0;
    queue[tail++] = i; seen[i] = 1;
    while (head < tail) {
      const c = queue[head++], cx = c % w, cy = (c / w) | 0;
      if (cx < minX) minX = cx; if (cx > maxX) maxX = cx; if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (black[ni] && !seen[ni]) { seen[ni] = 1; queue[tail++] = ni; }
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1; // 크기가 한 글자 정도여도 길고 가는 덩어리(기울어 보이는 종이 가장자리)는 글자가 아니다
    if (bw > limW || bh > limH || (Math.max(bw, bh) > edgeLen && Math.max(bw, bh) / Math.min(bw, bh) >= 2.5)) for (let k = 0; k < tail; k++) { const o = queue[k] * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; }
  }
  g.putImageData(img, 0, 0);
  return out;
}

// 이진화한 그림(글자=검정, 바탕=흰색)에서 글줄을 한 줄씩 잘라 낸다 (가로 방향 잉크 분포의 골짜기에서 자름)
export function horizontalLines(bin) {
  const { gray, w, h } = grayOf(bin, Math.max(bin.width, bin.height));
  const ink = new Float32Array(h);
  // 종이 가장자리·그늘의 검은 테두리는 글줄이 아니므로 가운데 쪽 칸만 보고, 가로로 길게 이어진 검은 줄은 제외한다
  const x0 = Math.round(w * 0.14), x1 = Math.round(w * 0.86);
  for (let y = 0; y < h; y++) {
    let n = 0, run = 0, maxRun = 0;
    for (let x = x0; x < x1; x++) { if (gray[y * w + x] < 128) { n++; run++; if (run > maxRun) maxRun = run; } else run = 0; }
    // 글자는 짧은 획의 모임이라 가로로 길게 이어진 검은 줄(테두리)은 제외
    ink[y] = maxRun > (x1 - x0) * 0.35 ? 0 : n / (x1 - x0);
  }
  const sm = ink.map((_, y) => { let t = 0, c = 0; for (let k = -2; k <= 2; k++) { const yy = y + k; if (yy >= 0 && yy < h) { t += ink[yy]; c++; } } return t / c; });
  const sorted = [...sm].sort((a, b) => a - b);
  const hi = sorted[Math.floor(sorted.length * 0.92)] || 0;
  if (hi < 0.008) return [];
  const on = Math.max(0.004, hi * 0.18);
  let bands = [], start = -1;
  for (let y = 0; y < h; y++) {
    if (sm[y] > on) { if (start < 0) start = y; }
    else if (start >= 0) { bands.push([start, y]); start = -1; }
  }
  if (start >= 0) bands.push([start, h]);
  bands = bands.filter(([a, b]) => b - a >= 12);
  if (!bands.length) return [];
  const hs = bands.map(([a, b]) => b - a).sort((a, b) => a - b), med = hs[Math.floor(hs.length / 2)];
  // 자음·모음 사이에서 쪼개진 얇은 띠는 이웃 줄에 붙인다
  const merged = [];
  for (const b of bands) {
    const last = merged[merged.length - 1];
    if (last && b[0] - last[1] < med * 0.28) last[1] = b[1]; else merged.push([...b]);
  }
  return merged.filter(([a, b]) => b - a >= med * 0.45).map(([a, b]) => {
    const pad = Math.round((b - a) * 0.22);
    const y0 = Math.max(0, a - pad), y1 = Math.min(h, b + pad);
    const c = document.createElement('canvas'); c.width = w; c.height = y1 - y0;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bin, 0, y0, w, y1 - y0, 0, 0, w, y1 - y0);
    return { canvas: c, y: y0, h: y1 - y0 };
  });
}

// 글줄 그림의 맨 앞·뒤 위쪽에 있는 따옴표(‘ ’ “ ”)를 지운다: 따옴표가 첫 글자에 붙으면 ‘생’을 ‘앵’으로 읽는 일이 잦다.
// 글줄 아랫부분에 획이 처음(마지막)으로 나타나는 칸보다 바깥쪽에 있는, 윗부분의 잉크만 지운다.
// 마침표·쉼표는 아랫부분에 있고 모든 글자는 아랫부분에도 획이 있어서, 글자는 지워지지 않는다.
export function stripEdgeMarks(canvas, glyph) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const rowInk = new Int32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] < 128) rowInk[y]++;
  const need = Math.max(4, glyph * 0.3); // 낟알 같은 잡티 줄은 글줄로 치지 않는다
  let top = -1, bot = -1;
  for (let y = 0; y < h; y++) if (rowInk[y] >= need) { if (top < 0) top = y; bot = y; }
  if (top < 0 || bot - top < glyph * 0.5) return canvas;
  const mid = Math.round(top + (bot - top) * 0.62); // 따옴표는 글줄 윗부분(약 60%)보다 위에 있다
  const low = new Int32Array(w);
  for (let y = mid + 1; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] < 128) low[x]++;
  const noise = Math.max(3, glyph * 0.04);
  const has = (x) => x >= 0 && x < w && low[x] >= noise;
  let first = -1, last = -1;
  for (let x = 0; x < w; x++) if (has(x) && has(x + 1) && has(x + 2)) { first = x; break; }
  for (let x = w - 1; x >= 0; x--) if (has(x) && has(x - 1) && has(x - 2)) { last = x; break; }
  if (first < 0) return canvas;
  const reach = Math.round(glyph * 0.32);
  let any = false;
  const wipe = (a, b) => {
    a = Math.max(0, a); b = Math.min(w, b);
    let n = 0; const rows = new Uint8Array(h);
    for (let y = 0; y <= mid; y++) for (let x = a; x < b; x++) if (d[(y * w + x) * 4] < 128) { n++; rows[y] = 1; }
    // 가장 긴 연속된 잉크 줄 수(떨어져 있는 잡티는 따로 셈)
    let run = 0, longest = 0, gap = 0;
    for (let y = 0; y <= mid; y++) { if (rows[y]) { run += gap + 1; gap = 0; if (run > longest) longest = run; } else if (run && ++gap > 4) { run = 0; gap = 0; } }
    // 따옴표 크기의 덩어리만 지운다: 너무 작은 잡티는 그대로 두고, 글자의 세로획·가로획 조각은 더 크거나 더 길다
    if (n < glyph * glyph * 0.008 || n > glyph * glyph * 0.04 || longest > (bot - top) * 0.35) return;
    for (let y = 0; y <= mid; y++) for (let x = a; x < b; x++) { const o = (y * w + x) * 4; d[o] = d[o + 1] = d[o + 2] = 255; }
    any = true;
  };
  wipe(first - reach, first); wipe(last + 1, last + 1 + reach);
  if (any) ctx.putImageData(img, 0, 0);
  return canvas;
}

// 한 줄짜리 그림이 가로에서 몇 도 기울었는지 (시계 방향 +). ±8° 안에서 줄 안의 글자가 가장 가지런해지는 각도를 찾는다.
// 굽은 책장처럼 줄마다 기울기가 조금씩 다른 사진에서 줄별로 바로잡는 데 쓴다.
export function lineSkew(canvas) {
  const { gray, w, h } = grayOf(canvas, 700);
  const pts = [];
  const step = Math.max(1, Math.round(w / 350));
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += step) if (gray[y * w + x] < 128) pts.push(x, y);
  if (pts.length < 200) return 0;
  const diag = Math.ceil(Math.hypot(w, h));
  const score = (deg) => {
    const a = (deg * Math.PI) / 180, sn = Math.sin(a), cs = Math.cos(a);
    const bins = new Float32Array(diag * 2 + 2);
    for (let i = 0; i < pts.length; i += 2) bins[Math.round(pts[i + 1] * cs - pts[i] * sn + diag)]++;
    let sc = 0; for (let i = 0; i < bins.length; i++) sc += bins[i] * bins[i];
    return sc;
  };
  const base = score(0); let best = 0, bs = base;
  for (let d = -8; d <= 8; d += 1) { const sc = score(d); if (sc > bs) { bs = sc; best = d; } }
  for (let d = best - 0.75; d <= best + 0.75; d += 0.25) { const sc = score(d); if (sc > bs) { bs = sc; best = d; } }
  return bs / base > 1.04 && Math.abs(best) >= 0.8 ? best : 0;
}

// ── 사진 속에 이미 칠해진 형광펜(노랑·연두·분홍 등 연한 색 띠) 찾기 ──
// 바탕(종이·화면의 가장 흔한 밝은 색)을 먼저 알아내고, 그보다 눈에 띄게 색이 도는 밝은 픽셀을 형광으로 본다.
// 거의 흰색에 가까운 연노랑 형광도 바탕이 흰색이면 잡히고, 누르스름한 종이는 바탕으로 처리돼 걸러진다.
function pageBackground(d) {
  const hist = new Map();
  for (let i = 0; i < d.length; i += 16) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (Math.max(r, g, b) < 178) continue; // 글자·어두운 곳은 건너뜀
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    hist.set(key, (hist.get(key) || 0) + 1);
  }
  let best = 0, bk = 0; for (const [k, v] of hist) if (v > best) { best = v; bk = k; }
  return [((bk >> 10) & 31) * 8 + 4, ((bk >> 5) & 31) * 8 + 4, (bk & 31) * 8 + 4];
}
function makeHighlightTest(bg, loose = false) {
  // 색의 '밝기를 뺀 색기운'이 바탕과 눈에 띄게 다를 때만 형광으로 본다.
  // 글자 가장자리(바탕색과 어두운 글자색의 섞임)는 바탕과 색기운이 같은 방향이라 걸러진다.
  const minDiff = loose ? 12 : 16, minV = loose ? 0.62 : 0.74;
  const bm = (bg[0] + bg[1] + bg[2]) / 3, b0 = bg[0] - bm, b1 = bg[1] - bm, b2 = bg[2] - bm;
  // 형광은 바탕보다 색이 진하다. 색종이(보라·하늘색 등) 위의 흰 글자처럼 바탕보다 색이 옅은 것은 형광이 아니다
  const bgChroma = Math.max(Math.abs(b0), Math.abs(b1), Math.abs(b2));
  return (r, g, b) => {
    const mx = Math.max(r, g, b);
    if (mx / 255 < minV) return false;
    const m = (r + g + b) / 3;
    if (bgChroma >= 14 && Math.max(Math.abs(r - m), Math.abs(g - m), Math.abs(b - m)) < bgChroma) return false;
    return Math.max(Math.abs(r - m - b0), Math.abs(g - m - b1), Math.abs(b - m - b2)) >= minDiff;
  };
}

// 형광 표시 덩어리를 {x,y,w,h}(0~1 비율)로 돌려준다. 이어진 줄은 한 덩어리로 묶는다.
export function highlightRegions(canvas) {
  const sc = scaleCanvas(canvas, 640);
  const w = sc.width, h = sc.height;
  const d = sc.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const bg = pageBackground(d);
  const test = makeHighlightTest(bg);
  const mask = new Uint8Array(w * h); let n = 0;
  for (let i = 0; i < w * h; i++) if (test(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) { mask[i] = 1; n++; }
  const ratio = n / (w * h);
  if (ratio < 0.004 || ratio > 0.7) return { ratio, regions: [], bg };
  // 단어 사이 틈을 메워 한 줄로 잇는다
  const dx = Math.max(2, Math.round(w * 0.02)), dy = Math.max(1, Math.round(h * 0.004));
  const tmp = new Uint8Array(w * h), dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (mask[y * w + x]) last = x; if (x - last <= dx) tmp[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (mask[y * w + x]) last = x; if (last - x <= dx) tmp[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= dy) dil[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= dy) dil[y * w + x] = 1; } }
  const seen = new Uint8Array(w * h); let boxes = [];
  for (let i = 0; i < w * h; i++) {
    if (!dil[i] || seen[i]) continue;
    const q = [i]; seen[i] = 1; let x0 = w, y0 = h, x1 = 0, y1 = 0, cnt = 0;
    while (q.length) {
      const c0 = q.pop(), cx = c0 % w, cy = (c0 / w) | 0; cnt++;
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + ax, ny = cy + ay; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const ni = ny * w + nx; if (dil[ni] && !seen[ni]) { seen[ni] = 1; q.push(ni); } }
    }
    if (cnt >= 150) boxes.push({ x0, y0, x1, y1 });
  }
  // 위아래로 이어진 줄(간격이 줄 높이의 1.6배 이내, 가로로 겹침)은 한 덩어리로 합친다
  let merged = true;
  while (merged) {
    merged = false;
    boxes.sort((a, b) => a.y0 - b.y0);
    outer: for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const gap = b.y0 - a.y1, hh = Math.max(a.y1 - a.y0, b.y1 - b.y0) + 1;
      const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      if (gap < hh * 1.6 && ov > Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.3) {
        boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
        boxes.splice(j, 1); merged = true; break outer;
      }
    }
  }
  // 사진 대부분을 덮는 덩어리는 형광이 아니라 색이 있는 종이다 (보라색 책장 등)
  const regions = boxes.filter((b) => (b.x1 - b.x0) > w * 0.08 && (b.y1 - b.y0) > h * 0.008 && (b.x1 - b.x0) * (b.y1 - b.y0) < w * h * 0.5)
    .sort((a, b) => a.y0 - b.y0)
    .map((b) => ({ x: b.x0 / w, y: b.y0 / h, w: (b.x1 - b.x0 + 1) / w, h: (b.y1 - b.y0 + 1) / h }));
  return { ratio, regions, bg };
}

// 형광 띠를 흰색으로 지워 글자만 남긴다 (글자와 바탕의 대비가 커져 글자 인식이 좋아진다). 형광이 거의 없으면 그대로 돌려준다.
export function whitenHighlights(canvas, bgIn = null) {
  const g0 = canvas.getContext('2d', { willReadFrequently: true });
  const img = g0.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  const test = makeHighlightTest(bgIn || pageBackground(d), true);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1], d[i + 2])) n++;
  const ratio = n / (d.length / 4);
  if (ratio < 0.02 || ratio > 0.75) return canvas;
  for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1], d[i + 2])) { d[i] = d[i + 1] = d[i + 2] = 255; }
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}

// 형광 친 글만 남긴다: 줄마다 형광이 칠해진 가로 범위(왼쪽 끝~오른쪽 끝) 밖은 흰색으로 지우고, 형광 띠도 지운다.
// (줄 중간에서 시작하거나 끝나는 형광, 형광 바로 옆의 칠하지 않은 글을 따로 가려낼 수 있다)
// bg: 전체 사진에서 알아낸 바탕색 (잘라 낸 조각에서는 형광이 대부분이라 바탕을 못 알아낸다)
export function isolateHighlighted(canvas, bg) {
  const w = canvas.width, h = canvas.height;
  const g0 = canvas.getContext('2d', { willReadFrequently: true });
  const img = g0.getImageData(0, 0, w, h), d = img.data;
  const strict = makeHighlightTest(bg), loose = makeHighlightTest(bg, true);
  const minCount = Math.max(6, Math.round(w * 0.015));
  const lo = new Int32Array(h).fill(-1), hi = new Int32Array(h).fill(-1);
  let rows = 0;
  for (let y = 0; y < h; y++) {
    const xs = [];
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (strict(d[i], d[i + 1], d[i + 2])) xs.push(x); }
    if (xs.length >= minCount) { lo[y] = xs[Math.floor(xs.length * 0.004)]; hi[y] = xs[Math.floor(xs.length * 0.996)]; rows++; }
  }
  if (rows < h * 0.02) return whitenHighlights(canvas, bg); // 형광이 거의 없으면 지우기만
  // 형광 띠는 글줄 한가운데가 아니라 위나 아래로 치우쳐 칠해지는 일이 많다.
  // 그래서 띠가 지나간 픽셀 행만 남기면 글자 반쪽이 잘려 엉뚱하게 읽힌다 → 글줄을 먼저 찾고, 띠가 닿은 글줄은 위아래 통째로 남긴다.
  const bm = (bg[0] + bg[1] + bg[2]) / 3, inkT = Math.min(150, bm * 0.62);
  const ink = new Int32Array(h);
  for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if ((d[i] + d[i + 1] + d[i + 2]) / 3 < inkT) n++; } ink[y] = n; }
  const inkMin = Math.max(2, Math.round(w * 0.004));
  const lines = []; // 글줄: 글자 픽셀이 있는 행이 이어진 곳
  for (let y = 0, st = -1, miss = 0; y <= h; y++) {
    const on = y < h && ink[y] >= inkMin;
    if (on) { if (st < 0) st = y; miss = 0; } else if (st >= 0 && (++miss > 1 || y === h)) { const e = y - miss + 1; if (e - st >= 4) lines.push({ y0: st, y1: e, lo: 1e9, hi: -1 }); st = -1; miss = 0; }
  }
  // 형광 띠: 형광 픽셀이 있는 행이 이어진 곳 (가로 범위는 행마다의 범위를 합친다)
  const bands = [];
  for (let y = 0, cur = null; y <= h; y++) {
    if (y < h && lo[y] >= 0) { if (!cur) cur = { y0: y, y1: y + 1, lo: lo[y], hi: hi[y] }; else { cur.y1 = y + 1; cur.lo = Math.min(cur.lo, lo[y]); cur.hi = Math.max(cur.hi, hi[y]); } }
    else if (cur) { if (cur.y1 - cur.y0 >= 2) bands.push(cur); cur = null; }
  }
  // 띠마다 겹치는 글줄(겹친 높이가 글줄의 30% 이상)에 붙인다. 없으면 가장 가까운 글줄 하나에 붙인다
  for (const b of bands) {
    let hit = false;
    for (const L of lines) { const ov = Math.min(b.y1, L.y1) - Math.max(b.y0, L.y0); if (ov >= (L.y1 - L.y0) * 0.3 || ov >= (b.y1 - b.y0) * 0.6) { L.lo = Math.min(L.lo, b.lo); L.hi = Math.max(L.hi, b.hi); hit = true; } }
    if (!hit && lines.length) {
      const bc = (b.y0 + b.y1) / 2; let best = null, bd = 1e9;
      for (const L of lines) { const dd = Math.abs((L.y0 + L.y1) / 2 - bc); if (dd < bd) { bd = dd; best = L; } }
      if (best && bd < (best.y1 - best.y0) * 1.2) { best.lo = Math.min(best.lo, b.lo); best.hi = Math.max(best.hi, b.hi); }
    }
  }
  const keep = lines.filter((L) => L.hi >= 0);
  if (!keep.length) return whitenHighlights(canvas, bg);
  const m = Math.max(4, Math.round(w * 0.012)), pad = 2;
  const rowLo = new Int32Array(h).fill(-1), rowHi = new Int32Array(h).fill(-1);
  for (const L of keep) for (let y = Math.max(0, L.y0 - pad); y < Math.min(h, L.y1 + pad); y++) { rowLo[y] = rowLo[y] < 0 ? L.lo - m : Math.min(rowLo[y], L.lo - m); rowHi[y] = Math.max(rowHi[y], L.hi + m); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const inside = rowHi[y] >= 0 && x >= rowLo[y] && x <= rowHi[y];
    if (!inside || loose(d[i], d[i + 1], d[i + 2])) { d[i] = d[i + 1] = d[i + 2] = 255; }
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}

export function deskew(canvas) {
  const a = estimateSkew(canvas);
  if (!a) return { canvas, angle: 0 };
  return { canvas: rotateCanvas(canvas, -a), angle: a };
}

// 세로쓰기: 글자 덩어리를 열(column)로 묶고, 각 열을 글자 단위로 잘라 가로 한 줄 이미지로 이어 붙인다.
export function verticalLines(canvas) {
  const { gray, w, h } = grayOf(canvas, 1000);
  const mask = inkMask(gray);
  // 연결 요소 라벨링 (4-이웃, 반복 스택)
  const lab = new Int32Array(w * h);
  const comps = [];
  const stack = [];
  for (let y0 = 0; y0 < h; y0++) {
    for (let x0 = 0; x0 < w; x0++) {
      const i0 = y0 * w + x0;
      if (!mask[i0] || lab[i0]) continue;
      const id = comps.length + 1;
      let minx = x0, maxx = x0, miny = y0, maxy = y0, n = 0;
      stack.push(i0); lab[i0] = id;
      while (stack.length) {
        const i = stack.pop();
        const x = i % w, y = (i / w) | 0;
        n++;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x > 0 && mask[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack.push(i - 1); }
        if (x < w - 1 && mask[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack.push(i + 1); }
        if (y > 0 && mask[i - w] && !lab[i - w]) { lab[i - w] = id; stack.push(i - w); }
        if (y < h - 1 && mask[i + w] && !lab[i + w]) { lab[i + w] = id; stack.push(i + w); }
      }
      comps.push({ minx, maxx, miny, maxy, n });
    }
  }
  const cand = comps.filter((c) => {
    const cw = c.maxx - c.minx + 1, ch = c.maxy - c.miny + 1;
    return cw >= 6 && ch >= 6 && cw <= w * 0.25 && ch <= h * 0.25 && c.n >= 12;
  });
  cand.sort((a, b) => (a.minx + a.maxx) - (b.minx + b.maxx));
  // x 중심이 비슷한 요소끼리 열로 묶기
  const cols = [];
  for (const c of cand) {
    const cx = (c.minx + c.maxx) / 2, cw = c.maxx - c.minx + 1;
    let hit = null;
    for (const col of cols) {
      if (Math.abs(col.cx - cx) <= Math.max(col.w, cw) * 0.7) { hit = col; break; }
    }
    if (hit) {
      hit.items.push(c);
      hit.minx = Math.min(hit.minx, c.minx); hit.maxx = Math.max(hit.maxx, c.maxx);
      hit.cx = (hit.minx + hit.maxx) / 2; hit.w = hit.maxx - hit.minx + 1;
    } else cols.push({ items: [c], minx: c.minx, maxx: c.maxx, cx, w: cw });
  }
  const out = [];
  for (const col of cols) {
    // y 순으로 쌓여 있는지 확인: 세로로 길고 글자가 3개 이상
    const items = col.items.sort((a, b) => a.miny - b.miny);
    // 세로로 끊김이 큰 경우 분리
    let runs = [[items[0]]];
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1], cur = items[i];
      if (cur.miny - Math.max(...runs[runs.length - 1].map((q) => q.maxy)) > col.w * 1.2) runs.push([cur]);
      else runs[runs.length - 1].push(cur);
    }
    for (const run of runs) {
      const y0 = Math.min(...run.map((q) => q.miny)), y1 = Math.max(...run.map((q) => q.maxy));
      const x0 = Math.min(...run.map((q) => q.minx)), x1 = Math.max(...run.map((q) => q.maxx));
      const cw = x1 - x0 + 1, len = y1 - y0 + 1;
      if (run.length < 3 || len < cw * 2.4 || cw < 10 || cw > w * 0.22) continue;
      out.push({ x0, x1, y0, y1, cw, len, count: run.length });
    }
  }
  if (!out.length) return [];
  // 원본 좌표로 변환하여 타일링
  const k = canvas.width / w;
  const lines = [];
  out.sort((a, b) => b.x0 - a.x0); // 세로쓰기는 오른쪽 열부터 읽는다
  for (const col of out.slice(0, 4)) {
    const sx = Math.max(0, Math.floor(col.x0 * k - col.cw * k * 0.15));
    const sw = Math.min(canvas.width - sx, Math.ceil(col.cw * k * 1.3));
    const sy = Math.max(0, Math.floor(col.y0 * k)), sh = Math.min(canvas.height - sy, Math.ceil(col.len * k));
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(sx, sy, sw, sh);
    // 가로 한 칸 폭 ≈ 글자 높이(정사각 글자 가정)
    const pitch = col.cw * k * 1.05;
    // 행별 잉크량
    const rowInk = new Float32Array(sh);
    for (let y = 0; y < sh; y++) {
      let s = 0;
      for (let x = 0; x < sw; x++) { const p = (y * sw + x) * 4; s += 255 - (img.data[p] * 299 + img.data[p + 1] * 587 + img.data[p + 2] * 114) / 1000; }
      rowInk[y] = s;
    }
    const n = Math.max(1, Math.round(sh / pitch));
    const p = sh / n;
    // 칸 경계가 글자 한가운데를 가르지 않도록 오프셋(경계 잉크 최소) 탐색
    let bestOff = 0, bestV = Infinity;
    for (let off = -p * 0.3; off <= p * 0.3; off += 1) {
      let v = 0;
      for (let i = 1; i < n; i++) { const y = Math.round(i * p + off); if (y > 0 && y < sh) v += rowInk[y]; }
      if (v < bestV) { bestV = v; bestOff = off; }
    }
    const H = 80, gap = 10;
    const cellW = Math.round(H * (sw / p));
    const line = document.createElement('canvas');
    line.width = n * (cellW + gap) + gap; line.height = H + 2 * gap;
    const lg = line.getContext('2d');
    lg.fillStyle = '#fff'; lg.fillRect(0, 0, line.width, line.height);
    const src = document.createElement('canvas'); src.width = sw; src.height = sh;
    src.getContext('2d').putImageData(img, 0, 0);
    for (let i = 0; i < n; i++) {
      const ty0 = Math.max(0, Math.round(i * p + (i ? bestOff : 0)));
      const ty1 = Math.min(sh, Math.round((i + 1) * p + (i < n - 1 ? bestOff : 0)));
      if (ty1 - ty0 < 2) continue;
      lg.drawImage(src, 0, ty0, sw, ty1 - ty0, gap + i * (cellW + gap), gap, cellW, H);
    }
    lines.push({ canvas: line, x: col.x0 * k, y: sy, h: sw, chars: n });
  }
  return lines;
}
