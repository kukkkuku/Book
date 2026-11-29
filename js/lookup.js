// 공개 도서 정보 조회: Google Books(키 없이도 시도, 선택적으로 개인 키 사용) + Open Library + 위키백과(선택)
import { isbn13Valid, isbn10to13, normalizeIsbn } from './isbn.js';

export class LookupError extends Error {
  constructor(source, message, status) { super(message); this.source = source; this.status = status; }
}

async function fetchJson(url, source, timeout = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) {
      let msg = `${source} 응답 ${r.status}`;
      if (r.status === 429) msg = `${source} 요청 한도에 걸렸어요(429)`;
      throw new LookupError(source, msg, r.status);
    }
    return await r.json();
  } catch (e) {
    if (e instanceof LookupError) throw e;
    if (e.name === 'AbortError') throw new LookupError(source, `${source} 응답이 늦어요`, 0);
    throw new LookupError(source, `${source}에 연결하지 못했어요`, 0);
  } finally { clearTimeout(t); }
}

const stripHtml = (s) =>
  String(s || '')
    .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

// ───────── Google Books ─────────
function fromGoogle(v) {
  const i = v.volumeInfo || {};
  const ids = (i.industryIdentifiers || []).map((x) => x.identifier);
  let isbn = '';
  for (const id of ids) { const n = normalizeIsbn(id); if (n) { isbn = n; break; } }
  let cover = (i.imageLinks && (i.imageLinks.thumbnail || i.imageLinks.smallThumbnail)) || '';
  cover = cover.replace(/^http:/, 'https:').replace('&edge=curl', '');
  return {
    source: 'google', sourceId: v.id,
    title: (i.title || '').trim(), subtitle: (i.subtitle || '').trim(),
    authors: i.authors || [], publisher: i.publisher || '',
    year: (i.publishedDate || '').slice(0, 4), isbn,
    description: stripHtml(i.description), cover, toc: [],
    lang: i.language || '', link: i.infoLink || '',
  };
}

export async function googleSearch(q, { key, max = 8, lang } = {}) {
  let url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${max}&printType=books`;
  if (lang) url += `&langRestrict=${lang}`;
  if (key) url += `&key=${encodeURIComponent(key)}`;
  const j = await fetchJson(url, 'Google Books');
  return (j.items || []).map(fromGoogle).filter((c) => c.title);
}

// ───────── Open Library ─────────
function olCover(id) { return id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : ''; }

function fromOlSearchDoc(d) {
  const isbns = (d.isbn || []).map(normalizeIsbn).filter(Boolean);
  return {
    source: 'openlibrary', sourceId: d.key,
    title: d.title || '', subtitle: d.subtitle || '',
    authors: d.author_name || [], publisher: (d.publisher || [])[0] || '',
    year: d.first_publish_year ? String(d.first_publish_year) : '',
    isbn: isbns[0] || '', isbns, description: '', cover: olCover(d.cover_i), toc: [],
    lang: (d.language || [])[0] || '', link: d.key ? `https://openlibrary.org${d.key}` : '',
  };
}

export async function olSearch(params, { max = 8 } = {}) {
  const sp = new URLSearchParams({ limit: String(max), fields: 'key,title,subtitle,author_name,first_publish_year,isbn,cover_i,publisher,language' });
  for (const [k, v] of Object.entries(params)) sp.set(k, v);
  const j = await fetchJson(`https://openlibrary.org/search.json?${sp}`, 'Open Library');
  return (j.docs || []).map(fromOlSearchDoc).filter((c) => c.title);
}

function olTocFrom(list) {
  return (list || [])
    .map((t) => ({ title: String(t.title || t.label || '').trim(), level: t.level || 0 }))
    .filter((t) => t.title);
}

// ISBN 으로 에디션 한 건: 제목·저자·출판사·표지·목차(있으면)·소개(있으면)
export async function olByIsbn(isbn) {
  const j = await fetchJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=data&format=json`, 'Open Library');
  const d = j[`ISBN:${isbn}`];
  if (!d) return null;
  const cover = (d.cover && (d.cover.large || d.cover.medium || d.cover.small)) || '';
  const book = {
    source: 'openlibrary', sourceId: d.key || '',
    title: d.title || '', subtitle: d.subtitle || '',
    authors: (d.authors || []).map((a) => a.name), publisher: ((d.publishers || [])[0] || {}).name || '',
    year: (d.publish_date || '').match(/\d{4}/)?.[0] || '', isbn,
    description: '', cover: cover.replace(/^http:/, 'https:'), toc: olTocFrom(d.table_of_contents),
    lang: '', link: d.url || '', notes: typeof d.notes === 'string' ? d.notes : (d.notes && d.notes.value) || '',
  };
  // 에디션에 저자·표지가 없으면 검색 결과(작품 단위)에서 보충하고, 작품 소개글도 찾는다
  let workKey = '';
  if (!book.authors.length || !book.cover) {
    try {
      const s = (await olSearch({ q: `isbn:${isbn}` }, { max: 3 }))[0];
      if (s) {
        if (!book.authors.length) book.authors = s.authors;
        if (!book.cover) book.cover = s.cover;
        workKey = s.sourceId || '';
        if (!book.year) book.year = s.year;
      }
    } catch (e) { /* 보충 실패는 무시 */ }
  }
  // 에디션 상세(소개 + 목차)는 별도 조회, 실패해도 기본 정보는 유지
  try {
    const det = await fetchJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=details&format=json`, 'Open Library');
    const dd = (det[`ISBN:${isbn}`] || {}).details || {};
    const desc = dd.description && (typeof dd.description === 'string' ? dd.description : dd.description.value);
    if (desc) book.description = stripHtml(desc);
    if (!book.toc.length) book.toc = olTocFrom(dd.table_of_contents);
    const wk = (dd.works && dd.works[0] && dd.works[0].key) || workKey;
    if (!book.description && wk) {
      const w = await fetchJson(`https://openlibrary.org${wk}.json`, 'Open Library');
      const wd = w.description && (typeof w.description === 'string' ? w.description : w.description.value);
      if (wd) book.description = stripHtml(wd);
    }
  } catch (e) { /* 기본 정보만 사용 */ }
  return book;
}

// ───────── 위키백과 (사용자가 확인 후 추가) ─────────
export async function wikiSearch(query, lang = 'ko') {
  const base = `https://${lang}.wikipedia.org/w/api.php`;
  const s = await fetchJson(`${base}?action=query&format=json&origin=*&list=search&srlimit=4&srsearch=${encodeURIComponent(query)}`, '위키백과');
  const hits = (s.query && s.query.search) || [];
  const out = [];
  for (const h of hits.slice(0, 3)) {
    try {
      const ex = await fetchJson(`${base}?action=query&format=json&origin=*&prop=extracts&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(h.title)}`, '위키백과');
      const page = Object.values((ex.query && ex.query.pages) || {})[0] || {};
      out.push({ lang, title: h.title, extract: (page.extract || '').trim(), url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}` });
    } catch (e) { /* 다음 후보 */ }
  }
  return out;
}

// ───────── 통합 ─────────
export async function lookupByIsbn(isbn, { googleKey } = {}) {
  const errors = [];
  let google = null, ol = null;
  await Promise.all([
    googleSearch(`isbn:${isbn}`, { key: googleKey, max: 3 }).then((r) => { google = r.find((c) => c.isbn === isbn) || r[0] || null; }).catch((e) => errors.push(e)),
    olByIsbn(isbn).then((r) => { ol = r; }).catch((e) => errors.push(e)),
  ]);
  return { book: mergeCandidates(google, ol, isbn), google, ol, errors };
}

const hasHangul = (s) => /[가-힣]/.test(s || '');
// 두 출처를 합친다: 한글 제목 우선, 목차는 Open Library 가 있을 때만
export function mergeCandidates(google, ol, isbn) {
  if (!google && !ol) return null;
  const a = google, b = ol;
  const pick = (f) => (a && a[f]) || (b && b[f]) || '';
  let title = pick('title'), subtitle = pick('subtitle');
  if (a && b && !hasHangul(a.title) && hasHangul(b.title)) { title = b.title; subtitle = b.subtitle; }
  return {
    source: [a && 'google', b && 'openlibrary'].filter(Boolean).join('+'),
    title, subtitle,
    authors: (a && a.authors.length ? a.authors : b && b.authors) || [],
    publisher: pick('publisher'), year: pick('year'), isbn: isbn || pick('isbn'),
    description: (a && a.description) || (b && b.description) || '',
    cover: pick('cover'),
    toc: (b && b.toc && b.toc.length ? b.toc : (a && a.toc)) || [],
    tocSource: b && b.toc && b.toc.length ? 'Open Library' : '',
    lang: pick('lang'),
    link: pick('link'),
    sourceNotes: [a && 'Google Books', b && 'Open Library'].filter(Boolean),
  };
}

// 제목(들)로 후보 검색
export async function searchCandidates(queries, { googleKey } = {}) {
  const errors = [];
  const results = [];
  const seenQ = new Set();
  for (const q of queries) {
    const qq = q.trim();
    if (!qq || seenQ.has(qq)) continue;
    seenQ.add(qq);
    const korean = /[가-힣]/.test(qq);
    const jobs = [
      googleSearch(`intitle:${qq}`, { key: googleKey, max: 8 }).then((r) => results.push(...r)).catch((e) => errors.push(e)),
      googleSearch(qq, { key: googleKey, max: 8 }).then((r) => results.push(...r)).catch((e) => errors.push(e)),
      olSearch({ q: qq }, { max: 6 }).then((r) => results.push(...r)).catch((e) => errors.push(e)),
    ];
    await Promise.all(jobs);
    if (results.length >= 12 && korean) break;
  }
  return { candidates: dedupe(results), errors };
}

const nk = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
export function dedupe(list) {
  const map = new Map();
  for (const c of list) {
    const key = c.isbn ? 'i' + c.isbn : 't' + nk(c.title) + '|' + nk((c.authors || [])[0]);
    const prev = map.get(key);
    if (!prev) { map.set(key, c); continue; }
    // 더 풍부한 쪽을 남긴다
    const richness = (x) => (x.description ? 2 : 0) + (x.cover ? 1 : 0) + (x.publisher ? 1 : 0) + (x.authors.length ? 1 : 0) + (hasHangul(x.title) ? 1 : 0);
    if (richness(c) > richness(prev)) map.set(key, c);
  }
  // 제목+저자가 같은데 ISBN 이 다른 판본은 하나로 접는다
  const byTitle = new Map();
  for (const c of map.values()) {
    const key = nk(c.title) + '|' + nk((c.authors || [])[0]);
    const p = byTitle.get(key);
    if (!p) byTitle.set(key, c);
    else if ((c.description ? 2 : 0) + (c.cover ? 1 : 0) > (p.description ? 2 : 0) + (p.cover ? 1 : 0)) byTitle.set(key, c);
  }
  return [...byTitle.values()];
}

// ISBN-10/13 로 들어온 값을 정리해서 돌려준다 (잘못된 값은 null)
export function parseIsbnInput(text) {
  const s = String(text || '').trim();
  const n = normalizeIsbn(s);
  return n;
}
export { isbn13Valid, isbn10to13 };
