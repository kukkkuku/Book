// 한 권에 모인 자료(책 정보·소개·목차·메모·찍은 페이지 글자·분석 이미지·사진)를 PDF 한 파일로 묶는다.
import { buildPdf } from './pdf.js';
import { newCanvas, rr, wrapLines, fontOf, FONT_UI } from './draw.js';
import { canvasToBlob, fmtDate } from './util.js';
import { reflowOcr } from './textproc.js';
import { CMD_BY_ID } from './analysis.js';
import { bookColors } from './themes.js';

const PW = 1190, PH = 1684; // 정보 쪽(A4 비율)
const MARGIN = 90;
export const DEFAULT_COLOR = '#2d4a5b';

const KIND = { cover: '표지', analysis: '분석', page: '촬영 페이지', photo: '추가한 사진', barcode: '바코드 사진', card: '카드뉴스' };
export const itemCaption = (it) => (it.kind === 'analysis' ? `분석 · ${(CMD_BY_ID[it.analysisType] || {}).name || ''}` : KIND[it.kind] || '이미지');

// 긴 글이 여러 쪽에 걸쳐 흘러가는 "정보 쪽"을 그린다
class Flow {
  constructor(book, total) {
    this.book = book; this.pages = []; this.total = total; this.newPage(true);
  }
  newPage(first = false) {
    const c = newCanvas(PW, PH), g = c.getContext('2d');
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, PW, PH);
    this.c = c; this.g = g; this.y = MARGIN;
    if (first) this.header(); else { this.band(g, 0, 0, PW, 16); this.y = MARGIN - 10; }
    this.pages.push(c);
  }
  colors() { return bookColors(this.book) || { c1: DEFAULT_COLOR, c2: '', accent: DEFAULT_COLOR, light: false }; }
  color() { return this.colors().accent; }
  band(g, x, y, w, h) { const k = this.colors(); const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, k.c1); gr.addColorStop(1, k.c2 || k.c1); g.fillStyle = gr; g.fillRect(x, y, w, h); }
  header() {
    const { g, book } = this;
    const k = this.colors();
    this.band(g, 0, 0, PW, 330);
    const ink = k.light ? '#26231d' : '#fff', inkSoft = k.light ? 'rgba(38,35,29,.75)' : 'rgba(255,255,255,.75)', inkSub = k.light ? 'rgba(38,35,29,.85)' : 'rgba(255,255,255,.88)';
    g.fillStyle = ink; g.textBaseline = 'top'; g.textAlign = 'left';
    g.font = fontOf(24, 700); g.fillStyle = inkSoft; g.fillText('독서 아틀라스 · 한 권 정리', MARGIN, 60);
    g.fillStyle = ink;
    let size = 70, lines;
    for (; size >= 40; size -= 2) { g.font = fontOf(size, 800); lines = wrapLines(g, book.title || '제목 없음', PW - MARGIN * 2); if (lines.length <= 2) break; }
    lines = lines.slice(0, 2);
    lines.forEach((l, i) => g.fillText(l, MARGIN, 110 + i * size * 1.15));
    g.font = fontOf(30, 500); g.fillStyle = inkSub;
    const sub = [(book.authors || []).join(', '), book.publisher, book.year].filter(Boolean).join(' · ');
    if (sub) g.fillText(sub, MARGIN, 110 + lines.length * size * 1.15 + 18);
    this.y = 390;
  }
  need(h) { if (this.y + h > PH - 110) this.newPage(); }
  heading(text) {
    this.need(110);
    const { g } = this;
    g.fillStyle = this.color(); g.font = fontOf(36, 800); g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(text, MARGIN, this.y);
    g.fillRect(MARGIN, this.y + 52, 70, 5);
    this.y += 82;
  }
  paragraph(text, { size = 28, color = '#2b2b2b', gap = 14, weight = 500, indent = 0 } = {}) {
    const { g } = this;
    g.font = fontOf(size, weight);
    const lh = size * 1.55;
    for (const para of String(text).split('\n')) {
      const lines = wrapLines(g, para.trim() === '' ? ' ' : para, PW - MARGIN * 2 - indent);
      for (const l of lines) {
        this.need(lh);
        this.g.font = fontOf(size, weight); this.g.fillStyle = color; this.g.textAlign = 'left'; this.g.textBaseline = 'top';
        this.g.fillText(l, MARGIN + indent, this.y);
        this.y += lh;
      }
    }
    this.y += gap;
  }
  kv(rows) {
    for (const [k, v] of rows) {
      if (!v) continue;
      this.need(44);
      const { g } = this;
      g.font = fontOf(26, 700); g.fillStyle = '#7a7466'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(k, MARGIN, this.y + 3);
      g.font = fontOf(28, 500); g.fillStyle = '#2b2b2b';
      const lines = wrapLines(g, String(v), PW - MARGIN * 2 - 210);
      lines.forEach((l, i) => { this.need(42); g.font = fontOf(28, 500); g.fillStyle = '#2b2b2b'; g.fillText(l, MARGIN + 210, this.y + i * 42); });
      this.y += Math.max(1, lines.length) * 42 + 4;
    }
    this.y += 16;
  }
  finish() {
    this.pages.forEach((c, i) => {
      const g = c.getContext('2d');
      g.font = fontOf(22, 500); g.fillStyle = '#9a9384'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      g.fillText(`${this.book.title || ''} · 정리 ${i + 1}/${this.pages.length}`.slice(0, 60), MARGIN, PH - 50);
      g.textAlign = 'right'; g.fillText(`독서 아틀라스 · ${fmtDate(Date.now())}`, PW - MARGIN, PH - 50);
    });
    return this.pages;
  }
}

// 책 정보 쪽들
export function renderInfoPages(book, items) {
  const f = new Flow(book);
  const count = (k) => items.filter((x) => x.kind === k).length;
  f.heading('책 정보');
  f.kv([
    ['제목', [book.title, book.subtitle].filter(Boolean).join(' : ')],
    ['저자', (book.authors || []).join(', ')],
    ['출판사', book.publisher],
    ['출판 연도', book.year],
    ['ISBN', book.isbn],
    ['보관한 이미지', `${items.length}장 (표지 ${count('cover')} · 분석 ${count('analysis')} · 사진 ${count('photo') + count('page') + count('barcode')})`],
    ['정보 출처', (book.sources || []).join(', ')],
  ]);
  if ((book.description || '').trim()) { f.heading('책 소개'); f.paragraph(book.description.trim()); }
  if ((book.toc || []).length) {
    f.heading(`목차${book.tocSource ? ` (${book.tocSource})` : ''}`);
    for (const t of book.toc) f.paragraph(t.raw || [t.label, t.title].filter(Boolean).join(' '), { gap: 4, indent: t.level ? 40 : 0, weight: t.level ? 500 : 700, size: 28 });
    f.y += 10;
  }
  if ((book.notes || '').trim()) { f.heading('내 메모'); f.paragraph(book.notes.trim()); }
  for (const w of book.wiki || []) { f.heading(`위키백과 · ${w.title}`); f.paragraph((w.extract || '').slice(0, 1500)); }
  if ((book.excerpts || []).length) {
    f.heading('발췌한 문장');
    book.excerpts.forEach((x, i) => f.paragraph(`${i + 1}. ${x.text}${x.source ? `\n— ${x.source}` : ''}`, { gap: 12 }));
  }
  const photos = items.filter((x) => ['photo', 'page', 'barcode'].includes(x.kind));
  const withText = photos.map((x, i) => ({ x, i, text: reflowOcr((x.meta && x.meta.ocrText) || '') })).filter((p) => p.text);
  if (withText.length) {
    f.heading('찍은 페이지에서 읽은 글자');
    f.paragraph('사진에서 자동으로 읽은 글자예요. 틀린 글자가 있을 수 있어요.', { size: 24, color: '#8a8472', gap: 18 });
    for (const p of withText) {
      f.paragraph(`사진 ${p.i + 1} · ${itemCaption(p.x)}`, { size: 26, weight: 800, color: f.color(), gap: 6 });
      f.paragraph(p.text, { gap: 22 });
    }
  }
  const an = items.filter((x) => x.kind === 'analysis');
  if (an.length) {
    f.heading('만든 분석');
    for (const a of an) f.paragraph(`${itemCaption(a)}${a.meta && a.meta.basis ? ' — 근거: ' + a.meta.basis : ''}`, { gap: 8 });
  }
  return f.finish();
}

async function toJpegPage(blob, caption, colors) {
  const bmp = await createImageBitmap(blob);
  const W = 1600, strip = 78;
  const h = Math.round((bmp.height * W) / bmp.width);
  const c = newCanvas(W, h + strip), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, h + strip);
  const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, (colors && colors.c1) || DEFAULT_COLOR); gr.addColorStop(1, (colors && (colors.c2 || colors.c1)) || DEFAULT_COLOR);
  g.fillStyle = gr; g.fillRect(0, 0, W, strip);
  g.fillStyle = colors && colors.light ? '#26231d' : '#fff'; g.font = fontOf(34, 700); g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText(caption, 36, strip / 2 + 2);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, strip, W, h);
  if (bmp.close) bmp.close();
  return { c, jpeg: new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.86)).arrayBuffer()), w: c.width, h: c.height };
}

// onProgress(text): 진행 상황 문구
export async function exportBookPdf(book, items, onProgress = () => {}) {
  onProgress('책 정보 쪽을 만드는 중…');
  const info = renderInfoPages(book, items);
  const pages = [];
  for (const c of info) {
    pages.push({ jpeg: new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()), w: c.width, h: c.height });
  }
  let skipped = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    onProgress(`이미지 ${i + 1} / ${items.length} 담는 중…`);
    try {
      if (!(it.blob instanceof Blob) || !it.blob.size) throw new Error('empty');
      const p = await toJpegPage(it.blob, `${i + 1} / ${items.length} · ${itemCaption(it)}`, bookColors(book));
      pages.push(p);
    } catch (e) { skipped++; }
  }
  onProgress('PDF로 묶는 중…');
  const blob = buildPdf(pages, { title: book.title || '독서 아틀라스' });
  return { blob, pages: pages.length, infoPages: info.length, skipped };
}
