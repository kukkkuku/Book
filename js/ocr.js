// 글자 인식(Tesseract.js, 기기 안에서 실행) + 표지 제목 후보 추출 + ISBN 숫자 인식
import { loadScriptOnce, rotateCanvas, scaleCanvas } from './util.js';
import { deskew, verticalLines, skewGuess, binarize, horizontalLines, lineSkew, stripEdgeMarks, lightRatio, invertCanvas } from './imgproc.js';
import { findIsbns } from './isbn.js';
import { joinOcrLines } from './textproc.js';
import { isNative, nativeOcr } from './native.js';

const BASE = new URL('../vendor/', import.meta.url).href;
let workerP = null;
let progressCb = null;

export function setOcrProgress(fn) { progressCb = fn; }

let engP = null;
// 영어만 읽는 일꾼: 한글 모델이 섞이면 영문이 흐트러지므로, 영문이 대부분인 글에 따로 쓴다
async function getEngWorker() {
  if (engP) return engP;
  engP = (async () => {
    await loadScriptOnce(BASE + 'tesseract/tesseract.min.js');
    return Tesseract.createWorker('eng', 1, { workerPath: BASE + 'tesseract/worker.min.js', corePath: BASE + 'tesseract', langPath: BASE + 'tessdata', gzip: true, cacheMethod: 'none', logger: (m) => { if (progressCb) progressCb(m); } });
  })();
  engP.catch(() => { engP = null; });
  return engP;
}

async function getWorker() {
  if (workerP) return workerP;
  workerP = (async () => {
    await loadScriptOnce(BASE + 'tesseract/tesseract.min.js');
    const w = await Tesseract.createWorker(['kor', 'eng'], 1, {
      workerPath: BASE + 'tesseract/worker.min.js',
      corePath: BASE + 'tesseract',
      langPath: BASE + 'tessdata',
      gzip: true,
      cacheMethod: 'none',
      logger: (m) => { if (progressCb) progressCb(m); },
    });
    return w;
  })();
  workerP.catch(() => { workerP = null; });
  return workerP;
}

export async function warmUpOcr() { return getWorker(); }

const PSM = { AUTO: '3', COLUMN: '4', BLOCK: '6', LINE: '7', SPARSE: '11' };

async function recognize(canvas, { psm = PSM.SPARSE, whitelist = '', lang = 'kor' } = {}) {
  const w = lang === 'eng' ? await getEngWorker() : await getWorker();
  await w.setParameters({
    tessedit_pageseg_mode: psm,
    tessedit_char_whitelist: whitelist,
    preserve_interword_spaces: '1',
  });
  const { data } = await w.recognize(canvas, {}, { blocks: true, text: true });
  const lines = [];
  const src = data.lines && data.lines.length ? data.lines : flattenLines(data.blocks);
  for (const ln of src) {
    const text = (ln.text || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const b = ln.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
    const words = (ln.words || []).map((w) => ({ text: (w.text || '').trim(), conf: w.confidence ?? 0, x0: w.bbox ? w.bbox.x0 : undefined, x1: w.bbox ? w.bbox.x1 : undefined })).filter((w) => w.text);
    lines.push({ text, conf: ln.confidence ?? 0, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, h: b.y1 - b.y0, w: b.x1 - b.x0, words });
  }
  return { text: data.text || '', lines, confidence: data.confidence };
}

function flattenLines(blocks) {
  const out = [];
  for (const b of blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) out.push(l);
  return out;
}

// "사 피 엔 스" 처럼 한 글자씩 떨어진 한글을 붙인다
export function tidyText(t, keepPunct = false) {
  let s = String(t || '').replace(/[|_~`^]+/g, ' ').replace(/\s+/g, ' ').trim();
  const toks = s.split(' ');
  const single = toks.filter((x) => /^[가-힣]$/.test(x)).length;
  // 글자 사이가 벌어져 읽힌 부분만 붙인다: '생 각 하 지 말고' → '생각하지 말고' (두 글자 이상 낱말 사이의 띄어쓰기는 지키지 않는다)
  if (toks.length >= 3 && single / toks.length >= 0.4) {
    const out = [];
    for (const t of toks) {
      if (/^[가-힣]$/.test(t) && out.length && /^[가-힣]+$/.test(out[out.length - 1]) && out.runSingle) out[out.length - 1] += t;
      else { out.push(t); out.runSingle = /^[가-힣]$/.test(t); continue; }
      out.runSingle = true;
    }
    s = out.join(' ');
  }
  // 한글 사이에 낀 불필요한 공백 한 칸(글자 하나 + 공백)은 보수적으로 유지
  if (!keepPunct) return s.replace(/^[^\w가-힣]+|[^\w가-힣!?)\]」』"']+$/g, '').trim();
  // 본문 읽기: 줄 끝의 쉼표·마침표·물음표·느낌표는 살린다. 줄 끝에 남은 따옴표·짝 없는 닫는 괄호·콜론은 인쇄된 따옴표(’)를 잘못 읽은 것이라 지운다.
  s = s.replace(/^[^\w가-힣(\[「『]+/, '').replace(/\s+([,.!?…])/g, '$1');
  let prev;
  do {
    prev = s;
    s = s.replace(/[\s'"‘’“”`:;|]+$/, '');
    if (/\)$/.test(s) && (s.match(/\(/g) || []).length < (s.match(/\)/g) || []).length) s = s.slice(0, -1);
    if (/[\]」』]$/.test(s) && !/[\[「『]/.test(s)) s = s.slice(0, -1);
    s = s.replace(/([,.!?…])[,.]+$/, '$1').replace(/(다)\?$/, '$1'); // '…만다?'는 인쇄된 닫는 따옴표를 물음표로 읽은 경우가 대부분이다
  } while (s !== prev);
  return s.replace(/[^\w가-힣!?.,…)\]」』"'’”]+$/, '').trim();
}

const isTextish = (s) => (s.match(/[가-힣A-Za-z]/g) || []).length >= 2;

// 줄들을 크기·위치로 묶어 제목 후보 그룹을 만든다
export function groupLines(lines, imgW, imgH) {
  const ok = lines
    .map((l) => ({ ...l, text: tidyText(l.text) }))
    .filter((l) => l.text && isTextish(l.text) && l.conf >= 40 && l.h >= 8);
  ok.sort((a, b) => a.y0 - b.y0);
  const groups = [];
  for (const l of ok) {
    const cx = (l.x0 + l.x1) / 2;
    let g = null;
    for (const cand of groups) {
      const last = cand.lines[cand.lines.length - 1];
      const hRatio = Math.min(l.h, last.h) / Math.max(l.h, last.h);
      const gap = l.y0 - last.y1;
      const lcx = (last.x0 + last.x1) / 2;
      if (hRatio >= 0.7 && gap <= last.h * 0.9 && gap >= -last.h * 0.3 && Math.abs(cx - lcx) <= Math.max(l.w, last.w) * 0.6 + imgW * 0.03) { g = cand; break; }
    }
    if (g) g.lines.push(l); else groups.push({ lines: [l] });
  }
  const maxH = Math.max(1, ...groups.map((g) => g.lines.reduce((s, l) => s + l.h, 0) / g.lines.length));
  for (const g of groups) {
    g.text = joinOcrLines(g.lines.map((l) => l.text.replace(/\s+/g, ' ').trim()).filter(Boolean));
    g.h = g.lines.reduce((s, l) => s + l.h, 0) / g.lines.length;
    g.conf = g.lines.reduce((s, l) => s + l.conf, 0) / g.lines.length;
    g.rel = g.h / maxH; // 가장 큰 글자 대비 크기
    const letters = (g.text.match(/[가-힣A-Za-z0-9]/g) || []).length;
    g.score = g.h * Math.sqrt(Math.min(letters, 14)) * (0.6 + g.conf / 250);
  }
  groups.sort((a, b) => b.score - a.score);
  return groups;
}

// 표지 사진 한 장을 읽는다. onStep 으로 진행 단계를 알린다.
export async function readCover(canvas, onStep = () => {}) {
  const base = scaleCanvas(canvas, 1800);
  const sk = deskew(base);
  const variants = [];
  const all = [];
  const run = async (label, cv, opts, xform) => {
    const r = await recognize(cv, opts);
    for (const l of r.lines) all.push({ ...l, variant: label, ...(xform ? xform(l) : {}) });
    variants.push({ label, lines: r.lines.length });
    return r;
  };
  // 아이폰 앱: 애플 글자 인식으로 먼저 읽는다. 무늬 있는 종이·밝은 글자 표지도 훨씬 잘 읽는다.
  // 아무 제목도 못 찾았을 때만 아래(웹용 엔진) 방법으로 넘어간다
  if (isNative) {
    onStep('read');
    try {
      const sc = scaleCanvas(canvas, 2200);
      const nl = (await nativeOcr(sc)).map((l) => ({ text: l.text, conf: l.conf, x0: l.x0, x1: l.x1, y0: l.y, y1: l.yb, h: l.h, w: l.x1 - l.x0, variant: '아이폰' }));
      const ng = groupLines(nl, sc.width, sc.height);
      if (ng.some((g) => (g.text.match(/[가-힣A-Za-z]/g) || []).length >= 2)) {
        const lines = nl.filter((l) => isTextish(tidyText(l.text))).map((l) => ({ ...l, text: tidyText(l.text) }));
        return { groups: ng, lines, text: lines.map((l) => l.text).join('\n'), variants: [{ label: '아이폰', lines: nl.length }], rawText: nl.map((l) => l.text).join('\n') };
      }
    } catch (e) { console.warn('아이폰 글자 인식 실패', e); }
  }
  onStep('read');
  const main = await run(sk.angle ? `기울기 ${sk.angle.toFixed(1)}° 보정` : '가로쓰기', sk.canvas, { psm: PSM.SPARSE });
  let groups = groupLines(all, sk.canvas.width, sk.canvas.height);
  const good = () => groups.filter((g) => g.conf >= 60 && (g.text.match(/[가-힣A-Za-z]/g) || []).length >= 3).length;

  // 세로쓰기 (글자 열을 가로 한 줄로 바꿔 읽기)
  if (good() < 2) {
    onStep('vertical');
    try {
      const cols = verticalLines(sk.canvas);
      for (const col of cols) {
        const r = await recognize(col.canvas, { psm: PSM.LINE });
        for (const l of r.lines) {
          const t = tidyText(l.text);
          if (!isTextish(t) || l.conf < 45) continue;
          all.push({ ...l, text: t, x0: col.x, x1: col.x + col.h, y0: col.y, y1: col.y + col.h * 1.0, h: col.h, w: col.h, variant: '세로쓰기', vertical: true });
        }
        variants.push({ label: '세로쓰기', lines: r.lines.length });
      }
      groups = groupLines(all, sk.canvas.width, sk.canvas.height);
    } catch (e) { /* 세로 변환 실패는 무시하고 계속 */ }
  }
  // 사진이 옆으로 누워 있는 경우: 90/270 회전
  if (good() < 1) {
    onStep('rotate');
    for (const deg of [90, 270]) {
      const rc = rotateCanvas(sk.canvas, deg);
      const r = await recognize(rc, { psm: PSM.SPARSE });
      const mean = r.lines.length ? r.lines.reduce((s, l) => s + l.conf, 0) / r.lines.length : 0;
      variants.push({ label: `${deg}° 회전`, lines: r.lines.length, mean });
      if (mean >= 55 && r.lines.filter((l) => isTextish(l.text) && l.conf >= 55).length >= 1) {
        for (const l of r.lines) all.push({ ...l, variant: `${deg}° 회전` });
        groups = groupLines(all, rc.width, rc.height);
        if (good() >= 1) break;
      }
    }
  }
  const lines = all.filter((l) => isTextish(tidyText(l.text)) && l.conf >= 40).map((l) => ({ ...l, text: tidyText(l.text) }));
  return { groups, lines, text: lines.map((l) => l.text).join('\n'), variants, rawText: main.text };
}

// 사진 속 인쇄된 ISBN 숫자를 읽는다 (줄무늬가 잘렸을 때). 4방향 × 기울기 보정.
export async function readIsbnDigits(canvas, onStep = () => {}, shouldStop = () => false) {
  const base = scaleCanvas(canvas, 2000);
  const tried = [];
  for (const deg of [0, 90, 270, 180]) {
    if (shouldStop()) break;
    onStep(deg);
    let cv = deg ? rotateCanvas(base, deg) : base;
    const sk = deskew(cv);
    cv = sk.canvas;
    for (const [psm, wl] of [[PSM.SPARSE, ''], [PSM.SPARSE, '0123456789-ISBNisbn: ']]) {
      const r = await recognize(cv, { psm, whitelist: wl });
      const text = r.lines.map((l) => l.text).join('\n') + '\n' + r.text;
      const ids = findIsbns(text);
      tried.push({ deg, psm, wl: !!wl, text: text.slice(0, 120) });
      if (ids.length) return { isbn: ids[0], all: ids, rotation: deg, skew: sk.angle, tried };
    }
  }
  return { isbn: null, all: [], tried };
}

// 읽은 글자의 믿을 만한 정도: 글자 수 × (줄 신뢰도)². 엉뚱한 글자가 섞인 낮은 신뢰도 줄은 거의 점수가 없다
function textQuality(lines) {
  let q = 0;
  for (const l of lines) {
    const t = tidyText(l.text);
    const letters = (t.match(/[가-힣]/g) || []).length + 0.7 * (t.match(/[A-Za-z]/g) || []).length;
    q += letters * Math.pow(Math.max(0, l.conf) / 100, 2);
  }
  return q;
}
const GOOD_Q = 70;
// 한글 줄에 섞인 짧은 영문 조각(예: 'gg', 'EY')은 잘못 읽은 흔적이라 점수를 깎는다
function junkFactor(lines) {
  let f = 1;
  for (const l of lines) {
    const toks = tidyText(l.text).split(/\s+/);
    if ((tidyText(l.text).match(/[가-힣]/g) || []).length < 4) continue;
    f *= Math.pow(0.7, toks.filter((t) => /^[A-Za-z]{1,3}$/.test(t)).length);
  }
  return f;
}
// 띄어쓰기가 하나도 없이 길게 이어진 한글은 읽다 만 것일 가능성이 크다: 낱말 평균 길이가 길수록 점수를 깎는다
function spacingFactor(lines) {
  const runs = lines.flatMap((l) => tidyText(l.text).split(/\s+/)).filter((t) => /[가-힣]/.test(t)).map((t) => (t.match(/[가-힣]/g) || []).length);
  if (runs.length < 2) return 1;
  const avg = runs.reduce((a, b) => a + b, 0) / runs.length;
  return avg <= 6 ? 1 : Math.max(0.35, Math.pow(6 / avg, 1.2));
}
// 줄 한 장의 글자 높이를 읽기 좋은 크기(약 60px)로 맞춘다: 너무 큰 글자는 줄이고 너무 작은 글자는 키운다
function normLine(ln) {
  const band = ln.h / 1.44;
  const k = Math.max(0.25, Math.min(1.6, 60 / band));
  if (Math.abs(k - 1) < 0.1) return ln.canvas;
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(ln.canvas.width * k)); c.height = Math.max(1, Math.round(ln.canvas.height * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(ln.canvas, 0, 0, c.width, c.height);
  return c;
}

// 줄 양끝에 붙은 엉뚱한 한두 글자(쪽 번호·무늬를 글자로 읽은 것)를 떼어 낸다
export function pruneEdges(l) {
  const ws = (l.words || []).slice();
  // 줄 끝의 짧은 낱말도 한글이면 진짜 낱말('처럼', '달을')일 가능성이 커서 믿음이 아주 낮을 때만 뗀다
  const weak = (w) => /[가-힣]/.test(w.text) ? (w.conf < 30 && w.text.length <= 1) : (w.text.length <= 2 && w.conf < 85) || w.text.length === 1;
  // 낱말 하나 떨어져 있는 한 글자가 다음 낱말과 글자 몇 개만큼 멀면, 그림자·무늬를 글자로 읽은 것이다 (예: 줄 맨 앞의 '래')
  const apart = (a, b) => a.x1 != null && b.x0 != null && /^[가-힣]$/.test(a.text) && (b.x0 - a.x1) > Math.max(30, (a.x1 - a.x0) * 1.7);
  while (ws.length >= 3 && apart(ws[0], ws[1])) ws.shift();
  while (ws.length >= 3 && apart(ws[ws.length - 1], ws[ws.length - 2]) && false) ws.pop(); // 줄 끝은 낱말 사이가 넓을 수 있어 건드리지 않는다
  while (ws.length >= 2 && weak(ws[0])) ws.shift();
  while (ws.length >= 2 && weak(ws[ws.length - 1])) ws.pop();
  if (!ws.length) return l;
  const out = { ...l, text: ws.map((w) => w.text).join(' '), words: ws };
  // 떼어 낸 낱말만큼 줄의 가로 범위도 줄인다 (그래야 줄 끝에서 놓친 낱말을 다시 찾을 때 떼어 낸 자리까지 훑는다)
  const xa = ws.filter((w) => w.x0 != null).map((w) => w.x0), xb = ws.filter((w) => w.x1 != null).map((w) => w.x1);
  if (ws.length !== (l.words || []).length && xa.length && xb.length) { out.x0 = Math.min(...xa); out.x1 = Math.max(...xb); }
  return out;
}

// 글줄을 읽었는데 읽힌 글의 앞·뒤 바깥에 글자 크기만 한 잉크가 더 남아 있으면, 줄 끝의 낱말을 놓친 것이다.
// 그 남은 부분만 따로 잘라 한 번 더 읽어 붙인다 (예: '생각하지 말고 [느껴라]').
async function recoverEnds(cv, line, kk, glyph) {
  const w = cv.width, h = cv.height;
  if (!line.x1 || !glyph) return line;
  const data = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const col = new Float32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4] < 128) col[x]++;
  const on = Math.max(2, h * 0.05);
  // 잉크가 이어진 덩어리(낱말 사이 빈틈은 이어 붙임)
  const groups = []; let gap = 0, cur = null;
  for (let x = 0; x < w; x++) {
    if (col[x] >= on) { if (!cur) { cur = { a: x, b: x, m: 0 }; groups.push(cur); } cur.b = x; cur.m += col[x]; gap = 0; }
    else if (cur && ++gap > glyph * 0.9) { cur = null; gap = 0; }
  }
  const solid = groups.filter((g) => g.b - g.a >= glyph * 0.5 && g.m >= glyph * glyph * 0.2);
  const xs = line.x0 / kk, xe = line.x1 / kk;
  const read = async (a, b) => {
    a = Math.max(0, Math.round(a)); b = Math.min(w, Math.round(b));
    if (b - a < glyph * 0.5) return '';
    let best = null;
    for (const k of [1, 0.7, 1.4]) { // 짧은 조각은 글자 높이를 60px 쯤(그리고 그 앞뒤)으로 맞춰 읽고 가장 믿을 만한 것을 쓴다
      const pad = 24, sc = Math.max(0.25, Math.min(2.5, (60 / glyph) * k));
      const c = document.createElement('canvas'); c.width = Math.round((b - a) * sc) + pad * 2; c.height = Math.round(h * sc) + pad * 2;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
      g.drawImage(cv, a, 0, b - a, h, pad, pad, c.width - pad * 2, c.height - pad * 2);
      const r = await recognize(c, { psm: PSM.LINE });
      const ok = r.lines.filter((l) => l.conf >= 45 && /[가-힣]/.test(l.text));
      if (!ok.length) continue;
      const conf = ok.reduce((m, l) => m + l.conf, 0) / ok.length;
      if (!best || conf > best.conf) best = { conf, t: ok.map((l) => tidyText(l.text, true)).join(' ').trim() };
      if (conf >= 75) break;
    }
    return best ? best.t : '';
  };
  let text = line.text;
  if (solid.length) {
    const inkEnd = solid[solid.length - 1].b, inkStart = solid[0].a;
    if (inkEnd > xe + glyph * 0.7) { const t = await read(xe - glyph * 0.05, inkEnd + glyph * 0.4); if (t) text = `${text} ${t}`; }
    if (inkStart < xs - glyph * 0.7) { const t = await read(inkStart - glyph * 0.4, xs + glyph * 0.05); if (t) text = `${t} ${text}`; }
  }
  return text === line.text ? line : { ...line, text };
}

// 글줄을 한 줄씩 읽는다: 줄마다 남은 기울기를 바로잡고, 글자 크기를 두 가지로 읽어 더 믿을 만한 쪽을 고른다
async function readLineBands(bin, shouldStop, scales = [0.5, 0.7, 1]) {
  const lines = [];
  for (const ln of horizontalLines(bin)) {
    if (shouldStop()) break;
    let cv = ln.canvas;
    const ang = lineSkew(cv);
    if (ang) cv = rotateCanvas(cv, -ang);
    cv = stripEdgeMarks(cv, ln.h / 1.44);
    let best = null;
    for (const k of scales) {
      if (shouldStop()) break;
      const band = ln.h / 1.44;
      const kk = Math.max(0.25, Math.min(2, (60 / band) * k));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(cv.width * kk)); c.height = Math.max(1, Math.round(cv.height * kk));
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0, c.width, c.height);
      const r = await recognize(c, { psm: PSM.LINE });
      const cand = r.lines.map(pruneEdges).filter((l) => l.conf >= 35 && tidyText(l.text));
      if (!cand.length) continue;
      // 한글 열 글자 이상인 줄에 띄어쓰기가 하나도 없으면 읽다 만 것일 가능성이 커서 점수를 깎는다
      const q = textQuality(cand) * spacingFactor(cand) * junkFactor(cand);
      if (!best || q > best.q) best = { q, lines: cand, kk };
    }
    if (best && best.lines.length === 1 && !shouldStop()) best.lines = [await recoverEnds(cv, best.lines[0], best.kk, ln.h / 1.44)];
    if (best) for (const l of best.lines) lines.push({ ...l, y0: ln.y, yb: ln.y + ln.h, h: Math.round(ln.h / 1.44) });
  }
  return lines;
}

// 줄 단위 읽기(a)와 한 단 읽기(c)가 같은 그림에서 나왔을 때, 같은 자리의 줄끼리 짝지어 믿음 점수가 눈에 띄게 높은 쪽을 쓴다
export function mergeByLine(a, c) {
  const owner = c.map((l) => { const cy = (l.y0 + (l.y1 || l.y0)) / 2; return a.findIndex((x) => cy >= x.y0 && cy <= (x.yb || x.y0)); });
  return a.map((x, i) => {
    const mine = c.filter((_, j) => owner[j] === i);
    if (mine.length !== 1) return x;
    const y = pruneEdges(mine[0]);
    if (!tidyText(y.text) || y.conf < x.conf + 8) return x;
    // 믿음 점수가 높아도 더 짧게 읽힌 쪽(줄 끝 낱말을 놓친 읽기)은 쓰지 않는다
    const n = (t) => (String(t).match(/[가-힣A-Za-z0-9]/g) || []).length;
    if (n(tidyText(y.text)) < n(tidyText(x.text)) * 0.9) return x;
    return { ...x, text: y.text, conf: y.conf, words: y.words, x0: y.x0, x1: y.x1 };
  });
}

// 목차·본문 사진에서 글자를 읽는다. 잘 안 읽히면 이진화·기울기 후보를 바꿔 가며 가장 잘 읽힌 결과를 쓴다.
// 돌려주는 값: { text, q, tries, low }  (low: 끝까지 해도 믿을 만하지 않음)
export async function readTextBlockQ(canvas, { onStep = () => {}, shouldStop = () => false } = {}) {
  let base = scaleCanvas(canvas, 2200);
  const ratio = isNative ? 0 : lightRatio(base), inverted = ratio >= 1.5; // 어두운 바탕의 밝은 글자는 뒤집어서 읽는다 (아래 모든 방법이 검은 글자를 기준으로 하므로)
  if (inverted) base = invertCanvas(base);
  if (isNative) { // 아이폰 앱: 띄어쓰기까지 정확한 애플 글자 인식을 먼저 쓰고, 아무것도 못 읽었을 때만 아래 방법으로 넘어간다
    onStep('기본');
    try {
      const lines = await nativeOcr(base);
      if (lines.length) return { text: lines.map((l) => l.text).join('\n'), lines, q: 100, tries: [{ label: '아이폰', q: 100 }], low: false };
    } catch (e) { console.warn('아이폰 글자 인식 실패', e); }
  }
  const results = [];
  const keep = (label, r, mode = 'col', onGeo = false) => {
    const lines = r.lines.filter((l) => l.conf >= 35 && tidyText(l.text));
    // 한글 글에 섞인 짧은 영문·기호 조각(엉뚱하게 읽은 흔적)은 점수를 깎는다
    const toks = lines.flatMap((l) => tidyText(l.text).split(/\s+/).filter(Boolean));
    const hangulToks = toks.filter((t) => /[가-힣]/.test(t)).length;
    const junk = toks.filter((t) => !/[가-힣]/.test(t) && !/^\d[\d,.%]*$/.test(t) && t.length <= 3).length;
    const junkRatio = toks.length ? junk / toks.length : 0;
    const raw = textQuality(lines);
    const q = (hangulToks >= 2 ? raw * Math.max(0.2, 1 - 1.6 * junkRatio) : raw) * spacingFactor(lines);
    const avg = lines.length ? lines.reduce((a, l) => a + l.conf, 0) / lines.length : 0;
    // 영어 전용 읽기는 한글+영어 읽기와 비슷할 때 굳이 바꾸지 않도록 조금 낮춰 둔다
    results.push({ label, lines, q: /^영문/.test(label) ? q * 0.9 : label === '크기 맞춤' ? q * 1.04 : q, avg, junkRatio, mode, onGeo });
  };
  const colRead = async (cv, lang = 'kor') => {
    let r = await recognize(cv, { psm: PSM.COLUMN, lang });
    if (r.lines.length < 3) { const r2 = await recognize(cv, { psm: PSM.BLOCK, lang }); if (r2.lines.length > r.lines.length) r = r2; }
    return r;
  };
  const best = () => results.reduce((a, b) => (b.q > a.q ? b : a), results[0]);
  // 충분히 읽혔거나, 짧아도 신뢰도가 높으면 더 시도하지 않는다
  const done = () => { const b = best(); return b.q >= GOOD_Q || (b.avg >= 72 && b.q >= 8 && b.junkRatio <= 0.12); };

  // 1) 기본: 기울기 보정 + 한 단 읽기
  onStep('기본');
  const sk = deskew(base);
  keep('기본', await colRead(sk.canvas));
  // 글줄 높이가 너무 크거나 작으면(인식이 가장 잘 되는 크기는 약 40~50px) 크기를 맞춰 한 번 더 읽는다
  {
    const hs = best().lines.map((l) => l.h).filter((h) => h > 0).sort((a, b) => a - b);
    const mh = hs.length ? hs[Math.floor(hs.length / 2)] : 0;
    if (mh && (mh > 62 || mh < 28) && !shouldStop()) {
      const kk = Math.max(0.3, Math.min(2.5, 46 / mh));
      onStep('글자 크기 맞춤');
      const c2 = document.createElement('canvas'); c2.width = Math.max(1, Math.round(sk.canvas.width * kk)); c2.height = Math.max(1, Math.round(sk.canvas.height * kk));
      const g2 = c2.getContext('2d'); g2.imageSmoothingQuality = 'high'; g2.fillStyle = '#fff'; g2.fillRect(0, 0, c2.width, c2.height); g2.drawImage(sk.canvas, 0, 0, c2.width, c2.height);
      keep('크기 맞춤', await colRead(c2));
    }
  }
  // 밝은 글자일 가능성이 어느 정도 있는데 잘 안 읽혔으면, 뒤집어서도 읽어 보고 더 잘 읽힌 쪽을 쓴다
  if (!inverted && ratio >= 0.8 && best().q < GOOD_Q && !shouldStop()) { onStep('밝은 글자로 다시 읽기'); keep('반전', await colRead(invertCanvas(sk.canvas))); }
  const g = skewGuess(base);
  const tilted = Math.abs(g.angle) >= 3 && Math.abs(g.angle - sk.angle) >= 2;
  // 깨끗한 긴 본문은 여기서 끝낸다. 그 밖의 사진(짧은 글귀·기울어진 사진·그늘)은 더 정확하게 읽는다.
  const clean = () => { const b0 = best(); return b0.q >= 120 && b0.avg >= 80 && b0.junkRatio <= 0.1 && !tilted; };
  if (!clean() && !shouldStop()) {
    // 2) 조명·그늘이 있는 사진: 글자만 남기는 이진화
    let bin = null;
    if (best().q < GOOD_Q || tilted) { onStep('조명 보정'); bin = binarize(sk.canvas); keep('이진화', await colRead(bin), 'col', !tilted); }
    if (!shouldStop()) {
      // 3) 많이 기운 사진: 보정 한도를 넘는 기울기까지 돌려 본다 (보정 + 이진화)
      let geo = bin || binarize(sk.canvas);
      if (tilted) {
        onStep('기울기 보정');
        geo = binarize(rotateCanvas(base, -g.angle));
        keep(`기울기 ${g.angle.toFixed(0)}°+이진화`, await colRead(geo), 'col', true);
      }
      // 4) 글줄을 한 줄씩 잘라 읽기: 줄마다 기울기를 바로잡아 읽으면 굽은·기운 글도 훨씬 정확하다
      if (!shouldStop()) {
        onStep('줄 단위로 읽기');
        keep('줄 단위', { lines: await readLineBands(geo, shouldStop) }, 'line');
      }
      if (!done() && !shouldStop() && best().q < GOOD_Q) {
        // 5) 글줄이 흩어진 사진: 듬성듬성 읽기
        onStep('듬성듬성 읽기');
        keep('듬성', await recognize(bin || geo, { psm: PSM.SPARSE }));
      }
    }
  }
  // 영문이 대부분이면 영어 전용으로 한 번 더 읽는다
  {
    const t0 = best().lines.map((l) => l.text).join(' ');
    const latin = (t0.match(/[A-Za-z]/g) || []).length, han = (t0.match(/[가-힣]/g) || []).length;
    if (latin >= 20 && latin > han * 3 && !shouldStop()) {
      onStep('영문으로 다시 읽기');
      try {
        keep('영문', await colRead(sk.canvas, 'eng'));
        if (!shouldStop()) keep('영문+이진화', await colRead(binarize(sk.canvas), 'eng'));
      } catch (e) { /* 영문 전용 읽기 실패는 무시 */ }
    }
  }
  // 줄 수가 적은 글귀는 줄 단위 읽기가 더 믿을 만하고, 줄이 많은 본문은 한 단 읽기가 낫다
  const colBest = results.filter((r) => r.mode !== 'line').reduce((a, c) => (c.q > a.q ? c : a), { q: -1, lines: [] });
  const lineBest = results.find((r) => r.mode === 'line');
  let b = colBest.q >= 0 ? colBest : best();
  if (lineBest && lineBest.lines.length) {
    const many = colBest.lines.length >= 9;
    if (many ? lineBest.q > colBest.q * 1.5 : lineBest.q >= colBest.q * 0.9) b = lineBest;
    // 같은 그림에서 한 단으로도 읽었다면, 줄마다 더 믿을 만하게 읽힌 쪽을 골라 합친다 (어떤 줄은 줄 단위가, 어떤 줄은 한 단 읽기가 더 정확하다)
    const geoCol = results.find((r) => r.onGeo && r.mode !== 'line');
    if (b === lineBest && geoCol && geoCol.lines.length) b = { ...lineBest, lines: mergeByLine(lineBest.lines, geoCol.lines) };
  }
  // 줄별 글자 크기·위치도 함께 돌려준다 (큰 글과 작은 글(화자·출처)을 나누는 데 쓴다)
  const info = b.lines.map((l) => ({ text: tidyText(l.text, true), h: l.h, y: l.y0, yb: l.yb, x0: l.x0, x1: l.x1, conf: l.conf })).filter((l) => l.text).sort((a, c) => a.y - c.y);
  return { text: b.lines.map((l) => tidyText(l.text, true)).filter(Boolean).join('\n'), lines: info, q: b.q, tries: results.map((r) => ({ label: r.label, q: Math.round(r.q) })), low: b.q < 25 };
}

// 목차·본문 사진에서 글자를 읽어 문단 형태로 돌려준다
export async function readTextBlock(canvas, opts) {
  return (await readTextBlockQ(canvas, opts)).text;
}
