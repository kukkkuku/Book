// 바코드(EAN-13/ISBN) 읽기. 줄무늬가 안 읽히면 옆에 인쇄된 ISBN 숫자를 글자 인식으로 읽는다.
import { loadScriptOnce, rotateCanvas, scaleCanvas } from './util.js';
import { isbn13Valid } from './isbn.js';
import { readIsbnDigits } from './ocr.js';

const ZX = new URL('../vendor/zxing/zxing.min.js', import.meta.url).href;
let zxReady = null;
async function zx() {
  if (!zxReady) zxReady = loadScriptOnce(ZX).then(() => window.ZXing);
  return zxReady;
}

function contrastStretch(canvas) {
  const c = document.createElement('canvas');
  c.width = canvas.width; c.height = canvas.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0]++;
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) < total * 0.02) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < total * 0.02) hi--;
  if (hi - lo < 30) return canvas;
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    const v = Math.max(0, Math.min(255, ((y - lo) * 255) / (hi - lo)));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  return c;
}

async function decodeWithNative(canvas) {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const det = new window.BarcodeDetector({ formats: ['ean_13'] });
    const res = await det.detect(canvas);
    for (const r of res) if (isbn13Valid(r.rawValue) && /^97[89]/.test(r.rawValue)) return r.rawValue;
  } catch (e) { /* 지원 안 함 */ }
  return null;
}

async function decodeWithZxing(ZXing, canvas) {
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13]);
  hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
  const reader = new ZXing.MultiFormatReader();
  reader.setHints(hints);
  const attempts = [canvas];
  for (const cv of attempts) {
    for (const inv of [false, true]) {
      try {
        const lum = new ZXing.HTMLCanvasElementLuminanceSource(cv);
        const bmp = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(inv ? lum.invert() : lum));
        const r = reader.decode(bmp);
        const v = r.getText();
        if (isbn13Valid(v) && /^97[89]/.test(v)) return v;
      } catch (e) { /* NotFound */ }
    }
  }
  return null;
}

// 사진 전체와, 가로로 자른 띠 몇 장(바코드가 사진의 작은 부분일 때 더 잘 읽힌다)
function bandsOf(cv) {
  const h = cv.height, bh = Math.round(h * 0.34);
  return [0, 0.22, 0.44, 0.66].map((f) => {
    const y = Math.min(h - bh, Math.round(h * f));
    const c = document.createElement('canvas'); c.width = cv.width; c.height = bh;
    c.getContext('2d').drawImage(cv, 0, y, cv.width, bh, 0, 0, cv.width, bh);
    return c;
  });
}

// 줄무늬 해독: 가로/세로 방향 × 전체/띠 × 대비, 이후 약간 기울어진 경우
export async function scanBars(canvas, onStep = () => {}, { deep = true, shouldStop = () => false } = {}) {
  const ZXing = await zx();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const tryOne = async (cv, side, stretch) => {
    const s = scaleCanvas(cv, side);
    const t = stretch ? contrastStretch(s) : s;
    const native = await decodeWithNative(t);
    if (native) return native;
    return decodeWithZxing(ZXing, t);
  };
  const tryAll = async (cv, side, withBands, stretches = [false, true]) => {
    const parts = withBands ? [cv, ...bandsOf(cv)] : [cv];
    for (const part of parts) {
      for (const stretch of stretches) {
        if (shouldStop()) return null;
        const v = await tryOne(part, side, stretch);
        if (v) return v;
        await tick();
      }
    }
    return null;
  };
  // 1차: 정방향 / 90도 (180도는 같은 줄무늬를 반대로 읽을 뿐이라 생략)
  for (const rot of [0, 90]) {
    const cv = rot ? rotateCanvas(canvas, rot) : canvas;
    const v = await tryAll(cv, 1600, true);
    if (v) return { isbn: v, method: 'bars', rotation: rot };
  }
  // 2차: 기울어진 사진 (줄무늬 모양이 보일 때만)
  if (!deep) return null;
  for (const rot of [0, 90]) {
    for (const tilt of [-9, 9, -20, 20]) {
      const deg = (rot + tilt + 360) % 360;
      const v = await tryAll(rotateCanvas(canvas, deg), 1400, true, [true]);
      if (v) return { isbn: v, method: 'bars', rotation: deg };
    }
    onStep(rot);
  }
  return null;
}

// ── 사진 종류를 빠르게 가늠하기 (무거운 숫자 읽기를 본문 페이지에 돌리지 않기 위해) ──
function grayOf(canvas, maxSide) {
  const small = scaleCanvas(canvas, maxSide);
  const c = document.createElement('canvas'); c.width = small.width; c.height = small.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(small, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const lum = new Float32Array(c.width * c.height);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) lum[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return { lum, w: c.width, h: c.height };
}
// 한 방향 줄무늬(바코드)가 모여 있는 곳이 있는가: 가로 변화는 크고 세로 변화는 작은 구역(또는 그 반대)
export function hasBarPattern(canvas) {
  const test = (cv) => {
    const { lum, w, h } = grayOf(cv, 520);
    const N = 6, tw = Math.floor(w / N), th = Math.floor(h / N);
    for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
      let sx = 0, sy = 0;
      for (let y = ty * th + 1; y < (ty + 1) * th; y++) for (let x = tx * tw + 1; x < (tx + 1) * tw; x++) {
        const i = y * w + x;
        sx += Math.abs(lum[i] - lum[i - 1]); sy += Math.abs(lum[i] - lum[i - w]);
      }
      const area = tw * th, ex = sx / area, ey = sy / area;
      if ((ex > 14 && ex / (ey + 0.5) > 2.3) || (ey > 14 && ey / (ex + 0.5) > 2.3)) return true;
    }
    return false;
  };
  if (test(canvas)) return true;
  for (const deg of [14, -14]) if (test(rotateCanvas(canvas, deg))) return true;
  return false;
}
// 글줄이 몇 줄쯤 보이는가 (행별 어두운 픽셀 비율이 올라갔다 내려가는 횟수)
export function estimateTextLines(canvas) {
  const { lum, w, h } = grayOf(canvas, 520);
  let mean = 0; for (let i = 0; i < lum.length; i++) mean += lum[i]; mean /= lum.length;
  const thr = mean * 0.78;
  const ink = new Float32Array(h);
  for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) if (lum[y * w + x] < thr) n++; ink[y] = n / w; }
  const sm = ink.map((_, y) => (ink[Math.max(0, y - 1)] + ink[y] + ink[Math.min(h - 1, y + 1)]) / 3);
  const sorted = [...sm].sort((a, b) => a - b);
  const hi = sorted[Math.floor(sorted.length * 0.9)] || 0;
  if (hi < 0.03) return 0;
  const on = hi * 0.45;
  let lines = 0, inRun = false, run = 0;
  for (let y = 0; y < h; y++) {
    if (sm[y] > on) { if (!inRun) { inRun = true; run = 0; } run++; }
    else if (inRun) { inRun = false; if (run >= 2) lines++; }
  }
  if (inRun && run >= 2) lines++;
  return lines;
}

// 바코드 → ISBN. 줄무늬 실패 시 숫자 인식. onStep: 'bars' | 'digits'
export async function scanIsbn(canvas, onStep = () => {}, { digits = true, shouldStop = () => false } = {}) {
  // 줄무늬가 보이지 않고 글줄이 빽빽한 사진(본문 페이지)에는 무거운 탐색을 하지 않는다
  const pattern = hasBarPattern(canvas);
  const textPage = !pattern && estimateTextLines(canvas) >= 8;
  onStep('bars');
  const bars = await scanBars(canvas, undefined, { deep: pattern, shouldStop });
  if (bars) return bars;
  if (!digits || shouldStop() || textPage) return null;
  onStep('digits');
  const d = await readIsbnDigits(canvas, undefined, shouldStop);
  if (d.isbn) return { isbn: d.isbn, method: 'digits', rotation: d.rotation, skew: d.skew, all: d.all };
  return null;
}
