// AI 인사이트 만들기: 앱은 AI를 부르지 않는다. 분석 요청 글을 만들어 주고(사용자가 ChatGPT · Claude에 붙여넣음),
// 받아 온 JSON을 읽어 검사한 뒤 책에 쌓아 둔다. 가져올 때마다 하나씩 더하고 예전 결과는 덮어쓰지 않는다.
// 책 기록의 insights 칸: [{ id, at, from, schemaVersion, book, summary, keywords, items: [{ id, ai, edit, del }] }]
//   ai: AI가 준 그대로(정리만), edit: 사용자가 고친 칸만(없으면 null), del: 목록에서 지움(AI 원문은 남겨 둔다)
import * as DB from './db.js';
import { uid } from './util.js';

export const SCHEMA_VERSION = '1.0';
export const CATEGORIES = ['핵심 메시지', '디자인 및 UX', '브랜딩', '비즈니스 및 전략', '리더십 및 조직', '창의성', '일상생활', '삶과 가치관', '사색과 질문'];
export const FIELDS = ['category', 'title', 'headline', 'interpretation', 'application', 'question', 'caption'];
export const AI_LINKS = [{ id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/' }, { id: 'claude', name: 'Claude', url: 'https://claude.ai/new' }];
export const CAP_SLOGAN = '읽고, 수집하고, 연결하다.\nRead. Collect. Connect.';
export const CAP_TAGS = ['#독서아틀라스', '#readingatlas', '#독서기록', '#지식아카이브'];
const LONG_QUOTE = 200; // 이보다 긴 책 속 문장은 공개 게시 전에 한 번 더 보게 한다

const str = (v, max = 2000) => (v == null ? '' : String(v)).replace(/\r\n?/g, '\n').trim().slice(0, max);
const authorsOf = (b) => (Array.isArray(b.authors) ? b.authors : [b.authors || b.author || '']).map((x) => String(x || '').trim()).filter(Boolean);
const tagOf = (t) => { const s = String(t || '').trim().replace(/^#+/, '').replace(/[\s,]+/g, ''); return s ? '#' + s : ''; };
const normTitle = (s) => String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

/** 이 책에서 AI에 함께 보낼 책장 사진: 찍은 페이지 · 추가한 사진 */
export const pagePhotos = (items) => (items || []).filter((x) => (x.kind === 'page' || x.kind === 'photo') && x.blob instanceof Blob && x.blob.size);

// 요청 글에 함께 넣을 책 페이지 글: 사진에서 읽어 둔 글자(meta.ocrText). 한 장 · 전체 길이를 넘으면 자른다
const PAGE_MAX = 2400, PAGES_MAX = 36000;
export function pageTextsOf(items) {
  let left = PAGES_MAX; const out = [];
  (items || []).forEach((x) => {
    const t = String((x && x.meta && x.meta.ocrText) || '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    // 그림 · 풍경 사진은 글자 인식이 한두 글자짜리 조각만 잔뜩 내놓는다: 낱말다운 낱말(한글 2자 · 영문 3자 이상)이 글의 절반을 넘을 때만 책 페이지 글로 본다
    let good = 0, all = 0;
    for (const w of t.split(/\s+/)) {
      if (!w) continue;
      all += w.length;
      if ((w.match(/[가-힣ぁ-ヿ一-鿿]/g) || []).length >= 2 || (w.match(/[A-Za-z]/g) || []).length >= 3) good += w.length;
    }
    if (all < 16 || good / all < 0.5 || left <= 0) return;
    const cut = t.slice(0, Math.min(PAGE_MAX, left)); left -= cut.length; out.push(cut);
  });
  return out;
}
// ── 1. 분석 요청 글 ──
export function buildPrompt(book, { photos = 0, excerpts = [], pages = [] } = {}) { // pages: 책 페이지에서 읽은 글(있으면 사진 대신 이 글을 보낸다)
  const au = authorsOf(book), seen = pages.length ? '(글에서 확인)' : '(사진에서 확인)';
  const info = [
    `도서명: ${book.title || seen}${book.subtitle ? ` — ${book.subtitle}` : ''}`,
    `저자: ${au.join(', ') || seen}`,
    book.translator ? `옮긴이: ${book.translator}` : '',
    `출판사: ${book.publisher || seen}`,
    book.year ? `출간: ${book.year}` : '',
    book.isbn ? `ISBN: ${book.isbn}` : '',
    pages.length ? `책 페이지 글: ${pages.length}장 (아래 [책 페이지 글])` : photos ? `첨부한 책 페이지 사진: ${photos}장` : '첨부한 책 페이지 사진: 이 대화에 올린 사진',
  ].filter(Boolean).join('\n');
  const ex = (excerpts || []).slice(0, 12).map((x) => `- ${str(x.text, 400).replace(/\s+/g, ' ')}${x.source ? ` (${str(x.source, 60)})` : ''}`).join('\n');
  const example = {
    schemaVersion: SCHEMA_VERSION,
    book: { title: '', author: '', translator: '', publisher: '', pages: [pages.length ? '글에서 확인되는 쪽수' : '사진 속 쪽수'] },
    insights: [{ id: 'i1', category: '디자인 및 UX', title: '', headline: '', interpretation: '', question: '', quote: { text: '', page: '' }, hashtags: ['#'] }], // 요약 · 적용 · 캡션 칸은 묻지 않는다: 답이 길어지기만 하고 게시글 · 카드에는 안 쓴다
  };
  const pg = pages.map((t, i) => `(${i + 1}번째 장)\n${t}`).join('\n\n');
  return `당신은 ${pages.length ? '아래 책 페이지 글을' : '첨부한 책 페이지를'} 분석하는 독서 콘텐츠 에디터이자, 디자인과 비즈니스 인사이트 큐레이터입니다.

[책 정보]
${info}
${ex ? `\n[내가 발췌해 둔 문장]\n${ex}\n` : ''}${pg ? `\n[책 페이지 글] 책을 찍은 사진에서 글자를 읽어 낸 것입니다. 오탈자와 줄바꿈 오류가 있을 수 있으니 문맥으로 바로잡아 읽으세요.\n${pg}\n` : ''}
[원칙]
- 단순히 요약하지 마세요.
- 독립적인 해석을 제시하되, 그 해석을 저자의 주장으로 돌리지 마세요.
- 경험이나 책 정보를 지어내지 마세요. ${pages.length ? '위 글과 정보' : '사진과 위 정보'}에서 확인되지 않는 칸은 비워 두세요.
- 인용은 최소한으로 하고, 인용과 해석을 분명히 나누세요.

[관점]
아래에서 3개만 골라, 관점마다 인사이트를 하나씩 쓰세요.
${CATEGORIES.join(' · ')}

[문체]
디자인 매거진의 에디토리얼 문체. 짧은 문장.

[길이] 인스타그램 게시글과 카드에 그대로 들어갈 글입니다. 아래 길이를 넘기지 마세요. 짧을수록 좋습니다.

[항목 설명]
- category: 위 관점 이름 그대로
- title: 10자 안팎의 제목
- headline: 카드 첫 줄이 될 한 문장. 30자 안팎
- interpretation: 에디터의 해석 딱 한 문장. 50자 안팎 (저자의 말이 아님)
- question: 독자에게 남기는 짧은 질문 하나. 30자 안팎
- quote: 근거가 된 책 속 문장 하나(한 문장을 넘기지 않게)와 쪽수. 없으면 빈칸
- hashtags: 주제 해시태그 3개

[출력]
아래 모양의 JSON만 보내세요. 마크다운, 코드 블록, 설명은 넣지 마세요.
${JSON.stringify(example, null, 2)}`;
}

// ── 2. 받아 온 답 읽기 · 검사 ──
/** 코드 블록 표시(```)와 앞뒤 설명을 걷어 내고 JSON 덩어리만 꺼낸다 */
export function stripFences(text) {
  let t = String(text || '').replace(/^\uFEFF/, '').trim();
  const fence = t.match(/```(?:json|JSON)?\s*\n?([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return t;
}

/** 읽기 + 검사. { ok, data, errors: [...], warnings: [...] } */
export function parseInsights(text, book = null) {
  const errors = [], warnings = [];
  const raw = stripFences(text);
  if (!raw) return { ok: false, errors: ['붙여넣은 내용이 비어 있어요'], warnings };
  let j;
  try { j = JSON.parse(raw); } catch (e) {
    try { j = JSON.parse(raw.replace(/,\s*([}\]])/g, '$1')); } catch (e2) { j = undefined; } // 끝에 남은 쉼표만 고쳐 한 번 더
  }
  if (j === undefined) {
    return { ok: false, errors: ['JSON 모양이 아니에요. AI 답의 처음 { 부터 마지막 } 까지 모두 복사했는지 확인해 주세요'], warnings };
  }
  if (Array.isArray(j)) j = { insights: j };
  if (!j || typeof j !== 'object') return { ok: false, errors: ['JSON 모양이 아니에요'], warnings };
  if (!Array.isArray(j.insights) || !j.insights.length) return { ok: false, errors: ['insights(인사이트 목록)가 없어요'], warnings };
  if (j.schemaVersion && String(j.schemaVersion) !== SCHEMA_VERSION) warnings.push(`형식 버전이 ${j.schemaVersion} 이에요 (앱은 ${SCHEMA_VERSION}). 읽을 수 있는 칸만 가져와요`);
  const jb = j.book && typeof j.book === 'object' ? j.book : {};
  const bk = { title: str(jb.title, 200), author: str(Array.isArray(jb.author) ? jb.author.join(', ') : jb.author, 200), translator: str(jb.translator, 200), publisher: str(jb.publisher, 200), pages: (Array.isArray(jb.pages) ? jb.pages : jb.pages ? [jb.pages] : []).map((p) => str(p, 20)).filter(Boolean).slice(0, 200) };
  if (book && bk.title && book.title && normTitle(bk.title) !== normTitle(book.title) && !normTitle(bk.title).includes(normTitle(book.title)) && !normTitle(book.title).includes(normTitle(bk.title))) warnings.push(`AI 답의 책 제목(「${bk.title}」)이 이 책(「${book.title}」)과 달라요`);
  const seen = new Set();
  const list = [];
  j.insights.slice(0, 30).forEach((x, n) => {
    if (!x || typeof x !== 'object') return;
    const q = x.quote && typeof x.quote === 'object' ? x.quote : { text: typeof x.quote === 'string' ? x.quote : '', page: '' };
    const it = {
      category: str(x.category, 40), title: str(x.title, 120), headline: str(x.headline, 300), interpretation: str(x.interpretation), application: str(x.application), question: str(x.question, 400),
      quote: { text: str(q.text, 1200), page: str(q.page, 30) }, caption: str(x.caption, 3000),
      hashtags: [...new Set((Array.isArray(x.hashtags) ? x.hashtags : String(x.hashtags || '').split(/[\s,]+/)).map(tagOf).filter(Boolean))].slice(0, 10),
    };
    const no = n + 1;
    if (!it.headline && !it.title && !it.interpretation) { warnings.push(`${no}번 인사이트는 내용이 비어 있어 뺐어요`); return; }
    if (!it.headline) it.headline = it.title || it.interpretation.split(/(?<=[.!?。])\s/)[0];
    if (it.category && !CATEGORIES.includes(it.category)) warnings.push(`${no}번 관점 「${it.category}」은 정해진 목록에 없어요`);
    if (!it.question) warnings.push(`${no}번 인사이트에 질문이 비어 있어요`);
    if (it.quote.text && !it.quote.page) warnings.push(`${no}번 인용에 쪽수가 없어요`);
    if (it.quote.text.length > LONG_QUOTE) warnings.push(`${no}번 인용이 길어요 (${it.quote.text.length}자)`);
    let id = str(x.id, 40) || 'i' + no;
    while (seen.has(id)) id += '_';
    seen.add(id);
    list.push({ id, ...it });
  });
  if (!list.length) return { ok: false, errors: ['읽을 수 있는 인사이트가 없어요'], warnings };
  return { ok: true, errors, warnings, data: { schemaVersion: str(j.schemaVersion, 10) || SCHEMA_VERSION, book: bk, summary: str(j.summary, 3000), keywords: (Array.isArray(j.keywords) ? j.keywords : []).map((k) => str(k, 40)).filter(Boolean).slice(0, 20), insights: list } };
}

// ── 3. 저장 (책 기록의 insights 칸에 하나씩 더한다) ──
export const importsOf = (book) => (Array.isArray(book && book.insights) ? book.insights : []);
export const viewOf = (x) => ({ ...x.ai, ...(x.edit || {}), quote: x.ai.quote, edited: !!(x.edit && Object.keys(x.edit).length) });
export const liveCount = (book) => importsOf(book).reduce((n, imp) => n + imp.items.filter((x) => !x.del).length, 0);

export async function addImport(bookId, data, from = '') {
  const b = await DB.getBook(bookId);
  if (!b) throw new Error('책을 찾을 수 없어요');
  const imp = { id: uid(), at: Date.now(), from, schemaVersion: data.schemaVersion, book: data.book, summary: data.summary, keywords: data.keywords,
    items: data.insights.map(({ id, ...ai }) => ({ id: id + '-' + uid().slice(0, 6), ai: { id, ...ai }, edit: null, del: false })) };
  b.insights = [...importsOf(b), imp];
  await DB.putBook(b);
  return imp;
}
async function patchItem(bookId, impId, itemId, fn) {
  const b = await DB.getBook(bookId);
  if (!b) throw new Error('책을 찾을 수 없어요');
  b.insights = importsOf(b).map((imp) => (imp.id !== impId ? imp : { ...imp, items: imp.items.map((x) => (x.id === itemId ? fn({ ...x }) : x)) }));
  await DB.putBook(b);
  return b;
}
/** 고친 칸만 따로 담는다. AI 원문과 같아진 칸은 빼서, 다 되돌리면 edit 가 null 이 된다 */
export function saveEdit(bookId, impId, itemId, fields) {
  return patchItem(bookId, impId, itemId, (x) => {
    const e = { ...(x.edit || {}) };
    for (const k of FIELDS) if (k in fields) { const v = str(fields[k], 3000); if (v === (x.ai[k] || '')) delete e[k]; else e[k] = v; }
    x.edit = Object.keys(e).length ? e : null; x.at = Date.now();
    return x;
  });
}
export const revertEdit = (bookId, impId, itemId) => patchItem(bookId, impId, itemId, (x) => ({ ...x, edit: null }));
export const setDeleted = (bookId, impId, itemId, del) => patchItem(bookId, impId, itemId, (x) => ({ ...x, del: !!del }));

// ── 4. 카드뉴스 · 캡션 ──
export const cardKey = (impId, itemId) => `ins:${impId}:${itemId}`;
/** 카드 편집기에 넘길 카드: 큰 글은 헤드라인 + 해석. 아래 줄은 인사이트임을 밝혀 책 속 문장(저자의 말)과 섞이지 않게 */
export function insightCard(imp, x) {
  const v = viewOf(x);
  return { key: cardKey(imp.id, x.id), kind: 'quote', text: [v.headline, v.interpretation].filter(Boolean).join('\n\n'), source: v.category ? `인사이트 · ${v.category}` : '인사이트' };
}
/** 카드 페이지(meta.key) → 그 인사이트 */
export function findByKey(book, key) {
  const m = /^ins:([^:]+):(.+)$/.exec(String(key || ''));
  if (!m) return null;
  const imp = importsOf(book).find((i) => i.id === m[1]);
  const x = imp && imp.items.find((y) => y.id === m[2]);
  return x ? { imp, x } : null;
}

const pagesText = (list) => { const ps = [...new Set(list.map((v) => v.quote && v.quote.page).filter(Boolean).map((p) => String(p).replace(/^p\.?\s*/i, '')))]; return ps.length ? 'p.' + ps.join(', ') : ''; };
/** 정해진 캡션 모양. 여러 인사이트를 고르면 본문을 차례로 잇고, 질문은 마지막 것 하나 */
export function buildInsightCaption(book, views) {
  const vs = (views || []).filter(Boolean);
  if (!vs.length) return '';
  const title = vs[0].title && vs[0].title !== vs[0].headline ? vs[0].title : ''; // 제목이 없으면 첫 줄을 두 번 쓰지 않는다
  const one = (t) => { const x = str(t).trim(), m = x.match(/^[\s\S]*?[.!?。…](?=\s|$)/); return (m ? m[0] : x).trim(); }; // 게시글에는 해석의 첫 문장만 (길게 받은 답도 짧게)
  const body = vs.map((v) => [v.headline, one(v.interpretation)].filter(Boolean).join('\n')).join('\n\n');
  const q = [...vs].reverse().find((v) => v.question);
  const src = [authorsOf(book).join(', '), book.publisher || '', pagesText(vs)].filter(Boolean).join(' · ');
  const tags = [...new Set([...CAP_TAGS, ...vs.flatMap((v) => v.hashtags || []).map(tagOf).filter(Boolean)])];
  return ['READING ATLAS.', title, body, q ? q.question : '', [`📖 ${book.title || ''}`, src ? `— ${src}` : ''].filter(Boolean).join('\n'), CAP_SLOGAN, tags.join(' ')].filter(Boolean).join('\n\n');
}
/** 인스타로 보낼 이미지 중 인사이트 카드가 있으면 그 인사이트들로 캡션을 만든다 (없으면 null) */
export function captionForItems(book, items) {
  const vs = [];
  for (const it of items || []) { const f = it && it.kind === 'card' && findByKey(book, it.meta && it.meta.key); if (f) vs.push(viewOf(f.x)); }
  return vs.length ? buildInsightCaption(book, vs) : null;
}

// ── 5. 올리기 전 점검 (정해진 규칙으로만 본다. 저작권 · 법률 판단이 아님) ──
export function shareCheck(book, items) {
  const out = [];
  const pages = (items || []).filter((x) => x.kind === 'page' || x.kind === 'photo');
  if (pages.length) out.push({ lv: 'warn', id: 'pages', text: `책장을 찍은 사진이 ${pages.length}장 들어 있어요. 책 본문이 그대로 보이는 사진은 공개 게시에 조심하세요.` });
  const quotes = (items || []).filter((x) => x.kind === 'card' && x.meta && !String(x.meta.key || '').startsWith('ins:') && !['cover', 'end', 'intro'].includes(x.meta.key) && str(x.meta.text));
  const long = quotes.filter((x) => str(x.meta.text).length > LONG_QUOTE);
  if (long.length) out.push({ lv: 'warn', id: 'long', text: `책 속 문장이 긴 카드가 ${long.length}장 있어요 (${LONG_QUOTE}자 넘음).` });
  const total = quotes.reduce((n, x) => n + str(x.meta.text).length, 0);
  if (quotes.length > 1 && total > 600) out.push({ lv: 'warn', id: 'total', text: `책 속 문장이 모두 ${total}자예요. 인용은 짧게 두는 편이 좋아요.` });
  const noSrc = quotes.filter((x) => !str(x.meta.source));
  if (noSrc.length) out.push({ lv: 'warn', id: 'nosrc', text: `쪽수나 출처가 없는 문장 카드가 ${noSrc.length}장 있어요.` });
  const miss = [!book.title && '도서명', !authorsOf(book).length && '저자', !book.publisher && '출판사'].filter(Boolean);
  if (miss.length) out.push({ lv: 'warn', id: 'book', text: `책 정보에서 비어 있는 칸: ${miss.join(' · ')}. 캡션 출처에서 빠져요.` });
  else out.push({ lv: 'ok', id: 'book', text: '캡션에 도서명 · 저자 · 출판사가 들어가요.' });
  if (quotes.length && !noSrc.length) out.push({ lv: 'ok', id: 'src', text: '문장 카드마다 출처가 적혀 있어요.' });
  if (!pages.length) out.push({ lv: 'ok', id: 'nopages', text: '책장 사진은 없어요.' });
  return out;
}

// ── 6. 일반 글로 받은 답 → 캡션 (JSON이 아닐 때). 이미 READING ATLAS. 형식이면 그대로 ──
export function textCaption(book, text) {
  const t = str(text, 5000);
  if (!t) return '';
  if (/^READING ATLAS\./i.test(t)) return t;
  const src = [authorsOf(book).join(', '), book.publisher || ''].filter(Boolean).join(' · ');
  const tags = CAP_TAGS.filter((x) => !t.includes(x));
  return ['READING ATLAS.', t, [`📖 ${book.title || ''}`, src ? `— ${src}` : ''].filter(Boolean).join('\n'), CAP_SLOGAN, tags.join(' ')].filter(Boolean).join('\n\n');
}
/** 같은 답을 두 번 적용해도 결과가 둘로 쌓이지 않게: 같은 글(hash)로 가져온 결과가 있으면 그것을 쓴다 */
export async function addImportOnce(bookId, data, hash, from = '') {
  const b = await DB.getBook(bookId);
  const hit = importsOf(b).find((i) => i.hash && i.hash === hash);
  if (hit) return hit;
  const imp = await addImport(bookId, data, from);
  const b2 = await DB.getBook(bookId);
  b2.insights = importsOf(b2).map((i) => (i.id === imp.id ? { ...i, hash } : i));
  await DB.putBook(b2);
  return { ...imp, hash };
}

// ── 7. 인스타 게시글 작업 임시 저장: ChatGPT · Claude로 갔다가 앱이 다시 시작돼도 이어서 연다 (이 기기에만 · 이틀 뒤 버림) ──
const DRAFT_TTL = 2 * 86400000;
export async function saveDraft(d) { try { await DB.setMeta('igDraft', { ...d, at: Date.now() }); } catch (e) { /* 저장 공간 부족 등: 이어 열기만 안 된다 */ } }
export async function saveDraftFiles(files) {
  try { await DB.setMeta('igDraftFiles', await Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, buf: await f.arrayBuffer() })))); } catch (e) { /* 위와 같음 */ }
}
export async function loadDraft() {
  const d = await DB.getMeta('igDraft', null);
  if (!d || !d.bookId || Date.now() - (d.at || 0) > DRAFT_TTL) return null;
  if (d.pre) return { ...d, files: [] }; // 이미지를 만들기 전(보낼 이미지 고르는 화면)에 AI에 다녀온 경우
  const fs = (await DB.getMeta('igDraftFiles', null)) || [];
  const files = fs.filter((x) => x && x.buf instanceof ArrayBuffer && x.buf.byteLength).map((x) => new File([x.buf], x.name, { type: x.type }));
  return files.length ? { ...d, files } : null;
}
export async function clearDraft() { try { await DB.setMeta('igDraft', null); await DB.setMeta('igDraftFiles', null); } catch (e) { /* 무시 */ } }

// ── 6. AI에게 묻기: 질문을 고른 AI 앱으로 보내고, 받은 답을 글 그대로 책에 적어 둔다 (book.aiNotes. 지우지 않고 쌓는다) ──
// mark: 아이콘에 쓰는 글자. url(t): 그 AI의 새 대화 주소(t 가 있으면 질문을 미리 채운다). share 는 아이폰 공유 창으로 보낸다
const qs = (t) => (t ? `?q=${encodeURIComponent(t)}` : '');
// 맨 앞이 기본: 아이폰 공유 창으로 보내면 고른 AI 앱에 질문이 바로 들어간다(영어 서재와 같은 방식).
// 나머지는 그 AI를 바로 열기만 한다: 앱이 주소의 질문을 받지 않을 수 있어 붙여넣어야 한다
export const ASK_AIS = [
  { id: 'share', name: '공유 창', mark: 'AI', url: null, note: '질문이 바로 들어가요' },
  { id: 'claude', name: 'Claude', mark: 'C', url: (t) => `https://claude.ai/new${qs(t)}`, note: '열고 붙여넣기' },
  { id: 'chatgpt', name: 'ChatGPT', mark: 'GPT', url: (t) => `https://chatgpt.com/${qs(t)}`, note: '열고 붙여넣기' },
  { id: 'gemini', name: 'Gemini', mark: 'Gem', url: () => 'https://gemini.google.com/app', note: '열고 붙여넣기' },
];
export const ASK_QS = [
  { id: 'insight', label: '핵심 인사이트', ask: '이 글에서 얻을 수 있는 핵심 인사이트 3가지를 써 주세요. 하나에 한 문장(50자 안팎). 저자의 말을 옮기지 말고 당신의 해석을 쓰세요.' },
  { id: 'summary', label: '요약', ask: '이 글을 3~5문장으로 짧게 요약해 주세요.' },
  { id: 'question', label: '생각할 질문', ask: '이 글을 읽고 스스로에게 던져 볼 질문 3개를 써 주세요. 하나에 한 문장.' },
];
/** AI에게 보낼 글. pages: 책 페이지에서 읽은 글 */
export function buildAsk(book, { pages = [], excerpts = [], question = '' } = {}) {
  const au = authorsOf(book);
  const info = [`도서명: ${book.title || '(모름)'}${book.subtitle ? ` — ${book.subtitle}` : ''}`, au.length ? `저자: ${au.join(', ')}` : '', book.publisher ? `출판사: ${book.publisher}` : ''].filter(Boolean).join('\n');
  const ex = (excerpts || []).slice(0, 12).map((x) => `- ${str(x.text, 400).replace(/\s+/g, ' ')}`).join('\n');
  const pg = pages.map((t, i) => (pages.length > 1 ? `(${i + 1}번째 장)\n${t}` : t)).join('\n\n');
  return `책을 읽다가 궁금한 게 생겼어요.

[책 정보]
${info}
${ex ? `\n[내가 발췌해 둔 문장]\n${ex}\n` : ''}${pg ? `\n[책 페이지 글] 책을 찍은 사진에서 글자를 읽어 낸 것이라 오탈자가 있을 수 있어요. 문맥으로 바로잡아 읽어 주세요.\n${pg}\n` : ''}
[질문]
${str(question, 1000)}

[답하는 법]
- 한국어로, 짧게 답해 주세요.
- 한 문장을 한 줄에 쓰고, 머리말 · 맺음말 · 마크다운 기호(#, *, 표) 없이 답만 써 주세요.
- ${pg ? '위 글에 없는 내용을 지어내지 마세요.' : '책 페이지 글이 없으니 아는 범위에서 답하고, 확실하지 않으면 모른다고 해 주세요.'}`;
}
export const notesOf = (book) => (Array.isArray(book && book.aiNotes) ? book.aiNotes : []);
export const liveNotes = (book) => notesOf(book).filter((x) => !x.del);
export async function addNote(bookId, { text, q = '', ask = '', ai = '', pages = 0 }) {
  const b = await DB.getBook(bookId);
  if (!b) throw new Error('책을 찾을 수 없어요');
  const note = { id: uid(), at: Date.now(), q: str(q, 60), ask: str(ask, 1000), ai: str(ai, 20), pages: Number(pages) || 0, text: str(text, 20000), del: false };
  b.aiNotes = [...notesOf(b), note];
  await DB.putBook(b);
  return note;
}
export async function setNoteDeleted(bookId, id, del) {
  const b = await DB.getBook(bookId);
  if (!b) throw new Error('책을 찾을 수 없어요');
  b.aiNotes = notesOf(b).map((x) => (x.id === id ? { ...x, del: !!del } : x));
  await DB.putBook(b);
}
/** 답을 카드로 고를 수 있게 문장(줄)으로 나눈다: 목록 기호 · 굵게 기호는 떼고, 긴 줄은 문장으로 다시 나눈다 */
export function noteLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/\n+/)) {
    const line = raw.replace(/^\s*(?:#{1,6}\s+|[-*•·]\s+|\d{1,2}[.)]\s+|>\s+)/, '').replace(/\*\*|__|`/g, '').trim();
    if (line.length < 2 || /^[-=_*\s]+$/.test(line)) continue;
    if (line.length <= 140) { out.push(line); continue; }
    for (const s of line.split(/(?<=[.!?。…])\s+/)) if (s.trim().length >= 2) out.push(s.trim());
  }
  return out;
}
/** 답의 한 문장 → 카드 편집기에 넘길 카드 (아래 줄에는 책 제목 · 저자만. 「AI · …」 표시는 넣지 않는다) */
export const noteCard = (note, line, n) => ({ key: `ins:n${note.id}:${n}`, kind: 'quote', text: line, source: '' });
/** 내 생각을 적은 페이지 (카드로 만든다. 아래 줄에는 책 제목 · 저자만. 「내 생각」 표시는 넣지 않는다) */
export const thoughtCard = (text) => ({ key: `ins:me:${uid()}`, kind: 'quote', text: str(text, 3000), source: '' });
