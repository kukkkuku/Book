// AI 인사이트 화면: ① 요청 글 복사 · 책장 사진 보내기 · AI 열기 · 답 붙여넣기 ② 미리 보고 저장 ③ 골라서 카드뉴스 · 캡션
// 앱의 창(openSheet) · 알림 · 카드 편집기는 app.js 가 setInsightDeps 로 넘겨 준다.
import { el, fmtDate, safeFileName, hashStr } from './util.js';
import * as DB from './db.js';
import * as I from './insight.js';
import { isNative } from './native.js';

let D = null;
/** { openSheet, closeSheet, toast, deckSheet(bookId, cards), shareFiles, onChange(bookId), dropMenu(anchor, rows) } */
export function setInsightDeps(d) { D = d; }
let lastFrom = ''; // 마지막으로 연 AI (가져온 결과에 적어 둔다)

// 복사해 둔 글 읽기. 못 읽었으면 까닭을 나눠 알려 준다: 이 기기에 복사한 글이 아예 없는지(맥에서 복사해 안 넘어온 경우 등), 있는데 못 읽었는지
const readClip = async () => {
  let t = '';
  try { t = await navigator.clipboard.readText(); } catch (e) { t = ''; }
  t = String(t || '');
  if (t.trim()) return { text: t };
  let none = false;
  try { if (navigator.clipboard.hasText) none = !(await navigator.clipboard.hasText()); } catch (e) { /* 알 수 없으면 「못 읽음」으로 */ }
  return { text: '', none };
};
const NO_CLIP = '이 기기에 복사해 둔 글이 없어요. AI 답을 이 기기에서 복사해 주세요 (맥에서 복사한 글은 안 넘어올 때가 있어요).';
const looksJson = (raw) => /[{[]/.test(raw) && /"(insights|headline|schemaVersion)"/.test(raw);
// 붙여넣는 칸: 이미 읽어 들인 글이 남아 있을 때 새로 붙여넣으면 뒤에 잇지 않고 바꿔 넣는다
const pasteBox = (ta, onPaste) => {
  // 자판이 올라와 칸을 가리면 칸이 보이게 올린다 (가려진 칸에는 붙여넣어도 안 보인다)
  const reveal = () => {
    const vv = window.visualViewport;
    if (!vv || document.activeElement !== ta) return;
    const over = ta.getBoundingClientRect().bottom + 16 - (vv.offsetTop + vv.height);
    if (over <= 0) return;
    for (let p = ta.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) { p.scrollTop += over; return; }
    }
    // 창이 짧아 굴릴 데가 없으면 창을 통째로 자판 위로 올린다
    const sh = ta.closest('#sheet');
    if (sh) { const lift = (parseFloat(sh.dataset.lift) || 0) + over; sh.dataset.lift = String(lift); sh.style.transform = `translateY(${-lift}px)`; }
  };
  const drop = () => { const sh = ta.closest('#sheet'); if (sh && sh.dataset.lift) { sh.dataset.lift = ''; sh.style.transform = ''; } };
  ta.addEventListener('blur', drop);
  const later = () => { setTimeout(reveal, 350); setTimeout(reveal, 800); };
  ta.addEventListener('focus', later);
  ta.addEventListener('click', later);
  if (window.visualViewport) {
    const onVv = () => { if (!ta.isConnected) return window.visualViewport.removeEventListener('resize', onVv); if (document.activeElement === ta) reveal(); else drop(); };
    window.visualViewport.addEventListener('resize', onVv);
  }
  ta.addEventListener('input', () => { ta.dataset.done = ''; });
  ta.addEventListener('paste', (e) => {
    const t = e.clipboardData ? e.clipboardData.getData('text') : '';
    if (t && ta.dataset.done) { e.preventDefault(); ta.value = t; }
    ta.dataset.done = '';
    setTimeout(() => onPaste(ta.value), 0);
  });
};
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
  const au = (Array.isArray(book.authors) ? book.authors : []).filter(Boolean).join(', ');
  // 요청 글에는 책장 사진에서 읽은 글을 넣는다. 아직 안 읽은 사진은 창을 연 뒤에 차례로 읽는다
  const use = photos.slice(0, 20);
  let prompt = '', reading = 0;
  const pre = el('pre', { class: 'ins-prompt', hidden: true });
  const infoS = el('small');
  const drawPrompt = () => {
    const pages = I.pageTextsOf(use);
    prompt = I.buildPrompt(book, { photos: photos.length, excerpts: book.excerpts || [], pages });
    pre.textContent = prompt;
    infoS.textContent = reading ? `책장 사진에서 글자 읽는 중… (${reading}장 남음)` : `${pages.length ? `책장 사진 ${pages.length}장의 글` : `책장 사진 ${photos.length}장`} · 발췌한 문장 ${exN}개`;
  };
  drawPrompt();
  (async () => {
    const need = use.filter((x) => !(x.meta && typeof x.meta.ocrText === 'string'));
    reading = need.length; drawPrompt();
    for (const it of need) { try { await D.ocrText(it); } catch (e) { /* 이 장은 글 없이 */ } reading--; drawPrompt(); }
  })();
  const status = el('p', { class: 'hint ins-err', 'aria-live': 'polite', hidden: true });
  const ta = el('textarea', { class: 'ins-paste', placeholder: '또는 여기를 두 번 눌러 AI 답을 붙여넣어 주세요 (바로 읽어요)', 'aria-label': 'AI 답 붙여넣기', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' });
  const fileIn = el('input', { type: 'file', accept: 'application/json,.json,.txt,text/plain', hidden: true, onchange: async () => {
    const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
    if (f) read(await f.text().catch(() => ''));
  } });
  const read = (text) => {
    const r = I.parseInsights(text, book);
    if (!r.ok) { status.hidden = false; status.textContent = r.errors.join(' · '); status.scrollIntoView({ block: 'nearest' }); return; }
    ta.dataset.done = '1';
    previewSheet(bookId, r);
  };
  pasteBox(ta, (v) => { if (v.trim()) read(v); }); // 칸에 붙여넣으면 바로 읽는다
  const imps = I.importsOf(book).slice().reverse();
  D.openSheet([
    el('h2', { text: 'AI 인사이트' }),
    el('p', { class: 'hint', text: '앱이 분석 요청 글을 만들어요. 책장 사진에서 읽은 글이 요청 글에 들어 있어요. ChatGPT나 Claude에 붙여넣고, 받은 답을 여기에 다시 넣어 주세요.' }),
    step(1, '요청 글 복사'),
    el('div', { class: 'ins-box' }, el('b', { text: `《${book.title || '제목 없음'}》` }), au ? ` ${au}` : '', book.publisher ? ` · ${book.publisher}` : '',
      infoS),
    el('div', { class: 'row' },
      el('button', { class: 'btn accent', style: 'flex:1', icon: 'copy', text: '요청 글 복사', onclick: () => (reading ? D.toast('책장 사진에서 글자를 읽는 중이에요. 잠시 뒤에 다시 눌러 주세요') : copyText(prompt, '요청 글을 복사했어요. AI 대화창에 붙여넣으세요')) }),
      photos.length ? el('button', { class: 'btn sub', style: 'flex:1', icon: 'share', text: '책장 사진 보내기', onclick: () => photoSheet(bookId) }) : null),
    el('button', { class: 'ins-link', text: '요청 글 보기', onclick: (e) => { pre.hidden = !pre.hidden; e.currentTarget.textContent = pre.hidden ? '요청 글 보기' : '요청 글 접기'; } }), pre,
    step(2, 'AI 열기'),
    el('div', { class: 'row' }, ...I.AI_LINKS.map((a) => el('a', { class: 'btn sub', style: 'flex:1', href: a.url, target: '_blank', rel: 'noopener', text: `${a.name} 열기`, onclick: () => { lastFrom = a.id; } }))),
    el('p', { class: 'hint', style: 'margin-top:6px', text: '새 대화에 요청 글을 붙여넣어 보내요 (사진은 안 올려도 돼요). 답이 오면 답 전체를 복사해 오세요.' }),
    step(3, '받은 답 넣기'),
    el('div', { class: 'row' },
      el('button', { class: 'btn accent', style: 'flex:1.6', text: '복사한 답 붙여넣기', onclick: async () => {
        const c = await readClip();
        if (!c.text) { status.hidden = false; status.textContent = c.none ? NO_CLIP : '붙여넣은 글이 없어요. 아래 칸을 두 번 눌러 「붙여넣기」 해도 바로 읽어요.'; status.scrollIntoView({ block: 'nearest' }); return; }
        ta.value = c.text; // 붙여넣은 글이 칸에 보이게
        read(c.text);
      } }),
      el('button', { class: 'btn sub', style: 'flex:1', text: '파일', onclick: () => fileIn.click() })),
    status, // 버튼 바로 아래: 칸 밑에 두면 자판에 가려 안 보인다
    ta, fileIn,
    el('div', { class: 'row', style: 'margin-top:8px' }, el('button', { class: 'btn sub', style: 'flex:1', text: '읽기', onclick: () => read(ta.value) })),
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

// ───────── 인스타 보내기 창 안의 3단계: ① 분석 자료 준비 ② ChatGPT · Claude 열기 ③ 결과 가져와 게시글에 넣기 ─────────
// book, ids: 인스타로 고른 이미지 id (원본 페이지 사진이 없을 때 대신 보낸다)
// setCap(글, { quiet }): 게시글 칸에 넣는다. 손으로 고친 글이 있으면 quiet 일 때는 그대로 두고, 아니면 바꿀지 묻는다. 넣었으면 true
// save(): 지금 작업을 임시 저장, state/onState: 이 판의 상태(가져온 결과 · 고른 인사이트 · 어느 단계까지 했는지)를 함께 저장
// onCards(cards): 고른 인사이트로 카드뉴스 편집기 열기
export function aiPanel({ book, ids = [], setCap, save, state = null, onState, onCards, capHint = '아래 「게시글 내용」에서 확인하세요.' }) { // capHint: 게시글 칸이 어디 있는지 (첫 화면에서는 다음 화면에 있다)
  const st = { impId: '', sel: [], step: 1, ...(state || {}) };
  const box = el('div', { class: 'ins-panel' });
  const status = el('p', { class: 'hint ins-err', 'aria-live': 'polite', hidden: true });
  const say = (t, bad = true) => { status.hidden = !t; status.textContent = t || ''; status.classList.toggle('ok', !bad); if (t) status.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const ta = el('textarea', { class: 'ins-paste', placeholder: 'ChatGPT · Claude의 답을 여기에 붙여넣어도 돼요 (JSON 또는 일반 글)', 'aria-label': 'AI 결과 붙여넣기', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' });
  const pickWrap = el('div', { class: 'ins-pickwrap' });
  // ① 분석 자료: 책 원본 페이지 사진을 먼저 쓰고, 없으면 고른 이미지
  const info = el('div', { class: 'ins-box' });
  const thumbs = el('div', { class: 'ins-thumbs' });
  const urls = [];
  let srcs = [], picked = new Set(), prompt = '', reading = 0;
  const how = el('p', { class: 'hint', style: 'margin-top:6px' });
  const au = (Array.isArray(book.authors) ? book.authors : []).filter(Boolean).join(', ');
  const drawInfo = () => {
    const orig = srcs.length && srcs[0].orig;
    const pages = orig ? I.pageTextsOf(srcs.filter((x) => picked.has(x.it.id)).map((x) => x.it)) : [];
    info.replaceChildren(el('b', { text: `《${book.title || '제목 없음'}》` }), [au, book.publisher].filter(Boolean).length ? ` ${[au, book.publisher].filter(Boolean).join(' · ')}` : '',
      el('small', { text: reading ? `고른 페이지에서 글자 읽는 중… (${reading}장 남음)` : srcs.length ? `${orig ? (pages.length ? '고른 페이지' : '책 원본 페이지') : '고른 이미지(원본 페이지가 없어요)'} ${pages.length || picked.size}장${pages.length ? '의 글' : ''} · 발췌한 문장 ${(book.excerpts || []).length}개` : '책 원본 페이지 사진이 없어요. 사진 없이 요청 글만 보내도 돼요.' }));
    prompt = I.buildPrompt(book, { photos: picked.size, excerpts: book.excerpts || [], pages });
    how.textContent = `누르면 프롬프트를 복사하고 지금 작업을 저장한 뒤 열어요. 대화창에 붙여넣고 ${pages.length ? '보내세요. 고른 페이지의 글이 요청 글에 들어 있어 사진은 안 올려도 돼요.' : '책 사진을 첨부해 보내세요.'} 답이 오면 전부 복사해 돌아오세요.`;
  };
  // 고른 원본 페이지 가운데 아직 글자를 안 읽은 사진을 차례로 읽는다 (읽은 글은 사진에 적어 두어 다음에는 바로 쓴다)
  let ocrRun = null;
  const readPicked = () => {
    if (ocrRun) return ocrRun;
    return (ocrRun = (async () => {
      for (;;) {
        const need = srcs.filter((x) => x.orig && picked.has(x.it.id) && !(x.it.meta && typeof x.it.meta.ocrText === 'string'));
        reading = need.length; drawInfo();
        if (!need.length) break;
        try { await D.ocrText(need[0].it); } catch (e) { need[0].it.meta = { ...(need[0].it.meta || {}), ocrText: '' }; }
      }
      ocrRun = null;
    })());
  };
  const busy = () => { if (!reading) return false; D.toast('고른 페이지에서 글자를 읽는 중이에요. 잠시 뒤에 다시 눌러 주세요'); return true; };
  (async () => {
    const items = await DB.listItems(book.id);
    const pages = I.pagePhotos(items);
    srcs = (pages.length ? pages.map((x) => ({ it: x, orig: true })) : items.filter((x) => ids.includes(x.id) && x.blob instanceof Blob).map((x) => ({ it: x, orig: false })));
    picked = new Set(srcs.slice(0, 20).map((x) => x.it.id));
    thumbs.replaceChildren(...srcs.map(({ it }) => {
      const u = URL.createObjectURL(it.thumb instanceof Blob && it.thumb.size ? it.thumb : it.blob); urls.push(u);
      const b = el('button', { class: 'ins-th' + (picked.has(it.id) ? ' on' : ''), 'aria-pressed': String(picked.has(it.id)), 'aria-label': '분석 사진', onclick: () => {
        picked.has(it.id) ? picked.delete(it.id) : picked.add(it.id);
        b.classList.toggle('on', picked.has(it.id)); b.setAttribute('aria-pressed', String(picked.has(it.id))); drawInfo(); readPicked();
      } }, el('img', { src: u, alt: '' }));
      return b;
    }));
    thumbs.hidden = !srcs.length; shareBtn.hidden = !srcs.length;
    drawInfo(); readPicked();
  })();
  drawInfo();
  const shareBtn = el('button', { class: 'btn sub', style: 'flex:1', icon: 'share', text: '사진 저장·공유', onclick: async () => {
    const list = srcs.filter((x) => picked.has(x.it.id));
    if (!list.length) return D.toast('보낼 사진을 골라 주세요');
    const files = list.map((x, i) => new File([x.it.blob], `${safeFileName(book.title || 'book')}-${String(i + 1).padStart(2, '0')}.jpg`, { type: x.it.blob.type || 'image/jpeg' }));
    try { await D.shareFiles(files, { title: book.title || '' }); } catch (e) { if (e.name !== 'AbortError') D.toast('보내지 못했어요: ' + (e.message || e)); }
  } });
  // ③ 가져온 인사이트 고르기
  let applySel = () => false; // 고른 인사이트를 게시글에 넣기 (가져온 결과가 있을 때만)
  const KEEP = '게시글은 직접 고친 글이 있어 그대로 뒀어요. 바꾸려면 「게시글에 적용」을 눌러 주세요.';
  const drawPick = async () => {
    applySel = () => false;
    if (!st.impId) return pickWrap.replaceChildren();
    const b = await DB.getBook(book.id);
    const imp = I.importsOf(b).find((x) => x.id === st.impId);
    if (!imp) { st.impId = ''; return pickWrap.replaceChildren(); }
    const live = imp.items.filter((x) => !x.del);
    const views = () => live.filter((x) => st.sel.includes(x.id)).map(I.viewOf);
    applySel = (quiet) => { const ok = !!st.sel.length && setCap(I.buildInsightCaption(b, views()), { quiet }); onState({ ...st }); return ok; };
    const toPost = el('button', { class: 'btn accent', style: 'flex:1', text: '게시글에 적용', onclick: () => {
      if (applySel(false)) say(`고른 인사이트 ${st.sel.length}개를 게시글에 넣었어요. ${capHint}`, false);
    } });
    const mk = el('button', { class: 'btn sub', style: 'flex:1', icon: 'cards', text: '카드뉴스에 적용', onclick: () => { const cards = live.filter((x) => st.sel.includes(x.id)).map((x) => I.insightCard(imp, x)); if (cards.length) onCards(cards); } });
    const head = el('b');
    const sync = () => { mk.disabled = toPost.disabled = !st.sel.length; head.textContent = `가져온 인사이트 ${live.length}개 중 ${st.sel.length}개 고름`; };
    pickWrap.replaceChildren(
      el('p', { class: 'hint', style: 'margin:12px 0 6px' }, head, ' · 눌러서 넣을 것만 남기세요'),
      ...live.map((x) => {
        const v = I.viewOf(x), q = v.quote && v.quote.text;
        const row = el('button', { class: 'ex-item ex-pick ins-mini' + (st.sel.includes(x.id) ? ' on' : ''), 'aria-pressed': String(st.sel.includes(x.id)), onclick: () => {
          st.sel = st.sel.includes(x.id) ? st.sel.filter((id) => id !== x.id) : [...st.sel, x.id];
          const on = st.sel.includes(x.id); row.classList.toggle('on', on); row.setAttribute('aria-pressed', String(on)); sync();
          if (!st.sel.length) { onState({ ...st }); return say('인사이트를 하나 이상 골라 주세요'); }
          say(applySel(true) ? `고른 인사이트 ${st.sel.length}개로 게시글을 다시 채웠어요` : KEEP, false);
        } }, el('i', { class: 'pg-check', 'aria-hidden': 'true' }), v.category ? el('span', { class: 'ins-tag', text: v.category }) : null, el('p', { class: 'ins-head', text: v.headline }),
          v.interpretation ? el('p', { class: 'ins-sub', text: v.interpretation }) : null,
          v.question ? el('p', { class: 'ins-sub ins-q', text: `Q. ${v.question}` }) : null,
          q ? el('p', { class: 'ins-sub ins-quote', text: `“${q}”${v.quote.page ? ` (${/^p/i.test(v.quote.page) ? '' : 'p.'}${v.quote.page})` : ''}` }) : null);
        return row;
      }),
      el('div', { class: 'row', style: 'margin-top:4px' }, toPost, mk));
    sync();
  };
  const run = async (text) => {
    const raw = String(text || '').trim();
    if (!raw) return say('붙여넣은 결과가 없어요. ChatGPT · Claude의 답을 복사해 오세요.');
    applyBtn.classList.remove('ins-ring');
    if (looksJson(raw)) {
      const r = I.parseInsights(raw, book);
      if (!r.ok) return say(r.errors.join(' · '));
      const imp = await I.addImportOnce(book.id, r.data, hashStr(I.stripFences(raw)), st.from || '');
      await D.onChange(book.id);
      st.impId = imp.id; st.sel = imp.items.filter((x) => !x.del).map((x) => x.id); st.step = 3;
      await drawPick();
      const ok = applySel(false); // 손으로 고친 글이 있으면 바꿀지 묻는다
      say(`인사이트 ${st.sel.length}개를 가져왔어요. ${ok ? '게시글에도 넣었어요' : '게시글은 쓰던 글 그대로 뒀어요'}${r.warnings.length ? ' · 확인: ' + r.warnings.slice(0, 2).join(' · ') : ''}. 이 책의 「AI 인사이트」에도 쌓였어요.`, false);
      ta.value = raw; ta.dataset.done = '1'; ta.blur(); // 붙여넣은 글은 칸에 그대로 보여 주고, 자판을 내려 아래 목록이 보이게 한다
    } else {
      st.impId = ''; st.sel = []; st.step = 3; applySel = () => false; pickWrap.replaceChildren();
      const ok = setCap(I.textCaption(book, raw), { quiet: false }); onState({ ...st });
      say(ok ? '받은 글을 게시글에 넣었어요. 고쳐서 써도 돼요.' : '쓰던 게시글을 그대로 뒀어요. 받은 글은 위 칸에 남겨 뒀어요.', false);
      ta.value = raw; ta.dataset.done = ok ? '1' : ''; ta.blur();
    }
    pasteBtn.classList.remove('ins-ring');
  };
  // ② 누르면 한 번에: 프롬프트 복사 → 지금 작업 저장 → ChatGPT · Claude 열기 (앱이 깔려 있으면 그 앱, 없으면 사파리)
  const openAi = async (e, id, url) => {
    if (busy()) { e.preventDefault(); return; }
    st.from = id; st.step = 2; onState({ ...st });
    if (!isNative) { // 웹: 링크가 새 창으로 열리는 사이에 복사 · 저장
      try { navigator.clipboard.writeText(prompt).catch(() => {}); } catch (err) { /* 복사가 안 돼도 연다 */ }
      save(); return;
    }
    e.preventDefault();
    try { await navigator.clipboard.writeText(prompt); } catch (err) { /* 복사가 안 돼도 연다 */ }
    try { await save(); } catch (err) { /* 위와 같음 */ }
    location.href = url;
  };
  const pasteBtn = el('button', { class: 'btn accent', style: 'flex:1', icon: 'copy', text: 'AI 결과 붙여넣기', onclick: async () => {
    const c = await readClip();
    if (!c.text) { say(c.none ? NO_CLIP : '붙여넣은 글이 없어요. 아래 칸을 두 번 눌러 「붙여넣기」 해도 바로 읽어요.'); return; }
    ta.value = c.text; // 붙여넣은 글이 칸에 보이게
    run(c.text);
  } });
  const applyBtn = el('button', { class: 'btn sub', style: 'flex:1', text: '분석 결과 적용', onclick: () => run(ta.value) });
  // 칸에 직접 붙여넣었을 때: JSON 답이면 바로 읽고, 일반 글이면 다음에 누를 버튼을 알려 준다
  pasteBox(ta, (v) => {
    if (!v.trim()) return;
    if (looksJson(v)) return run(v);
    applyBtn.classList.add('ins-ring');
    say('붙여넣었어요. 아래 「분석 결과 적용」을 눌러 주세요.', false);
  });
  const step3 = el('div', { class: 'ins-step' }, el('b', { text: 'STEP 3' }), el('span', { text: '분석 결과 가져오기' }));
  // ChatGPT · Claude에 다녀오면 다음 할 일(붙여넣기)이 바로 보이게 한다. 복사한 글은 버튼을 누를 때만 읽는다
  const onBack = () => {
    if (document.visibilityState !== 'visible' || st.step !== 2 || !box.isConnected) return;
    step3.scrollIntoView({ behavior: 'smooth', block: 'start' });
    pasteBtn.classList.add('ins-ring');
    say('AI의 답을 전부 복사해 왔으면 「AI 결과 붙여넣기」를 눌러 주세요.', false);
  };
  document.addEventListener('visibilitychange', onBack);
  box.append(
    el('h3', { class: 'menu-h', text: 'AI 인사이트 만들기' }),
    el('p', { class: 'hint', text: '현재 이용 중인 ChatGPT 또는 Claude에서 인사이트를 생성하고 가져올 수 있습니다. 별도의 API 키가 필요하지 않습니다.' }),
    el('div', { class: 'ins-step' }, el('b', { text: 'STEP 1' }), el('span', { text: '분석 자료 준비' })),
    info, thumbs,
    el('div', { class: 'row' },
      el('button', { class: 'btn sub', style: 'flex:1', icon: 'copy', text: '프롬프트 복사', onclick: async () => { if (busy()) return; try { await navigator.clipboard.writeText(prompt); D.toast('프롬프트를 복사했어요. AI 대화창에 붙여넣으세요'); } catch (e) { D.toast('복사하지 못했어요'); } } }),
      shareBtn),
    el('div', { class: 'ins-step' }, el('b', { text: 'STEP 2' }), el('span', { text: 'ChatGPT · Claude에서 분석' })),
    el('div', { class: 'row' }, ...[['chatgpt', 'ChatGPT 열기', 'https://chatgpt.com/'], ['claude', 'Claude 열기', 'https://claude.ai/']].map(([id, name, url]) =>
      el('a', { class: 'btn accent', style: 'flex:1', href: url, target: '_blank', rel: 'noopener', text: name, onclick: (e) => openAi(e, id, url) }))),
    how,
    step3,
    el('div', { class: 'row' }, pasteBtn),
    ...(isNative ? [el('p', { class: 'hint', style: 'margin:6px 0 0', text: '누르면 뜨는 창에서 「붙여넣기」를 한 번 더 눌러 주세요.' })] : []), // 아이폰은 복사한 글을 읽기 전에 한 번 더 확인한다
    status, // 버튼 바로 아래: 칸 밑에 두면 자판에 가려 안 보인다
    ta,
    el('div', { class: 'row', style: 'margin-top:8px' }, applyBtn),
    pickWrap);
  if (st.impId) drawPick();
  if (st.step === 2) setTimeout(onBack, 700); // 앱이 다시 시작돼 이어 열었을 때도 붙여넣기 자리로
  box.cleanup = () => { urls.forEach((u) => URL.revokeObjectURL(u)); document.removeEventListener('visibilitychange', onBack); };
  return box;
}

// ───────── AI에게 묻기 (영어 서재처럼: 질문을 고르고 바로 AI 앱으로 보낸다. 받은 답은 글 그대로 책에 적어 둔다) ─────────
const AI_KEY = 'atlas.askAi', CNT_KEY = 'atlas.askCount', PEND_KEY = 'atlas.askPending';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* 못 적어도 그대로 */ } };
// 보내는 방식의 기본을 공유 창(질문이 AI 앱에 바로 들어감)으로 바꿨다: 예전에 고른 것은 한 번만 기본으로 되돌린다
if (lsGet('atlas.askAiV') !== '2') { lsSet(AI_KEY, null); lsSet('atlas.askAiV', '2'); }
/** 지금 고른 AI */
export const askAi = () => I.ASK_AIS.find((a) => a.id === lsGet(AI_KEY)) || I.ASK_AIS[0];
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const askCounts = () => { try { const j = JSON.parse(lsGet(CNT_KEY) || '{}'); return j && j.d === dayKey() ? j : { d: dayKey() }; } catch (e) { return { d: dayKey() }; } };
const bumpCount = (id) => { const c = askCounts(); c[id] = (c[id] || 0) + 1; lsSet(CNT_KEY, JSON.stringify(c)); };
export function setAskAi(id) { lsSet(AI_KEY, id); document.dispatchEvent(new CustomEvent('askai')); }
/** AI 고르기 목록: 오늘 몇 번 물었는지도 보여 줘서 돌아가며 쓰기 쉽게 */
export function askAiMenu(anchor) {
  const cur = askAi().id, c = askCounts();
  D.dropMenu(anchor, I.ASK_AIS.map((a) => ({ label: `${a.id === cur ? '✓ ' : ''}${a.name} · ${a.note}`, n: c[a.id] ? `오늘 ${c[a.id]}번` : '', run: () => setAskAi(a.id) })));
}
/** 단추를 짧게 누르면 onTap, 꾹 누르면 AI 고르기 */
export function holdToPick(btn, onTap) {
  let t = 0, held = false;
  const clear = () => { clearTimeout(t); t = 0; };
  btn.addEventListener('pointerdown', () => {
    held = false; clear();
    t = setTimeout(() => {
      held = true; askAiMenu(btn);
      // 손을 떼면서 나오는 누름은 삼킨다 (안 그러면 방금 뜬 목록이 바로 닫힌다)
      const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
      document.addEventListener('click', eat, { capture: true, once: true });
      document.addEventListener('pointerdown', () => document.removeEventListener('click', eat, true), { capture: true, once: true });
    }, 480);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, clear));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('click', (e) => { if (held) { held = false; return; } onTap(e); });
}
const openExt = (url) => { if (isNative) window.location.href = url; else window.open(url, '_blank', 'noopener'); }; // 앱에서는 밖의 주소로 가면 사파리나 그 앱이 열린다

let askCtx = null; // 창을 연 자리(지금 보던 페이지): 답 화면에서 돌아올 때 다시 쓴다
export async function askSheet(bookId, opts) {
  if (opts) askCtx = { bookId, itemId: opts.itemId == null ? null : opts.itemId };
  const itemId = askCtx && askCtx.bookId === bookId ? askCtx.itemId : null;
  const book = await DB.getBook(bookId);
  if (!book) return;
  const photos = I.pagePhotos(await DB.listItems(bookId));
  const cur = itemId == null ? null : photos.find((x) => x.id === itemId) || null; // 지금 보던 책장 사진
  let scope = cur ? 'page' : 'book', qid = I.ASK_QS[0].id, reading = 0, run = 0, alive = true;
  const use = () => (scope === 'page' && cur ? [cur] : photos.slice(0, 20));
  const infoS = el('small');
  const drawInfo = () => {
    const n = I.pageTextsOf(use()).length;
    infoS.textContent = reading ? `책장 사진에서 글자 읽는 중… (${reading}장 남음)` : n ? (scope === 'page' && cur ? '지금 페이지의 글을 함께 보내요' : `책장 사진 ${n}장의 글을 함께 보내요`) : '보낼 책 페이지 글이 없어 책 정보만 보내요';
  };
  const ensure = async () => { // 아직 글자를 안 읽은 사진은 차례로 읽는다
    const my = ++run, need = use().filter((x) => !(x.meta && typeof x.meta.ocrText === 'string'));
    reading = need.length; drawInfo();
    for (const it of need) { if (my !== run || !alive) return; try { await D.ocrText(it); } catch (e) { /* 이 장은 글 없이 */ } if (my !== run) return; reading--; drawInfo(); }
  };
  const chip = (text, on, fn) => el('button', { class: 'chip' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on), text, onclick: fn });
  const scopeRow = el('div', { class: 'card-chips ask-chips' });
  const drawScope = () => scopeRow.replaceChildren(
    chip('지금 페이지', scope === 'page', () => { scope = 'page'; drawScope(); ensure(); }),
    chip('책 전체', scope === 'book', () => { scope = 'book'; drawScope(); ensure(); }));
  const ownTa = el('textarea', { class: 'ins-paste ask-own', hidden: true, placeholder: '예: 이 장에서 저자가 가장 말하고 싶은 건 뭐야?', 'aria-label': '직접 쓰는 질문' });
  const qRow = el('div', { class: 'card-chips ask-chips' });
  const drawQ = () => {
    qRow.replaceChildren(...I.ASK_QS.map((q) => chip(q.label, qid === q.id, () => { qid = q.id; drawQ(); })), chip('직접 쓰기', qid === 'own', () => { qid = 'own'; drawQ(); ownTa.focus(); }));
    ownTa.hidden = qid !== 'own';
  };
  const status = el('p', { class: 'hint ask-say', 'aria-live': 'polite', hidden: true });
  const say = (t, bad = false) => { status.hidden = !t; status.textContent = t || ''; status.classList.toggle('ins-err', !!bad); if (t) status.scrollIntoView({ block: 'nearest' }); };
  const pend = () => { try { const p = JSON.parse(lsGet(PEND_KEY) || 'null'); return p && p.book === bookId ? p : null; } catch (e) { return null; } };
  const aiBtn = el('button', { class: 'ask-ai', type: 'button', onclick: (e) => askAiMenu(e.currentTarget) });
  const sendBtn = el('button', { class: 'btn', style: 'flex:1', type: 'button' });
  const takeBtn = el('button', { class: 'btn', style: 'flex:1', type: 'button', text: '답 가져오기' });
  const draw = () => { // 물어 둔 게 있으면 「답 가져오기」가 주 단추
    const a = askAi(), wait = !!pend();
    aiBtn.textContent = a.mark; aiBtn.setAttribute('aria-label', `보낼 AI: ${a.name}. 누르면 바꿔요`);
    sendBtn.textContent = a.id === 'share' ? 'AI 앱으로 보내기' : `${a.name} 열기`;
    sendBtn.className = 'btn ' + (wait ? 'sub' : 'accent'); takeBtn.className = 'btn ' + (wait ? 'accent' : 'sub');
  };
  const onAi = () => draw();
  document.addEventListener('askai', onAi);
  sendBtn.onclick = async () => {
    const q = qid === 'own' ? null : I.ASK_QS.find((x) => x.id === qid), question = q ? q.ask : ownTa.value.trim();
    if (!question) { say('먼저 질문을 적어 주세요.', true); ownTa.focus(); return; }
    if (reading) { say('책장 사진에서 글자를 읽는 중이에요. 잠시 뒤에 다시 눌러 주세요.', true); return; }
    const a = askAi(), pages = I.pageTextsOf(use());
    const text = I.buildAsk(book, { pages, excerpts: scope === 'book' ? book.excerpts || [] : [], question });
    const url = a.url ? a.url(encodeURIComponent(text).length <= 6000 ? text : '') : ''; // 주소에 담기엔 긴 글은 붙여넣기로
    if (url && !isNative) openExt(url); // 웹에서는 누른 바로 그 순간에 열어야 새 창이 안 막힌다
    try { await navigator.clipboard.writeText(text); } catch (e) { /* 복사 못 해도 보내기는 한다 */ }
    lsSet(PEND_KEY, JSON.stringify({ book: bookId, q: q ? q.label : '직접 물음', ask: question, ai: a.id, pages: pages.length, h: hashStr(text), at: Date.now() }));
    bumpCount(a.id); draw();
    say(url ? '질문을 복사해 뒀어요. 열린 AI에 붙여넣고, 답을 받으면 복사해서 돌아오세요.' : '보낼 AI 앱을 고르면 질문이 바로 들어가요. 답을 받으면 복사해서 돌아오세요.');
    if (!url) { try { await navigator.share({ text }); } catch (e) { /* 공유 창을 닫음 */ } return; }
    if (isNative) openExt(url);
  };
  const take = async (raw) => {
    const t = String(raw || '').trim(), p = pend();
    if (t.length < 2) { say('붙여넣은 글이 없어요. AI 답을 복사한 뒤 다시 눌러 주세요.', true); return; }
    if ((p && hashStr(t) === p.h) || /^책을 읽다가 궁금한 게 생겼어요\./.test(t)) { say('복사된 글이 보낸 질문 그대로예요. AI의 답을 복사해 주세요.', true); return; }
    if (looksJson(t)) { const r = I.parseInsights(t, book); if (r.ok) { previewSheet(bookId, r); return; } } // 예전 방식(JSON)의 답은 예전 화면으로
    const fresh = await DB.getBook(bookId), same = fresh && I.liveNotes(fresh).find((x) => x.text === t);
    if (same) { noteSheet(bookId, same.id); return; }
    const note = await I.addNote(bookId, { text: t, q: p ? p.q : '', ask: p ? p.ask : '', ai: p ? p.ai : '', pages: p ? p.pages : 0 });
    lsSet(PEND_KEY, null);
    await D.onChange(bookId);
    D.toast('답을 저장했어요');
    noteSheet(bookId, note.id);
  };
  takeBtn.onclick = async () => {
    const c = await readClip();
    if (!c.text) { say(c.none ? NO_CLIP : '붙여넣은 글이 없어요. 아래 칸을 두 번 눌러 「붙여넣기」 해도 돼요.', true); return; }
    take(c.text);
  };
  const ta = el('textarea', { class: 'ins-paste', placeholder: '또는 여기를 두 번 눌러 답을 붙여넣어요', 'aria-label': 'AI 답 붙여넣기', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' });
  pasteBox(ta, (v) => { if (v.trim()) take(v); });
  pasteBox(ownTa, () => {});
  const notes = I.liveNotes(book).slice().reverse(), oldN = I.importsOf(book).length;
  drawScope(); drawQ(); draw(); ensure();
  D.openSheet([
    el('h2', { text: 'AI에게 묻기' }),
    el('div', { class: 'ins-box' }, el('b', { text: `《${book.title || '제목 없음'}》` }), infoS),
    cur && photos.length > 1 ? scopeRow : null,
    qRow, ownTa,
    el('div', { class: 'row ask-send' }, aiBtn, sendBtn),
    status,
    el('div', { class: 'row', style: 'margin-top:8px' }, takeBtn),
    ta,
    notes.length ? el('h3', { class: 'menu-h', text: '저장한 답' }) : null,
    ...notes.map((n) => el('button', { class: 'ins-row', onclick: () => noteSheet(bookId, n.id) }, el('span', { text: n.q || 'AI 답' }), el('em', { text: `${fmtDate(n.at)} ›` }))),
    oldN ? el('button', { class: 'ins-link', text: '예전 AI 인사이트 보기', onclick: () => insightSheet(bookId) }) : null,
  ], { onClose: () => { alive = false; run++; document.removeEventListener('askai', onAi); } });
}

// 저장한 답 하나: 문장을 골라 카드로 만든다
async function noteSheet(bookId, noteId, sel = new Set()) {
  const book = await DB.getBook(bookId);
  const note = book && I.liveNotes(book).find((x) => x.id === noteId);
  if (!note) return askSheet(bookId);
  const lines = I.noteLines(note.text);
  const mk = el('button', { class: 'btn accent', style: 'flex:1', type: 'button' });
  const sync = () => { mk.disabled = !sel.size; mk.textContent = sel.size ? `고른 ${sel.size}문장 카드로 만들기` : '카드로 만들 문장을 골라 주세요'; };
  mk.onclick = () => {
    const cards = lines.map((t, i) => (sel.has(i) ? I.noteCard(note, t, i) : null)).filter(Boolean);
    if (!cards.length) return;
    D.closeSheet(true); D.deckSheet(bookId, cards);
  };
  const rows = lines.map((t, i) => {
    const card = el('div', { class: 'ex-item ex-pick ins-item', role: 'button', tabindex: '0', 'aria-pressed': 'false', onclick: () => {
      if (sel.has(i)) sel.delete(i); else sel.add(i);
      const on = sel.has(i); card.classList.toggle('on', on); card.setAttribute('aria-pressed', String(on)); sync();
    } }, el('i', { class: 'pg-check', 'aria-hidden': 'true' }), el('p', { class: 'ins-body ask-line', text: t }));
    return card;
  });
  sync();
  const aiName = note.ai && note.ai !== 'share' ? (I.ASK_AIS.find((a) => a.id === note.ai) || {}).name || '' : '';
  D.openSheet([
    el('button', { class: 'ins-link', style: 'margin:0 0 6px', text: '‹ AI에게 묻기', onclick: () => askSheet(bookId) }),
    el('h2', { text: note.q || 'AI 답' }),
    el('p', { class: 'hint', text: [fmtDate(note.at), aiName].filter(Boolean).join(' · ') }),
    ...rows,
    el('div', { class: 'row', style: 'margin-top:10px' }, mk),
    el('div', { class: 'row', style: 'margin-top:8px' },
      el('button', { class: 'btn sub', style: 'flex:1', text: '전체 복사', onclick: () => copyText(note.text, '답을 복사했어요') }),
      el('button', { class: 'btn sub', style: 'flex:1', text: '삭제', onclick: async () => {
        await I.setNoteDeleted(bookId, noteId, true); await D.onChange(bookId);
        askSheet(bookId);
        D.toast('답을 지웠어요', 4200, { label: '되돌리기', run: async () => { await I.setNoteDeleted(bookId, noteId, false); await D.onChange(bookId); noteSheet(bookId, noteId); } });
      } })),
  ]);
}

// 빈 페이지: 내 생각을 적어 카드 페이지로 만든다
export function thoughtSheet(bookId) {
  const ta = el('textarea', { class: 'ins-paste ask-thought', placeholder: '이 책을 읽고 든 생각을 적어 보세요', 'aria-label': '내 생각' });
  pasteBox(ta, () => {});
  D.openSheet([
    el('h2', { text: '내 생각' }),
    ta,
    el('div', { class: 'row', style: 'margin-top:10px' }, el('button', { class: 'btn accent', style: 'flex:1', text: '페이지로 만들기', onclick: () => {
      const t = ta.value.trim();
      if (!t) { D.toast('먼저 생각을 적어 주세요'); ta.focus(); return; }
      D.closeSheet(true); D.deckSheet(bookId, [I.thoughtCard(t)]);
    } })),
  ]);
}
