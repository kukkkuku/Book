// 아주 작은 PDF 작성기: JPEG 이미지 한 장이 한 쪽. (글자는 모두 이미지로 그려 넣으므로 한글 글꼴을 PDF에 넣을 필요가 없다)
const enc = new TextEncoder();
const PAGE_W = 595.28; // A4 폭(pt)

const utf16hex = (s) => {
  let h = 'FEFF';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c > 0xffff) { const v = c - 0x10000; h += (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0'); }
    else h += c.toString(16).padStart(4, '0');
  }
  return `<${h.toUpperCase()}>`;
};

// pages: [{ jpeg: Uint8Array, w, h }]  → Blob(application/pdf)
export function buildPdf(pages, { title = '' } = {}) {
  const chunks = [];
  let len = 0;
  const offsets = [];
  const push = (data) => { const b = typeof data === 'string' ? enc.encode(data) : data; chunks.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // 1: Catalog, 2: Pages, 3: Info, 이후 페이지마다 3개 객체(Page, Content, Image)
  const first = 4;
  const pageNum = (i) => first + i * 3;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageNum(i)} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title ${utf16hex(title)} /Producer (Reading Atlas) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
  pages.forEach((p, i) => {
    const pn = pageNum(i), cn = pn + 1, im = pn + 2;
    const H = +(PAGE_W * p.h / p.w).toFixed(2);
    obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${cn} 0 R >>`);
    const content = `q ${PAGE_W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(cn, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    offsets[im] = len;
    push(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg);
    push('\nendstream\nendobj\n');
  });
  const total = first + n * 3;
  const xrefAt = len;
  let xref = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(xref + `trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}

// 이미지(PNG 등) 여러 장 → 한 장이 한 쪽인 PDF. 투명한 곳은 흰 바탕으로 채운다.
export async function imagesToPdf(blobs, { title = '', maxSide = 2400 } = {}) {
  const pages = [];
  for (const b of blobs) {
    const bm = await createImageBitmap(b);
    const k = Math.min(1, maxSide / Math.max(bm.width, bm.height));
    const w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bm, 0, 0, w, h);
    if (bm.close) bm.close();
    const jb = await new Promise((ok, no) => cv.toBlob((x) => (x ? ok(x) : no(new Error('이미지를 바꾸지 못했어요'))), 'image/jpeg', 0.92));
    pages.push({ jpeg: new Uint8Array(await jb.arrayBuffer()), w, h });
    cv.width = cv.height = 0;
  }
  return buildPdf(pages, { title });
}
