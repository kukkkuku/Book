// 외부 AI 없이 동작하는 텍스트 처리: 목차 파싱, 문장 분리, 핵심어/핵심 문장 추출
import { hashStr } from './util.js';

// ───────── 목차 ─────────
const TOC_HEAD = /^(목\s*차|차\s*례|contents?|table of contents)$/i;
const LABEL_RE = /^(제?\s*\d+\s*[장부편절章]\s*[.:)\-–]?|(?:chapter|part|section)\s+[0-9ivxl]+\s*[.:)\-–]?|[0-9]{1,2}\s*[.)]\s+|[0-9]{1,2}\s{1,3}(?=\D)|[IVX]{1,5}\s*[.)]\s+|prologue|epilogue|프롤로그|에필로그|들어가며|나가며|서문|맺음말|머리말)/i;

export function parseToc(text) {
  const rawLines = String(text || '').split(/\r?\n/).map((l) => l.replace(/ /g, ' ').replace(/\s+$/, ''));
  const lines = rawLines.filter((l) => l.trim() && !TOC_HEAD.test(l.trim()));
  if (!lines.length) return [];
  // 쪽 번호 열이 있는지: 대부분의 줄이 점선/탭/공백 뒤 숫자로 끝나면 쪽 번호로 보고 제거
  const endNum = (l) => /(?:[.·…⋯\-–_]{2,}|\t+|\s{2,})\s*\d{1,4}\s*$/.test(l);
  const plainEndNum = (l) => /\s\d{1,4}\s*$/.test(l);
  const pageCol = lines.filter(plainEndNum).length >= Math.max(3, lines.length * 0.7);
  const out = [];
  for (const l0 of lines) {
    const indent = (l0.match(/^[\s\t]*/)[0].replace(/\t/g, '  ')).length;
    let l = l0.trim();
    if (endNum(l0) || (pageCol && plainEndNum(l))) l = l.replace(/(?:[.·…⋯\-–_\s]*)\s\d{1,4}\s*$/, '').replace(/[.·…⋯\-–_\s]+$/, '').trim();
    else l = l.replace(/[.·…⋯]{3,}\s*\d*\s*$/, '').trim();
    if (!l || /^\d{1,4}$/.test(l)) continue;
    let label = '', title = l;
    const m = l.match(LABEL_RE);
    if (m && l.length > m[0].length + 0) {
      label = m[0].trim().replace(/[.:)\-–]+$/, '').trim();
      title = l.slice(m[0].length).trim();
      if (!title) { title = l; label = ''; }
    }
    out.push({ label, title, raw: l, level: indent >= 2 ? 1 : 0 });
  }
  // 모두 같은 들여쓰기가 아니면 level 유지, 아니면 모두 0
  if (!out.some((x) => x.level === 0)) out.forEach((x) => { x.level = 0; });
  return out;
}

export function tocToText(toc) {
  return (toc || []).map((t) => (t.level ? '  ' : '') + (t.raw || [t.label, t.title].filter(Boolean).join(' '))).join('\n');
}

// ───────── 문장 / 토큰 ─────────
const KO_STOP = new Set(('개정판 개정 증보 증보판 재출간 출간 출간된 출판 출판사 도서 도서관 베스트셀러 스테디셀러 판매 판매된 시리즈 신간 초판 양장 표지 에디션 번역 번역서 독자들 책들 이책 이번 수록된 소개합니다 만나 만나보 그리고 그러나 하지만 그래서 또한 그리고는 이러한 그러한 저러한 이런 그런 저런 있다 없다 있는 없는 위해 위한 통해 대한 대해 때문 모든 우리 우리는 자신 이것 그것 저것 무엇 어떻게 어떤 하는 하고 하며 하여 하게 같은 같이 이후 가장 매우 많은 많이 다른 다시 이미 아직 바로 정말 이다 아니다 입니다 합니다 됩니다 있습니다 수도 정도 경우 부분 가지 하나 모두 여러 각각 사이 이상 이하 관련 다음 먼저 그동안 지금 현재 오늘 이제 그저 단지 오직 늘 항상 결코 비로소 책은 책이 저자 지은이 옮긴이 출판 출판사 독자 독자들 이야기 내용 소개 수록 담았다 담은 담고 말한다 말하는 이를 이와 이에 이는 이가 그는 그가 그의 그녀 그들 누구 누구나 무엇이 어디 언제 얼마 오히려 비롯 비롯한 등을 등의 등이').split(/\s+/));
const EN_STOP = new Set(('the a an and or but if then than that this these those with without for from into onto over under about above below between among through during before after of to in on at by as is are was were be been being have has had do does did will would can could should may might must not no nor so such it its it\'s he she they them their his her our your you we i me my mine us who whom whose which what when where why how all any both each few more most other some own same only very just also too out up down off again further once here there book books author authors new one two three first second many much even still while because until against per via de la le el en make makes made making get gets got use uses used using way ways often seem seems like help helps want wants take takes also can may easy small big good bad').split(/\s+/));

const PARTICLES = ['에서는', '에서도', '으로는', '으로도', '이라는', '이라고', '에게서', '으로서', '으로써', '이었던', '에서의', '으로의', '에서', '에게', '까지', '부터', '처럼', '보다', '마저', '조차', '한테', '으로', '이며', '이고', '이다', '이란', '라는', '라고', '에는', '에도', '와의', '과의', '로서', '로써', '로는', '이나', '이면', '에만', '만의', '들의', '들은', '들이', '들을', '들도', '은', '는', '이', '가', '을', '를', '의', '에', '도', '로', '와', '과', '만', '며', '고', '들'];
const VERB_END = /(다|요|까|네|죠|니다|한다|된다|있다|없다|이다|하는|하고|하며|하여|하게|되는|되어|되고|했다|한|할|된|될|하기|하지|않는|않은|않고|같은|같이|위한|위해|통해|대한|대해|그리고|하면|하면서|이라|라면|라서|지만|거나|으며|으면|으니|았다|었다|였다|겠다|려는|려고)$/;

export function splitSentences(text) {
  const t = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ');
  const parts = [];
  for (const para of t.split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    // 문장부호 뒤(따옴표 허용)에서 분리
    const segs = p.match(/[^.!?。！？…]+(?:[.!?。！？…]+["'”’」』)\]]*|$)/g) || [p];
    for (const s of segs) {
      const c = s.trim();
      if (c.length >= 8) parts.push(c);
    }
  }
  // 앞뒤 따옴표/기호 정리, 중복 제거
  const seen = new Set();
  return parts.map((s) => s.replace(/^[\-•·*▶■□◆◇●○\d.)\s]+/, '').trim()).filter((s) => {
    const k = s.replace(/\s+/g, '');
    if (s.length < 8 || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function stemKo(tok) {
  for (const p of PARTICLES) {
    if (tok.length - p.length >= 2 && tok.endsWith(p)) return tok.slice(0, -p.length);
  }
  return tok;
}

export function tokenize(text) {
  const toks = [];
  const re = /[가-힣]+|[A-Za-z][A-Za-z'’\-]+/g;
  let m;
  while ((m = re.exec(text))) {
    let w = m[0];
    if (/[가-힣]/.test(w)) {
      const s = stemKo(w);
      if (s.length < 2) continue;
      if (s.length === 2 && /[은는]$/.test(s)) continue; // '벌은'처럼 한 글자 명사 + 조사
      if (s.length === 3 && /(에서|에게|으로|까지|부터|처럼|보다)$/.test(s)) continue; // '꽃에서'처럼 한 글자 명사 + 조사
      if (KO_STOP.has(w) || KO_STOP.has(s)) continue;
      if (VERB_END.test(s) && s.length >= 3) continue;
      toks.push({ w: s, surface: w, idx: m.index });
    } else {
      const l = w.toLowerCase().replace(/^[-'’]+|[-'’]+$/g, '');
      if (l.length < 3 || EN_STOP.has(l)) continue;
      toks.push({ w: l, surface: w, idx: m.index });
    }
  }
  return toks;
}

// 같은 문장을 여러 번 넣거나, 같은 쪽을 여러 장 찍어 글자 인식 결과가 조금씩 다른 경우를 한 문장으로 센다
// (두 글자씩 끊은 조각이 70% 넘게 겹치면 같은 문장으로 본다 — 먼저 나온 문장만 남긴다)
const grams = (s) => { const t = s.replace(/[^가-힣A-Za-z0-9]/g, ''); const set = new Set(); for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2)); return set; };
export function dropRepeats(list) {
  const kept = [], kg = [];
  for (const s of list) {
    const g = grams(s.text);
    if (g.size >= 6) {
      const dup = kg.some((h) => { let c = 0; for (const x of g) if (h.has(x)) c++; return c / Math.min(g.size, h.size) >= 0.7; });
      if (dup) continue;
    }
    kept.push(s); kg.push(g);
  }
  return kept;
}

// 자료 → 문장(출처 태그 포함) 목록
export function collectSentences(materials) {
  const out = [];
  const push = (text, src) => {
    for (const s of splitSentences(text)) out.push({ text: s, src });
  };
  push(materials.description, 'desc');
  for (const w of materials.wiki || []) push(w.extract, 'wiki');
  push(materials.notes, 'user');
  for (const pg of materials.pages || []) push(reflowOcr(pg.text), 'page'); // 내가 찍은 페이지(글자 인식 결과)
  return dropRepeats(out);
}

// 사진에서 읽은 글자(줄 단위)를 문장 분리가 되도록 이어 붙이고, 쪽번호·잡음 줄은 버린다
export function reflowOcr(text) {
  const keep = [];
  for (const raw of String(text || '').split(/\n/)) {
    const l = raw.replace(/\s+/g, ' ').trim();
    if (l.length < 4 && !(keep.length && /^[가-힣]{1,3}[.,!?…"'”’)]*$/.test(l))) continue; // 짧은 줄은 버리되, 문단 끝의 ‘했다.’ 같은 남은 글은 둔다
    const letters = (l.match(/[가-힣A-Za-z]/g) || []).length;
    if (letters / l.length < 0.55) continue;
    keep.push(l);
  }
  return joinOcrLines(keep);
}

// 책은 줄 끝에서 낱말 중간을 끊기도 한다(‘드 / 물었다’, ‘남들 / 이’). 줄을 이을 때 낱말 중간이면 띄어 쓰지 않는다.
const hasBatchim = (ch) => { const c = ch.charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 && c % 28 !== 0; };
// 혼자 한 낱말이 되는 한 글자 (이 밖의 한 글자로 줄이 끝나면 다음 줄과 한 낱말로 본다)
const ONE_WORD = new Set('그 이 저 및 더 잘 꼭 또 왜 수 것 때 등 안 못 한 두 세 네 새 첫 각 온 뭐 좀 참 곧 늘 다 덜 딱 막 쭉 줄 데 바 듯 뿐 채 척 양 체 번 개 명 년 월 일 분 초 살 권 장 쪽 집 길 날 밤 낮 눈 손 발 말 물 불 돈 일 몸 맘 꿈 땅 산 강 숲 책 글 맛 힘 빛 앞 뒤 옆 위 속 밖 곳 너 나 난 날 넌 넷 둘 셋 왜 내 네 제 걔 쟤 얘 꽤 퍽 확 쑥 휙'.split(' '));
// 앞 낱말 뒤에 바로 붙는 조사·어미 (다음 줄이 이 조각 하나로 시작하면 앞줄 끝 낱말에 붙인다). 받침이 있어야 하는 것 / 없어야 하는 것을 가린다
const AFTER_B = new Set(['은', '이', '을', '과', '으로', '이다', '이며', '이고', '이나', '이라', '이란', '이면', '이었다', '이었고']);
const AFTER_NB = new Set(['는', '가', '를', '와', '로', '다', '며', '고', '나', '라', '란', '면', '였다', '였고', '서']);
const AFTER_ANY = new Set(['에', '에서', '에게', '의', '도', '만', '까지', '부터', '처럼', '보다', '마다', '조차', '께서', '한테', '하고', '하며', '하는', '했다', '한다', '된다', '되었다', '지', '게', '기', '서', '면서', '어서', '아서', '도록', '듯이', '니까', '던', '들', '들이', '들은', '들을', '들의', '었다', '았다', '겠다']);
const VERBISH = new Set(['하는', '했다', '한다', '된다', '되었다', '하고', '하며', '들']);
const PARTICLE_END = /(은|는|이|가|을|를|에|의|도|와|과|로|고|며|서|면|다|만|게|지|요|죠)$/;
function glued(prevLine, nextLine) {
  const pw = prevLine.split(' ').pop(), nw = nextLine.split(' ')[0];
  if (!/[가-힣]$/.test(pw) || !/^[가-힣]/.test(nw)) return false;
  const last = pw.slice(-1);
  const w = nw.replace(/[.,!?…"'”’)\]]+$/, '');
  if (pw.length === 1 && !ONE_WORD.has(pw)) return true; // ‘드 / 물었다’
  if (AFTER_ANY.has(w) || (hasBatchim(last) ? AFTER_B.has(w) : AFTER_NB.has(w))) {
    // 앞 낱말이 이미 조사로 끝났으면 조사가 또 붙는 일은 드물다: ‘내가 / 가 본 곳’, ‘그가 / 하는 일’은 띄운다 (‘쌓이면 / 서’만 예외)
    if (PARTICLE_END.test(pw) && w !== '서' && (w.length === 1 || VERBISH.has(w))) return false;
    return true;
  }
  return false;
}
export function joinOcrLines(lines) {
  let s = '';
  for (const l of lines) {
    if (!s) { s = l; continue; }
    if (/[A-Za-z]-$/.test(s) && /^[a-z]/.test(l)) s = s.slice(0, -1) + l; // 영어 낱말을 줄 끝에서 ‘-’로 끊은 것
    else s += (glued(s, l) ? '' : ' ') + l;
  }
  return s;
}

export const SRC_LABEL = { desc: '공개 책 소개', wiki: '위키백과', user: '내가 넣은 자료', page: '내가 찍은 페이지', toc: '목차' };

// 핵심어·핵심 문장 추출
export function analyzeText(materials) {
  const sentences = collectSentences(materials);
  const tocTitles = (materials.toc || []).filter((t) => t.level === 0).map((t) => t.title);
  const titleToks = new Set(tokenize([materials.title, materials.subtitle].filter(Boolean).join(' ')).map((t) => t.w));

  const sentToks = sentences.map((s) => tokenize(s.text));
  // 내가 찍은 페이지가 있으면 그것을 분석의 기초로 삼고, 공개 소개글은 보조로 낮춘다
  const hasPages = sentences.filter((s) => s.src === 'page').length >= 2;
  const srcW = (src) => (src === 'page' ? 1.5 : src === 'user' ? 1.25 : hasPages && (src === 'desc' || src === 'wiki') ? 0.6 : 1);
  const tocToks = tocTitles.map((t) => tokenize(t));
  const tf = new Map();
  const surf = new Map();
  const bump = (tok, wgt) => {
    tf.set(tok.w, (tf.get(tok.w) || 0) + wgt);
    const m = surf.get(tok.w) || new Map();
    m.set(tok.surface, (m.get(tok.surface) || 0) + 1);
    surf.set(tok.w, m);
  };
  sentToks.forEach((ts, i) => ts.forEach((t) => bump(t, (i === 0 ? 1.3 : 1) * srcW(sentences[i].src))));
  tocToks.forEach((ts) => ts.forEach((t) => bump(t, 1.4)));

  // 연속 두 단어(복합어) 후보
  const bi = new Map();
  const addBi = (ts) => {
    for (let i = 0; i < ts.length - 1; i++) {
      const a = ts[i], b = ts[i + 1];
      if (b.idx - (a.idx + a.surface.length) > 1) continue; // 붙어 있는 단어만
      const k = a.w + ' ' + b.w;
      bi.set(k, (bi.get(k) || 0) + 1);
    }
  };
  sentToks.forEach(addBi);
  tocToks.forEach(addBi);

  const tocSet = new Set(tocToks.flat().map((t) => t.w));
  const items = [];
  for (const [w, c] of tf) {
    const cnt = surf.get(w) ? [...surf.get(w).values()].reduce((q, x) => q + x, 0) : 0;
    if (cnt < 2 && !tocSet.has(w)) continue; // 한 번 나온 말은 핵심어가 아니다
    let score = c;
    if (titleToks.has(w)) score *= 0.5; // 제목에 이미 있는 말은 주제어로서 덜 변별적
    if (/^[a-z]/.test(w) && w.length < 4) score *= 0.7;
    items.push({ w, count: surf.get(w) ? [...surf.get(w).values()].reduce((s, x) => s + x, 0) : 0, score });
  }
  for (const [k, c] of bi) {
    if (c >= 2) {
      const [a, b] = k.split(' ');
      items.push({ w: k, count: c, score: Math.min(tf.get(a) || 0, tf.get(b) || 0) * 1.15 + c * 0.4, phrase: true });
    }
  }
  items.sort((a, b) => b.score - a.score);
  // 복합어가 포함하는 단어는 중복 제거
  const keywords = [];
  const used = new Set();
  for (const it of items) {
    const parts = it.w.split(' ');
    if (!it.phrase && parts.some((p) => used.has(p))) continue;
    if (it.phrase && parts.every((p) => used.has(p))) continue;
    keywords.push(it);
    parts.forEach((p) => used.add(p));
    if (keywords.length >= 14) break;
  }
  const kwScore = new Map(keywords.map((k) => [k.w, k.score]));

  // 문장 점수
  const scored = sentences.map((s, i) => {
    const toks = sentToks[i];
    let sc = 0;
    const hit = new Set();
    for (const t of toks) {
      for (const k of keywords) {
        const parts = k.w.split(' ');
        if (parts.includes(t.w)) { sc += kwScore.get(k.w) || 0; hit.add(k.w); }
      }
    }
    const len = s.text.length;
    const lenPenalty = len < 18 ? 0.5 : len > 170 ? 0.6 : 1;
    sc = (sc / Math.pow(toks.length + 4, 0.6)) * lenPenalty * (i === 0 ? 1.25 : 1) * srcW(s.src);
    return { ...s, i, score: sc, hit: [...hit] };
  });
  return { sentences: scored, keywords, tocTitles, nSent: sentences.length, chars: sentences.reduce((s, x) => s + x.text.length, 0), surf };
}

export function displayWord(kw, surfMap) {
  if (kw.includes(' ')) return kw;
  const m = surfMap.get(kw);
  if (!m) return kw;
  // 조사가 안 붙은 형태가 한 번이라도 있으면 그것, 아니면 어간
  return kw;
}

export function materialsHash(m) {
  return hashStr(JSON.stringify([m.title, m.description, (m.wiki || []).map((w) => w.extract), m.notes, (m.toc || []).map((t) => t.raw), (m.pages || []).map((p) => p.id)]));
}

// 조사 선택: josa('사과', '은/는') → '는'. 한글이 아니면 '은(는)' 형태로 돌려준다.
export function josa(word, pair) {
  const [a, b] = pair.split('/');
  const last = String(word || '').trim().slice(-1);
  const code = last.charCodeAt(0);
  let hasFinal;
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    hasFinal = pair === '으로/로' ? jong !== 0 && jong !== 8 : jong !== 0;
  } else if (/[0-9]/.test(last)) hasFinal = '013678'.includes(last);
  else return `${a}(${b})`;
  return hasFinal ? a : b;
}
