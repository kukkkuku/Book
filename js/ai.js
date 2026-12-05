// AI 분석(선택): 사용자가 직접 넣은 무료·유료 AI 키로, 확인된 자료 안에서만 분석 내용을 만든다.
// 규칙: ① 자료에 없는 내용은 쓰지 않게 시키고 ② 항목마다 원문 인용을 받아 ③ 그 인용이 실제 자료에 있는지 앱이 글자 단위로 검사해, 근거 없는 항목은 버린다.
import { pickIcon } from './analysis.js';

export const AI_PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini (무료 한도 있음)', model: 'gemini-flash-latest', hint: 'aistudio.google.com 에서 무료 키를 만들 수 있어요' },
  { id: 'openai', name: 'OpenAI 호환 (Groq · OpenRouter · GPT · Grok 등)', model: '', hint: '주소·모델·키를 직접 넣어요 (예: https://api.groq.com/openai/v1)' },
];
export const aiReady = (cfg) => !!(cfg && cfg.key && cfg.key.trim() && (cfg.provider !== 'openai' || (cfg.baseUrl && cfg.model)));
export const aiName = (cfg) => (cfg.provider === 'openai' ? (cfg.model || 'OpenAI 호환') : 'Gemini');

// ── 호출 ──
function explain(status, body, provider) {
  const t = String(body || '').slice(0, 160).replace(/\s+/g, ' ');
  if (status === 400 && /API key|api_key|invalid/i.test(t)) return '키가 올바르지 않아요. 키를 다시 확인해 주세요';
  if (status === 401 || status === 403) return '키가 올바르지 않거나 이 서비스를 쓸 권한이 없어요';
  if (status === 404) return '모델 이름을 찾을 수 없어요. 모델 칸을 확인해 주세요';
  if (status === 429) return '무료 사용 한도를 넘었어요. 잠시 뒤에 다시 시도하거나 다른 서비스를 써 보세요';
  if (status >= 500) return '서비스 쪽 문제예요. 잠시 뒤에 다시 시도해 주세요';
  return `요청이 거절됐어요 (${status}) ${t}`;
}
async function post(url, init, provider) {
  let r;
  try { r = await fetch(url, init); } catch (e) {
    throw new Error(navigator.onLine === false ? '인터넷에 연결돼 있지 않아요' : '이 서비스에 브라우저에서 직접 연결하지 못했어요(연결 또는 브라우저 접근 허용 문제). 다른 서비스를 써 보세요');
  }
  if (!r.ok) { const body = await r.text().catch(() => ''); const err = new Error(explain(r.status, body, provider)); err.status = r.status; throw err; }
  return r.json();
}

export async function callAI(cfg, { system, user, temperature = 0.2, maxTokens = 8192 }) {
  if (cfg.provider === 'openai') {
    const base = String(cfg.baseUrl || '').replace(/\/+$/, '');
    const body = (json) => JSON.stringify({ model: cfg.model, temperature, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) });
    const head = { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key.trim()}` };
    let j;
    try { j = await post(`${base}/chat/completions`, { method: 'POST', headers: head, body: body(true) }, 'openai'); } catch (e) { if (e.status === 400 || e.status === 422) j = await post(`${base}/chat/completions`, { method: 'POST', headers: head, body: body(false) }, 'openai'); else throw e; }
    const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (!c) throw new Error('AI가 빈 답을 보냈어요');
    return c;
  }
  const models = [...new Set([cfg.model || AI_PROVIDERS[0].model, 'gemini-2.5-flash'])];
  let lastErr = null;
  for (const m of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cfg.key.trim())}`;
    // 생각(thinking)하는 모델은 생각에 출력 한도를 써 버려 답이 비는 일이 있다: 한도를 넉넉히 잡고, 그래도 비면 생각을 끄고 한 번 더 부른다
    const ask = async (noThinking) => {
      const gen = { temperature, maxOutputTokens: Math.max(maxTokens, 4096), responseMimeType: 'application/json', ...(noThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}) };
      const j = await post(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen }) }, 'gemini');
      const cand = j.candidates && j.candidates[0];
      const text = cand && cand.content && cand.content.parts ? cand.content.parts.map((p) => p.text || '').join('') : '';
      return { text, reason: (cand && cand.finishReason) || (j.promptFeedback && j.promptFeedback.blockReason) || '' };
    };
    try {
      let r = await ask(false);
      if (!r.text.trim() && /MAX_TOKENS|OTHER|^$/.test(r.reason)) { try { r = await ask(true); } catch (e2) { /* 이 모델은 생각을 끌 수 없음: 아래 오류로 */ } }
      if (!r.text.trim()) throw new Error(/SAFETY|BLOCK|PROHIBITED/.test(r.reason) ? '안전 필터에 걸려 답을 받지 못했어요' : `AI가 빈 답을 보냈어요${r.reason ? ` (${r.reason})` : ''}. 모델 칸을 gemini-2.5-flash 로 바꿔 보세요`);
      return r.text;
    } catch (e) { lastErr = e; if (e.status !== 404) throw e; }
  }
  throw lastErr;
}

export function parseJson(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('AI 답을 읽지 못했어요');
  return JSON.parse(t.slice(a, b + 1));
}

export async function testAI(cfg) {
  const t = await callAI(cfg, { system: 'JSON으로만 답한다.', user: '{"ok": true} 를 그대로 돌려줘.', maxTokens: 1024 });
  parseJson(t);
  return true;
}

// ── 자료(근거 후보)를 번호 붙은 조각으로 모은다 ──
const norm = (s) => String(s || '').replace(/[\s"'“”‘’`.,!?;:·…\-—()[\]{}<>《》〈〉「」『』]/g, '').toLowerCase();
const MAX = { page: 9000, user: 4000, desc: 3000, wiki: 1500, toc: 1500 };
export function collectPassages(book) {
  const out = [];
  let used = { page: 0, user: 0, desc: 0, wiki: 0, toc: 0 };
  const add = (src, label, text) => {
    const t = String(text || '').trim();
    if (!t) return;
    const room = MAX[src] - used[src];
    if (room <= 80) return;
    const cut = t.slice(0, room); used[src] += cut.length;
    out.push({ id: `S${out.length + 1}`, src, label, text: cut });
  };
  (book.pages || []).forEach((p, i) => add('page', `내가 찍은 페이지 ${i + 1}`, p.text));
  add('user', '내 메모·발췌', book.notes);
  add('desc', '책 소개글', book.description);
  (book.wiki || []).forEach((w) => add('wiki', `위키백과 ${w.title || ''}`, w.extract));
  if ((book.toc || []).length) add('toc', '목차', book.toc.map((t) => t.raw || t.title).join('\n'));
  return out;
}
// 인용이 자료 조각 안에 실제로 있는지 (공백·문장부호 차이는 무시) → 어느 조각인지 돌려준다
export function locateQuote(quote, passages) {
  const q = norm(quote);
  if (q.length < 8) return null;
  for (const p of passages) if (norm(p.text).includes(q)) return p;
  return null;
}

const SYSTEM = `너는 독서 노트 정리 도우미다. 아래 [자료] 안에 실제로 있는 내용만 쓴다. 자료에 없는 사실·해석·책 지식은 절대 덧붙이지 않는다.
모든 항목에는 "evidence"를 반드시 넣는다: [자료]에서 그대로 복사한 문장이나 구절(8자 이상, 100자 이내, 한 글자도 바꾸지 않는다).
근거를 댈 수 없는 항목은 만들지 않는다. 항목 수는 요청한 범위보다 적어도 된다. 한국어로 쓰고, 반드시 JSON 한 덩어리로만 답한다.`;

const SPECS = {
  themes: { min: 2, ask: `{"message": {"text": "이 책(자료)의 중심 메시지 한두 문장, 100자 이내", "evidence": "자료에서 복사한 구절"}, "themes": [{"label": "주제 이름(2~6단어)", "text": "그 주제를 자료에 근거해 설명한 한 문장, 70자 이내", "evidence": "자료에서 복사한 구절"}]}  — themes는 3~5개` },
  visualnote: { min: 2, ask: `{"scenes": [{"tag": "장면 이름(2~5단어)", "text": "자료 속 한 장면·핵심 순간을 한 문장으로, 60자 이내", "evidence": "자료에서 복사한 구절"}]}  — scenes는 3~4개, 자료의 흐름 순서대로` },
  mentalmodel: { min: 2, ask: `{"concepts": [{"name": "개념 이름(2~5단어)", "text": "자료에 나온 그 개념의 뜻이나 쓰임, 80자 이내", "evidence": "자료에서 복사한 구절"}], "questions": ["독자가 자기 상황에 적용해 보는 구체적인 질문 3개 (자료의 개념과 직접 이어져야 하고, 점수 매기기 같은 틀에 박힌 질문은 금지)"]}  — concepts는 3~4개` },
  mindmap: { min: 3, ask: `{"center_question": "이 자료가 던지는 질문 한 줄, 50자 이내", "branches": [{"heading": "갈래 이름(2~5단어)", "note": "자료에 근거한 짧은 설명, 44자 이내", "evidence": "자료에서 복사한 구절"}]}  — branches는 4개` },
};

function prompt(type, book, passages) {
  const mats = passages.map((p) => `[${p.id}] (${p.label})\n${p.text}`).join('\n\n');
  return `책: ${book.title}${book.authors && book.authors.length ? ` / ${book.authors.join(', ')}` : ''}\n\n[자료]\n${mats}\n\n[요청]\n아래 JSON 모양으로만 답해라.\n${SPECS[type].ask}`;
}

const SRC_ORDER = ['page', 'user', 'desc', 'wiki', 'toc'];
// AI 답에서 근거가 확인되는 항목만 남겨 분석 모델(기존 그림 그리기가 쓰는 모양)로 만든다
export function modelFromAI(type, book, raw, passages, base) {
  const used = new Set();
  const icon = (text, i) => { const n = pickIcon(text, i, used); used.add(n); return n; };
  const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const keep = (arr) => (Array.isArray(arr) ? arr : []).map((x) => ({ x, p: x && locateQuote(x.evidence, passages) })).filter((o) => o.p);
  const dropped = { n: 0 };
  const count = (arr) => { dropped.n += (Array.isArray(arr) ? arr.length : 0) - keep(arr).length; };
  let model = null;
  if (type === 'themes') {
    const ts = keep(raw.themes); count(raw.themes);
    const msg = raw.message && locateQuote(raw.message.evidence, passages) ? raw.message : null;
    if (raw.message && !msg) dropped.n++;
    if (ts.length >= SPECS.themes.min) model = { ...base, message: { text: clip((msg || ts[0].x).text, 150), src: (msg ? locateQuote(msg.evidence, passages) : ts[0].p).src },
      themes: ts.slice(0, 5).map((o, i) => ({ label: clip(o.x.label, 14), text: clip(o.x.text, 86), src: o.p.src, icon: icon((o.x.label || '') + (o.x.text || ''), i), evidence: clip(o.x.evidence, 100) })), heroIcon: pickIcon((ts[0].x.label || book.title), 0) };
  } else if (type === 'visualnote') {
    const ss = keep(raw.scenes); count(raw.scenes);
    if (ss.length >= SPECS.visualnote.min) model = { ...base, scenes: ss.slice(0, 4).map((o, i) => ({ n: i + 1, text: clip(o.x.text, 72), tag: clip(o.x.tag, 14), src: o.p.src, icon: icon((o.x.tag || '') + (o.x.text || ''), i), evidence: clip(o.x.evidence, 100) })) };
  } else if (type === 'mentalmodel') {
    const cs = keep(raw.concepts); count(raw.concepts);
    const qs = (Array.isArray(raw.questions) ? raw.questions : []).map((q) => clip(q, 80)).filter((q) => q.length >= 10).slice(0, 3);
    if (cs.length >= SPECS.mentalmodel.min && qs.length >= 2) {
      const concepts = cs.slice(0, 4).map((o, i) => ({ name: clip(o.x.name, 14), evidence: clip(o.x.text || o.x.evidence, 90), quote: clip(o.x.evidence, 100), src: o.p.src, pos: i, icon: icon((o.x.name || '') + (o.x.text || ''), i) }));
      model = { ...base, concepts, ordered: concepts, questions: qs };
    }
  } else if (type === 'mindmap') {
    const bs = keep(raw.branches); count(raw.branches);
    if (bs.length >= SPECS.mindmap.min) model = { ...base, branches: bs.slice(0, 4).map((o, i) => ({ heading: clip(o.x.heading, 14), note: clip(o.x.note, 46), src: o.p.src, icon: icon((o.x.heading || '') + (o.x.note || ''), i), evidence: clip(o.x.evidence, 100) })), question: clip(raw.center_question, 56) || `${bs[0].x.heading}, 오늘 하나만 바꾼다면 무엇일까?` };
  }
  return { model, dropped: dropped.n };
}

// 분석 한 장을 AI로 만든다. base: 규칙 기반 buildModel 이 돌려준 공통 정보(제목·근거 라벨 등)
export async function buildModelAI(type, book, cfg, base, { onStep = () => {} } = {}) {
  const passages = collectPassages(book);
  if (!passages.length) throw new Error('분석에 쓸 자료가 없어요');
  onStep('AI에게 자료를 보내는 중…');
  const text = await callAI(cfg, { system: SYSTEM, user: prompt(type, book, passages) });
  onStep('근거 인용을 확인하는 중…');
  let raw;
  try { raw = parseJson(text); } catch (e) { throw new Error('AI 답을 읽지 못했어요. 다시 시도해 주세요'); }
  const { model, dropped } = modelFromAI(type, book, raw, passages, { ...base, basis: `${base.basis || ''} · AI 정리(원문 인용 확인)`.replace(/^ · /, ''), ai: true });
  if (!model) { const e = new Error(`AI가 자료에서 근거를 찾아 쓴 항목이 부족해요${dropped ? ` (근거가 확인되지 않아 ${dropped}개 제외)` : ''}. 책 안의 내용을 더 넣어 주세요`); e.insufficient = true; throw e; }
  model.droppedCount = dropped;
  return model;
}
