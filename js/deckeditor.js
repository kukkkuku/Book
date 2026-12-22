// 카드 묶음 편집기: 책 한 권의 표지 · 발췌 문장 카드들 · 마무리 카드를 옆으로 넘기며 한꺼번에 꾸민다.
// 화면 구성은 설계 시안(휴대폰 카드 편집 화면)과 같다: 위 줄(뒤로 · 카드 편집 · 모아보기 · 저장), 넘기는 카드, 점, 아래 메뉴(비율 · 테마 · 색 · 사진 · 글)
import { openAlbum } from './native.js';
import { PALS, THEMES, DFONTS, RATIO_H, colorOf, flowIdx, palOf, themeOf, setPart, pickEm, emSpans, spanList, SAFE, renderDeckCard, photoLayer, loadDeckFonts, introLayout, INTRO_LAYS, COVER_LAYS } from './deckcard.js';
import { newCanvas } from './draw.js';
import { icon } from './icons.js';
import { imagesToPdf } from './pdf.js';
import { pickFormat } from './fmtpick.js';
import { pageBar } from './pbar.js';

const ICONS = { src: [['M3 5h13v14H3z', 'none', '#1E1C1A'], ['M3 15l4-4 3 3 2-2 4 4', 'none', '#1E1C1A'], ['M17 3v6M14 6h6', 'none', '#F0655B']], filter: [['M12 4a8 8 0 0 1 0 16z', '#F0655B', 'none'], ['M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z', 'none', '#1E1C1A']], orig: [['M3 4h18v16H3z', 'none', '#1E1C1A'], ['M3 16l5-5 4 4 2.5-2.5L21 19', 'none', '#1E1C1A'], ['M16 6.5a2 2 0 1 0 0.01 0z', '#F0655B', 'none']], dark: [['M3 4h18v16H3z', 'none', '#1E1C1A'], ['M3 4h18v16H3z', 'rgba(30,28,26,.55)', 'none'], ['M15 7.5a2 2 0 1 0 0.01 0z', '#F0655B', 'none']], blurall: [['M4 8c2-2 4 2 6 0s4-2 6 0 4 2 4 2', 'none', '#1E1C1A'], ['M4 12c2-2 4 2 6 0s4-2 6 0 4 2 4 2', 'none', '#F0655B'], ['M4 16c2-2 4 2 6 0s4-2 6 0 4 2 4 2', 'none', '#1E1C1A']], fade: [['M3 4h18v16H3z', 'none', '#1E1C1A'], ['M6 14h2M11 14h2M16 14h2M6 17h12', 'none', '#F0655B']], box: [['M3 4h18v16H3z', 'none', '#1E1C1A'], ['M7 9h10v6H7z', '#F0655B', 'none'], ['M9 12h6', 'none', '#FFFFFF']] };
const toolSvg = (id) => `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[id].map(([d, f, s]) => `<path d="${d}" fill="${f}" stroke="${s}"/>`).join('')}</svg>`;
const svgL = (d, c) => `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const LIC = { top: 'M5 4h14M9 9h6v10H9z', center: 'M5 12h4M15 12h4M9 6h6v12H9z', bottom: 'M5 20h14M9 5h6v10H9z', left: 'M4 6h16M4 12h10M4 18h13', hc: 'M4 6h16M7 12h10M5.5 18h13', right: 'M4 6h16M10 12h10M7 18h13' };
const NAV = [
  ['theme', '테마', '<path d="M4 17V3h12"/><rect x="8" y="7" width="12" height="15" rx="1"/><rect x="11" y="10.5" width="6" height="3" fill="#F0655B" stroke="none"/>'],
  ['color', '색', '<circle cx="15.5" cy="15.5" r="5.5" fill="#F0655B" stroke="none"/><circle cx="9" cy="9" r="5.5"/><circle cx="15.5" cy="15.5" r="5.5"/>'],
  ['fx', '효과', '<rect x="3" y="4" width="18" height="16" rx="1.5"/><rect x="7" y="10" width="10" height="4" fill="#F0655B" stroke="none"/>'],
  ['text', '글', '<path d="M5 6V4h14v2M12 4v16M9 20h6"/><rect x="15" y="13" width="5" height="5" fill="#F0655B" stroke="none"/>'],
  ['photo', '사진', '<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M3 16.5l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.9" fill="#F0655B" stroke="none"/>'],
];
const FONT_CH = [['batang', '명조'], ['sans', '고딕'], ['dodum', '도담'], ['yeon', '연성'], ['hand', '손글씨']];
const EMPHS = [['none', '없음'], ['underline', '밑줄'], ['marker', '형광펜'], ['gold', '굵게+색'], ['box', '글상자'], ['wavy', '물결 밑줄']];
const FILTERS = [['', '원본'], ['gray', '흑백'], ['sepia', '세피아'], ['warm', '따뜻하게'], ['cool', '차갑게'], ['fade', '빛바랜'], ['vivid', '선명하게']];
const LEGACY_L = { center: 'center-center', left: 'center-left', bottom: 'bottom-left', quote: 'center-left' };
const PH0 = { zoom: 1, filter: '', dark: 0.18, soft: 0, contrast: 0, blurAll: 0, fade: { kind: '', dir: 'bottom', str: 0.7, range: 0.75, color: '#000000' }, glass: { tone: '', pos: 'center', blur: 14, op: 0.28, shape: 'box' } };
const SAMPLE = '오래 남는 건 정답이 아니라, 끝까지 붙잡고 있던 질문이었다.';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CSS = `
#deckEd{position:fixed;inset:0;z-index:60;background:linear-gradient(180deg,#F6F2EF 0%,#F3EEEA 100%);color:#2A2723;font-family:"Apple SD Gothic Neo","Noto Sans KR",sans-serif;display:flex;flex-direction:column;overflow:hidden;padding:var(--sat,0) 0 0;-webkit-user-select:none;user-select:none;overscroll-behavior:none}
#deckEd *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
#deckEd button{all:unset;box-sizing:border-box;cursor:pointer}
#deckEd .pg-bar{font-family:var(--font)}
#deckEd .pg-bar .pg-act{display:flex;align-items:center;gap:5px;height:44px;padding:0 10px;border-radius:22px;color:#FFFFFF;font-size:14px;font-weight:700;white-space:nowrap}
#deckEd .pg-bar .pg-act:active{background:rgba(255,255,255,.12)}
#deckEd .pg-bar .pg-act.danger{color:#FF8A7A}
#deckEd .pg-bar .pg-act:disabled{opacity:.35}
#deckEd .rail{display:flex;gap:6px;overflow-x:auto;padding:3px 18px 3px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
#deckEd .rail::-webkit-scrollbar,#deckEd .track::-webkit-scrollbar,#deckEd .dots::-webkit-scrollbar{display:none}
#deckEd .ttile{flex-shrink:0;display:flex;flex-direction:column;align-items:center;gap:5px;padding:4px 0}
#deckEd .src{flex-shrink:0;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:16px;background:#F4F0EA;font-size:12px;font-weight:700;color:#1E1C1A}
#deckEd .look{flex-shrink:0;min-width:44px;display:flex;flex-direction:column;align-items:center;gap:5px}
#deckEd .fchip{flex-shrink:0;height:26px;padding:0 10px;border-radius:13px;font-size:11px;font-weight:700;white-space:nowrap;display:inline-flex;align-items:center}
#deckEd .srow{display:flex;align-items:center;gap:10px;padding:2px 20px;font-size:11px;color:#2A2723}
#deckEd .rng{-webkit-appearance:none;appearance:none;flex:1;height:28px;margin:0;background:transparent}
#deckEd .rng::-webkit-slider-runnable-track{height:2px;border-radius:1px;background:linear-gradient(90deg,#1E1C1A var(--p),#E2DCD3 var(--p))}
#deckEd .rng::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;margin-top:-8px;border-radius:9px;background:#fff;box-shadow:0 0 0 1.5px #1E1C1A,0 1px 3px rgba(0,0,0,.2)}
#deckEd .chk{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 4px;font-size:11px;font-weight:700}
#deckEd .thumb{display:flex;flex-direction:column;align-items:center;gap:8px}
#deckEd .back{display:inline-flex;align-items:center;gap:6px;height:30px;margin:0 14px;padding:0 6px;font-size:13px;font-weight:800;color:#1E1C1A;align-self:flex-start}
#deckEd .pbig{border-radius:8px;overflow:hidden;display:flex}
#deckEd .dot5{flex-shrink:0;width:42px;height:42px;border-radius:21px}
#deckEd .trow{display:flex;align-items:center;gap:12px}
#deckEd .etile{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center}
#deckEd .icob{width:44px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:#F4F0EA}
#deckEd .dot{flex-shrink:0;width:26px;height:26px;border-radius:13px}
#deckEd .pg{height:24px;padding:0 3px;display:flex;align-items:center}
#deckEd .pop{height:32px;padding:0 11px;border-radius:16px;font-size:12px;font-weight:700;white-space:nowrap;display:inline-flex;align-items:center}
#deckEd .bar{height:40px;padding:0 14px;border-radius:14px;display:flex;align-items:center;justify-content:center;gap:6px;transition:background .2s}
#deckEd .icon{width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:22px}
#deckEd .track{display:flex;gap:12px;overflow-x:auto;align-items:center;scrollbar-width:none;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch}
#deckEd .slot{flex:0 0 auto;scroll-snap-align:center;position:relative;overflow:hidden;border-radius:18px;box-shadow:0 0 0 1px rgba(60,40,25,.08),0 2px 6px rgba(60,40,25,.12),0 12px 26px rgba(60,40,25,.16);transition:opacity .25s;background:#E8E1D9}
#deckEd .slot canvas{display:block;width:100%;height:100%}
#deckEd .slot{outline:2.5px solid transparent;outline-offset:2px;transition:opacity .25s,outline-color .35s}
#deckEd .slot.hit{outline-color:#2F7FE0}
#deckEd .seg{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:17px;background:rgba(234,226,220,.85)}
#deckEd .seg button{height:28px;padding:0 12px;border-radius:14px;font-size:12.5px;font-weight:700;color:#6E675E;white-space:nowrap;transition:background .15s,color .15s}
#deckEd .seg button.on{background:#1E1C1A;color:#FFFFFF}
#deckEd .stp{min-width:0;height:34px;display:flex;align-items:center;border-radius:17px;background:rgba(234,226,220,.6)}
#deckEd .stp button{flex:none;width:38px;height:34px;display:grid;place-items:center;border-radius:17px}
#deckEd .stp button:active{background:rgba(30,28,26,.1)}
#deckEd .stp .lb{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;font-size:12.5px;color:#1E1C1A}
#deckEd .stp .lb small{flex:none;font-size:10.5px;font-weight:700;color:#8A837A}
#deckEd .stp .lb b{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#deckEd .stp .strip{flex:none;display:flex;width:48px;height:14px;border-radius:7px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(30,28,26,.12)}
#deckEd .dots{display:flex;justify-content:center}
#deckEd .dots .pbar{width:150px;gap:8px}
#deckEd .dots[hidden]{display:none}
#deckEd .dots .step{display:flex;align-items:center;gap:0;height:34px;padding:0 2px;border-radius:17px;background:rgba(30,28,26,.07);font-size:15px;color:#6E675E;font-family:var(--font)}
#deckEd .dots .step b{color:#1E1C1A;font-weight:800}
#deckEd .dots .step span{min-width:50px;text-align:center}
#deckEd .dots .stp{width:32px;height:32px;display:grid;place-items:center;border-radius:17px;color:#1E1C1A}
#deckEd .dots .stp:active{background:rgba(30,28,26,.08)}
#deckEd .dots .stp:disabled{opacity:.25}
#deckEd .sheet{position:absolute;left:0;right:0;bottom:0;z-index:2;max-height:min(500px,66dvh);overflow-y:auto;background:rgba(255,255,255,.96);border-radius:22px 22px 0 0;box-shadow:0 -8px 28px rgba(70,45,25,.14);padding:6px 0 calc(74px + var(--sab,0px))}
#deckEd .nav{position:absolute;left:0;right:0;bottom:0;z-index:3;padding:8px 16px calc(18px + var(--sab,0px))}
#deckEd .floatbar{position:absolute;left:0;right:0;bottom:calc(80px + var(--sab,0px));z-index:4;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
#deckEd .floatbar .rng::-webkit-slider-runnable-track{background:linear-gradient(90deg,#FFFFFF var(--p),rgba(255,255,255,.22) var(--p))}
#deckEd .floatbar .rng::-webkit-slider-thumb{box-shadow:0 1px 4px rgba(0,0,0,.4)}
#deckEd button{touch-action:manipulation}
#deckEd .tb{height:34px;padding:0;border-radius:17px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
#deckEd .floatbar>div{pointer-events:auto;display:flex;align-items:center;gap:4px;padding:4px;border-radius:22px;background:rgba(42,39,35,.92);box-shadow:0 8px 24px rgba(30,20,10,.25)}
#deckEd .grid{position:absolute;left:0;right:0;top:calc(48px + var(--sat,0px));bottom:0;z-index:5;overflow-y:auto;background:linear-gradient(180deg,#F6F2EF 0%,#F3EEEA 100%);padding:10px 18px 30px}
#deckEd .vsw{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:17px;background:rgba(234,226,220,.85);flex:none}#deckEd .vsw button{width:36px;height:28px;border-radius:14px;display:grid;place-items:center;background:transparent;opacity:.45;transition:background .15s,opacity .15s}#deckEd .vsw button.on{background:#FFFFFF;opacity:1;box-shadow:0 1px 4px rgba(70,45,25,.16)}#deckEd .dots .pbar{width:100%;max-width:220px}#deckEd .spread{position:absolute;left:0;right:0;top:calc(48px + var(--sat,0px));bottom:calc(178px + var(--sab,0px));z-index:3;overflow-y:auto;background:linear-gradient(180deg,#F6F2EF 0%,#F3EEEA 100%);padding:12px 16px 16px}
#deckEd .big{position:absolute;inset:0;z-index:7;background:rgba(24,21,18,.9);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px}
#deckEd .busy{position:absolute;inset:0;z-index:9;background:rgba(246,242,239,.7);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700}
`;

/**
 * opts: { book, excerpts: [{id,text,source}], saved: book.deck, photoOf: (itemId) => Promise<Blob|null>, bookPhotos: [{id,blob,thumb}],
 *         coverBlob, handle, no, startKey, toast }
 * 저장하면 { deck, cards: [{ key, itemId, kind, text, source, spec, bgBlob }], render: (i, size?) => canvas } 를, 그냥 닫으면 null
 */
export function openDeckEditor(opts) {
  const { book, excerpts = [], saved = null, bookPhotos = [], toast = () => {} } = opts;
  return new Promise(async (resolve) => {
    await loadDeckFonts();
    const CARDS = opts.only === 'cover' ? [{ key: 'cover', kind: 'cover' }] : opts.cards && opts.cards.length ? opts.cards.map((c) => ({ ...c })) : [{ key: 'cover', kind: 'cover' }, ...excerpts.filter((x) => !((saved && saved.hidden) || []).includes(x.id)).map((x) => ({ key: x.id, kind: 'quote', text: x.text, source: x.source || '' })), { key: 'end', kind: 'end' }];
    if (opts.addIntro && !CARDS.some((c) => c.kind === 'intro')) CARDS.unshift({ key: 'intro', kind: 'intro', text: '', source: '' }); // ＋더보기 → 첫 장 만들기
    const N = CARDS.length;
    // 고른 카드만 편집(opts.focus = 카드 key 목록): 넘겨 보기 · 점 · 모아 보기에 그 카드들만 둔다. 색 흐름은 묶음 전체 기준 그대로
    const FOC = Array.isArray(opts.focus) && opts.focus.length ? CARDS.map((c, i) => (opts.focus.includes(c.key) ? i : -1)).filter((i) => i >= 0) : null;
    const VIS = FOC && FOC.length ? FOC : CARDS.map((_, i) => i);
    const posOf = (i) => Math.max(0, VIS.indexOf(i));
    const GRP = !!(FOC && FOC.length > 1); // 여러 장 골라 편집: 테마 · 색 · 글꼴 · 크기는 고른 카드 모두에
    const WHOLE = opts.mode === 'all' && opts.only !== 'cover'; // 전체 편집: 비율·테마·색·사진·글을 모든 카드에 한꺼번에
    const SCOPE0 = VIS.length > 1 ? 'all' : 'one'; // 바꿀 범위: 여러 장이면 「전체」에서 시작하고, 위 스위치로 「이 카드만」으로 바꾼다
    const NAVS = NAV;
    const CAN_RATIO = true; // 비율은 어느 편집에서나 바꿀 수 있다 (비율은 묶음 전체에 함께 적용)
    const sv = saved && saved.v === 1 ? saved : null;
    const s = { th: (sv && sv.th) || 'mini', ratio: (sv && sv.ratio) || '9:16', emph: (sv && sv.emph) || null, emc: (sv && sv.emc) || '', cc: {}, cl: {}, cv: {}, cs: {}, ems: {}, ces: {}, cr: {}, sp: {}, clh: {}, ct: {}, ce: {}, cf: {}, itemIds: {}, tb: {}, im: {}, lay: {}, ph: {}, slotSel: null, appPick: null, appAll: false,
      sel: 0, tab: null, pstep: null, scope: SCOPE0, guide: false, view: opts.startView || 'edit', pick: opts.startView === 'grid' ? [] : null, hid: (sv && sv.hidden) || [], big: 0, emphOpen: false, showBook: false };
    if (sv) for (const c of sv.cards || []) {
      const i = CARDS.findIndex((x) => x.key === c.key);
      if (i < 0) continue;
      if (c.cc) s.cc[i] = { ...c.cc };
      if (c.cl) s.cl[i] = c.cl;
      if (c.cv) s.cv[i] = c.cv; // 표지 레이아웃
      if (c.ct) s.ct[i] = c.ct;
      if (c.ce) s.ce[i] = c.ce;
      if (c.fs) s.cs[i] = c.fs;
      if (c.cf) s.cf[i] = c.cf;
      if (c.es) s.ces[i] = c.es;
      if (c.cr) s.cr[i] = c.cr;
      if (c.sp) s.sp[i] = c.sp; // 고른 부분마다 준 크기 · 굵게 · 하이라이트
      if (c.lh) s.clh[i] = c.lh;
      if (c.tb) s.tb[i] = c.tb;
      if (c.im) s.im[i] = c.im === 'covers' || c.im === 'photos' ? 'grid' : c.im; // 예전 표지 모음 · 사진 모음은 사진 틀로 연다
      if (c.lay) s.lay[i] = c.lay; else if (c.im === 'covers') s.lay[i] = 'band16'; else if (c.im === 'photos') s.lay[i] = 'row3';
      if (Array.isArray(c.ph)) s.ph[i] = c.ph.map((e) => (e == null ? null : typeof e === 'object' ? e : { id: e }));
      if (c.em) s.ems[i] = c.em;
      if (c.itemId) s.itemIds[i] = c.itemId;
      if (c.cc && c.cc.bgk === 'photo' && !c.cc.img && c.itemId && opts.photoOf) { try { const b = await opts.photoOf(c.itemId); if (b) s.cc[i].img = b; else s.cc[i].bgk = 'flat'; } catch (e) { s.cc[i].bgk = 'flat'; } }
    }
    CARDS.forEach((c, i) => { if (c.itemId && !s.itemIds[i]) s.itemIds[i] = c.itemId; }); // 이미 있는 카드 페이지는 그 자리에 고쳐 저장
    if (opts.startKey) { const i = CARDS.findIndex((x) => x.key === opts.startKey); if (i >= 0) s.sel = i; }
    if (!VIS.includes(s.sel)) s.sel = VIS[0];
    if (opts.startTool === 'box') { s.tab = 'text'; s.tsub = 'box'; }
    const AUTHOR = String((Array.isArray(book.authors) ? book.authors.join(', ') : book.authors) || book.author || '').trim();
    // 첫 화면 제목 · 작가 자리: 틀에 작가 자리가 없으면 제목 자리를 위(제목) · 아래(작가)로 나눈다
    const introRects = (lay, ratio) => {
      const L = introLayout(lay, ratio); if (L.sub) return { title: L.title, sub: L.sub };
      const t = L.title, th = t.h * 0.62;
      return { title: { ...t, h: th }, sub: { x: t.x + t.w * 0.1, y: t.y + th + t.h * 0.04, w: t.w * 0.8, h: t.h * 0.26 } };
    };
    CARDS.forEach((c, i) => { if (c.kind !== 'intro' || s.im[i] !== 'grid' || !s.tb[i]) return; const L = introRects(s.lay[i] || 'ring', s.ratio); let n = 0; s.tb[i] = s.tb[i].map((b) => { if (!b.pre) return b; const r = n++ === 0 ? L.title : L.sub; return r ? { ...b, ...r } : b; }); if (n === 1 && AUTHOR && !s.tb[i].some((b) => String(b.t || '').trim() === AUTHOR)) s.tb[i] = [...s.tb[i], { ...L.sub, t: AUTHOR, wt: 400, pre: true }]; }); // 제목만 있던 첫 화면에는 작가 이름을 더한다 // 틀 모양이 바뀌었어도 미리 넣은 제목은 틀 제목 자리에
    if (opts.startTool === 'intro') { const ii = CARDS.findIndex((c) => c.kind === 'intro'); if (ii >= 0 && !(s.tb[ii] || []).length) { s.im[ii] = s.im[ii] || 'text'; s.tb[ii] = [{ x: 0.1, y: 0.4, w: 0.8, h: 0.16, t: book.title || '', pre: true }]; } }
    let coverBmp = null;
    try { if (opts.coverBlob) coverBmp = await createImageBitmap(opts.coverBlob); } catch (e) { coverBmp = null; }
    const bmps = new Map(); // Blob → ImageBitmap
    // 사진 틀 칸의 그림: 큰 사진을 그대로 쓰면 저장할 때 아이폰에서 빠질 수 있어 칸 크기에 맞춰 줄여 둔다 (긴 쪽 max px)
    const pics = new Map();
    const picOf = (b, max = 700) => {
      if (!b) return Promise.resolve(null);
      if (!pics.has(b)) pics.set(b, new Map());
      const m = pics.get(b);
      if (!m.has(max)) m.set(max, new Promise((res) => {
        const u = URL.createObjectURL(b), im = new Image();
        im.onload = () => { const sc = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.naturalWidth * sc)); cv.height = Math.max(1, Math.round(im.naturalHeight * sc)); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); res(cv); };
        im.onerror = () => { URL.revokeObjectURL(u); res(null); };
        im.src = u;
      }));
      return m.get(max);
    };
    // 칸에 넣은 사진: 앱에 있는 사진은 id로, 새로 고른 사진은 파일로 들고 있다
    const idBlobs = new Map();
    const entBlob = (e) => { if (!e) return Promise.resolve(null); if (e.file) return Promise.resolve(e.file); if (!e.id || !opts.itemBlob) return Promise.resolve(null); if (!idBlobs.has(e.id)) idBlobs.set(e.id, opts.itemBlob(e.id).catch(() => null)); return idBlobs.get(e.id); };
    let entN = Date.now() % 1e7; // 다시 연 편집기에서도 겹치지 않게
    const bmpOf = async (b) => { if (!b) return null; if (!bmps.has(b)) { try { bmps.set(b, await createImageBitmap(b)); } catch (e) { bmps.set(b, null); } } return bmps.get(b); };
    let dirty = !!opts.dirty0, closed = false;

    // ── 화면 뼈대 ──
    const style = document.createElement('style'); style.textContent = CSS;
    const root = document.createElement('div'); root.id = 'deckEd'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '카드 편집');
    root.innerHTML = `<div class="hdr" style="height:48px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;padding:0 10px">
        <button class="icon" data-k="close" aria-label="뒤로"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg></button>
        <div style="font-size:17px;font-weight:800;display:flex;align-items:center;gap:6px">${opts.from ? `<span style="font-size:14px;font-weight:700;color:#A39B90">${opts.from} ›</span>` : ''}${VIS.length > 1 ? '<div class="seg" data-k="scope" role="group" aria-label="바꿀 범위"><button type="button" data-sc="all"></button><button type="button" data-sc="one">이 카드만</button></div>' : `<span data-k="ttl">${opts.only === 'cover' ? '표지 편집' : '카드 편집'}</span>`}</div>
        <div style="display:flex;align-items:center">
          <button class="icon" data-k="grid" aria-label="모아보기"${opts.only || VIS.length < 2 ? ' hidden' : ''}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linejoin="round"><rect x="13.5" y="13.5" width="7" height="7" fill="#F0655B" stroke="none"/><rect x="3.5" y="3.5" width="7" height="7"/><rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/></svg></button>
          <button class="icon" data-k="save" style="width:auto;padding:0 14px 0 6px;font-size:14px;font-weight:700;color:#D9533F">저장</button>
        </div></div>
      ${CAN_RATIO ? '<div style="height:44px;flex-shrink:0;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 14px 0 20px"><div class="dots" aria-label="카드 위치" style="flex:1;min-width:0;display:flex;justify-content:flex-start"></div><div style="display:flex;align-items:center;gap:6px;flex:none"><button data-k="ratio" aria-label="비율 바꾸기" style="display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 12px;border-radius:14px;background:rgba(234,226,220,.8);color:#1E1C1A;font-size:12px;font-weight:700"></button>' + (opts.only !== 'cover' ? '<button data-k="intro" style="display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:14px;background:rgba(234,226,220,.8);color:#1E1C1A;font-size:12px;font-weight:700"></button>' : '') + (VIS.length > 1 ? '<div class="vsw" role="group" aria-label="보기 방식"><button type="button" data-v="one" aria-label="한장씩 보기"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linejoin="round"><rect x="6.5" y="3" width="11" height="18" rx="1.6"/></svg></button><button type="button" data-v="grid" aria-label="모아보기"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7"/><rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7"/></svg></button></div>' : '') + '</div></div>' : ''}
      <div data-k="quick" style="height:40px;flex-shrink:0;display:flex;align-items:center;gap:8px;padding:0 14px"></div>
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden">
        <div class="track" aria-label="카드 넘겨 보기"></div>
      </div>
      <input type="file" accept="image/*" hidden data-f="album">
      <input type="file" accept="image/*" capture="environment" hidden data-f="cam">
      <input type="file" accept="image/*" multiple hidden data-f="albums">
      <input type="file" accept="image/*" capture="environment" hidden data-f="cam2">
      <input type="color" data-f="slotpicker" aria-hidden="true" tabindex="-1" style="position:absolute;left:50%;bottom:120px;width:1px;height:1px;opacity:0;pointer-events:none">
      <input type="color" data-f="bgpicker" aria-hidden="true" tabindex="-1" style="position:absolute;left:50%;bottom:120px;width:1px;height:1px;opacity:0;pointer-events:none">
      <input type="color" data-f="picker" aria-hidden="true" tabindex="-1" style="position:absolute;left:50%;bottom:120px;width:1px;height:1px;opacity:0;pointer-events:none">
      <div class="layer"></div>`;
    const track = root.querySelector('.track'), dotsEl = root.querySelector('.dots'), layer = root.querySelector('.layer');
    const pbar = pageBar({ label: '장', onPick: (k) => { const i = VIS[k]; if (i == null || i === s.sel) return; s.sel = i; to(i, false); set({ emphOpen: false }); } });
    dotsEl.append(pbar.el);
    const slots = CARDS.map((c, i) => {
      const d = document.createElement('div'); d.className = 'slot'; d.dataset.i = i;
      const cv = document.createElement('canvas'); d.append(cv); if (VIS.includes(i)) track.append(d);
      d.addEventListener('click', (e) => tap(i, e));
      return { el: d, cv, sig: '' };
    });
    document.head.append(style); document.body.append(root); document.body.classList.add('ce-open');
    const appEl = document.getElementById('app'); const wasInert = appEl ? appEl.inert : false; if (appEl) appEl.inert = true;

    // ── 상태 도우미 (시안과 같은 규칙) ──
    const th = () => themeOf(s.th);
    const thAt = (i) => themeOf(s.ct[i] || s.th); // 카드마다 따로 고른 테마가 있으면 그것
    const emphOf = (i = s.sel) => s.ce[i] || (s.ct[i] ? thAt(i).emph : s.emph || th().emph);
    const colorAt = (i) => s.cc[i] || { bgk: 'flat', pal: thAt(i).pal, idx: flowIdx(thAt(i), N)[i] };
    const layoutAt = (i) => s.cl[i] || setPart(thAt(i), i, CARDS[i].kind).layout; // 묶음 테마는 카드마다 글 위치도 바뀐다
    // 강조 모양: 전체 적용이면 모든 카드, 아니면 지금 카드만
    const setEmph = (id) => { hit(); if (all()) return change({ emph: id, ce: {} }); const ce = { ...s.ce }; for (const i of tgs()) ce[i] = id; change({ ce }); };
    // 테마: 전체 적용이면 모든 카드, 아니면 지금 카드만 바꾼다
    const pickTheme = (t) => {
      hit();
      if (all()) {
        const cc = {}; for (let i = 0; i < N; i++) { const c = s.cc[i]; if (c && c.bgk === 'photo' && c.img) cc[i] = { ...c, pal: t.pal, idx: flowIdx(t, N)[i] }; }
        return change({ th: t.id, emph: null, cc, cl: {}, ct: {}, ce: {}, cf: {} });
      }
      const cc = { ...s.cc }, cl = { ...s.cl }, ce = { ...s.ce }, cf = { ...s.cf }, ct = { ...s.ct }, fl = flowIdx(t, N);
      for (const i of tgs()) {
        const c = s.cc[i];
        if (c && c.bgk === 'photo' && c.img) cc[i] = { ...c, pal: t.pal, idx: fl[i] }; else delete cc[i];
        delete cl[i]; delete ce[i]; delete cf[i]; ct[i] = t.id;
      }
      change({ ct, cc, cl, ce, cf });
    };
    const vhAt = (i) => { const l = layoutAt(i); return LEGACY_L[l] || l; };
    const emOf = (i) => emSpans(s.ems[i] || pickEm(CARDS[i].text), String(CARDS[i].text || '').length); // 강조 자리 목록(여러 군데)
    const phOf = (c) => ({ ...PH0, ...(c.ph || {}), fade: { ...PH0.fade, ...((c.ph && c.ph.fade) || {}) }, glass: { ...PH0.glass, ...((c.ph && c.ph.glass) || {}) } });
    // 저장된 설정이 없어도 사진을 바탕으로 쓴 카드(예전 카드 포함)는 그 사진 바탕을 그대로 살린다
    for (let i = 0; i < N; i++) {
      const c = CARDS[i], cur = s.cc[i];
      if (!c.hasBg || !c.itemId || !opts.photoOf || (cur && cur.bgk === 'photo' && cur.img)) continue;
      if (cur && cur.bgk && cur.bgk !== 'photo') continue; // 저장할 때 일부러 사진을 뺀 카드
      try { const b = await opts.photoOf(c.itemId); if (b) s.cc[i] = { ...colorAt(i), bgk: 'photo', img: b, ...(c.ph ? { ph: c.ph } : {}) }; } catch (e) { /* 그대로 */ }
    }
    // 바꿀 범위(위 스위치): 「전체」면 모든 카드(골라 온 카드 · 모아 보기에서 고른 카드가 있으면 그 카드들), 「이 카드만」이면 지금 카드 한 장
    const PK = () => (s.pick && s.pick.length > 1 ? s.pick : null);
    const grp = () => (s.pick && s.pick.length ? s.pick : GRP ? FOC : null);
    const pickOn = () => s.view === 'grid' && !!(s.pick && s.pick.length); // 모아 보기에서 카드를 골라 둔 동안은 늘 고른 카드에
    const wide = () => s.scope !== 'one' || pickOn();
    const refI = () => { const g = wide() ? grp() : null; return g && !g.includes(s.sel) ? Math.min(...g) : s.sel; }; // 위 줄에 지금 테마 · 색을 보여 줄 카드
    const all = () => wide() && !grp();
    const MANY = () => wide() && !!grp() && grp().length > 1;
    const tg = (i) => (!wide() ? i === s.sel : grp() ? grp().includes(i) : true); // 이번 편집이 닿는 카드
    const tgs = () => CARDS.map((_, i) => i).filter(tg);
    // 여러 장이 함께 바뀔 때: 바뀌는 카드에 파란 테두리를 잠깐 보여 주고, 처음 한 번은 말로도 알린다
    let hitT = 0, toldAll = WHOLE, rev = 0;
    const flash = () => { clearTimeout(hitT); slots.forEach((sl, i) => sl.el.classList.toggle('hit', tg(i))); hitT = setTimeout(() => slots.forEach((sl) => sl.el.classList.remove('hit')), 1500); };
    const hit = () => { const n = wide() ? tgs().length : 1; if (n < 2) return; flash(); if (!toldAll) { toldAll = true; toast(`카드 ${n}장이 함께 바뀌어요 · 한 장만 바꾸려면 「이 카드만」`, 3000); } };
    let hold = false; // 끌개를 끄는 동안에는 판을 다시 만들지 않는다 (카드만 다시 그린다)
    const set = (p) => { Object.assign(s, p); if (hold) { updateTrack(); pump(); } else refresh(); };
    const change = (p) => { dirty = true; rev++; set(p); };
    const setOne = (patch) => { const one = 'img' in patch; if (!one) hit(); const cc = { ...s.cc }; for (const i of (one ? [s.sel] : tgs())) cc[i] = { ...colorAt(i), ...patch }; change({ cc }); }; // 사진을 넣는 일만 늘 지금 카드 한 장
    const setPh = (p) => {
      hit();
      const cc = { ...s.cc }, fx = s.tab === 'fx'; // 효과(번짐·글 상자)는 사진이 없는 카드에도 붙는다
      for (let i = 0; i < N; i++) {
        if (!tg(i)) continue;
        const c = colorAt(i);
        if (!fx && i !== s.sel && !(c.img && c.bgk === 'photo')) continue; // 전체 적용이어도 사진이 없는 카드에는 사진을 붙이지 않는다
        cc[i] = { ...c, ...(fx && !(c.bgk === 'photo' && c.img) ? {} : { bgk: 'photo' }), ph: { ...phOf(c), ...p } };
      }
      change({ cc });
    };
    const curPh = () => phOf(colorAt(s.sel));
    const setFade = (p) => setPh({ fade: { ...curPh().fade, ...p } });
    const setGlass = (p) => setPh({ glass: { ...curPh().glass, ...p } });
    const setL = (id) => { hit(); const cl = { ...s.cl }; for (let i = 0; i < N; i++) if (tg(i)) cl[i] = id; change({ cl }); };
    const fontAt = (i) => s.cf[i] || thAt(i).font;
    const setFont = (id) => { hit(); const cf = { ...s.cf }; for (let i = 0; i < N; i++) if (tg(i)) cf[i] = id; change({ cf }); };
    const fsNow = () => { const fsv = s.cs[s.sel] || 1, sl = slots[s.sel]; return Math.min(fsv, (sl && sl.fs) || fsv); }; // 실제로 그려진 글자 크기
    const setLh = (v) => { hit(); const clh = { ...s.clh }; for (let i = 0; i < N; i++) if (tg(i)) clh[i] = v; change({ clh }); }; // 본문 줄 사이
    const setEs = (v) => { hit(); const ces = { ...s.ces }; for (let i = 0; i < N; i++) if (tg(i)) ces[i] = v; change({ ces }); }; // 강조한 글자만 크기
    const setFs = (v) => { hit(); const cs = { ...s.cs }; for (let i = 0; i < N; i++) if (tg(i)) cs[i] = v; change({ cs }); };
    const shuffleAll = (p) => {
      hit();
      const o = [0, 1, 2, 3, 4];
      for (let k = o.length - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [o[k], o[r]] = [o[r], o[k]]; }
      const cc = { ...s.cc }; tgs().forEach((i, k) => { cc[i] = { ...colorAt(i), pal: p.id, idx: o[(all() ? i : k) % 5], hex: '' }; });
      change({ cc });
    };

    // 카드 한 장의 그림 재료
    const tOf = (i) => { const c = colorAt(i), pal = palOf(c.pal); return c.hex ? colorOf({ ...pal, c: [c.hex, ...pal.c] }, 0) : colorOf(pal, c.idx); }; // 직접 고른 바탕색이 있으면 그 색으로
    const specOf = (i) => {
      const c = colorAt(i), card = CARDS[i];
      return { kind: card.kind, T: { ...tOf(i), font: fontAt(i), emph: emphOf(i), layout: layoutAt(i), texture: !!thAt(i).texture, deco: thAt(i).deco || '', soft: !!thAt(i).soft }, layout: layoutAt(i), pg: i, num: CARDS.slice(0, i + 1).filter((c) => c.kind === 'quote').length, // num = 문장 카드 몇 번째인지(카드에 크게 쓰는 번호)
        bgk: c.bgk === 'photo' && c.img ? 'photo' : c.bgk === 'grad' ? 'grad' : 'flat', ph: c.bgk === 'photo' || c.ph ? phOf(c) : null, fs: s.cs[i] || 1, emSize: s.ces[i] || 1, lineH: s.clh[i] || 0, roles: card.kind === 'quote' ? s.cr[i] || null : null, spans: card.kind === 'quote' ? s.sp[i] || null : null, emc: s.emc || '', ratio: s.ratio, cv: card.kind === 'cover' ? s.cv[i] || null : null,
        text: card.text || '', em: card.kind === 'quote' ? emOf(i) : null, source: card.source || '', title: book.title || '', author: (Array.isArray(book.authors) ? book.authors.join(', ') : book.authors) || book.author || '', no: opts.no || 1, handle: opts.handle || '', ghost: s.ghost === i, boxes: s.tb[i] || null, intro: card.kind === 'intro' ? s.im[i] || 'text' : null, lay: card.kind === 'intro' ? s.lay[i] || 'ring' : null, phs: card.kind === 'intro' && s.im[i] === 'grid' ? (s.ph[i] || []).map((e) => (e ? e.id || e.u || e.c || 1 : 0)) : null, hl: s.slotSel && s.slotSel.i === i ? s.slotSel.k : null, plus: true, ghostBox: s.gbox && s.gbox.i === i ? s.gbox.k : -1 };
    };
    const draw = async (i, size, guide, final = false) => {
      const d = specOf(i), c = colorAt(i);
      d.img = d.bgk === 'photo' ? await bmpOf(c.img) : null;
      if (d.bgk === 'photo' && !d.img) d.bgk = 'flat';
      if (d.kind === 'cover') d.coverImg = coverBmp;
      if (d.kind === 'intro' && d.intro === 'grid') { // 첫 화면 사진 틀: 칸마다 고른 사진
        const L = introLayout(d.lay, s.ratio), ents = s.ph[i] || [], max = d.lay === 'one' ? 1400 : d.lay === 'row3' || d.lay === 'four' ? 900 : 500;
        d.pics = await Promise.all(L.cells.map((_, k) => entBlob(ents[k]).then((b) => picOf(b, max))));
        d.cols = L.cells.map((_, k) => (ents[k] && ents[k].c) || null); // 사진 대신 색으로 채운 칸
      }
      if (final) { d.plus = false; d.hl = null; }
      d.guide = !!guide;
      return renderDeckCard(d, size);
    };

    // ── 카드 자리 · 크기 ──
    let geo = { sc: 1, boxW: 300, boxH: 375, step: 312 };
    const measure = () => {
      const W = root.clientWidth, Hh = root.clientHeight;
      const H = RATIO_H[s.ratio];
      const availW = W - 64, availH = Hh - 48 - 72 - 24 - 34 - (CAN_RATIO ? 16 : 0) - 40; // 40: 테마 · 색 넘기기 줄
      const sc = Math.max(0.4, Math.min(availW / 300, availH / H));
      const boxW = Math.round(300 * sc), boxH = Math.round(H * sc);
      geo = { sc, boxW, boxH, step: boxW + 12, W };
      track.style.padding = `${CAN_RATIO ? 6 : 20}px ${Math.round((W - boxW) / 2)}px 52px`; track.style.marginBottom = '-38px';
      slots.forEach((sl) => { sl.el.style.width = boxW + 'px'; sl.el.style.height = boxH + 'px'; });
    };
    const to = (i, smooth) => track.scrollTo({ left: posOf(i) * geo.step, behavior: smooth ? 'smooth' : 'auto' });
    let scrollT = 0, placed = false; // placed: 처음(또는 크기가 바뀐 뒤) 지금 카드 자리로 옮기기 전의 넘김 신호는 무시한다 (안 그러면 열자마자 첫 카드로 바뀐다)
    const jump = () => { placed = false; requestAnimationFrame(() => { to(s.sel, false); requestAnimationFrame(() => { placed = true; }); }); };
    track.addEventListener('scroll', () => {
      if (!placed) return;
      const i = VIS[Math.max(0, Math.min(VIS.length - 1, Math.round(track.scrollLeft / geo.step)))];
      if (i !== s.sel) { s.sel = i; s.emphOpen = false; clearTimeout(scrollT); scrollT = setTimeout(refresh, 60); updateTrack(); }
    }, { passive: true });
    // 지금 카드를 누르면 글 툴바와, 누른 자리에 떠 있는 단추(글 고치기 · 글 상자). 만든 글 상자를 누르면 바로 고친다
    function tap(i, e) {
      if (swallow) { swallow = false; return; }
      if (i !== s.sel) { s.sel = i; to(i, true); set({ emphOpen: false, fab: null }); return; }
      if (selR) { selR = null; selDraw(); return; } // 글을 골라 둔 채로 카드의 다른 곳을 누르면 고르기만 푼다
      if (inl || Date.now() - finAt < 500 || (s.tab === 'text' && s.tsub && s.tsub !== 'font')) return;
      const r = slots[i].el.getBoundingClientRect(), fx = e ? (e.clientX - r.left) / r.width : 0.5, fy = e ? (e.clientY - r.top) / r.height : 0.5;
      const hb = (s.tb[i] || []).findIndex((b) => fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h);
      if (s.tab === 'photo' || s.tgrp) return; // 사진 탭은 카드를 끌어 사진을 옮기는 곳
      if (hb >= 0) { set({ fab: null, emphOpen: false }); editBox(i, hb, false); return; }
      if (CARDS[i].kind === 'intro' && s.im[i] === 'grid') { // 사진 틀 칸을 누르면 그 칸에 넣을 사진을 고른다
        const k = introLayout(s.lay[i] || 'ring', s.ratio).cells.findIndex((c) => fx >= c.x && fx <= c.x + c.w && fy >= c.y && fy <= c.y + c.h);
        if (k >= 0) {
          const cur = s.slotSel && s.slotSel.i === i ? s.slotSel.k : null, ph0 = s.ph[i] || [];
          if (cur === k) { set({ fab: null, emphOpen: false, slotSel: null }); return; }
          // 채운 칸을 고른 채로 다른 칸을 누르면 두 칸의 자리를 바꾼다(빈 칸이면 그리로 옮긴다)
          if (cur != null && ph0[cur]) { const ph = [...ph0]; while (ph.length <= Math.max(cur, k)) ph.push(null); [ph[cur], ph[k]] = [ph[k], ph[cur]]; change({ ph: { ...s.ph, [i]: ph }, slotSel: null, fab: null, emphOpen: false }); return; }
          set({ fab: null, emphOpen: false, slotSel: { i, k } });
          if (ph0[k] && !s.swapTold) { s.swapTold = true; tip('다른 칸을 누르면 자리를 바꿔요'); }
          return;
        }
        if (s.slotSel) { set({ slotSel: null }); return; }
      }
      set({ emphOpen: false, fab: s.fab ? null : { i, x: fx, y: fy } });
    }

    // ── 강조할 부분: 글 메뉴가 열려 있을 때 카드의 글을 손가락으로 끌어 고른다 ──
    // 글 탭에서는 카드의 글을 끌면 그 부분이 골라지고, 바로 위에 뜬 막대로 그 부분만 크기 · 굵게 · 하이라이트를 바꾼다
    const canSel = () => s.tab === 'text' && s.view === 'edit' && !inl && (!s.tsub || s.tsub === 'font' || s.tsub === 'size' || s.tsub === 'lh') && CARDS[s.sel].kind === 'quote' && !!String(CARDS[s.sel].text || '').trim();
    let pickD = null, swallow = false, pinch = null, boxD = null, selR = null; // selR: 지금 골라 둔 곳 { i, a, b, hl }
    // 글 상자 만들기: 카드 위를 끌어 자리를 만들고 직접 쓴다 (있는 상자는 눌러 고치고 끌어 옮긴다)
    const canBox = () => s.tab === 'text' && s.tsub === 'box' && !inl && s.view === 'edit';
    const cl01 = (v, a, b) => Math.max(a, Math.min(b, v));
    const boxGuides = () => {
      slots.forEach((sl) => sl.el.querySelectorAll('.bxg').forEach((e) => e.remove()));
      if (!canBox()) return;
      const sl = slots[s.sel];
      (s.tb[s.sel] || []).forEach((b) => { const d = document.createElement('div'); d.className = 'bxg'; d.style.cssText = `position:absolute;z-index:2;pointer-events:none;border:1.5px dashed rgba(240,101,91,.9);border-radius:6px;left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`; sl.el.append(d); });
    };
    const hitAt = (i, e, list, tol = 0.2) => {
      const sl = slots[i], r = sl.el.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      let best = null, bs = 1e9;
      for (const h of list || sl.hits || []) {
        const dy = fy < h.y ? h.y - fy : fy > h.y + h.h ? fy - h.y - h.h : 0, dx = fx < h.x ? h.x - fx : fx > h.x + h.w ? fx - h.x - h.w : 0;
        const sc = dy * 4 + dx; if (sc < bs) { bs = sc; best = h; }
      }
      return best && bs < tol ? best.i : null;
    };
    const tidy = (t, a, b) => { while (b > a && /[\s.,!?。…"'”’)\]]/.test(t[b - 1])) b--; while (a < b && /[\s"'“‘(\[]/.test(t[a])) a++; return [a, b]; };
    const wordSpan = (a, b) => { const t = CARDS[s.sel].text; while (a > 0 && !/\s/.test(t[a - 1])) a--; while (b < t.length && !/\s/.test(t[b])) b++; return [a, b]; }; // 낱말 단위로 맞춘다
    const cutEms = (list, a, b) => list.flatMap(([x, y]) => (y <= a || x >= b) ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q > p)); // 지우개: 끈 부분만 강조에서 뺀다
    const cutRoles = (list, a, b) => list.flatMap(([x, y, t]) => (y <= a || x >= b) ? [[x, y, t]] : [[x, Math.min(y, a), t], [Math.max(x, b), y, t]].filter(([p, q]) => q > p));
    // ── 고른 곳에 모양 주기: 크기 · 굵게 · 하이라이트 · 따로 한 줄 (고른 부분마다 따로 저장: sp) ──
    const spOf = (i) => spanList(s.sp[i], String(CARDS[i].text || '').length);
    const spClean = (o) => { const r = {}; if (!o) return r; if (o.z && Math.abs(o.z - 1) > 0.01) r.z = Math.round(o.z * 100) / 100; if (o.b) r.b = 1; if (o.h && o.h !== 'none') { r.h = o.h; if (o.c) r.c = o.c; } if (o.br) r.br = 1; return r; };
    // 고른 범위를 조각으로 나눈다. 그 안에 걸친 카드 하이라이트(예전 방식 · 저절로 고른 강조)는 같은 모양의 조각으로 읽는다
    const piecesIn = (i, a, b) => {
      const keep = [], mid = [];
      for (const [x, y, o] of spOf(i)) {
        if (y <= a || x >= b) { keep.push([x, y, o]); continue; }
        if (x < a) keep.push([x, a, o]);
        if (y > b) keep.push([b, y, o]);
        mid.push([Math.max(x, a), Math.min(y, b), o]);
      }
      const ems = emOf(i), est = emphOf(i) !== 'none' ? { h: emphOf(i), b: 1, z: Math.round(1.12 * (s.ces[i] || 1) * 100) / 100, ...(s.emc ? { c: s.emc } : {}) } : null;
      const cuts = new Set([a, b]);
      mid.forEach(([x, y]) => { cuts.add(x); cuts.add(y); });
      ems.forEach(([x, y]) => { if (x > a && x < b) cuts.add(x); if (y > a && y < b) cuts.add(y); });
      const pts = [...cuts].sort((p, q) => p - q), segs = [];
      for (let k = 0; k < pts.length - 1; k++) {
        const p = pts[k], q = pts[k + 1], m = mid.find(([x, y]) => p >= x && q <= y), inEm = !!est && ems.some(([x, y]) => p >= x && q <= y);
        const o = { ...(inEm ? est : {}), ...(m ? m[2] : {}), ...(inEm && !m ? { em0: 1 } : {}) }; // em0: 카드 하이라이트를 그대로 읽은 조각
        if (inEm && m && m[2].z) o.z = Math.round(est.z * m[2].z * 100) / 100;
        segs.push([p, q, o]);
      }
      return { keep, segs, ems };
    };
    const applySel = (fn, extra = {}) => {
      if (!selR) return;
      const { i, a, b } = selR, { keep, segs, ems } = piecesIn(i, a, b), out = [];
      for (const [p, q, o] of segs) { const n = spClean(fn({ ...o })); if (Object.keys(n).length) out.push([p, q, n]); }
      const mg = [];
      for (const x of [...keep, ...out].sort((x, y) => x[0] - y[0])) { const l = mg[mg.length - 1]; if (l && l[1] === x[0] && JSON.stringify(l[2]) === JSON.stringify(x[2])) l[1] = x[1]; else mg.push([x[0], x[1], x[2]]); }
      const o2 = { sp: { ...s.sp, [i]: mg.length ? mg : null }, ...extra };
      if (ems.some(([x, y]) => x < b && y > a)) o2.ems = { ...s.ems, [i]: cutEms(ems, a, b) }; // 고른 곳의 카드 하이라이트는 조각으로 옮겨 담았으니 뺀다
      hold = true; try { change(o2); } finally { hold = false; }
      selDraw();
    };
    const selSize = (dir) => {
      if (!selR) return;
      const zs = piecesIn(selR.i, selR.a, selR.b).segs.map(([, , o]) => o.z || 1);
      if (dir > 0 && Math.max(...zs) >= 2.5) return toast('이만큼까지 키울 수 있어요');
      if (dir < 0 && Math.min(...zs) <= 0.55) return toast('이만큼까지 줄일 수 있어요');
      if (dir > 0 && fsNow() < (selR.f0 || fsNow()) * 0.8) return toast('카드가 꽉 찼어요 · 더 키우면 다른 글이 너무 작아져요');
      applySel((o) => ({ ...o, z: Math.max(0.55, Math.min(2.5, (o.z || 1) + dir * 0.15)) }));
    };
    const selAll = (f) => { const P = selR ? piecesIn(selR.i, selR.a, selR.b).segs : []; return P.length > 0 && P.every(([, , o]) => f(o)); };
    const selBold = () => { const on = selAll((o) => o.b); applySel((o) => ({ ...o, b: on ? 0 : 1 })); };
    const selBr = () => { const on = selAll((o) => o.br); applySel((o) => ({ ...o, br: on ? 0 : 1 })); };
    const selHl = (id) => { const on = selAll((o) => o.h === id); applySel((o) => (on ? { ...o, h: null, c: null } : { ...o, h: id })); };
    const selNoHl = () => applySel((o) => (o.em0 ? {} : { ...o, h: null, c: null })); // 강조만 지운다. 카드 하이라이트였던 곳은 본문으로
    const selCol = (c) => applySel((o) => ({ ...o, h: o.h || 'marker', c: c || null }));
    const selReset = () => { if (!selR) return; const { i, a, b } = selR, cr = cutRoles(s.cr[i] || [], a, b); applySel(() => null, { cr: { ...s.cr, [i]: cr.length ? cr : null } }); selR = null; selDraw(); }; // 예전 제목 · 서브로 고른 것도 본문으로
    let pickTo = null; // 색 직접 고르기가 어디에 쓰이는지 (고른 글 하이라이트)
    const HL = [['marker', '형광펜'], ['underline', '밑줄'], ['wavy', '물결 밑줄'], ['box', '글상자'], ['gold', '색 글씨']];
    const selDraw = () => {
      root.querySelectorAll('.selg').forEach((e) => e.remove());
      if (selR && (selR.i !== s.sel || !canSel())) selR = null;
      if (!selR) { pickTo = null; return; }
      const i = selR.i, sl = slots[i], hs = (sl.hits || []).filter((h) => h.i >= selR.a && h.i < selR.b);
      if (!hs.length) return;
      const rows = [];
      for (const h of hs) { const l = rows.find((r) => Math.abs(r.y - h.y) < 0.002); if (l) { l.x0 = Math.min(l.x0, h.x); l.x1 = Math.max(l.x1, h.x + h.w); } else rows.push({ y: h.y, h: h.h, x0: h.x, x1: h.x + h.w }); }
      rows.sort((p, q) => p.y - q.y);
      rows.forEach((r) => { const d = document.createElement('div'); d.className = 'selg'; d.style.cssText = `position:absolute;z-index:2;pointer-events:none;border-radius:3px;background:rgba(74,144,226,.13);box-shadow:inset 0 0 0 1.5px rgba(74,144,226,.75);left:${r.x0 * 100}%;top:${r.y * 100}%;width:${(r.x1 - r.x0) * 100}%;height:${r.h * 100}%`; sl.el.append(d); });
      if (pickD) return; // 끄는 동안에는 고른 자리만 보여 준다
      if (!selR.f0) selR.f0 = fsNow();
      const LT = '#E8E1D7', DK = '#2A2723';
      const bar = document.createElement('div'); bar.className = 'selg'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '고른 글 모양');
      bar.style.cssText = 'position:absolute;z-index:8;display:flex;flex-direction:column;align-items:center;gap:5px;visibility:hidden';
      const row = () => { const d = document.createElement('div'); d.style.cssText = 'display:flex;align-items:center;gap:1px;padding:4px;border-radius:22px;background:rgba(42,39,35,.96);box-shadow:0 6px 16px rgba(0,0,0,.28)'; d.addEventListener('pointerdown', (e) => e.stopPropagation()); d.addEventListener('click', (e) => e.stopPropagation()); return d; };
      const mk = (html, aria, on, fn, w = 40) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', aria); b.setAttribute('aria-pressed', String(!!on)); b.innerHTML = html; b.style.cssText = `display:flex;align-items:center;justify-content:center;flex:none;height:36px;min-width:${w}px;padding:0 8px;border-radius:18px;font-size:13px;font-weight:700;white-space:nowrap;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT}`; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
      const sep = () => { const d = document.createElement('span'); d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'flex:none;width:1px;height:18px;background:rgba(255,255,255,.2);margin:0 2px'; return d; };
      const P = piecesIn(i, selR.a, selR.b).segs, hOn = P.some(([, , o]) => o.h);
      const cs = P.filter(([, , o]) => o.h).map(([, , o]) => (o.c || '').toLowerCase()), cNow = cs.length && cs.every((c) => c === cs[0]) ? cs[0] : null;
      if (selR.hl) {
        const acc = tOf(i).accent;
        const base = ['#F6D860', '#FF6B5B', '#FFFFFF', '#1E1C1A', ...palOf(colorAt(i).pal).c].filter((c, k, a) => a.findIndex((y) => y.toLowerCase() === c.toLowerCase()) === k).slice(0, 6);
        const custom = cNow && !base.some((c) => c.toLowerCase() === cNow) ? cNow : '';
        const dot = (css, on, aria, fn) => mk(`<span aria-hidden="true" style="width:20px;height:20px;border-radius:10px;background:${css};box-shadow:0 0 0 2px rgba(42,39,35,.96),0 0 0 3.5px ${on ? '#FFFFFF' : 'transparent'},inset 0 0 0 1px rgba(255,255,255,.18)"></span>`, aria, false, fn, 32);
        const rc = row(); rc.setAttribute('aria-label', '하이라이트 색');
        rc.append(dot(acc, cNow === '', '테마 색', () => selCol('')), ...base.map((c) => dot(c, cNow === c.toLowerCase(), '색 ' + c, () => selCol(c))), dot(custom || 'conic-gradient(#F6D860,#FF6B5B,#C77DFF,#7EC8F2,#A6E07A,#F6D860)', !!custom, '색 직접 고르기', () => { const pk = root.querySelector('[data-f="picker"]'); pickTo = selCol; pk.value = custom || '#F6D860'; pk.click(); }));
        rc.querySelectorAll('button').forEach((b) => { b.style.padding = '0'; });
        const col = cNow || '', pv = (id) => `<span aria-hidden="true" style="font-family:'Gowun Batang',serif;font-size:15px;font-weight:700;line-height:1.1;color:${id === 'gold' ? (col || '#F0655B') : id === 'box' ? '#1E1C1A' : 'currentColor'};background:${id === 'marker' ? `linear-gradient(transparent 52%,${col || '#F6D860'} 52%)` : id === 'box' ? (col || '#FFFFFF') : 'transparent'};border-bottom:${id === 'underline' ? `2px solid ${col || '#F0655B'}` : '0'};text-decoration:${id === 'wavy' ? `underline wavy ${col || '#F0655B'} 1.5px` : 'none'};padding:${id === 'box' ? '0 3px' : '0 1px'};border-radius:2px">가</span>`;
        const rs = row(); rs.setAttribute('aria-label', '하이라이트 모양');
        rs.append(mk('<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>', '크기 · 굵게로 돌아가기', false, () => { selR.hl = false; selDraw(); }, 34), sep(), mk('없음', '강조 없음', !hOn, selNoHl, 44), ...HL.map(([id, name]) => mk(pv(id), name, selAll((o) => o.h === id), () => selHl(id), 38)));
        bar.append(rc, rs);
      }
      const rm = row();
      rm.append(mk('<span style="font-size:12px">가</span>−', '고른 글 작게', false, () => selSize(-1)), mk('<span style="font-size:16px">가</span>+', '고른 글 크게', false, () => selSize(1)), sep(),
        mk('굵게', '고른 글 굵게', selAll((o) => o.b), selBold, 44), mk('강조', '하이라이트 모양과 색', hOn, () => { selR.hl = true; selDraw(); }, 44), mk('줄바꿈', '고른 글을 따로 한 줄로', selAll((o) => o.br), selBr, 50), sep(),
        mk('<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h10a5 5 0 0 1 0 10H9M8 5L4 9l4 4"/></svg>', '원래대로: 고른 글에 준 모양 지우기', false, selReset, 38));
      if (!selR.hl) bar.append(rm); // 강조를 누르면 본 줄 자리에 모양 · 색 줄이 대신 온다
      root.append(bar);
      const R = root.getBoundingClientRect(), r = sl.el.getBoundingClientRect(), bw = bar.offsetWidth, bh = bar.offsetHeight, last = rows[rows.length - 1];
      const top0 = r.top - R.top + rows[0].y * r.height, bot0 = r.top - R.top + (last.y + last.h) * r.height, rb = root.querySelector('[data-k="quick"]'), lim = Math.max(r.top, rb ? rb.getBoundingClientRect().bottom + 8 : 0) - R.top, above = top0 - bh - 8 >= lim; // 위에 자리가 있으면 위에(아래 글을 가리지 않게), 없으면 고른 글 아래에 // 카드 위쪽 줄(쪽 · 비율 단추)을 가리지 않게, 자리가 없으면 고른 글 아래에
      const cx = r.left - R.left + ((above ? rows[0] : last).x0 + (above ? rows[0] : last).x1) / 2 * r.width;
      if (!above) bar.style.flexDirection = 'column-reverse'; // 아래에 뜰 때도 본 줄이 글 쪽에 오게
      bar.style.left = Math.max(8, Math.min(R.width - bw - 8, cx - bw / 2)) + 'px';
      bar.style.top = (above ? top0 - bh - 8 : bot0 + 8) + 'px';
      bar.style.visibility = 'visible';
    };
    slots.forEach((sl, i) => {
      // 아이폰은 touch-action만으로는 옆 넘김이 멈추지 않아서, 글 메뉴가 열린 지금 카드에서는 손가락 넘김을 직접 막는다
      sl.el.addEventListener('touchstart', (e) => { if (i === s.sel && ((pickD && pickD.i === i) || canBox())) e.preventDefault(); }, { passive: false });
      sl.el.addEventListener('touchmove', (e) => { if (i === s.sel && ((pickD && pickD.i === i) || canBox())) e.preventDefault(); }, { passive: false });
      // 사진 탭에서는 카드 사진을 한 손가락으로 끌면 자리 옮기기, 두 손가락으로 벌리면 확대·오므리면 축소 (이 카드만)
      const phOn = () => { const c = colorAt(i); return i === s.sel && s.tab === 'photo' && c.bgk === 'photo' && c.img ? c : null; };
      const pinchStart = (e) => {
        const c = phOn(); if (!c) return false;
        const t = [...e.touches].slice(0, 2), ph = phOf(c), r = sl.el.getBoundingClientRect(), bm = bmps.get(c.img);
        const mx = t.reduce((a, p) => a + p.clientX, 0) / t.length, my = t.reduce((a, p) => a + p.clientY, 0) / t.length;
        pinch = { i, n: t.length, d: t.length === 2 ? Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 : 1, mx, my, z: ph.zoom || 1, ox: ph.ox || 0, oy: ph.oy || 0, w: r.width, h: r.height, iw: (bm && bm.width) || r.width, ih: (bm && bm.height) || r.height };
        return true;
      };
      sl.el.addEventListener('touchstart', (e) => { if (pinchStart(e)) e.preventDefault(); }, { passive: false });
      sl.el.addEventListener('touchmove', (e) => {
        if (!pinch || pinch.i !== i) return;
        e.preventDefault();
        const P = pinch, t = [...e.touches].slice(0, 2);
        if (t.length !== P.n) { pinchStart(e); return; } // 손가락 수가 바뀌면 거기서 다시 시작
        const z = t.length === 2 ? Math.max(1, Math.min(4, P.z * Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) / P.d)) : P.z;
        const mx = t.reduce((a, p) => a + p.clientX, 0) / t.length - P.mx, my = t.reduce((a, p) => a + p.clientY, 0) / t.length - P.my;
        // 사진이 카드보다 넘치는 만큼(반쪽)을 1로 보고 손가락이 간 만큼 옮긴다
        const sc = Math.max(P.w / P.iw, P.h / P.ih) * z, ex = (P.iw * sc - P.w) / 2, ey = (P.ih * sc - P.h) / 2;
        const cl = (v) => Math.max(-1, Math.min(1, v));
        const c = colorAt(i);
        s.cc = { ...s.cc, [i]: { ...c, bgk: 'photo', ph: { ...phOf(c), zoom: z, ox: ex > 0.5 ? cl(P.ox + mx / ex) : 0, oy: ey > 0.5 ? cl(P.oy + my / ey) : 0 } } };
        dirty = true; pump();
      }, { passive: false });
      const pinchEnd = (e) => { if (!pinch || pinch.i !== i) return; if (e.touches.length) { pinchStart(e); return; } pinch = null; refresh(); };
      sl.el.addEventListener('touchend', pinchEnd); sl.el.addEventListener('touchcancel', pinchEnd);
      sl.el.addEventListener('pointerdown', (e) => {
        if (i === s.sel && canBox()) {
          const r = sl.el.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
          const list = s.tb[i] || [], hit = list.findIndex((b) => fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h);
          boxD = { i, r, fx, fy, cx: e.clientX, cy: e.clientY, hit, moved: false, b0: hit >= 0 ? { ...list[hit] } : null, pv: null, rect: null };
          try { sl.el.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
          e.preventDefault(); return;
        }
        if (i !== s.sel || !canSel()) return;
        const a = hitAt(i, e, null, 0.05); if (a == null) return; // 글 위에서 시작할 때만 (글 밖에서 밀면 카드 넘기기)
        pickD = { i, a, x: e.clientX, y: e.clientY, moved: false, hits: slots[i].hits || [] };
        try { sl.el.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
        e.preventDefault();
      });
      sl.el.addEventListener('pointermove', (e) => {
        if (boxD && boxD.i === i) {
          const D = boxD; if (Math.hypot(e.clientX - D.cx, e.clientY - D.cy) > 6) D.moved = true;
          if (!D.moved) return;
          const gx = cl01((e.clientX - D.r.left) / D.r.width, 0, 1), gy = cl01((e.clientY - D.r.top) / D.r.height, 0, 1);
          if (D.hit >= 0) { // 있는 상자 옮기기
            const b = D.b0, list = [...(s.tb[i] || [])];
            list[D.hit] = { ...b, x: cl01(b.x + gx - D.fx, 0, 1 - b.w), y: cl01(b.y + gy - D.fy, 0, 1 - b.h) };
            s.tb = { ...s.tb, [i]: list }; dirty = true; pump(); boxGuides();
          } else { // 새 자리 그리기
            const x0 = Math.min(D.fx, gx), x1 = Math.max(D.fx, gx), y0 = Math.min(D.fy, gy), y1 = Math.max(D.fy, gy);
            if (!D.pv) { D.pv = document.createElement('div'); D.pv.style.cssText = 'position:absolute;z-index:3;pointer-events:none;border:2px dashed #F0655B;border-radius:6px;background:rgba(240,101,91,.1)'; sl.el.append(D.pv); }
            Object.assign(D.pv.style, { left: x0 * 100 + '%', top: y0 * 100 + '%', width: (x1 - x0) * 100 + '%', height: (y1 - y0) * 100 + '%' });
            D.rect = [x0, y0, x1, y1];
          }
          return;
        }
        if (!pickD || pickD.i !== i) return;
        if (Math.hypot(e.clientX - pickD.x, e.clientY - pickD.y) > 6) pickD.moved = true;
        if (!pickD.moved) return;
        const b = hitAt(i, e, pickD.hits, 9); if (b == null) return;
        const lo = Math.min(pickD.a, b), hi = Math.max(pickD.a, b) + 1; // 끌면 글자 단위 그대로
        if (pickD.lo !== lo || pickD.hi !== hi) { pickD.lo = lo; pickD.hi = hi; selR = { i, a: lo, b: hi }; if (s.fab) { s.fab = null; fabDraw(); } selDraw(); }
      });
      const end = (e) => {
        if (!pickD || pickD.i !== i) return;
        const d = pickD; pickD = null; swallow = true; setTimeout(() => { swallow = false; }, 400);
        if (d.moved) { // 끌어 고른 곳: 앞뒤 빈칸은 뺀다
          if (selR && selR.i === i) { const t = CARDS[i].text; let { a, b } = selR; while (b > a && /\s/.test(t[b - 1])) b--; while (a < b && /\s/.test(t[a])) a++; selR = b > a ? { i, a, b } : null; }
          if (selR && !s.selUsed) { s.selUsed = true; const hn = layer.querySelector('[data-k="hint"]'); if (hn) hn.remove(); }
          if (selR && s.tsub) { set({ tsub: null }); return; } // 크기 · 줄 간격 끌개가 열려 있었으면 닫고 고른 곳만 본다
          selDraw(); return;
        }
        if (selR) { selR = null; selDraw(); return; } // 골라 둔 채로 다른 데를 누르면 고르기만 푼다
        // 누르기만 했을 때: 이미 모양을 준 곳(하이라이트 · 크기 · 굵게)이면 그곳을 통째로 고른다. 아니면 글 고치기 · 글 상자 단추
        const hit = [...spanList(s.sp[i], String(CARDS[i].text || '').length), ...(emphOf(i) !== 'none' ? emOf(i) : [])].find(([x, y]) => d.a >= x && d.a < y);
        if (hit && e.type !== 'pointercancel') { selR = { i, a: hit[0], b: hit[1] }; if (!s.selUsed) { s.selUsed = true; const hn = layer.querySelector('[data-k="hint"]'); if (hn) hn.remove(); } if (s.fab) s.fab = null; fabDraw(); selDraw(); return; }
        if (e.type !== 'pointercancel') { swallow = false; tap(i, e); swallow = true; }
      };
      const boxEnd = (e) => {
        if (!boxD || boxD.i !== i) return;
        const D = boxD; boxD = null; swallow = true; setTimeout(() => { swallow = false; }, 400);
        if (D.pv) D.pv.remove();
        if (e.type === 'pointercancel') { refresh(); return; }
        if (D.hit >= 0) { if (D.moved) refresh(); else editBox(i, D.hit, false); return; }
        let [x0, y0, x1, y1] = D.rect || [0, 0, 0, 0];
        if (!D.moved || x1 - x0 < 0.12 || y1 - y0 < 0.04) { // 누르기만 하면 그 자리에 한 줄짜리 상자
          const w = 0.76, h = 0.12; x0 = cl01(D.fx - w / 2, 0.03, 0.97 - w); y0 = cl01(D.fy - h / 2, 0.03, 0.97 - h); x1 = x0 + w; y1 = y0 + h;
        }
        const list = [...(s.tb[i] || []), { x: x0, y: y0, w: x1 - x0, h: y1 - y0, t: '' }];
        s.tb = { ...s.tb, [i]: list }; dirty = true;
        editBox(i, list.length - 1, true);
      };
      sl.el.addEventListener('pointerup', boxEnd); sl.el.addEventListener('pointercancel', boxEnd);
      sl.el.addEventListener('pointerup', end); sl.el.addEventListener('pointercancel', end);
    });

    // ── 그리기 줄 세우기: 바뀐 카드만, 지금 카드부터 ──
    let drawing = false, again = false;
    const gOn = () => !!s.tab && !s.spread; // 펼쳐 보기에서는 안내 선 없이 실제 카드 모양으로 // 편집 메뉴가 열려 있으면 안전 영역을 늘 보여 준다
    const sigOf = (i) => { const d = specOf(i), c = colorAt(i); return JSON.stringify(d) + '|' + (c.bgk === 'photo' && c.img ? (c.img.size + ':' + (c.img.lastModified || '') + ':' + (bmps.has(c.img) ? 1 : 0)) : '') + '|' + gOn() + '|' + geo.boxW; };
    const pump = async () => {
      if (drawing) { again = true; return; }
      drawing = true;
      do {
        again = false;
        const order = [...Array(N).keys()].sort((a, b) => Math.abs(a - s.sel) - Math.abs(b - s.sel));
        for (const i of order) {
          if (closed) break;
          const sig = sigOf(i);
          if (slots[i].sig === sig) continue;
          const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.min(720, Math.round(geo.boxW * dpr)), hgt = Math.round(w * RATIO_H[s.ratio] / 300);
          try {
            const c = await draw(i, [w, hgt], gOn());
            const cv = slots[i].cv; cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0);
            slots[i].sig = sigOf(i); slots[i].hits = c.__hits || []; slots[i].fs = c.__fs; slots[i].em = c.__em; slots[i].fs1 = c.__fs1;
            if (i === s.sel && selR) selDraw();
            if (i === s.sel) { const pc = layer.querySelector('[data-k="fsPct"]'); if (pc) pc.textContent = Math.round(fsNow() * 100) + '%';
              if (s.tsub === 'size') { const tv = layer.querySelector('[data-k="tval"]'), rg = tv && tv.parentNode.querySelector('input.rng'), f = Math.round(fsNow() * 100) / 100; if (tv) tv.textContent = Math.round(f * 100) + '%'; if (rg && !hold) { rg.value = f; rg.style.setProperty('--p', pct(f, +rg.min, +rg.max)); } } } // 그려진 크기로 숫자를 맞춘다
            copyThumbs(i);
          } catch (e) { console.warn('카드 그리기 실패', e); slots[i].sig = sig; }
          await new Promise((r) => setTimeout(r, 0));
          if (again) break;
        }
      } while (again && !closed);
      drawing = false;
    };
    const copyThumbs = (i) => layer.querySelectorAll(`canvas[data-th="${i}"]`).forEach((t) => { const src = slots[i].cv; if (!src.width) return; t.width = src.width; t.height = src.height; t.getContext('2d').drawImage(src, 0, 0); });

    const updateTrack = () => {
      // 편집 메뉴가 열리면 안전 영역 위쪽(편집에 안 쓰는 곳)만큼 카드를 올린다
      const cvBar = !s.tab && s.view === 'edit' && !s.spread && s.cvOpen === s.sel && CARDS[s.sel] && CARDS[s.sel].kind === 'cover'; // 표지 레이아웃 다섯 가지를 펼친 동안에도 카드 아래쪽이 가리지 않게
      const lift = (s.tab && s.tab !== 'ratio') || s.ghost != null || cvBar ? Math.round((SAFE[s.ratio] || [0, 0])[1] * geo.sc) : 0;
      track.style.transition = 'transform .25s ease'; track.style.transform = lift ? `translateY(-${lift}px)` : '';
      slots.forEach((sl, i) => { sl.el.style.opacity = i === s.sel ? 1 : 0.92; sl.el.style.touchAction = i === s.sel && canBox() ? 'none' : ''; }); // 글 고르기는 글 위에서 시작할 때만 넘김을 막는다 (touchstart)
      // 몇 장 중 몇 번째: 「2 ━━━━──── 12」 한 줄 막대 (책 화면 · 사진 편집과 같은 모양)
      dotsEl.hidden = VIS.length < 2; pbar.set(posOf(s.sel), VIS.length);
    };
    dotsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (!b) return; const i = +b.dataset.go; s.sel = i; to(i, true); set({ emphOpen: false }); });

    // ── 아래 판들 (시안의 값 그대로) ──
    let acts = [], ins = [];
    const A = (fn) => { acts.push(fn); return `data-a="${acts.length - 1}"`; };
    const I = (fn) => { ins.push(fn); return `data-in="${ins.length - 1}"`; };
    const pct = (v, min, max) => Math.round(((v - min) / (max - min)) * 100) + '%';
    const slider = (name, min, max, step, val, fn, fmt) => `<label class="srow"><span style="width:34px;font-weight:700">${name}</span><input class="rng" type="range" min="${min}" max="${max}" step="${step}" value="${val}" ${I((v) => fn(v))} aria-label="${name}" style="--p:${pct(val, min, max)}"><span style="width:34px;text-align:right;color:#8A837A">${fmt ? fmt(val) : pct(val, min, max)}</span></label>`;
    const popt = (list, curId, fn) => list.map(([id, name]) => { const on = id === curId; return `<button class="fchip" ${A(() => fn(id))} aria-pressed="${on}" style="background:${on ? '#1E1C1A' : '#F4F0EA'};color:${on ? '#FFFFFF' : '#6E675E'}">${name}</button>`; }).join('');

    const sheetTheme = () => `<div style="display:flex;flex-direction:column;gap:8px"><div class="rail" style="gap:8px;justify-content:space-between;overflow:visible;padding-top:6px">${THEMES.map((t) => { const on = t.id === thAt(s.sel).id, tw = t.set ? 90 : 50; return `<button class="ttile" ${A(() => pickTheme(t))} aria-pressed="${on}" aria-label="${t.name}${t.set ? ` 세트, 레이아웃 ${t.deco.length}가지` : ''}"><span style="display:block;width:${tw}px;height:63px;position:relative;overflow:hidden;border-radius:10px;box-shadow:0 0 0 2px ${on ? '#2A2723' : 'transparent'},0 6px 14px rgba(60,40,20,.14)"><canvas data-tt="${t.id}" style="width:${tw}px;height:63px;display:block"></canvas></span><span style="font-size:10px;font-weight:700;color:#2A2723;white-space:nowrap;font-family:${DFONTS[t.font]}">${t.name}</span></button>`; }).join('')}</div></div>`;

    const sheetColor = () => {
      const cur = colorAt(s.sel), curPal = palOf(cur.pal), grad = cur.bgk === 'grad';
      return `<div style="display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:0 16px 0 20px"><span style="font-size:11px;font-weight:700;color:#8A837A">${all() ? '팔레트 · 모든 카드' : MANY() ? `팔레트 · 고른 카드 ${tgs().length}장` : '팔레트 · 이 카드'}</span>
          <button class="icon" ${A(() => shuffleAll(curPal))} ${wide() ? '' : 'hidden'} aria-label="카드 색 다시 섞기" style="width:auto;height:30px;padding:0 10px;gap:4px;border-radius:15px;font-size:11px;font-weight:700;color:#1E1C1A;background:#F4F0EA"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h4c4 0 6 10 10 10h4"/><path d="M3 17h4c1.5 0 2.7-1.4 3.7-3.2M13.3 10.2C14.3 8.4 15.5 7 17 7h4"/><path d="M18 4l3 3-3 3" stroke="#F0655B"/><path d="M18 14l3 3-3 3" stroke="#F0655B"/></svg>다시 섞기</button></div>
        <div class="rail" data-keep="pals" style="gap:10px;padding-top:6px;padding-bottom:8px">${PALS.map((p) => { const on = p.id === cur.pal; return `<button class="pbig" ${A(() => wide() ? shuffleAll(p) : setOne({ pal: p.id, hex: '' }))} aria-pressed="${on}" aria-label="${p.name}" style="flex-shrink:0;width:54px;height:36px;box-shadow:0 0 0 2px #FFFFFF,0 0 0 3.5px ${on ? '#1E1C1A' : 'transparent'},0 2px 6px rgba(60,40,20,.10)">${p.c.map((c) => `<span style="flex:1;background:${c}"></span>`).join('')}</button>`; }).join('')}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 20px 0"><span style="font-size:11px;font-weight:700;color:#8A837A">${String(s.sel + 1).padStart(2, '0')} 카드 색</span>
          <button class="chk" ${A(() => setOne({ bgk: grad ? 'flat' : 'grad' }))} aria-pressed="${grad}" style="color:${grad ? '#1E1C1A' : '#8A837A'}"><span aria-hidden="true" style="width:30px;height:18px;border-radius:9px;background:${grad ? '#1E1C1A' : '#D8CFC6'};position:relative;transition:background .2s"><span style="position:absolute;top:2px;left:${grad ? 14 : 2}px;width:14px;height:14px;border-radius:7px;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:left .2s"></span></span>그라데이션</button></div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 22px 4px">${curPal.c.map((c, i) => { const on = cur.bgk !== 'photo' && !cur.hex && i === cur.idx, nb = curPal.c[i + 1] || curPal.c[i - 1]; return `<button class="dot5" ${A(() => setOne({ bgk: grad ? 'grad' : 'flat', idx: i, hex: '' }))} aria-pressed="${on}" aria-label="${MANY() ? '고른 카드' : '이 카드'} 색 ${i + 1}" style="background:${grad ? `linear-gradient(135deg,${c},${nb})` : c};box-shadow:0 0 0 3px #FFFFFF,0 0 0 5px ${on ? '#1E1C1A' : 'transparent'},0 3px 8px rgba(60,40,20,.16)"></button>`; }).join('')}${(() => { const on = cur.bgk !== 'photo' && !!cur.hex; return `<button class="dot5" ${A(() => { const p = root.querySelector('[data-f="bgpicker"]'); p.value = cur.hex || curPal.c[cur.idx] || '#FFFFFF'; p.click(); })} aria-pressed="${on}" aria-label="바탕색 직접 고르기" style="background:${on ? cur.hex : 'conic-gradient(#F6D860,#FF6B5B,#C77DFF,#7EC8F2,#A6E07A,#F6D860)'};box-shadow:0 0 0 3px #FFFFFF,0 0 0 5px ${on ? '#1E1C1A' : 'transparent'},0 3px 8px rgba(60,40,20,.16)"></button>`; })()}</div></div>`;
    };

    // 테마·색도 효과·사진과 같은 떠 있는 어두운 툴바
    const themeBar = () => `<div class="floatbar" role="dialog" aria-label="테마"><div data-keep="themes" style="max-width:calc(100vw - 24px);overflow-x:auto;gap:10px;padding:8px 12px 6px;scrollbar-width:none">${THEMES.map((t, j) => { const on = t.id === thAt(s.sel).id, tw = t.set ? 72 : 40; return `${j && !t.set && THEMES[j - 1].set ? '<span aria-hidden="true" style="flex-shrink:0;width:1px;align-self:stretch;margin:6px 2px 20px;background:rgba(255,255,255,.22)"></span>' : ''}<button ${A(() => pickTheme(t))} aria-pressed="${on}" aria-label="${t.name}${t.set ? ` 세트, 레이아웃 ${t.deco.length}가지` : ''}" style="flex-shrink:0;padding:0;display:flex;flex-direction:column;align-items:center;gap:4px"><span aria-hidden="true" style="width:${tw}px;height:50px;border-radius:8px;overflow:hidden;box-shadow:0 0 0 2px rgba(42,39,35,.92),0 0 0 3.5px ${on ? '#FFFFFF' : 'transparent'}"><canvas data-tt="${t.id}" style="display:block;width:${tw}px;height:50px"></canvas></span><span style="font-size:9px;font-weight:700;white-space:nowrap;color:${on ? '#FFFFFF' : '#A89F94'};font-family:${DFONTS[t.font].replace(/"/g, "'")}">${t.name}</span></button>`; }).join('')}</div></div>`;
    const colorBar = () => {
      const cur = colorAt(s.sel), curPal = palOf(cur.pal), grad = cur.bgk === 'grad', LT = '#E8E1D7', DK = '#2A2723';
      const SEP = '<span aria-hidden="true" style="width:1px;height:18px;align-self:center;background:rgba(255,255,255,.2);margin:0 2px"></span>';
      const strip = (p, w, h) => `<span aria-hidden="true" style="display:flex;width:${w}px;height:${h}px;border-radius:${h / 2}px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)">${p.c.map((c) => `<span style="flex:1;background:${c}"></span>`).join('')}</span>`;
      const ring = (on) => `0 0 0 2px rgba(42,39,35,.92),0 0 0 3.5px ${on ? '#FFFFFF' : 'transparent'},inset 0 0 0 1px rgba(255,255,255,.15)`;
      // 팔레트 단추를 누르면 위에 팔레트 줄이 열린다
      const up = s.palOpen ? `<div data-keep="pals" style="max-width:calc(100vw - 24px);overflow-x:auto;gap:8px;padding:8px 10px;scrollbar-width:none">${PALS.map((p) => { const on = p.id === cur.pal; return `<button ${A(() => { if (wide()) shuffleAll(p); else setOne({ pal: p.id, hex: '' }); })} aria-pressed="${on}" aria-label="팔레트 ${p.name}" style="flex-shrink:0;padding:3px;border-radius:12px;background:${on ? '#FFFFFF' : 'transparent'}">${strip(p, 46, 18)}</button>`; }).join('')}</div>` : '';
      const dots = curPal.c.map((c, i) => { const on = cur.bgk !== 'photo' && !cur.hex && i === cur.idx, nb = curPal.c[i + 1] || curPal.c[i - 1]; return `<button ${A(() => setOne({ bgk: grad ? 'grad' : 'flat', idx: i, hex: '' }))} aria-pressed="${on}" aria-label="${MANY() ? '고른 카드' : '이 카드'} 색 ${i + 1}" style="width:30px;height:34px;display:flex;align-items:center;justify-content:center;padding:0"><span aria-hidden="true" style="width:22px;height:22px;border-radius:11px;background:${grad ? `linear-gradient(135deg,${c},${nb})` : c};box-shadow:${ring(on)}"></span></button>`; }).join('');
      const hon = cur.bgk !== 'photo' && !!cur.hex;
      const custom = `<button ${A(() => { const p = root.querySelector('[data-f="bgpicker"]'); p.value = cur.hex || curPal.c[cur.idx] || '#FFFFFF'; p.click(); })} aria-pressed="${hon}" aria-label="바탕색 직접 고르기" style="width:30px;height:34px;display:flex;align-items:center;justify-content:center;padding:0"><span aria-hidden="true" style="width:22px;height:22px;border-radius:11px;background:${hon ? cur.hex : 'conic-gradient(#F6D860,#FF6B5B,#C77DFF,#7EC8F2,#A6E07A,#F6D860)'};box-shadow:${ring(hon)}"></span></button>`;
      const palBtn = `<button class="tb" ${A(() => set({ palOpen: !s.palOpen }))} aria-label="팔레트 고르기" aria-expanded="${!!s.palOpen}" style="width:50px;background:${s.palOpen ? '#FFFFFF' : 'transparent'}">${strip(curPal, 34, 14)}</button>`;
      const gradBtn = `<button class="tb" ${A(() => setOne({ bgk: grad ? 'flat' : 'grad' }))} aria-pressed="${grad}" aria-label="그라데이션" style="width:38px;background:${grad ? '#FFFFFF' : 'transparent'}"><span aria-hidden="true" style="width:18px;height:18px;border-radius:5px;background:linear-gradient(135deg,${curPal.c[0]},${curPal.c[2] || curPal.c[1]});box-shadow:0 0 0 1.5px ${grad ? DK : LT}"></span></button>`;
      const mix = wide() ? `<button class="tb" ${A(() => shuffleAll(curPal))} aria-label="카드 색 다시 섞기" style="width:38px;background:transparent;color:${LT}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h4c4 0 6 10 10 10h4"/><path d="M3 17h4c1.5 0 2.7-1.4 3.7-3.2M13.3 10.2C14.3 8.4 15.5 7 17 7h4"/><path d="M18 4l3 3-3 3" stroke="#F0655B"/><path d="M18 14l3 3-3 3" stroke="#F0655B"/></svg></button>` : '';
      return `<div class="floatbar" role="dialog" aria-label="색">${up}<div>${palBtn}${SEP}${dots}${custom}${SEP}${gradBtn}${mix}</div></div>`;
    };

    // 사진 도구: 글 도구와 같은 떠 있는 어두운 툴바
    let fxSnap = null, tabSnap = null;
    // 바꾸는 기능은 모두 같은 모양: [그 기능 아이콘] | 취소 · 완료. 취소는 켜기 전으로 되돌린다
    const DATA_K = ['th', 'emph', 'emc', 'cc', 'cl', 'cv', 'cs', 'ems', 'ces', 'cr', 'sp', 'clh', 'ct', 'ce', 'cf', 'tb'];
    const snapData = () => ({ st: Object.fromEntries(DATA_K.map((k) => [k, s[k]])), dirty });
    const ASEP = '<span aria-hidden="true" style="width:1px;height:18px;align-self:center;background:rgba(255,255,255,.2);margin:0 2px"></span>';
    const aPill = (t, aria, fn, on) => `<button class="pop" ${A(fn)} aria-label="${aria}" style="background:${on ? '#FFFFFF' : 'transparent'};color:${on ? '#2A2723' : '#E8E1D7'};padding:0 16px">${t}</button>`;
    const tabDone = () => { tabSnap = null; set({ tab: null, pstep: null, showBook: false, palOpen: false }); };
    const tabCancel = () => { const p = tabSnap; tabSnap = null; if (p) dirty = p.dirty; set({ ...(p ? p.st : {}), tab: null, pstep: null, showBook: false, palOpen: false }); };
    const tabAct = (k) => { const n = NAV.find((x) => x[0] === k) || NAV[0]; return `<div style="gap:2px;padding:4px 6px"><button class="tb" ${A(tabDone)} aria-label="${n[1]} 끝내기" style="width:38px;background:#FFFFFF;color:#2A2723"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${n[2]}</svg></button>${ASEP}${aPill('취소', '취소, 열기 전으로 되돌리기', tabCancel, false)}${aPill('완료', '완료', tabDone, true)}</div>`; };
    const fxDone = () => { fxSnap = null; set({ pstep: null, fcOpen: false, gcOpen: false }); };
    const fxCancel = () => { const p = fxSnap; fxSnap = null; if (p) dirty = p.dirty; set({ ...(p ? { cc: p.cc } : {}), pstep: null, fcOpen: false, gcOpen: false }); };
    const photoBar = (mode) => {
      const fxm = mode === 'fx';
      const cur = colorAt(s.sel), hasP = cur.bgk === 'photo' && !!cur.img, ph = curPh(), curPal = palOf(cur.pal);
      const step = fxm ? s.pstep : 'src'; // 사진 탭은 불러오기 줄만
      const NOFX = { dark: 0, blurAll: 0, fade: { ...ph.fade, kind: '' }, glass: { ...ph.glass, tone: '' } };
      const TOOLS = [['src', '사진 바꾸기', null], ['filter', '필터', null], ['dark', '어둡게', { ...NOFX, dark: 0.4 }], ['blurall', '흐리게', { ...NOFX, blurAll: 8 }],
        ['fade', '번짐', { ...NOFX, fade: { ...ph.fade, kind: ph.fade.kind || (hasP ? 'blur' : 'color'), str: 0.85, range: 0.7 } }], ['box', '글 상자', { ...NOFX, glass: { ...ph.glass, tone: ph.glass.tone || 'light' } }]];
      const pLook = ph.glass.tone ? 'box' : ph.fade.kind ? 'fade' : ph.blurAll ? 'blurall' : (ph.dark || 0) > 0.02 ? 'dark' : 'orig';
      const LT = '#E8E1D7', DK = '#2A2723';
      const SEP = '<span aria-hidden="true" style="width:1px;height:18px;align-self:center;background:rgba(255,255,255,.2);margin:0 2px"></span>';
      const icoL = (id) => toolSvg(id).replace(/#1E1C1A/g, 'currentColor').replace(/fill="rgba\(30,28,26,\.55\)"/g, 'fill="currentColor" fill-opacity=".45"').replace('width="24" height="24"', 'width="22" height="22"');
      const tbI = (aria, fn, d) => `<button class="tb" ${A(fn)} aria-label="${aria}" style="width:38px;background:transparent;color:${LT}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></button>`;
      const pills = (list, curId, fn) => list.map(([id, name]) => { const on = id === curId; return `<button class="pop" ${A(() => fn(id))} aria-pressed="${on}" style="background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT}">${name}</button>`; }).join('');
      const dsl = (name, min, max, st, val, fn) => `<div style="width:min(300px,calc(100vw - 48px));gap:10px;padding:0 16px"><span style="flex-shrink:0;font-size:12px;font-weight:700;color:${LT}">${name}</span><input class="rng" type="range" min="${min}" max="${max}" step="${st}" value="${val}" ${I((v) => fn(v))} aria-label="${name}" style="--p:${pct(val, min, max)}"></div>`;
      // 맨 아래 줄: 도구들
      const MINE = ['filter', 'dark', 'blurall', 'fade', 'box']; // 사진을 꾸미는 것은 모두 효과 탭에
      const SHOW = MINE.filter((id) => hasP || ['fade', 'box'].includes(id)); // 지금 못 쓰는 도구는 아예 띄우지 않는다
      const tArr = TOOLS.filter(([id]) => SHOW.includes(id)).map(([id, name, p], k) => {
        const on = id === step || (!!p && id === pLook);
        const off = !hasP && !['fade', 'box'].includes(id);
        // 효과는 한 번 누르면 켜고 조절 줄을 열고, 켜진 효과를 한 번 더 누르면 끈다(원본으로)
        const fn = () => { if (off) return toast(fxm ? '사진이 있을 때만 써요' : '먼저 사진을 넣어 주세요'); if (fxm && !s.pstep) fxSnap = { cc: s.cc, dirty }; if (!p) return set({ pstep: step === id ? null : id, showBook: false }); if (id === pLook && step === id) { setPh({ ...NOFX }); return set({ pstep: null }); } if (id !== pLook) setPh(p); set({ pstep: id, showBook: false }); };
        return [id, (id === 'fade' && k > 0 ? SEP : ''), `<button class="tb" ${A(fn)} aria-pressed="${on}" aria-label="${name}" style="width:38px;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT};opacity:${off ? 0.35 : 1}">${icoL(id)}</button>`];
      });
      const tools = tArr.map((t) => t[1] + t[2]).join('');
      // 위로 펼쳐지는 줄
      let up = '', adj = '';
      if (step === 'src') {
        const ic = (d) => `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
        const pb = (on, fn, inner, aria) => `<button class="pop" ${A(fn)} aria-pressed="${on}" ${aria ? `aria-label="${aria}"` : ''} style="display:inline-flex;align-items:center;gap:5px;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT}">${inner}</button>`;
        up += `<div>${pb(false, () => pick('cam'), ic('<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/>') + '찍기')}${pb(false, () => pick('album'), ic('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 17l5-5 4 4 2.5-2.5L21 19"/>') + '앨범')}${pb(s.showBook, () => (bookPhotos.length ? set({ showBook: !s.showBook }) : toast('이 책에 담긴 사진이 아직 없어요')), ic('<path d="M3 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H3z"/><path d="M21 5h-7a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h7z"/>') + '이 책')}${hasP ? SEP + pb(false, () => setOne({ bgk: 'flat', img: null }), '빼기', '사진 빼기') : ''}</div>`;
        if (s.showBook) up = `<div style="max-width:calc(100vw - 32px);overflow-x:auto;gap:6px;padding:6px;scrollbar-width:none">${bookPhotos.map((p, j) => `<button ${A(() => { setOne({ bgk: 'photo', img: p.blob }); set({ pstep: null, showBook: false, tab: null }); })} aria-label="이 책 사진 ${j + 1}" style="flex-shrink:0;width:44px;height:44px;border-radius:10px;overflow:hidden;background:#555;padding:0"><img data-bp="${j}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"></button>`).join('')}</div>` + up;
      }
      if (step === 'filter') up += `<div style="gap:10px;padding:8px 12px 6px">${FILTERS.map(([id, name]) => { const on = id === (ph.filter || ''); return `<button ${A(() => setPh({ filter: id }))} aria-pressed="${on}" aria-label="${name}" style="padding:0;display:flex;flex-direction:column;align-items:center;gap:3px"><span aria-hidden="true" style="width:38px;height:38px;border-radius:9px;overflow:hidden;box-shadow:0 0 0 2px rgba(42,39,35,.92),0 0 0 3.5px ${on ? '#FFFFFF' : 'transparent'}"><canvas data-flt="${id}" style="display:block;width:38px;height:38px"></canvas></span><span style="font-size:9px;font-weight:700;color:${on ? '#FFFFFF' : '#A89F94'}">${name}</span></button>`; }).join('')}</div>`;
      if (step === 'dark') up += dsl('세기', 0, 0.8, 0.02, ph.dark, (v) => setPh({ dark: v }));
      if (step === 'blurall') up += dsl('세기', 1, 24, 1, ph.blurAll || 8, (v) => setPh({ blurAll: v }));
      if (step === 'fade') {
        const fdir = ['top', 'center', 'edge'].includes(ph.fade.dir) ? ph.fade.dir : 'bottom';
        // 번지는 쪽: 아래 → 위 → 가운데 → 외곽
        const DN = { bottom: '아래', top: '위', center: '가운데', edge: '외곽' }, NEXTD = { bottom: 'top', top: 'center', center: 'edge', edge: 'bottom' };
        const DI = { bottom: 'M12 5v14M6 13l6 6 6-6', top: 'M12 19V5M6 11l6-6 6 6', center: 'M12 8a4 4 0 1 0 0.01 0zM12 2v2M12 20v2M2 12h2M20 12h2', edge: 'M4 4h16v16H4zM12 9a3 3 0 1 0 0.01 0z' };
        const fk = ph.fade.kind, isB = fk === 'blur' || fk === 'both', isC = fk === 'color' || fk === 'both', fc = ph.fade.color || '#000000';
        // 색 고르기는 색 점을 눌렀을 때만 위에 열린다
        if (isC && s.fcOpen) up += `<div style="gap:0;padding:2px 6px">${['#000000', '#FFFFFF', ...curPal.c].filter((c, k, a) => a.indexOf(c) === k).map((c) => { const on = c.toLowerCase() === fc.toLowerCase(); return `<button ${A(() => { setFade({ color: c }); set({ fcOpen: false }); })} aria-pressed="${on}" aria-label="번지는 색 ${c}" style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;padding:0"><span aria-hidden="true" style="width:20px;height:20px;border-radius:10px;background:${c};box-shadow:0 0 0 2px rgba(42,39,35,.92),0 0 0 3.5px ${on ? '#FFFFFF' : 'transparent'},inset 0 0 0 1px rgba(255,255,255,.15)"></span></button>`; }).join('')}</div>`;
        // 흐릿하게·색으로는 따로 켜고 끈다 (둘 다 끄면 번짐이 꺼진다)
        const kind = (b, c) => { setFade({ kind: b && c ? 'both' : b ? 'blur' : c ? 'color' : '' }); set({ fcOpen: false, ...(b || c ? {} : { pstep: null }) }); };
        const tg = (on, aria, fn, d) => `<button class="tb" ${A(fn)} aria-pressed="${on}" aria-label="${aria}" style="width:38px;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? '#2A2723' : LT}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></button>`;
        const dot = isC ? `<button class="tb" ${A(() => set({ fcOpen: !s.fcOpen }))} aria-label="번지는 색 고르기" aria-expanded="${!!s.fcOpen}" style="width:38px;background:transparent"><span aria-hidden="true" style="width:20px;height:20px;border-radius:10px;background:${fc};box-shadow:0 0 0 1.5px #E8E1D7"></span></button>` : '';
        adj = `${!hasP ? '' : tg(isB, '흐릿하게', () => kind(!isB, isC), 'M3 8c2-1.5 4 1.5 6 0s4 1.5 6 0 4 1.5 6 0M3 12c2-1.5 4 1.5 6 0s4 1.5 6 0 4 1.5 6 0M3 16c2-1.5 4 1.5 6 0s4 1.5 6 0 4 1.5 6 0')}${tg(isC, '색으로', () => kind(isB, !isC), 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z')}${dot}${tbI(`번지는 쪽 ${DN[fdir]}, 눌러서 바꾸기`, () => setFade({ dir: NEXTD[fdir] }), DI[fdir])}${SEP}<input class="rng" type="range" min="0.1" max="1" step="0.02" value="${ph.fade.str}" ${I((v) => setFade({ str: v, range: Math.min(1, 0.35 + v * 0.6) }))} aria-label="세기" style="--p:${pct(ph.fade.str, 0.1, 1)};flex:1;min-width:0;margin:0 6px">`;
      }
      if (step === 'box') {
        const lite = ph.glass.tone !== 'dark', pos = ph.glass.pos || 'center', PN = { top: '위', center: '가운데', bottom: '아래' };
        const band = ph.glass.shape === 'band', gcol = ph.glass.color || (lite ? '#FFFFFF' : '#000000');
        const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
        // 상자 색: 색 점을 누르면 위에 색 줄이 열린다 (어두운 색이면 글씨가 흰색)
        if (s.gcOpen) up += `<div style="gap:0;padding:2px 6px">${['#FFFFFF', '#000000', ...curPal.c].filter((c, k, a) => a.indexOf(c) === k).map((c) => { const on = c.toLowerCase() === gcol.toLowerCase(); return `<button ${A(() => { setGlass({ color: c, tone: lum(c) < 0.55 ? 'dark' : 'light' }); set({ gcOpen: false }); })} aria-pressed="${on}" aria-label="상자 색 ${c}" style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;padding:0"><span aria-hidden="true" style="width:20px;height:20px;border-radius:10px;background:${c};box-shadow:0 0 0 2px rgba(42,39,35,.92),0 0 0 3.5px ${on ? '#FFFFFF' : 'transparent'},inset 0 0 0 1px rgba(255,255,255,.15)"></span></button>`; }).join('')}</div>`;
        const gdot = `<button class="tb" ${A(() => set({ gcOpen: !s.gcOpen }))} aria-label="상자 색 고르기" aria-expanded="${!!s.gcOpen}" style="width:38px;background:transparent"><span aria-hidden="true" style="width:20px;height:20px;border-radius:10px;background:${gcol};box-shadow:0 0 0 1.5px #E8E1D7"></span></button>`;
        adj = `${tbI(band ? '가로 띠, 눌러서 박스로' : '박스, 눌러서 가로 띠로', () => setGlass({ shape: band ? 'box' : 'band' }), band ? 'M2 9h20v6H2z' : 'M6 6h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z')}${gdot}${tbI(`자리 ${PN[pos]}, 눌러서 바꾸기`, () => setGlass({ pos: pos === 'top' ? 'center' : pos === 'center' ? 'bottom' : 'top' }), LIC[pos])}${SEP}<input class="rng" type="range" min="0.05" max="0.7" step="0.02" value="${ph.glass.op}" ${I((v) => setGlass({ op: v }))} aria-label="진하기" style="--p:${pct(ph.glass.op, 0.05, 0.7)};flex:1;min-width:0;margin:0 6px">`;
      }
      // 도구가 둘뿐이면(사진 없음) 왼쪽에 도구, 오른쪽에 조절을 한 줄로
      // 효과를 켜면(하이라이트처럼) 아래 줄에는 그 도구와 취소 · 완료만, 조절은 위 줄에
      const act = fxm && step && step !== 'src' ? tArr.find((t) => t[0] === step) : null;
      const pill = (t, aria, fn, on) => `<button class="pop" ${A(fn)} aria-label="${aria}" style="background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT};padding:0 16px">${t}</button>`;
      if (adj) up += `<div style="width:min(340px,calc(100vw - 32px));padding:4px 10px">${adj}</div>`;
      const main = act ? `<div style="gap:2px;padding:4px 6px">${act[2]}${SEP}${pill('취소', '취소, 켜기 전으로 되돌리기', fxCancel, false)}${pill('완료', '완료', fxDone, true)}</div>` : `<div>${tools}</div>`;
      return `<div class="floatbar" role="dialog" aria-label="${fxm ? '효과' : '사진'}">${up}${fxm ? main : ''}</div>`;
    };

    // 글 고치기: 카드 위 글 자리에 그대로 입력칸을 겹쳐 바로 고친다 (저장하면 발췌한 문장에도 반영)
    let inl = null, finAt = 0, tipT = 0, snap = null;
    // 하이라이트·제목·서브를 켤 때 그 전 상태를 기억했다가 취소하면 되돌린다
    const takeSnap = () => { if (s.tsub !== 'em' && s.tsub !== 'role' && s.tsub !== 'box' && !s.tgrp) snap = { st: { emph: s.emph, emc: s.emc, ce: s.ce, ces: s.ces, ems: s.ems, cr: s.cr, sp: s.sp, tb: s.tb, cf: s.cf, cs: s.cs, cl: s.cl, clh: s.clh }, dirty }; };
    const pickDone = () => { snap = null; set({ tgrp: false, tsub: null, emcOpen: false, emTool: 'pen' }); };
    const pickCancel = () => { const p = snap; snap = null; if (p) dirty = p.dirty; set({ ...(p ? p.st : {}), tgrp: false, tsub: null, emcOpen: false, emTool: 'pen' }); };
    // 잠깐 떠서 무엇이 켜졌는지 알려 주는 말풍선 (다시 그리지 않고 스스로 사라진다)
    const tip = (t) => { s.tip = t; clearTimeout(tipT); tipT = setTimeout(() => { s.tip = null; const e = layer.querySelector('[data-k="tip"]'); if (e) e.remove(); }, 1800); };
    // 첫 화면 모양: 글 · 사진 틀. 틀을 고르면 미리 넣어 둔 제목 상자(pre)만 그 틀의 제목 자리로 옮기고, 직접 만든 글 상자는 그대로 둔다
    const introPreset = (m, lay) => { // 처음 넣는 글: 책 제목 + 작가 이름
      const bt = book.title || '', au = AUTHOR;
      if (m !== 'grid') return [{ x: 0.1, y: 0.4, w: 0.8, h: 0.16, t: bt, pre: true }, ...(au ? [{ x: 0.2, y: 0.57, w: 0.6, h: 0.05, t: au, wt: 400, pre: true }] : [])];
      const R2 = introRects(lay, s.ratio), out = [{ ...R2.title, t: bt, pre: true }];
      if (R2.sub && au) out.push({ ...R2.sub, t: au, wt: 400, pre: true });
      return out;
    };
    const setIntro = (m, lay) => {
      const i = s.sel; lay = lay || s.lay[i] || 'ring';
      const old = s.tb[i] || [], pre = old.filter((b) => b.pre), pre0 = pre[0] || old[0]; // 미리 넣은 제목이 없으면 처음 만든 글 상자를 제목으로 옮긴다
      const mine = old.filter((b) => !b.pre && b !== pre0);
      const next = introPreset(m, lay);
      if (pre0 && String(pre0.t || '').trim()) next[0] = { ...next[0], t: pre0.t }; // 고쳐 쓴 제목은 그대로 옮긴다
      if (pre[1] && next[1] && String(pre[1].t || '').trim()) next[1] = { ...next[1], t: pre[1].t };
      change({ im: { ...s.im, [i]: m }, lay: { ...s.lay, [i]: lay }, tb: { ...s.tb, [i]: [...next, ...mine] }, slotSel: null });
      if (m === 'grid' && !(s.ph[i] || []).some(Boolean)) tip('칸을 누르거나 아래 단추로 사진을 채워요');
    };
    // 사진 넣기: 누른 칸부터, 그다음은 빈 칸에 차례로
    const place = (ents, { colors = false } = {}) => { // colors: 색으로 채운 칸도 빈 칸처럼 바꾼다
      const i = s.sel, n = introLayout(s.lay[i] || 'ring', s.ratio).cells.length, ph = [...(s.ph[i] || [])];
      while (ph.length < n) ph.push(null);
      const start = s.slotSel && s.slotSel.i === i ? s.slotSel.k : null, order = start != null ? [start] : [];
      for (let k = 0; k < n; k++) if (k !== start && (!ph[k] || (colors && ph[k].c))) order.push(k);
      let used = 0;
      for (const e of ents) { if (used >= order.length) break; ph[order[used++]] = e; }
      change({ ph: { ...s.ph, [i]: ph }, slotSel: null, appPick: null, isub: null }); isnap = null;
      if (!order.length) tip(colors ? '사진이 없는 칸이 없어요 · 바꿀 칸을 먼저 눌러요' : '빈 칸이 없어요 · 바꿀 칸을 먼저 눌러요');
      else if (ents.length > used) tip(`칸이 모자라 ${ents.length - used}장은 넣지 못했어요`);
    };
    // 색으로 채우기: 칸을 골랐으면 그 칸만, 아니면 사진이 없는 칸 모두(빈 칸 · 이미 색 칸). '여러 색'은 밝은 색을 돌아가며
    // 색 채우기 줄은 '색' 메뉴와 같은 모양: [팔레트 띠] | 색 칩 다섯 · 직접 고르기 | 섞기. 처음엔 지금 카드 테마의 팔레트
    const swPal = () => palOf(s.swPal || colorAt(s.sel).pal);
    const slotTargets = () => {
      const i = s.sel, n = introLayout(s.lay[i] || 'ring', s.ratio).cells.length, ph = s.ph[i] || [];
      const sl = s.slotSel && s.slotSel.i === i ? s.slotSel : null, ks = [];
      if (sl) ks.push(sl.k); else for (let k = 0; k < n; k++) if (!ph[k] || ph[k].c) ks.push(k);
      return { i, n, ks };
    };
    const fillColor = (hex, T = slotTargets(), keep = false) => {
      if (!T.ks.length) return tip('사진으로 다 찼어요 · 색을 칠할 칸을 먼저 눌러요');
      const MIX = swPal().c, ph = [...(s.ph[T.i] || [])];
      while (ph.length < T.n) ph.push(null);
      T.ks.forEach((k, j) => { ph[k] = { c: hex === 'mix' ? MIX[(T.ks.length === 1 ? k : j) % MIX.length] : hex }; });
      change({ ph: { ...s.ph, [T.i]: ph }, ...(keep ? {} : { isub: null, swPalOpen: false, slotSel: null }) });
    };
    let pickT = null; // 직접 고르기: 연 순간의 칸들에 고르는 동안 바로 칠한다
    const fileEnts = (fs) => fs.map((f) => ({ file: f, u: 'n' + ++entN }));
    const clearSlot = () => { const sl = s.slotSel; if (!sl) return; const ph = [...(s.ph[sl.i] || [])]; ph[sl.k] = null; change({ ph: { ...s.ph, [sl.i]: ph }, slotSel: null }); };
    const fillAlbum = () => openAlbum(fileIn.albums, (fs) => { if (fs.length) place(fileEnts(fs)); }, true);
    const fillCam = () => fileIn.cam2.click();
    // 앱에 찍은 사진: 처음 열 때 한 번 불러 둔다
    let appList = null; const apUrls = new Map();
    const openApp = async (cards = false) => {
      set({ appPick: [], appCards: !!cards });
      if (!appList) { try { appList = opts.appPhotos ? await opts.appPhotos() : bookPhotos.map((p) => ({ id: p.id, thumb: p.thumb instanceof Blob ? p.thumb : p.blob, bookId: book.id })); } catch (e) { appList = []; } if (s.appPick) refresh(); }
    };
    const fillCards = async () => { // 이 책의 카드를 순서대로 빈 칸에
      if (!appList) { try { appList = opts.appPhotos ? await opts.appPhotos() : []; } catch (e) { appList = []; } }
      const cs = appList.filter((p) => p.card && p.bookId === book.id);
      if (!cs.length) return tip('이 책에 만든 카드가 아직 없어요');
      place(cs.map((p) => ({ id: p.id })), { colors: true });
    };
    const appSheet = () => {
      const all = s.appAll, cardsOn = !!s.appCards, list = (appList || []).filter((p) => (all || p.bookId === book.id) && !!p.card === cardsOn), sel = s.appPick || [];
      const tog = (on, label, fn) => `<button ${A(fn)} aria-pressed="${on}" style="height:30px;padding:0 12px;border-radius:15px;font-size:13px;font-weight:700;background:${on ? '#1E1C1A' : '#EFEBE5'};color:${on ? '#FFF' : '#1E1C1A'}">${label}</button>`;
      const cells = !appList ? '<p style="grid-column:1/-1;text-align:center;color:#8A847A;font-size:14px;padding:24px 0">불러오는 중…</p>'
        : !list.length ? `<p style="grid-column:1/-1;text-align:center;color:#8A847A;font-size:14px;padding:24px 0">${cardsOn ? (all ? '만든 카드가 아직 없어요' : '이 책에 만든 카드가 없어요 · 모든 책을 눌러 봐요') : all ? '앱에 찍은 사진이 아직 없어요' : '이 책에 찍은 사진이 없어요 · 모든 책을 눌러 봐요'}</p>`
        : list.map((p) => { const n = sel.indexOf(p.id) + 1; return `<button ${A(() => { const a = [...(s.appPick || [])], k = a.indexOf(p.id); if (k >= 0) a.splice(k, 1); else a.push(p.id); set({ appPick: a }); })} aria-label="사진${n ? ' ' + n + '번째로 고름' : ''}" style="position:relative;aspect-ratio:3/4;border-radius:6px;overflow:hidden;background:#EFEBE5;padding:0;outline:${n ? '3px solid #1E1C1A' : 'none'};outline-offset:-3px"><img data-ap="${p.id}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">${n ? `<span style="position:absolute;top:4px;right:4px;min-width:22px;height:22px;border-radius:11px;background:#1E1C1A;color:#FFF;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center">${n}</span>` : ''}</button>`; }).join('');
      return `<div role="dialog" aria-label="앱 사진 · 카드" style="position:absolute;left:0;right:0;bottom:0;z-index:30;max-height:66%;display:flex;flex-direction:column;background:#FFFFFF;border-radius:18px 18px 0 0;box-shadow:0 -8px 24px rgba(30,20,10,.18);padding:14px 14px calc(14px + var(--sab,0px))">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:10px"><span style="flex:1;display:flex;gap:6px">${tog(!cardsOn, '사진', () => set({ appCards: false }))}${tog(cardsOn, '카드', () => set({ appCards: true }))}</span>${tog(!all, '이 책', () => set({ appAll: false }))}${tog(all, '모든 책', () => set({ appAll: true }))}<button ${A(() => set({ appPick: null }))} aria-label="닫기" style="width:36px;height:36px;font-size:20px;color:#5E5850">✕</button></div>
        <div data-keep="ap" style="flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px">${cells}</div>
        <button ${A(() => { const ids = s.appPick || []; if (!ids.length) return tip('넣을 사진을 눌러 골라요'); place(ids.map((id) => ({ id }))); })} style="margin-top:10px;height:46px;border-radius:23px;background:#1E1C1A;color:#FFF;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none">${sel.length ? sel.length + '장 넣기' : '사진을 눌러 골라요'}</button>
      </div>`;
    };
    const layIcon = (lay) => {
      const L = introLayout(lay, s.ratio), w = 22, h = Math.round(22 * (RATIO_H[s.ratio] || 533) / 300);
      return `<svg aria-hidden="true" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="2" fill="none" stroke="currentColor" stroke-opacity=".5"/>${L.cells.map((c) => `<rect x="${(c.x * w).toFixed(1)}" y="${(c.y * h).toFixed(1)}" width="${Math.max(0.8, c.w * w).toFixed(1)}" height="${Math.max(0.8, c.h * h).toFixed(1)}" fill="currentColor"/>`).join('')}<rect x="${(L.title.x * w).toFixed(1)}" y="${(L.title.y * h + L.title.h * h * 0.35).toFixed(1)}" width="${(L.title.w * w).toFixed(1)}" height="${Math.max(1, L.title.h * h * 0.3).toFixed(1)}" fill="currentColor" fill-opacity=".45"/></svg>`;
    };
    // 표지 카드 아래 줄: 레이아웃 다섯 가지. 누르는 대로 바로 바뀐다
    const coverIcon = (id, sm) => {
      const w = 22, h = Math.round(22 * (RATIO_H[s.ratio] || 533) / 300), F = 'fill="currentColor"', bx = (x, y, bw, bh) => `<rect x="${x}" y="${y.toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="1" ${F}/>`, ln = (x, y, lw, lh = 1.6, o = 1) => `<rect x="${x}" y="${y.toFixed(1)}" width="${lw}" height="${lh}" ${F} fill-opacity="${o}"/>`;
      const g = { center: bx(7, h * 0.22, 8, h * 0.38) + ln(5, h * 0.7, 12) + ln(8, h * 0.7 + 3.4, 6, 1.2, 0.6),
        book: bx(4.5, h * 0.2, 13, h * 0.6),
        full: `<rect x="1" y="1" width="20" height="${(h * 0.66).toFixed(1)}" rx="1.5" ${F} fill-opacity=".55"/>` + ln(4, h * 0.76, 12) + ln(4, h * 0.76 + 3.4, 7, 1.2, 0.6),
        title: ln(4, h * 0.16, 13, 2.6) + ln(4, h * 0.16 + 4.6, 9, 2.6) + bx(11, h * 0.56, 7, h * 0.3),
        split: `<rect x="1" y="1" width="10" height="${h - 2}" rx="1.5" ${F} fill-opacity=".55"/>` + bx(13, h * 0.34, 6, h * 0.32) }[id];
      return `<svg aria-hidden="true" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${sm ? ' style="flex:none;height:22px;width:auto"' : ''}><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="2" fill="none" stroke="currentColor" stroke-opacity=".5"/>${g}</svg>`;
    };
    // 평소에는 작은 단추 하나만 떠 있고(카드를 가리지 않게), 누르면 다섯 가지가 펼쳐진다. 고르면 바로 바뀌고 다시 접힌다
    const coverBar = () => {
      const i = s.sel, cur = s.cv[i] || 'center', name = (COVER_LAYS.find((x) => x[0] === cur) || COVER_LAYS[0])[1];
      if (s.cvOpen !== i) return `<div class="floatbar" role="group" aria-label="표지 레이아웃"><div><button ${A(() => set({ cvOpen: i }))} aria-label="표지 레이아웃 고르기, 지금 ${name}" aria-expanded="false" style="display:flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 10px;border-radius:18px;color:#E8E1D7;font-size:13px;font-weight:700;white-space:nowrap">${coverIcon(cur, true)}<span>표지 레이아웃</span><span style="color:#A89F94;font-weight:500">${name}</span></button></div></div>`;
      const opt = (on, nm, ic, fn) => `<button ${A(fn)} aria-label="표지 레이아웃 ${nm}" aria-pressed="${on}" style="flex:none;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 8px;border-radius:14px;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? '#1E1C1A' : '#E8E1D7'};font-size:11px;font-weight:700;white-space:nowrap">${ic}<span>${nm}</span></button>`;
      return `<div class="floatbar" role="dialog" aria-label="표지 레이아웃"><div role="group" aria-label="표지 레이아웃" data-keep="cvl" style="max-width:calc(100vw - 24px);overflow-x:auto;scrollbar-width:none;gap:2px">${COVER_LAYS.map(([id, nm]) => opt(cur === id, nm, coverIcon(id), () => { if (id === cur) return set({ cvOpen: null }); s.cvOpen = null; change({ cv: { ...s.cv, [i]: id } }); })).join('')}</div></div>`;
    };
    // 첫 장 아래 줄: 레이아웃 · 사진 · 색. 누르면 위에 서브메뉴가 뜨고 고르는 대로 미리 보인다. 완료면 그대로, 취소면 열기 전으로
    let isnap = null;
    const openSub = (k) => { const i = s.sel; isnap = { i, im: s.im[i], lay: s.lay[i], tb: s.tb[i], ph: s.ph[i], dirty }; set({ isub: k, swPalOpen: false, appPick: null }); };
    const subDone = () => { isnap = null; set({ isub: null, swPalOpen: false, slotSel: null }); };
    const subCancel = () => { const p = isnap; isnap = null; if (!p) return set({ isub: null }); const put = (o, v) => { const n = { ...o }; if (v === undefined) delete n[p.i]; else n[p.i] = v; return n; }; dirty = p.dirty; set({ im: put(s.im, p.im), lay: put(s.lay, p.lay), tb: put(s.tb, p.tb), ph: put(s.ph, p.ph), isub: null, swPalOpen: false, slotSel: null }); };
    const textIcon = () => { const w = 22, h = Math.round(22 * (RATIO_H[s.ratio] || 533) / 300); return `<svg aria-hidden="true" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="2" fill="none" stroke="currentColor" stroke-opacity=".5"/><rect x="5" y="${(h * 0.4).toFixed(1)}" width="${w - 10}" height="2.4" fill="currentColor"/><rect x="7" y="${(h * 0.4 + 4.5).toFixed(1)}" width="${w - 14}" height="1.6" fill="currentColor" fill-opacity=".5"/></svg>`; };
    const introBar = () => {
      const i = s.sel, cur = s.im[i] === 'grid' ? 'grid' : 'text', lay = s.lay[i] || 'ring', sub = s.isub;
      const pill = (on, label, fn, aria) => `<button ${A(fn)} aria-pressed="${on}"${aria ? ` aria-label="${aria}"` : ''} style="height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:700;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? '#1E1C1A' : '#E8E1D7'}">${label}</button>`;
      const act = (label, fn, aria) => `<button ${A(fn)}${aria ? ` aria-label="${aria}"` : ''} style="height:36px;padding:0 12px;border-radius:18px;font-size:13px;font-weight:700;color:#E8E1D7">${label}</button>`;
      const SEP = '<span aria-hidden="true" style="width:1px;height:20px;background:rgba(255,255,255,.2);margin:0 2px"></span>';
      const sl = cur === 'grid' && s.slotSel && s.slotSel.i === i ? s.slotSel : null, filled = sl && (s.ph[i] || [])[sl.k];
      const NAME = { lay: '레이아웃', photo: '사진', color: '색' };
      let up = '';
      if (sub === 'lay') {
        const opt = (on, name, icon, fn) => `<button ${A(fn)} aria-label="${name}" aria-pressed="${on}" style="flex:none;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 8px;border-radius:14px;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? '#1E1C1A' : '#E8E1D7'};font-size:11px;font-weight:700">${icon}<span>${name}</span></button>`;
        up += `<div role="group" aria-label="레이아웃" data-keep="lay" style="max-width:calc(100vw - 32px);overflow-x:auto;scrollbar-width:none;gap:2px">${opt(cur === 'text', '글만', textIcon(), () => setIntro('text'))}${INTRO_LAYS.map(([id, name]) => opt(cur === 'grid' && lay === id, name, layIcon(id), () => setIntro('grid', id))).join('')}</div>`;
      } else if (sub === 'photo') {
        up += `<div role="group" aria-label="${sl ? sl.k + 1 + '번 칸 사진' : '사진 넣기'}">${act('앨범', fillAlbum, sl ? '앨범에서 고르기' : '앨범에서 여러 장 고르기')}${act('찍기', fillCam)}${act('앱 사진', () => openApp(false))}${act('카드', () => openApp(true), '만든 카드 고르기')}${sl ? '' : act('카드로 채우기', fillCards, '이 책 카드로 빈 칸 모두 채우기')}</div>`;
      } else if (sub === 'color') {
        const P = swPal(), LT = '#E8E1D7';
        const strip = (p, w, h) => `<span aria-hidden="true" style="display:flex;width:${w}px;height:${h}px;border-radius:${h / 2}px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)">${p.c.map((c) => `<span style="flex:1;background:${c}"></span>`).join('')}</span>`;
        const ring = '0 0 0 2px rgba(42,39,35,.92),inset 0 0 0 1px rgba(255,255,255,.15)';
        if (s.swPalOpen) up += `<div data-keep="swpals" role="group" aria-label="팔레트" style="max-width:calc(100vw - 24px);overflow-x:auto;gap:8px;padding:8px 10px;scrollbar-width:none">${PALS.map((p) => `<button ${A(() => set({ swPal: p.id }))} aria-pressed="${p.id === P.id}" aria-label="팔레트 ${p.name}" style="flex-shrink:0;padding:3px;border-radius:12px;background:${p.id === P.id ? '#FFFFFF' : 'transparent'}">${strip(p, 46, 18)}</button>`).join('')}</div>`;
        const palBtn = `<button class="tb" ${A(() => set({ swPalOpen: !s.swPalOpen }))} aria-label="팔레트 고르기, 지금 ${P.name}" aria-expanded="${!!s.swPalOpen}" style="width:50px;background:${s.swPalOpen ? '#FFFFFF' : 'transparent'}">${strip(P, 34, 14)}</button>`;
        const dots = P.c.map((c) => `<button ${A(() => fillColor(c, slotTargets(), true))} aria-label="색 ${c}" style="width:30px;height:34px;display:flex;align-items:center;justify-content:center;padding:0"><span aria-hidden="true" style="width:22px;height:22px;border-radius:11px;background:${c};box-shadow:${ring}"></span></button>`).join('');
        const custom = `<button ${A(() => { pickT = slotTargets(); if (!pickT.ks.length) { pickT = null; return tip('사진으로 다 찼어요 · 색을 칠할 칸을 먼저 눌러요'); } const p = root.querySelector('[data-f="slotpicker"]'); p.value = '#FFFFFF'; p.click(); })} aria-label="색 직접 고르기" style="width:30px;height:34px;display:flex;align-items:center;justify-content:center;padding:0"><span aria-hidden="true" style="width:22px;height:22px;border-radius:11px;background:conic-gradient(#F6D860,#FF6B5B,#C77DFF,#7EC8F2,#A6E07A,#F6D860);box-shadow:${ring}"></span></button>`;
        const mix = `<button class="tb" ${A(() => fillColor('mix', slotTargets(), true))} aria-label="${P.name} 색 섞어 칠하기" style="width:38px;background:transparent;color:${LT}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h4c4 0 6 10 10 10h4"/><path d="M3 17h4c1.5 0 2.7-1.4 3.7-3.2M13.3 10.2C14.3 8.4 15.5 7 17 7h4"/><path d="M18 4l3 3-3 3" stroke="#F0655B"/><path d="M18 14l3 3-3 3" stroke="#F0655B"/></svg></button>`;
        up += `<div role="group" aria-label="${sl ? sl.k + 1 + '번 칸 색' : '사진 없는 칸 색'}">${palBtn}${SEP}${dots}${custom}${SEP}${mix}</div>`;
      }
      // 아래 줄: 서브메뉴가 열려 있으면 [그 이름] | 취소 · 완료, 아니면 레이아웃 · 사진 · 색 (칸을 고르면 그 칸 이름과 빼기 · 닫기)
      let low;
      if (sub) low = `<div><span style="padding:0 10px 0 12px;font-size:13px;font-weight:700;color:#FFFFFF">${sl ? sl.k + 1 + '번 칸 · ' : ''}${NAME[sub]}</span>${SEP}${act('취소', subCancel)}${pill(true, '완료', subDone)}</div>`;
      else if (sl) low = `<div><span style="padding:0 8px 0 10px;font-size:13px;font-weight:700;color:#FFFFFF">${sl.k + 1}번 칸</span>${SEP}${act('사진', () => openSub('photo'), '이 칸에 사진 넣기')}${act('색', () => openSub('color'), '이 칸을 색으로')}${filled ? act('빼기', clearSlot) : ''}${act('✕', () => set({ slotSel: null }), '칸 고르기 끝')}</div>`;
      else low = `<div>${act('레이아웃', () => openSub('lay'))}${cur === 'grid' ? act('사진', () => openSub('photo'), '빈 칸에 사진 넣기') + act('색', () => openSub('color'), '사진 없는 칸을 색으로') : ''}</div>`;
      return `<div class="floatbar" role="group" aria-label="첫 화면 모양">${up}${low}</div>`;
    };
    const fabDraw = () => {
      slots.forEach((sl) => sl.el.querySelectorAll('.fab').forEach((e) => e.remove()));
      const f = s.fab; if (!f || f.i !== s.sel || s.tab === 'photo' || s.tgrp || (s.tsub && s.tsub !== 'font') || inl || s.view !== 'edit') return;
      const w = document.createElement('div'); w.className = 'fab';
      w.style.cssText = `position:absolute;z-index:4;left:${cl01(f.x, 0.26, 0.74) * 100}%;top:${cl01(f.y, 0.12, 0.95) * 100}%;transform:translate(-50%,-115%);display:flex;gap:2px;padding:4px;border-radius:22px;background:rgba(42,39,35,.94);box-shadow:0 6px 16px rgba(0,0,0,.25)`;
      const ic = (d) => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
      const mk = (label, svg, fn) => { const b = document.createElement('button'); b.setAttribute('aria-label', label); b.innerHTML = svg + `<span>${label}</span>`; b.style.cssText = 'display:flex;align-items:center;gap:5px;height:36px;padding:0 12px;border-radius:18px;color:#E8E1D7;font-size:13px;font-weight:700;background:transparent;white-space:nowrap'; b.addEventListener('pointerdown', (e) => e.stopPropagation()); b.addEventListener('click', (e) => { e.stopPropagation(); s.fab = null; w.remove(); fn(); }); return b; };
      if (CARDS[f.i].kind === 'quote') w.append(mk('글 고치기', ic('<path d="M8.5 8.5h7M12 8.5v8"/><rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.6"/>'), () => editText(f.i)));
      w.append(mk('글 상자', ic('<path d="M12 9.5v5M9.5 12h5"/><rect x="3" y="5" width="18" height="14" rx="2" stroke-dasharray="3 2.6"/>'), () => {
        const ww = 0.76, hh = 0.12, x = cl01(f.x - ww / 2, 0.03, 0.97 - ww), y = cl01(f.y - hh / 2, 0.03, 0.97 - hh);
        const list = [...(s.tb[f.i] || []), { x, y, w: ww, h: hh, t: '' }]; s.tb = { ...s.tb, [f.i]: list }; dirty = true;
        editBox(f.i, list.length - 1, true);
      }));
      slots[f.i].el.append(w);
    };
    // 글 상자 고치기: 카드 위 그 자리에 투명한 칸. 테두리를 끌면 옮기기, 오른쪽 아래 동그라미를 끌면 크기 바꾸기
    const editBox = (i, k, isNew) => {
      const b0 = (s.tb[i] || [])[k]; if (!b0 || inl) return;
      set({ gbox: { i, k } }); // 고치는 동안 카드의 그 상자 글은 감춘다
      const R = root.getBoundingClientRect(), r = slots[i].el.getBoundingClientRect();
      const ox = r.left - R.left, oy = r.top - R.top, kk = r.width / 300;
      const col = colorAt(i), ink = col.bgk === 'photo' && col.img ? '#FFFFFF' : (b0.c || tOf(i).ink);
      let bx = { x: b0.x, y: b0.y, w: b0.w, h: b0.h };
      const P = 12; // 테두리 바깥 잡는 자리
      const wrap = document.createElement('div');
      Object.assign(wrap.style, { position: 'absolute', zIndex: 6, padding: P + 'px', boxSizing: 'border-box', touchAction: 'none', cursor: 'move' });
      const frame = document.createElement('div');
      Object.assign(frame.style, { position: 'absolute', inset: P + 'px', border: '1.5px dashed #D9533F', borderRadius: '6px', pointerEvents: 'none' });
      const ta = document.createElement('textarea');
      ta.setAttribute('aria-label', '글 상자에 쓸 글'); ta.value = b0.t || '';
      Object.assign(ta.style, { position: 'relative', display: 'block', width: '100%', height: '100%', background: 'transparent', color: ink, caretColor: '#D9533F', border: '0', padding: '4px', boxSizing: 'border-box',
        fontFamily: DFONTS[fontAt(i)] || DFONTS.batang, fontWeight: String(b0.wt || 700), lineHeight: '1.32', textAlign: b0.al || 'center', outline: 'none', resize: 'none', overflow: 'hidden',
        textShadow: ink === '#FFFFFF' ? '0 1px 6px rgba(0,0,0,.45)' : 'none', webkitUserSelect: 'text', userSelect: 'text', cursor: 'text', touchAction: 'manipulation' });
      const grip = document.createElement('div'); grip.setAttribute('aria-label', '끌어서 크기 바꾸기');
      Object.assign(grip.style, { position: 'absolute', right: (P - 11) + 'px', bottom: (P - 11) + 'px', width: '22px', height: '22px', borderRadius: '11px', background: '#FFFFFF', border: '2px solid #D9533F', boxSizing: 'border-box', boxShadow: '0 2px 6px rgba(0,0,0,.25)', cursor: 'nwse-resize' });
      const mv = document.createElement('div'); mv.setAttribute('aria-label', '끌어서 옮기기');
      mv.innerHTML = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';
      Object.assign(mv.style, { position: 'absolute', left: (P - 12) + 'px', top: (P - 12) + 'px', width: '24px', height: '24px', borderRadius: '12px', background: '#D9533F', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px rgba(0,0,0,.25)' });
      wrap.append(frame, ta, grip, mv);
      const bar = document.createElement('div');
      Object.assign(bar.style, { position: 'absolute', zIndex: 7, display: 'flex', gap: '8px', right: (R.right - r.right + 14) + 'px' });
      const mk = (t, aria, bg, fg) => { const x = document.createElement('button'); x.textContent = t; x.setAttribute('aria-label', aria); Object.assign(x.style, { height: '34px', padding: '0 16px', borderRadius: '17px', background: bg, color: fg, fontSize: '14px', fontWeight: '800', boxShadow: '0 4px 12px rgba(0,0,0,.18)' }); return x; };
      const del = mk('빼기', '이 글 상자 빼기', '#FFFFFF', '#D9533F'), cancel = mk('취소', '글 상자 고치기 취소', '#FFFFFF', '#2A2723'), ok = mk('완료', '글 상자 완료', '#D9533F', '#FFFFFF');
      bar.append(...(isNew ? [] : [del]), cancel, ok);
      // 카드에 그릴 때와 같은 방식으로 글자 크기를 맞춘다: 상자 높이에 맞춰 시작해서 넘치면 줄인다
      const fitFont = () => { const hh = bx.h * r.height; ta.style.padding = '4px'; let fs = Math.min(44 * kk, hh * 0.85); ta.style.fontSize = fs + 'px'; let n = 0; while (n++ < 40 && fs > 8 && (ta.scrollHeight > ta.clientHeight + 1 || ta.scrollWidth > ta.clientWidth + 1)) { fs *= 0.93; ta.style.fontSize = fs + 'px'; }
        // 카드에 그릴 때처럼 글을 상자 위아래 가운데에 둔다
        const H0 = ta.clientHeight; ta.style.height = '0px'; const ch = ta.scrollHeight; ta.style.height = '100%'; ta.style.paddingTop = (4 + Math.max(0, (H0 - ch) / 2)) + 'px'; };
      const place = () => {
        Object.assign(wrap.style, { left: (ox + bx.x * r.width - P) + 'px', top: (oy + bx.y * r.height - P) + 'px', width: (bx.w * r.width + 2 * P) + 'px', height: (bx.h * r.height + 2 * P) + 'px' });
        const below = oy + (bx.y + bx.h) * r.height + 12; bar.style.top = (below + 44 > oy + r.height ? Math.max(oy + 6, oy + bx.y * r.height - 46) : below) + 'px';
        fitFont();
      };
      // 끌기: 테두리 둘레·옮기기 단추 = 옮기기, 동그라미 = 크기
      let drag = null;
      wrap.addEventListener('pointerdown', (e) => {
        if (e.target === ta) return;
        e.preventDefault(); e.stopPropagation();
        drag = { id: e.pointerId, mode: e.target === grip || grip.contains(e.target) ? 'size' : 'move', sx: e.clientX, sy: e.clientY, b: { ...bx } };
        try { wrap.setPointerCapture(e.pointerId); } catch (er) { /* 그대로 */ }
      });
      wrap.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        e.preventDefault();
        const dx = (e.clientX - drag.sx) / r.width, dy = (e.clientY - drag.sy) / r.height, o = drag.b;
        if (drag.mode === 'move') bx = { ...bx, x: cl01(o.x + dx, 0, 1 - o.w), y: cl01(o.y + dy, 0, 1 - o.h) };
        else bx = { ...bx, w: cl01(o.w + dx, 0.12, 1 - o.x), h: cl01(o.h + dy, 0.05, 1 - o.y) };
        place();
      });
      const up = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
      wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
      const outside = (e) => {
        if (wrap.contains(e.target)) return;
        e.preventDefault();
        finish(del.contains(e.target) ? 'del' : cancel.contains(e.target) ? 'cancel' : 'done');
      };
      const finish = (mode) => {
        if (!inl) return; inl = null; finAt = Date.now();
        root.removeEventListener('pointerdown', outside, true);
        const t = ta.value.trim(); wrap.remove(); bar.remove();
        const list = [...(s.tb[i] || [])];
        if (mode === 'del' || (mode === 'cancel' && isNew) || (mode === 'done' && !t)) list.splice(k, 1);
        else if (mode === 'done') list[k] = { ...list[k], ...bx, t };
        s.tb = { ...s.tb, [i]: list.length ? list : null }; dirty = true;
        set({ gbox: null });
      };
      inl = { finish: () => finish('done') };
      root.append(wrap, bar); place();
      ta.addEventListener('input', fitFont);
      setTimeout(() => { root.addEventListener('pointerdown', outside, true); ta.focus({ preventScroll: true }); }, 60);
    };
    const editText = (i) => {
      const c = CARDS[i]; if (!c || c.kind !== 'quote' || inl || Date.now() - finAt < 500) return; // 끝내려고 누른 손가락이 다시 열지 않게
      const sl = slots[i], hs = sl.hits || [];
      snap = null; // 하이라이트 · 제목 고르기 중에 글을 고치러 가면 그때까지 한 것은 그대로 둔다(나중에 취소로 되돌아가지 않게)
      set({ tsub: 'edit', emphOpen: false, ghost: i, fab: null }); // 카드의 글은 감추고 그 자리에 입력칸을 겹친다. 글 툴바는 그대로 두고 글 고치기 단추가 켜진다
      const R = root.getBoundingClientRect(), r = sl.el.getBoundingClientRect();
      let x0 = 0.1, x1 = 0.9, y0 = 0.35, y1 = 0.65, lhN = 0.05;
      if (hs.length) {
        x0 = Math.min(...hs.map((h) => h.x)); x1 = Math.max(...hs.map((h) => h.x + h.w));
        y0 = Math.min(...hs.map((h) => h.y)); y1 = Math.max(...hs.map((h) => h.y + h.h)); const hh = hs.map((h) => h.h).sort((p, q) => p - q); lhN = hh[Math.floor(hh.length / 2)]; // 제목·서브 크기에 끌리지 않게 가운데 값
      }
      const ch = vhAt(i).split('-')[1], m = Math.max(0.03, (ch === 'center' ? Math.min(x0, 1 - x1) : ch === 'left' ? x0 : 1 - x1) - 0.03);
      const fsPx = Math.max(16, lhN * r.height / 1.8), lhPx = fsPx * 1.7; // 너무 작으면 고치기 힘들어서 16px 아래로는 안 내린다
      const mm = Math.min(m, 0.07); // 글 상자 안처럼 좁아도 카드 폭 대부분을 쓴다
      const left = r.left - R.left + mm * r.width, width = (1 - 2 * mm) * r.width;
      const top = r.top - R.top + y0 * r.height - 8, hgt = (y1 - y0) * r.height + 16;
      const col = colorAt(i), photo = col.bgk === 'photo' && col.img, ink = photo ? '#FFFFFF' : tOf(i).ink;
      const ta = document.createElement('textarea');
      ta.setAttribute('aria-label', '카드 글 고치기'); ta.value = c.text || '';
      Object.assign(ta.style, { position: 'absolute', zIndex: 6, left: left + 'px', width: width + 'px', top: top + 'px', height: hgt + 'px',
        background: ink === '#FFFFFF' ? 'rgba(30,28,26,.9)' : 'rgba(255,255,255,.97)', color: ink === '#FFFFFF' ? '#FFFFFF' : '#1E1C1A', caretColor: '#D9533F',
        border: '0', boxShadow: '0 0 0 1.5px rgba(217,83,63,.55),0 10px 28px rgba(0,0,0,.22)', borderRadius: '12px', padding: '10px 12px', boxSizing: 'border-box',
        font: `400 ${fsPx}px/${lhPx}px ${DFONTS[fontAt(i)] || DFONTS.batang}`, textAlign: ch === 'left' ? 'left' : ch === 'right' ? 'right' : 'center', outline: 'none', resize: 'none', overflow: 'hidden', webkitUserSelect: 'text', userSelect: 'text' });
      const saveBtn = root.querySelector('[data-k="save"]'), saveTx = saveBtn.textContent; saveBtn.textContent = '완료';
      const done = document.createElement('button'); done.textContent = '완료'; done.setAttribute('aria-label', '글 고치기 완료');
      Object.assign(done.style, { position: 'absolute', zIndex: 7, right: (R.right - r.right + 14) + 'px', height: '34px', padding: '0 16px', borderRadius: '17px', background: '#D9533F', color: '#fff', fontSize: '14px', fontWeight: '800', boxShadow: '0 4px 12px rgba(0,0,0,.18)' });
      const cancel = document.createElement('button'); cancel.textContent = '취소'; cancel.setAttribute('aria-label', '글 고치기 취소');
      Object.assign(cancel.style, { position: 'absolute', zIndex: 7, height: '34px', padding: '0 16px', borderRadius: '17px', background: '#FFFFFF', color: '#2A2723', fontSize: '14px', fontWeight: '800', boxShadow: '0 4px 12px rgba(0,0,0,.18)' });
      const outside = (e) => { if (e.target !== ta && !saveBtn.contains(e.target)) { if (cancel.contains(e.target)) { e.preventDefault(); return finish(false); } if (done.contains(e.target)) e.preventDefault(); finish(); } };
      const finish = (keep = true) => {
        if (!inl) return; inl = null; finAt = Date.now();
        root.removeEventListener('pointerdown', outside, true);
        saveBtn.textContent = saveTx;
        const t = keep ? ta.value.trim() : ''; ta.remove(); done.remove(); cancel.remove();
        if (t && t !== c.text) { // 글을 고쳐도 강조 · 역할 표시는 지우지 않고 고친 글자 수만큼 자리를 옮긴다
          const o = String(c.text || ''); let pre = 0; while (pre < o.length && pre < t.length && o[pre] === t[pre]) pre++;
          let suf = 0; while (suf < o.length - pre && suf < t.length - pre && o[o.length - 1 - suf] === t[t.length - 1 - suf]) suf++;
          const oE = o.length - suf, nE = t.length - suf, dl = t.length - o.length;
          const mA = (x) => (x <= pre ? x : x >= oE ? x + dl : pre), mB = (x) => (x <= pre ? x : x >= oE ? x + dl : nE);
          const mv = (sp) => { const a2 = mA(+sp[0] || 0), b2 = Math.min(t.length, mB(+sp[1] || 0)); return b2 > a2 ? [a2, b2, ...sp.slice(2)] : null; };
          c.text = t; c.edited = true;
          s.ems = { ...s.ems, [i]: emSpans(s.ems[i] || pickEm(o), o.length).map(mv).filter(Boolean) }; // 저절로 고른 강조도 그 자리에 붙들어 둔다
          if (Array.isArray(s.cr[i])) s.cr = { ...s.cr, [i]: s.cr[i].map(mv).filter(Boolean) };
          if (Array.isArray(s.sp[i])) s.sp = { ...s.sp, [i]: s.sp[i].map(mv).filter(Boolean) };
          dirty = true;
        }
        slots[i].sig = '';
        set({ tsub: null, ghost: null });
      };
      inl = { finish };
      root.append(ta, cancel, done);
      const fb = layer.querySelector('.floatbar'), fbTop = fb && fb.firstElementChild ? fb.firstElementChild.getBoundingClientRect().top : r.bottom;
      // 입력칸은 카드 안에만: 글이 길면 위로 넓히고, 그래도 넘치면 칸 안에서 밀어 본다 (아래 완료 단추 자리는 남김)
      const lim = Math.min(r.bottom, fbTop) - R.top - 56, cTop = r.top - R.top + 0.03 * r.height;
      const fit = () => { ta.style.height = 'auto'; const need = Math.max(hgt, ta.scrollHeight + 2); const t = Math.max(cTop, Math.min(top, lim - need)), h = Math.min(need, lim - t); ta.style.top = t + 'px'; ta.style.height = h + 'px'; ta.style.overflow = ta.scrollHeight > h + 2 ? 'auto' : 'hidden'; done.style.top = cancel.style.top = (t + h + 10) + 'px'; cancel.style.right = (parseFloat(done.style.right) + done.offsetWidth + 8) + 'px'; if (ta.style.overflow === 'hidden') ta.scrollTop = 0; };
      ta.addEventListener('input', fit); fit(); ta.scrollTop = 0;
      setTimeout(() => { root.addEventListener('pointerdown', outside, true); ta.focus({ preventScroll: true }); fit(); }, 60);
      if (document.fonts) document.fonts.ready.then(() => { if (inl) fit(); });
    };
    // 글 도구: 카드 아래쪽에 떠 있는 어두운 툴바 (비율 바와 같은 모양)
    // 글자 크기: 카드에 꽉 차면 그리는 쪽에서 저절로 줄이므로, 실제로 그려진 크기를 기준으로 키우고 줄인다
    const fsUp = () => { const fsv = s.cs[s.sel] || 1; if (fsNow() < fsv - 0.01 || fsv >= 2) return toast('글이 카드에 꽉 차서 더 키울 수 없어요'); setFs(Math.min(2, Math.round((fsv + 0.1) * 100) / 100)); };
    const fsDown = () => setFs(Math.max(0.5, Math.round((fsNow() - 0.1) * 100) / 100));
    const textBar = () => {
      const fsv = s.cs[s.sel] || 1, em = emphOf(s.sel), [cv, ch] = vhAt(s.sel).split('-'), quote = CARDS[s.sel].kind === 'quote';
      const nx = (list, c) => list[(list.indexOf(c) + 1) % list.length];
      const VN = { top: '위', center: '가운데', bottom: '아래' }, HN = { left: '왼쪽', center: '가운데', right: '오른쪽' };
      const sub = s.tsub === 'font' || s.tsub === 'size' || s.tsub === 'lh' || s.tsub === 'box' ? s.tsub : null;
      const LT = '#E8E1D7', DK = '#2A2723', RD = '#F0655B';
      const btn = (on, aria, fn, inner, w = 36) => `<button class="tb" ${A(fn)} aria-pressed="${on}" aria-label="${aria}" style="width:${w}px;background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT}">${inner}</button>`;
      const ico = (d, extra = '') => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/>${extra}</svg>`;
      const SEP = '<span aria-hidden="true" style="width:1px;height:18px;align-self:center;background:rgba(255,255,255,.2);margin:0 2px"></span>';
      // 맨 아래 줄: 글꼴 · 카드 글자 크기 · 줄 간격 · 위치 · 정렬 (고른 글의 모양은 카드 위에 뜨는 막대에서)
      const bEd = btn(s.tsub === 'edit', '글 고치기', () => { if (inl) { inl.finish(); return; } if (Date.now() - finAt < 500) return; tip('글 고치기 · 다 고치면 다시 눌러 끝내요'); editText(s.sel); }, ico('M8.5 8.5h7M12 8.5v8', '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.6"/>')), bBx = btn(sub === 'box', '글 상자 만들기', () => { if (sub === 'box') { tip('글 상자 끝'); pickDone(); } else { tip('글 상자 · 끌어서 자리를 만들고 글을 써요'); takeSnap(); set({ tsub: 'box', emcOpen: false }); } }, ico('M12 9.5v5M9.5 12h5', '<rect x="3" y="5" width="18" height="14" rx="2" stroke-dasharray="3 2.6"/>'));
      // 글 상자 · 글 고치기가 켜지면 다른 단추는 숨기고 그 도구와 취소 · 완료만
      const mode = sub === 'box' ? sub : s.tsub === 'edit' && inl ? 'edit' : null;
      const pill = (t, aria, fn, on) => `<button class="pop" ${A(fn)} aria-label="${aria}" style="background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT};padding:0 16px">${t}</button>`;
      const tgl = (k2) => () => set({ tsub: sub === k2 ? null : k2 });
      const row1 = mode ? `<div style="gap:2px;padding:4px 6px">${mode === 'box' ? bBx : bEd}${mode === 'edit' ? '' : SEP + pill('취소', '취소, 켜기 전으로 되돌리기', pickCancel, false) + pill('완료', '완료', pickDone, true)}</div>`
        : `<div style="gap:0;padding:4px 6px">${btn(sub === 'font', '글꼴', tgl('font'), '<span style="font-family:\'Gowun Batang\',serif;font-size:15px;font-weight:700">Aa</span>', 40)}
${btn(sub === 'size', '카드 글자 크기', tgl('size'), ico('M3 19L8 6l5 13M5 14.5h6', '<path d="M18 4v15M15.5 6.5L18 4l2.5 2.5M15.5 16.5L18 19l2.5-2.5" stroke="' + RD + '"/>'), 40)}
${btn(sub === 'lh', '줄 간격', tgl('lh'), ico('M11 6h10M11 12h10M11 18h10', '<path d="M3 7l2-2.5L7 7M3 17l2 2.5L7 17M5 5v14" stroke="' + RD + '"/>'), 40)}${SEP}
${btn(false, `위치 ${VN[cv]}, 눌러서 바꾸기`, () => setL(nx(['top', 'center', 'bottom'], cv) + '-' + ch), ico(LIC[cv]), 40)}
${btn(false, `정렬 ${HN[ch]}, 눌러서 바꾸기`, () => setL(cv + '-' + nx(['left', 'center', 'right'], ch)), ico(LIC[ch === 'center' ? 'hc' : ch]), 40)}
</div>`;
      // 펼침 줄: 글꼴 목록 또는 강조 색
      let row0 = '';
      // 크기 · 줄 간격: 끌개 + 한 칸씩 − / + , 오른쪽에 지금 값
      const tsl = (name, min, max, st, cur, fn, fmt) => {
        const val = cur(), put = (v) => { v = Math.max(min, Math.min(max, Math.round(v / st) * st)); fn(+v.toFixed(3)); };
        return `<div style="width:min(340px,calc(100vw - 32px));gap:4px;padding:2px 6px">
<button class="pop" ${A(() => put(cur() - st))} aria-label="${name} 줄이기" style="color:${LT};font-size:18px;padding:0 10px">−</button>
<input class="rng" type="range" min="${min}" max="${max}" step="${st}" value="${val}" ${I((v) => { fn(v); const o = root.querySelector('[data-k="tval"]'); if (o) o.textContent = fmt(v); })} aria-label="${name}" style="--p:${pct(val, min, max)}">
<button class="pop" ${A(() => put(cur() + st))} aria-label="${name} 늘리기" style="color:${LT};font-size:18px;padding:0 10px">+</button>
<span data-k="tval" style="flex-shrink:0;min-width:46px;text-align:right;font-size:13px;font-weight:700;color:#FFFFFF;padding-right:6px">${fmt(val)}</span></div>`;
      };
      const FULL_TIP = '카드가 꽉 찼어요 · 줄 간격을 줄이면 더 키울 수 있어요';
      // 글이 카드에 꽉 차 있으면 더 키워도 그대로라, 키우려 할 때 이유를 알려 준다
      const full = () => fsNow() < (s.cs[s.sel] || 1) - 0.01;
      const fsTry = (v) => { if (v > fsNow() + 0.001 && full()) { if (!(Date.now() - (s.ftAt || 0) < 2500)) { s.ftAt = Date.now(); toast(FULL_TIP); } return; } setFs(v); };
      if (sub === 'size') row0 = tsl('글자 크기', 0.5, 2, 0.05, () => Math.round(fsNow() * 100) / 100, fsTry, (v) => Math.round(v * 100) + '%');
      if (sub === 'lh') row0 = tsl('줄 간격', 1.2, 2.6, 0.05, () => Math.round((s.clh[s.sel] || 1.75) * 100) / 100, (v) => setLh(v), (v) => (+v).toFixed(2));
      if (sub === 'font') row0 = `<div>${FONT_CH.map(([id, name]) => { const on = fontAt(s.sel) === id; return `<button class="pop" ${A(() => setFont(id))} aria-pressed="${on}" aria-label="글꼴 ${name}" style="background:${on ? '#FFFFFF' : 'transparent'};color:${on ? DK : LT};font-family:${DFONTS[id].replace(/"/g, "'")};font-size:${id === 'hand' ? 16 : 13}px;font-weight:400">${name}</button>`; }).join('')}</div>`;
      const tipRow = s.tip ? `<div data-k="tip" role="status" style="pointer-events:none;padding:6px 14px;font-size:12px;font-weight:600;color:#FFFFFF;background:rgba(42,39,35,.82)">${s.tip}</div>` : '';
      // 처음에는 글을 끌어 고를 수 있다는 것을 알려 준다 (한 번 골라 보면 사라진다)
      const hintRow = !s.tip && quote && !mode && !s.selUsed ? `<div data-k="hint" style="pointer-events:none;padding:6px 14px;font-size:12px;font-weight:600;color:#FFFFFF;background:rgba(42,39,35,.82)">글을 끌어 고르면 크기 · 굵게 · 강조를 바꿀 수 있어요</div>` : '';
      return `<div class="floatbar" role="dialog" aria-label="글">${tipRow}${hintRow}${row0}${row1}</div>`;
    };

    const sheet = () => {
      const NAMES = { theme: '테마', color: '색', photo: '사진', text: '글' };
      const scoped = false, on = all();
      const body = s.tab === 'theme' ? sheetTheme() : sheetColor();
      return `<div class="sheet"><div aria-hidden="true" style="width:36px;height:4px;border-radius:2px;background:#E2DCD3;margin:0 auto 2px"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:0 10px 0 20px"><div style="display:flex;align-items:center;gap:10px"><div style="font-size:13px;font-weight:700;color:#6E675E">${NAMES[s.tab]}</div>
          ${scoped ? `<button class="chk" ${A(() => set({ scope: on ? 'one' : 'all' }))} aria-pressed="${on}" style="color:${on ? '#1E1C1A' : '#8A837A'}"><span aria-hidden="true" style="width:14px;height:14px;border-radius:4px;border:1.5px solid ${on ? '#1E1C1A' : '#C9C0B6'};background:${on ? '#1E1C1A' : 'transparent'};display:flex;align-items:center;justify-content:center"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>전체 적용</button>` : ''}</div>
          <button class="icon" ${A(() => set({ tab: null }))} aria-label="닫기"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        ${body}</div>`;
    };
    const emphPop = () => {
      const fsv = s.cs[s.sel] || 1, em = emphOf(s.sel), on = all();
      return `<div class="floatbar" role="dialog" aria-label="글"><div style="gap:2px;color:#FFFFFF">
        <button class="pop" ${A(fsDown)} aria-label="글자 작게" style="color:#E8E1D7;font-size:12px">가−</button>
        <span data-k="fsPct" style="min-width:44px;text-align:center;font-size:12px;font-weight:700">${Math.round(fsNow() * 100)}%</span>
        <button class="pop" ${A(fsUp)} aria-label="글자 크게" style="color:#E8E1D7;font-size:15px">가+</button></div>
        <div>${EMPHS.filter(([id]) => id !== 'none').map(([id, name]) => { const o = id === em; return `<button class="pop" ${A(() => setEmph(id))} aria-pressed="${o}" style="background:${o ? '#FFFFFF' : 'transparent'};color:${o ? '#2A2723' : '#E8E1D7'}">${name}</button>`; }).join('')}</div></div>`;
    };
    const grid = () => {
      const pk = s.pick, n = pk ? pk.length : 0;
      // 책 화면 모아 보기와 같은 모양: 「전체 N장」 + 고르면 「N장 선택」, 오른쪽 흰 알약 단추
      const pill = (t, fn) => `<button ${A(fn)} style="height:40px;padding:0 18px;border-radius:20px;background:#FFFFFF;box-shadow:0 2px 10px rgba(70,45,25,.12);font-size:15px;font-weight:800;color:#1E1C1A">${t}</button>`;
      const head = `<div style="display:flex;align-items:center;gap:8px;padding:0 2px 12px"><b style="font-size:17px;font-weight:800;color:#1E1C1A">${FOC ? '고른 카드' : '전체'} ${VIS.length}장</b>${n ? `<span style="font-size:14px;font-weight:800;color:#D9533F">${n}장 선택</span>` : ''}<span style="flex:1"></span>${pk ? `<button ${A(() => set({ pick: n === N ? [] : CARDS.map((_, i) => i) }))} style="font-size:15px;font-weight:700;color:#6E675E;padding:0 8px;height:40px">${n === N ? '모두 풀기' : '모두'}</button>${pill('취소', () => set({ pick: null }))}` : FOC ? '' : pill('선택', () => set({ pick: [] }))}</div>`;
      const cells = VIS.map((i) => {
        const on = pk ? pk.includes(i) : i === s.sel;
        const fn = pk ? () => set({ pick: on ? pk.filter((x) => x !== i) : [...pk, i] }) : () => set({ view: 'big', big: i });
        const chk = pk ? `<span aria-hidden="true" style="position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:${on ? '#D9533F' : 'rgba(255,255,255,.85)'};box-shadow:0 0 0 1.5px ${on ? '#FFFFFF' : 'rgba(60,40,25,.25)'}">${on ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</span>` : '';
        return `<button class="thumb" ${A(fn)} aria-pressed="${pk ? on : false}" aria-label="${i + 1}번째 카드 ${pk ? (on ? '고름, 눌러서 풀기' : '고르기') : '크게 보기'}"><span style="display:block;width:100%;aspect-ratio:300/${RATIO_H[s.ratio]};position:relative;overflow:hidden;border-radius:8px;box-shadow:0 0 0 1px rgba(60,40,25,.08),0 2px 6px rgba(60,40,25,.12),0 8px 18px rgba(60,40,25,.12);outline:2px solid ${on ? '#D9533F' : 'transparent'};outline-offset:3px"><canvas data-th="${i}" style="width:100%;height:100%;display:block;opacity:${pk && !on ? 0.75 : 1}"></canvas>${chk}</span><span style="font-family:'Gowun Batang',serif;font-size:12px;font-weight:700;color:${on ? '#2A2723' : '#A39B90'}">${String(posOf(i) + 1).padStart(2, '0')}</span></button>`;
      }).join('');
      // 첫 화면 카드가 없으면 맨 앞에 만들기 칸을 둔다
      const addCell = introAt() < 0 ? `<button class="thumb" ${A(() => addIntro())} aria-label="첫 화면 카드 만들기"><span style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;aspect-ratio:300/${RATIO_H[s.ratio]};border-radius:8px;border:1.5px dashed #C9BFB2;color:#8A7F72;font-size:12px;font-weight:700;box-sizing:border-box"><span aria-hidden="true" style="font-size:24px;line-height:1">+</span>첫 화면</span><span style="display:block;margin-top:6px;font-size:12px;color:transparent">0</span></button>` : '';
      const pa = (t, k, fn, ok, red) => `<button class="pg-act${red ? ' danger' : ''}" ${A(fn)} ${ok ? '' : 'disabled'} aria-label="${t}">${icon(k)}<span>${t}</span></button>`;
      // 책 화면 모아 보기와 똑같은 툴바 (같은 아이콘 · 같은 모양)
      const bar = pk ? `<div class="pg-bar">${pa('편집', 'write', pickEdit, n > 0)}${pa('공유', 'share', pickShare, n > 0)}${pa('인스타', 'insta', pickInsta, n > 0)}${pa('삭제', 'trash', pickDel, n > 0, true)}</div>` : '';
      return `<div class="grid" style="padding-bottom:${pk ? 110 : 30}px">${head}<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px 10px">${addCell}${cells}</div>${bar}</div>`;
    };
    // 테마 한눈에 보기: 고른 테마가 카드마다 어떻게 이어지는지 펼쳐 본다 (보기 전용, 누르면 그 카드로)
    const spread = () => {
      const cols = VIS.length <= 4 ? 2 : VIS.length <= 9 ? 3 : 4;
      const cells = VIS.map((i) => `<button class="thumb" ${A(() => { s.sel = i; to(i, false); set({ spread: false }); })} aria-label="${posOf(i) + 1}번째 카드로 가기"><span style="display:block;width:100%;aspect-ratio:300/${RATIO_H[s.ratio]};overflow:hidden;border-radius:6px;box-shadow:0 0 0 ${i === s.sel ? '2px #D9533F' : '1px rgba(60,40,25,.08)'},0 4px 12px rgba(60,40,25,.14)"><canvas data-th="${i}" style="display:block;width:100%;height:100%"></canvas></span></button>`).join('');
      return `<div class="spread" role="dialog" aria-label="테마 한눈에 보기"><div style="font-size:13px;font-weight:800;color:#6E675E;padding:0 2px 10px">${thAt(s.sel).name} · ${VIS.length}장 한눈에 보기</div><div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:10px">${cells}</div></div>`;
    };
    const big = () => {
      const bi = s.big, H = RATIO_H[s.ratio], bigS = Math.min((root.clientWidth - 94) / 300, (root.clientHeight - 224) / H);
      return `<div class="big" role="dialog" aria-label="크게 보기"><button class="icon" ${A(() => set({ view: 'grid' }))} aria-label="닫기" style="position:absolute;top:calc(8px + var(--sat,0px));right:8px"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div style="font-family:'Gowun Batang',serif;font-size:14px;font-weight:700;color:rgba(255,255,255,.8)">${String(posOf(bi) + 1).padStart(2, '0')} / ${String(VIS.length).padStart(2, '0')}</div>
        <div style="display:flex;align-items:center;gap:2px"><button class="icon" ${A(() => posOf(bi) > 0 && set({ big: VIS[posOf(bi) - 1] }))} aria-label="이전 카드" style="opacity:${posOf(bi) > 0 ? 1 : 0.25}"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg></button>
          <div style="width:${Math.round(300 * bigS)}px;height:${Math.round(H * bigS)}px;position:relative;overflow:hidden;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.4)"><canvas data-th="${bi}" style="width:100%;height:100%;display:block"></canvas></div>
          <button class="icon" ${A(() => posOf(bi) < VIS.length - 1 && set({ big: VIS[posOf(bi) + 1] }))} aria-label="다음 카드" style="opacity:${posOf(bi) < VIS.length - 1 ? 1 : 0.25}"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4l8 8-8 8"/></svg></button></div>
        <button class="src" ${A(() => { s.sel = bi; set({ view: 'edit' }); requestAnimationFrame(() => to(bi, false)); })} style="background:#FFFFFF">이 카드 편집</button></div>`;
    };
    const nav = () => `<div class="nav"><div style="display:flex;justify-content:space-between;align-items:center;padding:3px">${NAVS.map(([k, name, ic]) => { const on = s.tab === k; return `<button class="bar" ${A(() => { if (inl) inl.finish(); snap = null; fxSnap = null; tabSnap = !on && ['theme', 'color', 'photo'].includes(k) ? snapData() : null; if (s.pick && s.pick.length && !s.pick.includes(s.sel)) s.sel = Math.min(...s.pick); set({ ...(s.view === 'grid' && !on ? { view: 'edit', spread: true } : on && s.spread ? { spread: false, view: 'grid' } : {}), tab: on ? null : k, tsub: null, tgrp: false, emphOpen: false, pstep: null, showBook: false, fab: null, palOpen: false, fcOpen: false, gcOpen: false }); })} aria-label="${name}" aria-pressed="${on}" style="background:${on ? 'rgba(234,226,220,.8)' : 'transparent'};color:#1E1C1A"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ic}</svg>${on ? `<span style="font-size:12px;font-weight:500">${name}</span>` : ''}</button>`; }).join('')}</div></div>`;

    // 작은 그림들: 테마 견본 · 필터 견본 · 이 책 사진
    const themeCache = new Map();
    const fillMinis = async () => {
      for (const cv of layer.querySelectorAll('canvas[data-tt]')) {
        const t = themeOf(cv.dataset.tt), key = t.id + s.ratio;
        if (!themeCache.has(key)) {
          const pal = palOf(t.pal), idxs = flowIdx(t, 3);
          const one = (pg) => renderDeckCard({ kind: 'quote', series: false, T: { ...colorOf(pal, idxs[pg - 1]), font: t.font, emph: t.emph, layout: setPart(t, pg).layout, texture: !!t.texture, deco: t.deco || '', soft: !!t.soft }, layout: setPart(t, pg).layout, pg, bgk: 'flat', fs: 1, ratio: '4:5', text: SAMPLE, em: pickEm(SAMPLE), title: '', author: '' }, [150, 188]);
          if (!t.set) themeCache.set(key, one(1));
          else { // 세트: 세 장을 겹쳐 놓아 레이아웃이 바뀌는 걸 보여 준다
            const cv2 = document.createElement('canvas'); cv2.width = 270; cv2.height = 188; const cg = cv2.getContext('2d');
            [3, 2, 1].forEach((pg) => { const x = (pg - 1) * 60; cg.save(); cg.shadowColor = 'rgba(0,0,0,.35)'; cg.shadowBlur = 10; cg.drawImage(one(pg), x, 0); cg.restore(); });
            themeCache.set(key, cv2);
          }
        }
        const src = themeCache.get(key); cv.width = src.width; cv.height = src.height; cv.getContext('2d').drawImage(src, 0, 0);
      }
      const flts = layer.querySelectorAll('canvas[data-flt]');
      if (flts.length) {
        const c = colorAt(s.sel), img = await bmpOf(c.img);
        if (img) for (const cv of flts) { const l = photoLayer(img, 104, 104, { zoom: 1, filter: cv.dataset.flt }, 104 / 300); cv.width = 104; cv.height = 104; cv.getContext('2d').drawImage(l, 0, 0); }
      }
      layer.querySelectorAll('img[data-ap]').forEach((im) => { const id = im.dataset.ap; if (!apUrls.has(id)) { const p = (appList || []).find((x) => String(x.id) === id); if (p && p.thumb) apUrls.set(id, URL.createObjectURL(p.thumb)); } if (apUrls.has(id)) im.src = apUrls.get(id); });
      layer.querySelectorAll('img[data-bp]').forEach((im) => { const p = bookPhotos[+im.dataset.bp]; if (p && !im.src) im.src = URL.createObjectURL(p.thumb instanceof Blob ? p.thumb : p.blob); });
      layer.querySelectorAll('canvas[data-th]').forEach((t) => copyThumbs(+t.dataset.th));
    };

    // ── 위 줄: 바꿀 범위 스위치 + 지금 테마 · 색(‹ › 로 바로 넘겨 바꾼다) ──
    const quickEl = root.querySelector('[data-k="quick"]'), segEl = root.querySelector('[data-k="scope"]');
    const CHV = (d) => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
    const drawQuick = () => {
      if (segEl) {
        const g = grp(); segEl.querySelector('[data-sc="all"]').textContent = g ? `고른 ${g.length}장` : `전체 ${N}장`;
        segEl.querySelectorAll('[data-sc]').forEach((b) => { const on = (b.dataset.sc === 'one') === !wide(), off = b.dataset.sc === 'one' && pickOn(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.style.opacity = off ? 0.35 : ''; b.setAttribute('aria-disabled', String(off)); });
      }
      const t = thAt(refI()), p = palOf(colorAt(refI()).pal);
      quickEl.innerHTML = `<div class="stp" role="group" aria-label="테마 ${t.name}" style="flex:1.35"><button type="button" data-q="t-1" aria-label="이전 테마">${CHV(-1)}</button><span class="lb"><small>테마</small><b>${t.name}</b></span><button type="button" data-q="t1" aria-label="다음 테마">${CHV(1)}</button></div>
        <div class="stp" role="group" aria-label="색 ${p.name}" style="flex:1"><button type="button" data-q="p-1" aria-label="이전 색">${CHV(-1)}</button><span class="lb"><small>색</small><span class="strip" aria-hidden="true">${p.c.map((c) => `<span style="flex:1;background:${c}"></span>`).join('')}</span></span><button type="button" data-q="p1" aria-label="다음 색">${CHV(1)}</button></div>`;
    };
    // 넘기다가 처음 것으로 돌아오면 넘기기 전 모습을 그대로 되살린다 (카드마다 따로 손본 것이 지워지지 않게)
    let tSnap = null, pSnap = null;
    const stepKey = () => (wide() ? 'w' + tgs().join(',') : 'o' + s.sel);
    const stepTheme = (d) => {
      const cur = thAt(refI()).id, k = THEMES.findIndex((x) => x.id === cur), t = THEMES[(k + d + THEMES.length) % THEMES.length], key = stepKey();
      if (!tSnap || tSnap.rev !== rev || tSnap.key !== key) tSnap = { st: snapData().st, id0: cur, key, dirty };
      if (t.id === tSnap.id0) { hit(); change({ ...tSnap.st }); dirty = tSnap.dirty; } else pickTheme(t); // 처음 것으로 돌아오면 「고친 것 없음」도 그대로
      tSnap.rev = rev;
    };
    const stepPal = (d) => {
      const cur = colorAt(refI()).pal, k = PALS.findIndex((x) => x.id === cur), p = PALS[(k + d + PALS.length) % PALS.length], key = stepKey();
      if (!pSnap || pSnap.rev !== rev || pSnap.key !== key) pSnap = { cc: s.cc, id0: cur, key, dirty };
      hit();
      if (p.id === pSnap.id0) { change({ cc: pSnap.cc }); dirty = pSnap.dirty; }
      else { const cc = { ...s.cc }; for (const i of tgs()) cc[i] = { ...colorAt(i), pal: p.id, hex: '' }; change({ cc }); } // 카드마다 몇 번째 색인지는 그대로, 팔레트만 바꾼다
      pSnap.rev = rev;
    };
    quickEl.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (!b || closed) return; if (inl) inl.finish(); const d = b.dataset.q.endsWith('-1') ? -1 : 1; if (b.dataset.q[0] === 't') stepTheme(d); else stepPal(d); });
    if (segEl) segEl.addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (!b || closed) return; if (b.dataset.sc === 'one' && pickOn()) return toast('모아 보기에서 고른 카드에 함께 적용돼요'); set({ scope: b.dataset.sc }); flash(); });

    let lastRatio = s.ratio;
    function refresh() {
      if (closed) return;
      const keepScroll = {}; layer.querySelectorAll('[data-keep]').forEach((e) => { keepScroll[e.dataset.keep] = e.scrollLeft; });
      const sheetEl = layer.querySelector('.sheet'), sheetTop = sheetEl ? sheetEl.scrollTop : 0;
      acts = []; ins = [];
      let h = '';
      if (s.tab === 'text') h += textBar();
      else if (s.tab === 'photo' || s.tab === 'fx') h += photoBar(s.tab);
      else if (s.tab === 'theme') h += themeBar(); else if (s.tab === 'color') h += colorBar(); else if (s.tab) h += sheet();
      else if (s.view === 'edit' && CARDS[s.sel] && CARDS[s.sel].kind === 'intro') { h += introBar(); if (s.appPick) h += appSheet(); }
      else if (s.view === 'edit' && !s.spread && CARDS[s.sel] && CARDS[s.sel].kind === 'cover') h += coverBar();
      if (s.spread && s.view === 'edit') h += spread();
      if (s.view === 'grid') h += grid();
      if (s.view === 'big') h += big();
      h += nav();
      layer.innerHTML = h;
      drawRatio(); drawQuick();
      if (introBtn) { const ii = introAt(); introBtn.textContent = ii < 0 ? '+ 첫 화면' : s.sel === ii ? '첫 화면 빼기' : '첫 화면 보기'; }
      boxGuides(); fabDraw(); selDraw();
      layer.querySelectorAll('[data-keep]').forEach((e) => { if (keepScroll[e.dataset.keep]) e.scrollLeft = keepScroll[e.dataset.keep]; });
      const ns = layer.querySelector('.sheet'); if (ns && sheetTop) ns.scrollTop = sheetTop;
      { // 펼쳐 보기는 위 줄(쪽 · 비율 · 보기 단추)과 아래 도구 사이를 채운다
        const sp = layer.querySelector('.spread') || layer.querySelector('.grid'), sw = root.querySelector('.vsw');
        if (sp) { const rr = root.getBoundingClientRect(), row = quickEl.getBoundingClientRect(), low = sp.classList.contains('grid') ? null : layer.querySelector('.floatbar') || layer.querySelector('.sheet') || layer.querySelector('.nav'); sp.style.top = Math.round(row.bottom - rr.top + 4) + 'px'; if (low) sp.style.bottom = Math.round(rr.bottom - low.getBoundingClientRect().top + 8) + 'px'; }
        if (sw) { const all = s.view === 'grid' || !!s.spread; sw.querySelectorAll('[data-v]').forEach((b) => { const on = (b.dataset.v === 'grid') === all; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); sw.style.visibility = s.view === 'big' ? 'hidden' : ''; }
      }
      root.querySelector('[data-k="grid"]').style.background = s.view === 'grid' ? 'rgba(234,226,220,.8)' : 'transparent';
      root.querySelector('[data-k="grid"]').style.display = 'none'; // 모아보기는 위 줄 스위치로 // 테마·색 같은 도구를 쓰는 중에는 모아보기 아이콘을 숨긴다
      if (s.ratio !== lastRatio) { lastRatio = s.ratio; measure(); jump(); }
      updateTrack();
      fillMinis();
      pump();
    }
    // 글자 없는 아이콘 단추를 누르면 그 위에 이름을 잠깐 띄운다 (따로 안내를 띄우는 단추는 그 안내만)
    const bub = document.createElement('div'); bub.setAttribute('role', 'status');
    Object.assign(bub.style, { position: 'fixed', zIndex: 60, pointerEvents: 'none', padding: '5px 11px', borderRadius: '12px', background: 'rgba(30,28,26,.92)', color: '#FFFFFF', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap', opacity: '0', transition: 'opacity .18s', boxShadow: '0 4px 12px rgba(0,0,0,.2)' });
    document.body.append(bub); let bubT = 0;
    const showBub = (txt, rc) => {
      bub.textContent = txt; bub.style.opacity = '1';
      const w = bub.offsetWidth; bub.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, rc.left + rc.width / 2 - w / 2)) + 'px'; bub.style.top = Math.max(6, rc.top - 34) + 'px';
      clearTimeout(bubT); bubT = setTimeout(() => { bub.style.opacity = '0'; }, 1300);
    };
    layer.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && layer.contains(b)) { e.stopPropagation(); const f = acts[+b.dataset.a];
      const lab = (b.getAttribute('aria-label') || '').split(/[,:]/)[0].trim(), iconOnly = lab && b.textContent.trim().length <= 2 && !/[가-힣]/.test(b.textContent) && !b.closest('.nav, .grid, .big'), rc = b.getBoundingClientRect(), tip0 = s.tip;
      if (f) f(e);
      if (iconOnly && s.tip === tip0) { // 누른 뒤 위에 조절 줄이 새로 생기면 그 줄을 가리지 않게 떠 있는 툴바 맨 위에 띄운다
        const fb = layer.querySelector('.floatbar'), ft = fb ? fb.getBoundingClientRect().top : rc.top;
        showBub(lab, { left: rc.left, width: rc.width, top: Math.min(rc.top, ft) });
      } } });
    // 끌개: 끄는 동안에는 판을 다시 만들지 않고 값과 카드만 바꾼다
    layer.addEventListener('input', (e) => {
      const r = e.target.closest('[data-in]'); if (!r) return;
      const f = ins[+r.dataset.in], v = parseFloat(r.value);
      r.style.setProperty('--p', pct(v, +r.min, +r.max));
      const out = r.nextElementSibling; if (out && out.tagName === 'SPAN' && r.closest('.srow')) out.textContent = pct(v, +r.min, +r.max);
      hold = true;
      try { f(v); } finally { hold = false; }
    });
    layer.addEventListener('change', (e) => { if (e.target.closest('[data-in]')) refresh(); });

    // 사진 고르기
    const fileIn = { album: root.querySelector('[data-f="album"]'), cam: root.querySelector('[data-f="cam"]') };
    const fileIn2 = { albums: root.querySelector('[data-f="albums"]'), cam2: root.querySelector('[data-f="cam2"]') }; Object.assign(fileIn, fileIn2);
    Object.values(fileIn2).forEach((el) => el.addEventListener('change', () => { const fs = [...(el.files || [])]; el.value = ''; if (fs.length) place(fileEnts(fs)); })); // 사진 틀 칸 채우기
    // 앨범은 아이폰 앱에서 바로 열고 한 장 고르면 끝 (웹 파일 선택이 띄우는 '1장 선택됨' 확인 화면을 거치지 않게)
    const pick = (k) => (k === 'album' ? openAlbum(fileIn.album, (f) => { if (f[0]) { setOne({ bgk: 'photo', img: f[0] }); set({ pstep: null, showBook: false, tab: null }); } }) : fileIn[k].click());
    [fileIn.album, fileIn.cam].forEach((el) => el.addEventListener('change', () => { const f = el.files && el.files[0]; if (f) { setOne({ bgk: 'photo', img: f }); set({ pstep: null, showBook: false, tab: null }); } el.value = ''; }));
    { const sp = root.querySelector('[data-f="slotpicker"]'); sp.addEventListener('input', (e) => { if (pickT) fillColor(e.target.value.toUpperCase(), pickT, true); }); sp.addEventListener('change', (e) => { if (pickT) fillColor(e.target.value.toUpperCase(), pickT, true); pickT = null; }); }
    root.querySelector('[data-f="bgpicker"]').addEventListener('input', (e) => { const c = colorAt(s.sel); setOne({ hex: e.target.value.toUpperCase(), bgk: c.bgk === 'grad' ? 'grad' : 'flat' }); });
    root.querySelector('[data-f="picker"]').addEventListener('input', (e) => { const v = e.target.value.toUpperCase(); if (pickTo) pickTo(v); else change({ emc: v }); });

    // 위 줄
    // 비율: 카드 위 단추를 누를 때마다 다음 비율로
    const ratioBtn = root.querySelector('[data-k="ratio"]');
    const RATIOS = [['9:16', 9, 16], ['4:5', 12, 15], ['1:1', 14, 14]];
    const drawRatio = () => { if (!ratioBtn) return; const r = RATIOS.find(([id]) => id === s.ratio) || RATIOS[0]; ratioBtn.innerHTML = `<span aria-hidden="true" style="width:${r[1]}px;height:${r[2]}px;border:1.6px solid #1E1C1A;border-radius:2px;box-sizing:border-box"></span>${r[0]}`; ratioBtn.setAttribute('aria-label', `비율 ${r[0]}, 눌러서 바꾸기`); };
    if (ratioBtn) ratioBtn.addEventListener('click', () => { const k = RATIOS.findIndex(([id]) => id === s.ratio); const nr = RATIOS[(k + 1) % RATIOS.length][0], tb = { ...s.tb };
      CARDS.forEach((c, i) => { if (c.kind !== 'intro' || s.im[i] !== 'grid' || !tb[i]) return; const L = introRects(s.lay[i] || 'ring', nr); let n = 0; tb[i] = tb[i].map((b) => { if (!b.pre) return b; const r = n++ === 0 ? L.title : L.sub; return r ? { ...b, ...r } : b; }); }); // 사진 틀 제목은 비율이 바뀌어도 틀 자리에
      change({ ratio: nr, tb, slotSel: null }); if (!WHOLE && !s.ratioTold) { s.ratioTold = true; toast('비율은 모든 카드에 함께 바뀌어요'); } });
    { // 한장씩 · 모아보기 스위치: 도구를 쓰는 중이면 도구를 둔 채 펼쳐 보고(spread), 아니면 모아보기(고르기 가능)
      const sw = root.querySelector('.vsw');
      if (sw) sw.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; if (inl) inl.finish();
        if (b.dataset.v === 'one') return set({ view: 'edit', spread: false, pick: null });
        if (s.view === 'grid' || s.spread) return;
        if (s.tab) set({ spread: true, emphOpen: false }); else set({ view: 'grid', emphOpen: false, pick: null }); });
    }
    root.querySelector('[data-k="grid"]').addEventListener('click', () => set({ view: s.view === 'grid' ? 'edit' : 'grid', tab: null, emphOpen: false, pick: null }));
    root.querySelector('[data-k="close"]').addEventListener('click', () => { if (s.view !== 'edit') return set({ view: 'edit' }); if (dirty && !confirm('저장하지 않고 나갈까요? 고친 내용은 사라져요.')) return; finish(null); });
    // 묶음 설정 (keepImg: 편집기를 다시 열 때는 아직 저장 안 한 사진도 그대로 넘긴다)
    const deckOf = (keepImg) => ({ v: 1, th: s.th, ratio: s.ratio, emph: s.emph, emc: s.emc, hidden: s.hid,
      cards: CARDS.map((c, i) => { const cc = s.cc[i] ? { ...s.cc[i] } : null; if (cc && !keepImg) delete cc.img; return { key: c.key, cc, cl: s.cl[i] || null, cv: s.cv[i] || null, ct: s.ct[i] || null, ce: s.ce[i] || null, fs: s.cs[i] || null, cf: s.cf[i] || null, es: s.ces[i] || null, cr: s.cr[i] || null, sp: s.sp[i] || null, lh: s.clh[i] || null, em: s.ems[i] || null, tb: s.tb[i] || null, im: s.im[i] || null, lay: s.lay[i] || null, ph: s.ph[i] ? s.ph[i].map((e) => (!e ? null : e.id ? e.id : e.file ? { file: e.file, u: e.u } : e.c ? { c: e.c } : null)) : null, itemId: s.itemIds[i] || null }; }) });
    // 카드를 더하거나 빼면 지금 고친 것을 그대로 안고 편집기를 새로 연다
    const restart = (cards, extra = {}) => {
      if (inl) inl.finish();
      const deck = deckOf(true);
      finish(null, true);
      openDeckEditor({ ...opts, addIntro: false, cards, saved: deck, startKey: extra.startKey || null, startTool: extra.startTool || null, startView: extra.startView || null, dirty0: true, ...(extra.focus ? { focus: extra.focus, mode: 'one' } : {}), removed: [...(opts.removed || []), ...(extra.removed || [])] }).then(resolve);
    };
    const cardsNow = () => CARDS.map((c, i) => ({ ...c, itemId: s.itemIds[i] || c.itemId || null }));
    const introAt = () => CARDS.findIndex((c) => c.kind === 'intro');
    const addIntro = () => restart([{ key: 'intro', kind: 'intro', text: '', source: '' }, ...cardsNow()], { startKey: 'intro', startTool: 'intro', ...(opts.focus ? { focus: ['intro', ...opts.focus] } : {}) }); // 골라 편집 중이면 첫 화면도 고른 카드에 넣는다
    const dropIntro = () => { const i = introAt(); if (i < 0 || !confirm('첫 화면 카드를 뺄까요?')) return; const id = s.itemIds[i]; restart(cardsNow().filter((c) => c.kind !== 'intro'), { removed: id ? [id] : [], ...(opts.focus ? { focus: opts.focus.filter((k) => k !== 'intro') } : {}) }); };
    const introBtn = root.querySelector('[data-k="intro"]');
    if (introBtn) introBtn.addEventListener('click', () => { const i = introAt(); if (i < 0) return addIntro(); if (s.sel === i) return dropIntro(); s.sel = i; to(i, true); set({ emphOpen: false }); });
    root.querySelector('[data-k="save"]').addEventListener('click', () => {
      if (inl) { inl.finish(); return; }
      const deck = deckOf(false);
      const cards = CARDS.map((c, i) => { const cc = colorAt(i), sp = specOf(i); return { key: c.key, kind: c.kind, itemId: s.itemIds[i] || null, text: c.text || '', source: c.source || '', spec: sp, bgBlob: cc.bgk === 'photo' && cc.img ? cc.img : null }; });
      finish({ deck, cards, removed: opts.removed || [], render: (i, size) => draw(i, size, false, true), after: saveAfter });
    });
    // 모아 보기에서 고른 카드: 편집 · 공유 · 인스타 · 빼기
    let saveAfter = null;
    const pickEdit = () => { const list = [...(s.pick || [])].sort((a, b) => a - b); if (!list.length) return; const keys = list.map((i) => CARDS[i].key); restart(cardsNow(), { focus: keys, startKey: keys[0] }); }; // 고른 카드만 열어 1/N 으로 넘기며, 테마·색·글은 고른 카드 모두에
    const pickShare = async () => {
      const list = [...(s.pick || [])].sort((a, b) => a - b); if (!list.length) return;
      const fmt = await pickFormat({ n: list.length, title: `카드 ${list.length}장 공유` }); if (!fmt) return;
      const bt = (opts.book && opts.book.title) || 'card';
      toast(fmt === 'pdf' ? `카드 ${list.length}장을 PDF로 만드는 중이에요` : `카드 ${list.length}장을 이미지로 만드는 중이에요`);
      try {
        const blobs = [];
        for (const i of list) { const cv = await draw(i, null, false, true); blobs.push(await new Promise((ok) => cv.toBlob(ok, 'image/png'))); }
        const files = fmt === 'pdf'
          ? [new File([await imagesToPdf(blobs, { title: bt })], `${bt}-카드${list.length}장.pdf`, { type: 'application/pdf' })]
          : blobs.map((b, k) => new File([b], `${bt}-${String(list[k] + 1).padStart(2, '0')}.png`, { type: 'image/png' }));
        if (navigator.canShare && navigator.canShare({ files })) await navigator.share({ files });
        else toast('이 기기에서는 공유할 수 없어요');
      } catch (e) { if (e && e.name !== 'AbortError') toast('공유하지 못했어요: ' + (e.message || e)); }
    };
    const pickInsta = () => { const list = [...(s.pick || [])].sort((a, b) => a - b); if (!list.length) return; saveAfter = { insta: list.map((i) => CARDS[i].key) }; root.querySelector('[data-k="save"]').click(); };
    const pickDel = () => {
      const list = s.pick || []; if (!list.length) return;
      if (list.length >= N) return toast('카드가 한 장은 남아 있어야 해요');
      if (!confirm(`고른 카드 ${list.length}장을 카드 묶음에서 삭제할까요?\n발췌한 문장과 사진은 책에 그대로 남아요.`)) return;
      const ids = list.map((i) => s.itemIds[i] || CARDS[i].itemId).filter(Boolean);
      s.hid = [...new Set([...s.hid, ...list.filter((i) => CARDS[i].kind === 'quote').map((i) => CARDS[i].key)])]; // 빼 둔 문장 카드는 다시 열어도 돌아오지 않게
      restart(cardsNow().filter((_, i) => !list.includes(i)), { removed: ids, startView: 'grid' });
    };
    const onResize = () => { measure(); slots.forEach((sl) => { sl.sig = ''; }); refresh(); jump(); };
    window.addEventListener('resize', onResize);
    function finish(r, quiet) {
      if (closed) return; closed = true;
      window.removeEventListener('resize', onResize);
      root.remove(); style.remove(); bub.remove(); document.body.classList.remove('ce-open');
      if (appEl) appEl.inert = wasInert;
      layer.querySelectorAll('img[data-bp]').forEach((im) => im.src && URL.revokeObjectURL(im.src));
      apUrls.forEach((u) => URL.revokeObjectURL(u));
      if (!quiet) resolve(r);
    }

    measure();
    if (opts.startTool === 'box') tip('첫 화면 · 글을 넣을 자리를 끌어서 만들어요');
    if (opts.startTool === 'intro') tip('첫 화면 모양을 골라요 · 글을 누르면 고쳐 쓸 수 있어요');
    refresh();
    jump();
  });
}
