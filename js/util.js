import { ico } from './icons.js';
// 공용 유틸리티
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'icon') continue; // 선 아이콘은 글자 앞에 붙인다(아래)
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  if (attrs && attrs.icon) { n.prepend(ico(attrs.icon)); n.classList.add('has-ic'); }
  return n;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

// 짧은 문자열 해시 (자료가 바뀌었는지 비교용)
export function hashStr(s) {
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// 시드 기반 난수 (손글씨 흔들림이 같은 입력에 같은 모양이 되도록)
export function rng(seed) {
  let s = typeof seed === 'number' ? seed >>> 0 : parseInt(hashStr(String(seed)), 36) >>> 0;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasToBlob(canvas, type = 'image/png', q) {
  return new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('이미지를 만들지 못했어요'))), type, q));
}

export function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { resolve({ img, url }); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 열 수 없어요')); };
    img.src = url;
  });
}

// 사진 파일 → 캔버스 (EXIF 회전 적용, 긴 변 maxSide 로 축소)
// <img> 로 먼저 읽는다: 브라우저가 EXIF 방향을 적용해 주는 가장 호환성 좋은 경로 (iPhone 사진은 대부분 EXIF 회전 값이 있다)
export async function fileToCanvas(file, maxSide = 2000) {
  let src = null, w = 0, h = 0, revoke = null, bmp = null;
  try {
    const { img, url } = await loadImageFromBlob(file);
    try { if (img.decode) await img.decode(); } catch (e) { /* onload 로 충분 */ }
    src = img; w = img.naturalWidth; h = img.naturalHeight; revoke = url;
  } catch (e) {
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e2) { bmp = await createImageBitmap(file); }
    src = bmp; w = bmp.width; h = bmp.height;
  }
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  if (bmp && bmp.close) bmp.close();
  if (revoke) URL.revokeObjectURL(revoke);
  return c;
}

export function scaleCanvas(src, maxSide) {
  const k = Math.min(1, maxSide / Math.max(src.width, src.height));
  if (k === 1) return src;
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function rotateCanvas(src, deg, bg = '#fff') {
  const rad = (deg * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad)), cos = Math.abs(Math.cos(rad));
  const w = Math.round(src.width * cos + src.height * sin);
  const h = Math.round(src.width * sin + src.height * cos);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.rotate(rad);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

export async function makeThumb(canvasOrBitmap, side = 320) {
  const w = canvasOrBitmap.width, h = canvasOrBitmap.height;
  const k = Math.min(1, side / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvasOrBitmap, 0, 0, c.width, c.height);
  return canvasToBlob(c, 'image/jpeg', 0.8);
}

export function fmtDate(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function safeFileName(s) {
  return (s || 'book').replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'book';
}

export function loadScriptOnce(src) {
  loadScriptOnce.cache = loadScriptOnce.cache || {};
  if (loadScriptOnce.cache[src]) return loadScriptOnce.cache[src];
  loadScriptOnce.cache[src] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { delete loadScriptOnce.cache[src]; reject(new Error('스크립트를 불러오지 못했어요: ' + src)); };
    document.head.append(s);
  });
  return loadScriptOnce.cache[src];
}
