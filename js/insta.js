// 인스타그램으로 보내기: 카드뉴스(여러 장)를 스토리·피드 이미지 묶음이나 릴스 영상으로 만들어 공유 시트로 넘긴다.
// 인스타그램 계정에 직접 올리는 일(로그인·게시 API)은 서버와 Meta 앱 승인이 필요해서, 아이폰의 공유 시트(Instagram 선택)를 쓴다.
import { newCanvas, fontOf, FONT_UI, fitText, drawLines } from './draw.js';
import { canvasToBlob } from './util.js';
import { ensureFonts } from './render.js';
import { renderCardNews } from './cardnews.js';
import { renderDeckCard, RATIO_H } from './deckcard.js';

export const IG_FORMATS = [
  { id: 'story', name: '스토리', sub: '9:16', w: 1080, h: 1920 },
  { id: 'feed', name: '피드', sub: '4:5', w: 1080, h: 1350 },
  { id: 'feed34', name: '피드', sub: '3:4', w: 1080, h: 1440 },
  { id: 'square', name: '피드', sub: '1:1', w: 1080, h: 1080 },
  { id: 'reel', name: '릴스', sub: '9:16 영상', w: 1080, h: 1920 },
];

// 카드뉴스는 여백을 붙이지 않고 새 비율에 맞춰 글과 배경을 다시 그린다. 다시 그릴 수 없거나(예전 카드) 글이 잘리면 null
async function redrawCard(book, it, w, h) {
  const m = it.meta || {}, s = m.style;
  if (it.kind === 'card' && m.from === 'deck' && m.deck && m.deck.kind !== 'cover') { // 묶음 카드: 새 비율에 맞는 안전 영역으로 다시 그린다
    try {
      const r = Object.keys(RATIO_H).sort((a, b) => Math.abs(300 / RATIO_H[a] - w / h) - Math.abs(300 / RATIO_H[b] - w / h))[0];
      const img = m.deck.bgk === 'photo' && it.bg instanceof Blob ? await createImageBitmap(it.bg) : null;
      return renderDeckCard({ ...m.deck, ratio: r, img, bgk: img ? 'photo' : m.deck.bgk === 'photo' ? 'flat' : m.deck.bgk }, [w, h]);
    } catch (e) { return null; }
  }
  if (it.kind !== 'card' || !s || !String(m.text || '').trim()) return null;
  try {
    const { photo, usePhoto, ...style } = s;
    if (usePhoto && !(it.bg instanceof Blob)) return null;
    const c = await renderCardNews(book, m.text, { ...style, source: m.source || '', size: [w, h], photo: usePhoto ? { ...photo, img: await createImageBitmap(it.bg) } : undefined });
    return c.__truncated ? null : c;
  } catch (e) { return null; }
}

export const cleanHandle = (s) => String(s || '').trim().replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 30);

// 사진을 아주 작게 줄였다가 크게 늘려 흐린 배경을 만든다 (캔버스 blur 필터를 지원하지 않는 브라우저에서도 같은 모양)
function blurBackground(g, bmp, w, h) {
  const k = Math.max(w / bmp.width, h / bmp.height);
  const sw = Math.max(8, Math.round(w / 22)), sh = Math.max(8, Math.round(h / 22));
  const small = newCanvas(sw, sh), sg = small.getContext('2d');
  sg.imageSmoothingQuality = 'high';
  sg.drawImage(bmp, (sw - bmp.width * k * (sw / w)) / 2, (sh - bmp.height * k * (sh / h)) / 2, bmp.width * k * (sw / w), bmp.height * k * (sh / h));
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(0, 0, w, h);
}

// item(책에 담긴 이미지) 한 장을 인스타그램 크기 한 장으로 만든다. 스토리·릴스는 위아래 인터페이스가 가리지 않도록 안전한 영역 안에 놓는다.
// fill: 사진을 여백 없이 꽉 채운다(가장자리가 잘린다)
export async function renderSlide(item, { w, h, handle = '', book = {}, fill = false, cover = null }) {
  await ensureFonts();
  if (item.kind === 'cover' && cover && cover.style) return renderCoverSlide(item, { w, h, handle, book, ...cover });
  const same = item.w && item.h && Math.abs(item.w / item.h - w / h) < 0.02;
  const bmp = (!same && await redrawCard(book, item, w, h)) || await createImageBitmap(item.blob);
  const c = newCanvas(w, h), g = c.getContext('2d');
  const tall = h / w > 1.6;
  const whole = Math.abs(bmp.width / bmp.height - w / h) < 0.02 && (!tall || item.kind === 'card'); // 이미 이 비율인 이미지는 그대로 쓴다
  const area = tall && !whole && !fill ? { x: 44, y: 210, w: w - 88, h: h - 210 - 300 } : { x: 0, y: 0, w, h };
  const fillsWhole = whole || fill;
  if (!fillsWhole) blurBackground(g, bmp, w, h);
  const k = Math[fillsWhole ? 'max' : 'min'](area.w / bmp.width, area.h / bmp.height);
  const dw = Math.round(bmp.width * k), dh = Math.round(bmp.height * k);
  const dx = Math.round(area.x + (area.w - dw) / 2), dy = Math.round(area.y + (area.h - dh) / 2);
  g.save();
  if (!fillsWhole) {
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
    g.fillStyle = '#000'; g.beginPath(); g.roundRect ? g.roundRect(dx, dy, dw, dh, 28) : g.rect(dx, dy, dw, dh); g.fill();
    g.shadowColor = 'transparent';
    g.beginPath(); g.roundRect ? g.roundRect(dx, dy, dw, dh, 28) : g.rect(dx, dy, dw, dh); g.clip();
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, dx, dy, dw, dh);
  g.restore();
  if (bmp.close) bmp.close();
  if (handle) {
    g.save();
    g.font = fontOf(tall ? 40 : 30, 700, FONT_UI); g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 10;
    g.fillStyle = 'rgba(255,255,255,.95)';
    if (tall) { g.textAlign = 'center'; g.fillText('@' + handle, w / 2, fillsWhole ? h - 40 : h - 190); } else { g.textAlign = 'right'; g.fillText('@' + handle, w - 36, h - 34); }
    g.restore();
  }
  return c;
}

export async function slideFile(canvas, name) {
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
  return new File([blob], name, { type: 'image/jpeg' });
}

// 영상 형식 고르기: 인스타그램은 MP4(H.264)를 잘 받는다. 아이폰 사파리는 mp4로 녹화되고, 그 밖의 브라우저는 webm으로 만들어진다.
export function pickVideoType() {
  if (typeof MediaRecorder === 'undefined') return null;
  const opts = [['video/mp4;codecs=avc1.42E01E', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm']];
  for (const [mime, ext] of opts) if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return { mime: '', ext: 'webm' };
}

// 슬라이드(캔버스) 여러 장을 한 장씩 보여 주며 부드럽게 넘어가는 영상으로 녹화한다 (녹화는 실제 시간만큼 걸린다)
export async function buildReel(slides, { perSlide = 3000, fade = 450, fps = 30, onProgress = () => {}, shouldStop = () => false } = {}) {
  const type = pickVideoType();
  if (!type || !slides.length) throw new Error('이 브라우저는 영상 만들기를 지원하지 않아요');
  const W = slides[0].width, H = slides[0].height;
  const canvas = newCanvas(W, H), g = canvas.getContext('2d');
  if (!canvas.captureStream) throw new Error('이 브라우저는 영상 만들기를 지원하지 않아요');
  g.drawImage(slides[0], 0, 0);
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { ...(type.mime ? { mimeType: type.mime } : {}), videoBitsPerSecond: 8000000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  rec.start(250);
  const total = slides.length * perSlide, t0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const t = performance.now() - t0;
      if (shouldStop() || t >= total) return resolve();
      const i = Math.min(slides.length - 1, Math.floor(t / perSlide)), within = t - i * perSlide;
      g.globalAlpha = 1; g.drawImage(slides[i], 0, 0);
      if (i < slides.length - 1 && within > perSlide - fade) { g.globalAlpha = (within - (perSlide - fade)) / fade; g.drawImage(slides[i + 1], 0, 0); g.globalAlpha = 1; }
      onProgress(Math.min(1, t / total));
      setTimeout(tick, 1000 / fps);
    };
    tick();
  });
  g.globalAlpha = 1; g.drawImage(slides[slides.length - 1], 0, 0);
  await new Promise((r) => setTimeout(r, 250));
  if (rec.state !== 'inactive') rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  const blob = new Blob(chunks, { type: type.mime ? type.mime.split(';')[0] : 'video/webm' });
  return { blob, ext: type.ext, mime: blob.type };
}

// 공유 시트(아이폰: Instagram 선택)로 넘기고, 지원하지 않으면 파일로 내려받는다. 반드시 사용자가 누른 직후에 불러야 한다.
export async function shareFiles(files, { title = '', text = '' } = {}) {
  if (navigator.canShare && navigator.canShare({ files })) {
    await navigator.share({ files, title, text });
    return 'shared';
  }
  for (const f of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    await new Promise((r) => setTimeout(r, 350));
  }
  return 'downloaded';
}

// ── 책 표지 꾸미기: 색 배경 위에 책을 놓은 모양 ──
// style 'mock': 단색 배경 + 그림자 진 책 / 'title': 위에 《제목》, 가운데 책, 아래 한 줄 문장
// bg: '' 이면 표지 색을 연하게 깐다. 아니면 '#rrggbb'
export const COVER_STYLES = [['', '그대로'], ['mock', '색 배경'], ['title', '제목 + 문장']];
export const COVER_BGS = ['#a3161c', '#1f2a44', '#c3bfdf', '#e9e2d3', '#2b2b2b', '#cfd8c6', '#f2c9b8'];
const rgbOf = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const n = m ? parseInt(m[1], 16) : 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c) => `rgb(${c.join(',')})`;
const lumOf = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
// 표지의 대표 색: 아주 작게 줄여 채도가 있는 칸 위주로 평균을 낸다
function coverColor(bmp) {
  const s = newCanvas(24, 24), g = s.getContext('2d'); g.drawImage(bmp, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data; let r = 0, gg = 0, b = 0, n = 0, r2 = 0, g2 = 0, b2 = 0, n2 = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    r2 += d[i]; g2 += d[i + 1]; b2 += d[i + 2]; n2++;
    if (mx - mn > 28 && mx > 40) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  }
  return n > 20 ? [r / n, gg / n, b / n].map(Math.round) : [r2 / n2, g2 / n2, b2 / n2].map(Math.round);
}
async function renderCoverSlide(item, { w, h, handle, book, style, bg, line }) {
  const bmp = await createImageBitmap(item.blob);
  const c = newCanvas(w, h), g = c.getContext('2d');
  const tone = coverColor(bmp);
  const back = bg ? rgbOf(bg) : mixRgb(tone, [255, 255, 255], 0.62);
  const light = lumOf(back) > 0.6;
  const ink = light ? css(mixRgb(bg ? back : tone, [20, 20, 30], bg ? 0.78 : 0.45)) : 'rgba(255,255,255,.94)';
  g.fillStyle = css(back); g.fillRect(0, 0, w, h);
  // 종이 질감처럼 아주 옅은 빛 (가운데가 조금 밝다)
  const rad = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.75);
  rad.addColorStop(0, 'rgba(255,255,255,.10)'); rad.addColorStop(1, 'rgba(0,0,0,.10)'); g.fillStyle = rad; g.fillRect(0, 0, w, h);
  const tall = h / w > 1.6, safeTop = tall ? 230 : 70, safeBot = tall ? 330 : 80;
  let top = safeTop, bottom = h - safeBot;
  const titled = style === 'title';
  if (titled) {
    const title = `《${book.title || ''}》`;
    const lay = fitText(g, title, { maxW: w * 0.8, maxH: h * 0.16, size: Math.round(w * 0.066), min: 34, weight: 800, lh: 1.32, maxLines: 3 });
    const ty = top + (tall ? 40 : 20);
    drawLines(g, lay, w / 2, ty, { align: 'center', color: ink, weight: 800 });
    top = ty + lay.h + Math.round(h * 0.045);
    const ln = String(line || '').trim();
    if (ln) {
      const ll = fitText(g, ln, { maxW: w * 0.78, maxH: h * 0.13, size: Math.round(w * 0.04), min: 26, weight: 500, lh: 1.5, maxLines: 3, keepLines: true });
      const ly = bottom - ll.h - (tall ? 10 : 20);
      drawLines(g, ll, w / 2, ly, { align: 'center', color: ink, weight: 500 });
      bottom = ly - Math.round(h * 0.045);
    } else bottom -= Math.round(h * 0.03);
  }
  // 책: 남은 자리 안에서 가장 크게 (너무 크지 않게 폭 58% 까지)
  const room = { w: w * (titled ? 0.5 : 0.58), h: (bottom - top) * (titled ? 1 : 0.84) };
  const k = Math.min(room.w / bmp.width, room.h / bmp.height);
  const bw = Math.round(bmp.width * k), bh = Math.round(bmp.height * k);
  const bx = Math.round((w - bw) / 2), by = Math.round(top + (bottom - top - bh) / 2);
  g.save();
  g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = Math.round(w * 0.045); g.shadowOffsetX = Math.round(w * 0.012); g.shadowOffsetY = Math.round(w * 0.022);
  g.fillStyle = '#000'; g.fillRect(bx, by, bw, bh);
  g.restore();
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, bx, by, bw, bh);
  // 책등 쪽 접힌 자국과 가장자리 빛: 평면 사진이 아니라 책처럼 보이게
  const sp = g.createLinearGradient(bx, 0, bx + bw * 0.06, 0);
  sp.addColorStop(0, 'rgba(0,0,0,.22)'); sp.addColorStop(0.35, 'rgba(255,255,255,.14)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sp; g.fillRect(bx, by, bw * 0.06, bh);
  g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1.5; g.strokeRect(bx + 0.75, by + 0.75, bw - 1.5, bh - 1.5);
  if (bmp.close) bmp.close();
  if (handle) {
    g.font = fontOf(tall ? 36 : 28, 700, FONT_UI); g.textBaseline = 'alphabetic'; g.fillStyle = light ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.75)';
    if (tall) { g.textAlign = 'center'; g.fillText('@' + handle, w / 2, h - 190); } else { g.textAlign = 'right'; g.fillText('@' + handle, w - 36, h - 34); }
  }
  return c;
}
