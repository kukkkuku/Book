// AI 인사이트 화면: ① 요청 글 복사 · 책장 사진 보내기 · AI 열기 · 답 붙여넣기 ② 미리 보고 저장 ③ 골라서 카드뉴스 · 캡션
// 앱의 창(openSheet) · 알림 · 카드 편집기는 app.js 가 setInsightDeps 로 넘겨 준다.
import { el, fmtDate, safeFileName } from './util.js';
import * as DB from './db.js';
import * as I from './insight.js';

let D = null;
/** { openSheet, closeSheet, toast, deckSheet(bookId, cards), shareFiles, onChange(bookId) } */
export function setInsightDeps(d) { D = d; }
let lastFrom = ''; // 마지막으로 연 AI (가져온 결과에 적어 둔다)

const copyText = async (t, msg) => { try { await navigator.clipboard.writeText(t); D.toast(msg); return true; } catch (e) { D.toast('복사하지 못했어요'); return false; } };
const fromName = (id) => (I.AI_LINKS.find((a) => a.id === id) || {}).name || '';
const step = (n, t) => el('div', { class: 'ins-step' }, el('b', { text: String(n) }), el('span', { text: t }));
const tag = (t, cls = '') => el('span', { class: 'ins-tag' + (cls ? ' ' + cls : ''), text: t });

// ───────── ① 첫 화면 ─────────
export async function insightSheet(bookId) {
  const book = await DB.getBook(bookId);
  if (!book) return;
  const photos = I.pagePhotos(await DB.listItems(bookId));
  const exN = (book.excerpts || []).length;
  const prompt = I.buildPrompt(book, { photos: photos.length, excerpts: book.excerpts || [] });
  const au = (Array.isArray(book.authors) ? book.authors : []).filter(Boolean).join(', ');
  const pre = el('pre', { class: 'ins-prompt', hidden: true, text: prompt });
  const status = el('p', { class: 'hint ins-err', 'aria-live': 'polite', hidden: true });
  const ta = el('textarea', { class: 'ins-paste', placeholder: '또는 여기에 AI 답을 붙여넣고 「읽기」를 눌러 주세요', 'aria-label': 'AI 답 붙여넣기', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' });
  const fileIn = el('input', { type: 'file', accept: 'application/json,.json,.txt,text/plain', hidden: true, onchange: async () => {
    const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
    if (f) read(await f.text().catch(() => ''));
  } });
  const read = (text) => {
    const r = I.parseInsights(text, book);
    if (!r.ok) { status.hidden = false; status.textContent = r.errors.join(' · '); return; }
    previewSheet(bookId, r);
  };
  const imps = I.importsOf(book).slice().reverse();
  D.openSheet([
    el('h2', { text: 'AI 인사이트' }),
    el('p', { class: 'hint', text: '앱이 분석 요청 글을 만들어요. ChatGPT나 Claude에 책장 사진과 함께 붙여넣고, 받은 답을 여기에 다시 넣어 주세요.' }),
    step(1, '요청 글 복사'),
    el('div', { class: 'ins-box' }, el('b', { text: `《${book.title || '제목 없음'}》` }), au ? ` ${au}` : '', book.publisher ? ` · ${book.publisher}` : '',
      el('small', { text: `책장 사진 ${photos.length}장 · 발췌한 문장 ${exN}개` })),
    el('div', { class: 'row' },
      el('button', { class: 'btn accent', style: 'flex:1', icon: 'copy', text: '요청 글 복사', onclick: () => copyText(prompt, '요청 글을 복사했어요. AI 대화창에 붙여넣으세요') }),
      photos.length ? el('button', { class: 'btn sub', style: 'flex:1', icon: 'share', text: '책장 사진 보내기', onclick: () => photoSheet(bookId) }) : null),
    el('button', { class: 'ins-link', text: '요청 글 보기', onclick: (e) => { pre.hidden = !pre.hidden; e.currentTarget.textContent = pre.hidden ? '요청 글 보기' : '요청 글 접기'; } }), pre,
    step(2, 'AI 열기'),
    el('div', { class: 'row' }, ...I.AI_LINKS.map((a) => el('a', { class: 'btn sub', style: 'flex:1', href: a.url, target: '_blank', rel: 'noopener', text: `${a.name} 열기`, onclick: () => { lastFrom = a.id; } }))),
    el('p', { class: 'hint', style: 'margin-top:6px', text: '새 대화에 사진을 올리고 요청 글을 붙여넣어 보내요. 답이 오면 답 전체를 복사해 오세요.' }),
    step(3, '받은 답 넣기'),
    el('div', { class: 'row' },
      el('button', { class: 'btn accent', style: 'flex:1.6', text: '복사한 답 붙여넣기', onclick: async () => {
        let t = '';
        try { t = await navigator.clipboard.readText(); } catch (e) { t = ''; }
        if (!String(t || '').trim()) { status.hidden = false; status.textContent = '복사한 글을 읽지 못했어요. 아래 칸을 길게 눌러 붙여넣어 주세요.'; ta.focus(); return; }
        read(t);
      } }),
      el('button', { class: 'btn sub', style: 'flex:1', text: '파일', onclick: () => fileIn.click() })),
    ta, fileIn,
    el('div', { class: 'row', style: 'margin-top:8px' }, el('button', { class: 'btn sub', style: 'flex:1', text: '읽기', onclick: () => read(ta.value) })),
    status,
    imps.length ? el('h3', { class: 'menu-h', text: '가져온 결과 (지우지 않고 쌓여요)' }) : null,
    ...imps.map((imp) => {
      const n = imp.items.filter((x) => !x.del).length;
      return el('button', { class: 'ins-row', onclick: () => pickSheet(bookId, imp.id) },
        el('span', { text: [fmtDate(imp.at), fromName(imp.from)].filter(Boolean).join(' · ') }), el('em', { text: `인사이트 ${n}개 ›` }));
    }),
  ]);
}

// 책장 사진 고르기 → 공유 창(사진 저장 · AI 앱으로 보내기)
async function photoSheet(bookId) {
  const book = await DB.getBook(bookId);
  const photos = I.pagePhotos(await DB.listItems(bookId));
  const MAX = 20;
  const sel = new Set(photos.slice(0, MAX).map((x) => x.id));
  const urls = [];
  const count = el('p', { class: 'hint', style: 'margin:8px 0' });
  const go = el('button', { class: 'btn accent', style: 'flex:1', icon: 'share' });
  const tiles = photos.map((it, i) => {
    const u = URL.createObjectURL(it.thumb instanceof Blob && it.thumb.size ? it.thumb : it.blob); urls.push(u);
    return el('button', { class: 'ig-tile', 'data-id': it.id, onclick: () => { sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); draw(); } }, el('img', { src: u, alt: '' }), el('span', { class: 'ig-n' }), el('small', { text: `${i + 1}` }));
  });
  const draw = () => {
    for (const t of tiles) { const on = sel.has(t.dataset.id); t.classList.toggle('on', on); t.setAttribute('aria-pressed', String(on)); t.querySelector('.ig-n').textContent = on ? '✓' : ''; }
    count.textContent = sel.size ? `${sel.size}장 골랐어요` : '보낼 사진을 골라 주세요';
    go.disabled = !sel.size; go.lastChild.textContent = sel.size ? `${sel.size}장 보내기` : '보내기';
  };
  go.append(document.createTextNode(''));
  go.onclick = async () => {
    const files = photos.filter((x) => sel.has(x.id)).map((x, i) => new File([x.blob], `${safeFileName(book.title || 'book')}-${String(i + 1).padStart(2, '0')}.jpg`, { type: x.blob.type || 'image/jpeg' }));
    try { await D.shareFiles(files, { title: book.title || '' }); } catch (e) { if (e.name !== 'AbortError') D.toast('보내지 못했어요: ' + (e.message || e)); }
  };
  draw();
  D.openSheet([
    el('h2', { text: '책장 사진 보내기' }),
    el('p', { class: 'hint', text: '공유 창에서 「이미지 저장」을 누른 뒤 AI 대화창에 올리거나, AI 앱을 바로 골라요. 한 번에 올릴 수 있는 장수는 AI마다 달라서, 많으면 나눠 보내세요.' }),
    el('div', { class: 'ig-grid' }, ...tiles), count,
    el('div', { class: 'row', style: 'margin:0 0 6px' },
      el('button', { class: 'btn sub', style: 'flex:1', text: '전체 선택', onclick: () => { photos.forEach((x) => sel.add(x.id)); draw(); } }),
      el('button', { class: 'btn sub', style: 'flex:1', text: '선택 해제', onclick: () => { sel.clear(); draw(); } })),
    el('div', { class: 'row', style: 'margin-top:10px' }, el('button', { class: 'btn sub', style: 'flex:1', text: '뒤로', onclick: () => insightSheet(bookId) }), go),
  ], { onClose: () => urls.forEach((u) => URL.revokeObjectURL(u)) });
}

// ───────── ② 미리 보기 → 저장 ─────────
function previewSheet(bookId, r) {
  const d = r.data;
  const shown = d.insights.slice(0, 6);
  D.openSheet([
    el('h2', { text: `인사이트 ${d.insights.length}개를 찾았어요` }),
    el('p', { class: 'hint', text: '저장하면 이 책의 결과에 하나 더 쌓여요. 예전 결과는 그대로 있어요.' }),
    d.summary ? el('div', { class: 'ins-box' }, el('b', { text: '요약' }), el('p', { text: d.summary })) : null,
    el('div', { class: 'ins-box' }, ...shown.map((x) => el('p', { class: 'ins-line' }, x.category ? tag(x.category) : null, ' ', x.headline)),
      d.insights.length > shown.length ? el('small', { text: `… ${d.insights.length - shown.length}개 더` }) : null),
    r.warnings.length ? el('div', { class: 'ins-box warn' }, el('b', { text: '확인해 주세요' }), ...r.warnings.slice(0, 8).map((w) => el('p', { text: '· ' + w })), r.warnings.length > 8 ? el('small', { text: `… ${r.warnings.length - 8}개 더` }) : null) : null,
    el('div', { class: 'row', style: 'margin-top:12px' },
      el('button', { class: 'btn sub', style: 'flex:1', text: '취소', onclick: () => insightSheet(bookId) }),
      el('button', { class: 'btn accent', style: 'flex:1.4', text: '저장', onclick: async (e) => {
        e.currentTarget.disabled = true;
        try {
          const imp = await I.addImport(bookId, d, lastFrom);
          await D.onChange(bookId);
          D.toast(`인사이트 ${d.insights.length}개를 저장했어요`);
          pickSheet(bookId, imp.id);
        } catch (err) { D.toast('저장하지 못했어요: ' + (err.message || err)); e.currentTarget.disabled = false; }
      } })),
  ]);
}

// ───────── ③ 고르기 · 고치기 · 지우기 → 카드뉴스 · 캡션 ─────────
async function pickSheet(bookId, impId, sel = new Set()) {
  const book = await DB.getBook(bookId);
  const imp = book && I.importsOf(book).find((x) => x.id === impId);
  if (!imp) return insightSheet(bookId);
  const live = imp.items.filter((x) => !x.del), gone = imp.items.filter((x) => x.del);
  for (const id of [...sel]) if (!live.some((x) => x.id === id)) sel.delete(id);
  const mk = el('button', { class: 'btn accent', style: 'flex:1.6', icon: 'cards' });
  const capBtn = el('button', { class: 'btn sub', style: 'flex:1', icon: 'copy', text: '캡션' });
  const head = el('b');
  const sync = () => {
    mk.disabled = capBtn.disabled = !sel.size;
    mk.lastChild.textContent = sel.size ? `${sel.size}개로 카드뉴스 만들기` : '카드뉴스 만들기';
    head.textContent = sel.size ? `${sel.size}개 골랐어요` : '카드로 만들 인사이트를 골라 주세요';
  };
  mk.append(document.createTextNode(''));
  const chosen = () => live.filter((x) => sel.has(x.id));
  mk.onclick = () => { const cards = chosen().map((x) => I.insightCard(imp, x)); if (!cards.length) return; D.closeSheet(true); D.deckSheet(bookId, cards); };
  capBtn.onclick = () => captionSheet(bookId, impId, sel);
  const rows = live.map((x) => {
    const v = I.viewOf(x);
    const card = el('div', { class: 'ex-item ex-pick ins-item', role: 'button', tabindex: '0', 'aria-pressed': String(sel.has(x.id)), onclick: (e) => {
      if (e.target.closest('.ins-acts')) return;
      sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id);
      const on = sel.has(x.id); card.classList.toggle('on', on); card.setAttribute('aria-pressed', String(on)); sync();
    } },
    el('i', { class: 'pg-check', 'aria-hidden': 'true' }),
    el('div', { class: 'ins-tags' }, v.category ? tag(v.category) : null, v.edited ? tag('고침', 'red') : null),
    v.title && v.title !== v.headline ? el('p', { class: 'ins-title', text: v.title }) : null,
    el('h3', { class: 'ins-head', text: v.headline }),
    v.interpretation ? el('p', { class: 'ins-body', text: v.interpretation }) : null,
    v.application ? el('p', { class: 'ins-sub' }, el('b', { text: '적용 ' }), v.application) : null,
    v.question ? el('p', { class: 'ins-sub' }, el('b', { text: '질문 ' }), v.question) : null,
    v.quote && v.quote.text ? el('blockquote', { class: 'ins-quote' }, el('small', { text: `책 속 문장${v.quote.page ? ' · ' + (/^p/i.test(v.quote.page) ? v.quote.page : 'p.' + v.quote.page) : ''}` }), v.quote.text) : null,
    el('div', { class: 'row ins-acts' },
      el('button', { class: 'btn sub', text: '고치기', onclick: () => editSheet(bookId, impId, x.id, sel) }),
      v.edited ? el('button', { class: 'btn sub', text: 'AI 원문', onclick: () => originalSheet(bookId, impId, x.id, sel) }) : null,
      el('button', { class: 'btn sub', text: '삭제', onclick: async () => {
        await I.setDeleted(bookId, impId, x.id, true); sel.delete(x.id); await D.onChange(bookId);
        pickSheet(bookId, impId, sel);
        D.toast('인사이트를 지웠어요', 4200, { label: '되돌리기', run: async () => { await I.setDeleted(bookId, impId, x.id, false); await D.onChange(bookId); pickSheet(bookId, impId, sel); } });
      } })));
    if (sel.has(x.id)) card.classList.add('on');
    return card;
  });
  sync();
  D.openSheet([
    el('div', { class: 'ex-head' }, el('h2', { text: `인사이트 (${live.length})` }),
      live.length > 1 ? el('button', { class: 'pg-sel', text: sel.size === live.length ? '선택 해제' : '전체 선택', onclick: () => { if (sel.size === live.length) sel.clear(); else live.forEach((x) => sel.add(x.id)); pickSheet(bookId, impId, sel); } }) : null),
    el('p', { class: 'hint' }, head, ' · 고친 글은 AI 원문과 따로 저장돼요'),
    imp.summary || (imp.keywords || []).length ? el('details', { class: 'ins-box' }, el('summary', { text: '요약 · 키워드' }), imp.summary ? el('p', { text: imp.summary }) : null, (imp.keywords || []).length ? el('p', { class: 'ins-kw', text: imp.keywords.map((k) => '#' + k.replace(/^#/, '')).join(' ') }) : null) : null,
    ...rows,
    !live.length ? el('p', { class: 'hint', text: '남은 인사이트가 없어요.' }) : null,
    gone.length ? el('button', { class: 'ins-link', text: `지운 인사이트 ${gone.length}개 되살리기`, onclick: async () => { for (const x of gone) await I.setDeleted(bookId, impId, x.id, false); await D.onChange(bookId); pickSheet(bookId, impId, sel); } }) : null,
    el('div', { class: 'row ex-pickbar' }, el('button', { class: 'btn sub', style: 'flex:0 0 auto', text: '‹', 'aria-label': '뒤로', onclick: () => insightSheet(bookId) }), capBtn, mk),
  ]);
}

function editSheet(bookId, impId, itemId, sel) {
  DB.getBook(bookId).then((book) => {
    const imp = I.importsOf(book).find((x) => x.id === impId), x = imp && imp.items.find((y) => y.id === itemId);
    if (!x) return pickSheet(bookId, impId, sel);
    const v = I.viewOf(x);
    const NAMES = { category: '관점', title: '제목', headline: '헤드라인 (카드 첫 줄)', interpretation: '해석', application: '적용', question: '질문', caption: 'AI가 쓴 캡션 (참고용)' };
    const inputs = {};
    const fields = I.FIELDS.map((k) => {
      const multi = !['category', 'title'].includes(k);
      const inp = multi ? el('textarea', { 'aria-label': NAMES[k], style: k === 'headline' || k === 'question' ? 'min-height:70px' : '' }) : el('input', { type: 'text', 'aria-label': NAMES[k], list: k === 'category' ? 'insCats' : null });
      inp.value = v[k] || ''; inputs[k] = inp;
      return [el('label', { text: NAMES[k] }), inp];
    });
    D.openSheet([
      el('h2', { text: '인사이트 고치기' }),
      el('p', { class: 'hint', text: 'AI 원문은 따로 남아 있어요. 언제든 원문으로 되돌릴 수 있어요.' }),
      el('datalist', { id: 'insCats' }, ...I.CATEGORIES.map((c) => el('option', { value: c }))),
      ...fields.flat(),
      el('div', { class: 'row', style: 'margin-top:14px' },
        el('button', { class: 'btn sub', style: 'flex:1', text: '취소', onclick: () => pickSheet(bookId, impId, sel) }),
        el('button', { class: 'btn accent', style: 'flex:1.4', text: '저장', onclick: async () => {
          const f = {}; for (const k of I.FIELDS) f[k] = inputs[k].value;
          await I.saveEdit(bookId, impId, itemId, f); await D.onChange(bookId);
          D.toast('고쳤어요'); pickSheet(bookId, impId, sel);
        } })),
    ], { onClose: () => {} });
  });
}

function originalSheet(bookId, impId, itemId, sel) {
  DB.getBook(bookId).then((book) => {
    const imp = I.importsOf(book).find((x) => x.id === impId), x = imp && imp.items.find((y) => y.id === itemId);
    if (!x) return pickSheet(bookId, impId, sel);
    const a = x.ai, e = x.edit || {};
    const NAMES = { category: '관점', title: '제목', headline: '헤드라인', interpretation: '해석', application: '적용', question: '질문', caption: '캡션' };
    D.openSheet([
      el('h2', { text: 'AI 원문' }),
      el('p', { class: 'hint', text: '빨간 표시가 있는 칸을 고쳤어요.' }),
      ...I.FIELDS.filter((k) => a[k] || e[k]).map((k) => el('div', { class: 'ins-box' + (k in e ? ' warn' : '') }, el('b', { text: NAMES[k] + (k in e ? ' · 고침' : '') }), el('p', { text: a[k] || '(비어 있었어요)' }))),
      el('div', { class: 'row', style: 'margin-top:12px' },
        el('button', { class: 'btn sub', style: 'flex:1', text: '뒤로', onclick: () => pickSheet(bookId, impId, sel) }),
        el('button', { class: 'btn accent', style: 'flex:1.4', text: '원문으로 되돌리기', onclick: async () => { await I.revertEdit(bookId, impId, itemId); await D.onChange(bookId); D.toast('AI 원문으로 되돌렸어요'); pickSheet(bookId, impId, sel); } })),
    ]);
  });
}

async function captionSheet(bookId, impId, sel) {
  const book = await DB.getBook(bookId);
  const imp = I.importsOf(book).find((x) => x.id === impId);
  const vs = imp.items.filter((x) => !x.del && sel.has(x.id)).map(I.viewOf);
  const ta = el('textarea', { class: 'card-source ig-cap', rows: '14', 'aria-label': '캡션', spellcheck: 'false' });
  ta.value = I.buildInsightCaption(book, vs);
  D.openSheet([
    el('h2', { text: '캡션' }),
    el('p', { class: 'hint', text: '인스타그램 본문에 붙여넣을 글이에요. 고쳐서 복사해도 돼요. 카드를 인스타로 보낼 때도 이 모양으로 미리 채워져요.' }),
    ta,
    el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { class: 'btn sub', style: 'flex:1', text: '뒤로', onclick: () => pickSheet(bookId, impId, sel) }),
      el('button', { class: 'btn accent', style: 'flex:1.4', icon: 'copy', text: '캡션 복사', onclick: () => copyText(ta.value, '캡션을 복사했어요') })),
  ]);
}
