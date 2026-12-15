// 인스타그램 게시글(캡션): 「READING ATLAS. 콘텐츠 작성 가이드」 형식으로 만든다.
// 제목·도서 정보·슬로건·공통 해시태그는 늘 같은 모양으로 붙이고, 본문(핵심 메시지·생각의 연결)과 주제 해시태그는 AI가 쓴다.
import { callAI, parseJson } from './ai.js';

export const IG_SLOGAN = '읽고, 수집하고, 연결하다.\nRead. Collect. Connect.';
export const IG_TAGS = ['#독서아틀라스', '#readingatlas', '#독서기록', '#책속의문장', '#북스타그램', '#지식아카이브'];
export const postTitle = (n) => `READING ATLAS. ${String(Math.max(0, Math.floor(+n || 0))).padStart(3, '0')}`;

const lines = (a) => (Array.isArray(a) ? a : String(a || '').split('\n')).map((x) => String(x).trim()).filter(Boolean);
const tagOf = (t) => { const s = String(t || '').trim().replace(/^#+/, '').replace(/\s+/g, ''); return s ? '#' + s : ''; };

export function buildCaption({ no, core, connect, book, tags }) {
  const title = (book && book.title) || '', au = ((book && book.authors) || []).filter(Boolean).join(', ');
  const all = [...new Set([...IG_TAGS, ...(tags || []).map(tagOf).filter(Boolean)])];
  const parts = [postTitle(no), lines(core).join('\n'), lines(connect).join('\n'), [`📖 ${title}`, au ? `— ${au}` : ''].filter(Boolean).join('\n'), IG_SLOGAN, all.join(' ')];
  return parts.filter(Boolean).join('\n\n');
}

// 고른 이미지의 카드 문장(없으면 책에 모은 문장)을 AI에게 넘길 자료로
export function captionSource(book, items) {
  const fromItems = (items || []).filter((x) => x && x.meta && x.meta.text).map((x) => ({ text: x.meta.text, source: x.meta.source || '' }));
  const list = fromItems.length ? fromItems : (book.excerpts || []).slice(0, 8);
  return list.map((x) => `- ${String(x.text).replace(/\s+/g, ' ').trim()}${x.source ? ` (${x.source})` : ''}`).join('\n');
}

const SYSTEM = `당신은 독서 큐레이션 브랜드 ‘독서 아틀라스(Reading Atlas)’의 콘텐츠 에디터입니다.
브랜드 철학: 책을 통해 생각을 수집하고, 지식을 연결하며, 나만의 지식 지도를 만들어 간다.
주어진 책 정보와 책 속 문장을 바탕으로 인스타그램 캡션의 본문을 씁니다.

작성 스타일
- 감각적인 독립 출판물이나 지식 큐레이션 매거진의 문체
- 담백하고 간결하지만 생각할 거리를 남기는 글
- 감성적인 표현보다 지적이고 통찰력 있는 표현
- 책 내용을 단순히 요약하지 않고, 핵심 메시지를 일상·디자인·사회·삶 등과 자연스럽게 연결
- 과도한 감탄사, 수식어, 홍보성 문구 금지
- 짧은 문장과 적절한 줄바꿈
- 책 속 문장을 그대로 옮겨 자기 해석처럼 쓰지 않는다 (책 속 문장과 에디터의 해석을 혼동하지 않음)
- 주어진 자료에 없는 책 정보는 지어내지 않는다
- 여러 문장이 주어지면 전체를 종합해 하나의 글로 쓴다

출력: 아래 JSON 하나만.
{"core": ["핵심 메시지 2~3줄"], "connect": ["생각의 연결 2~3줄 (다른 관점이나 일상으로 확장)"], "tags": ["책의 분야와 핵심 메시지에 맞는 해시태그 3~5개 (#포함)"]}
core 와 connect 를 합쳐 4~6줄. 한 줄은 짧게(한국어 25자 안팎).`;

export async function aiCaption(cfg, book, src) {
  const user = `도서명: ${book.title || ''}\n저자: ${(book.authors || []).join(', ') || '(모름)'}\n\n책 속 문장·기록:\n${src || '(없음)'}`;
  const raw = await callAI(cfg, { system: SYSTEM, user, temperature: 0.7, maxTokens: 2048 });
  const j = parseJson(raw) || {};
  const core = lines(j.core), connect = lines(j.connect);
  if (!core.length && !connect.length) throw new Error('AI 답을 읽지 못했어요');
  return { core, connect, tags: (Array.isArray(j.tags) ? j.tags : []).slice(0, 5) };
}
