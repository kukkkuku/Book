// 표지 글자와 도서 후보를 비교해 "확정 / 후보 선택 필요"를 판단한다.
// 핵심 원칙: 표지의 작은 영문 부제나 홍보 문구만 일치하면 자동 확정하지 않는다.

export const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');

function bigrams(s) {
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}

// s 의 글자쌍 중 text 안에 있는 비율 (OCR 오타에 어느 정도 강함)
export function coverage(s, text) {
  if (!s || !text) return 0;
  if (text.includes(s)) return 1;
  if (s.length <= 2) return 0;
  const b = bigrams(s), t = bigrams(text);
  if (!b.size) return 0;
  let hit = 0;
  for (const g of b) if (t.has(g)) hit++;
  // 연속 일치 보정: 글자쌍만 흩어져 맞는 경우를 걸러내기 위해 가장 긴 공통 부분 길이도 본다
  const frac = hit / b.size;
  const lcs = longestCommonSubstr(s, text);
  const contig = lcs / s.length;
  return Math.min(frac, Math.max(contig, frac * 0.85));
}

function longestCommonSubstr(a, b) {
  let best = 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let last = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? last + 1 : 0;
      if (prev[j] > best) best = prev[j];
      last = tmp;
    }
  }
  return best;
}

export function dice(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const g of A) if (B.has(g)) n++;
  return (2 * n) / (A.size + B.size);
}

export function splitTitle(title, subtitle = '') {
  const t = String(title || '').trim();
  const m = t.match(/^(.+?)\s*(?:[:：]|\s[-–—]\s|\s*[(（\[])\s*(.*)$/);
  let main = t, sub = subtitle || '';
  if (m && norm(m[1]).length >= 2) { main = m[1]; sub = sub || m[2].replace(/[)）\]]+$/, ''); }
  return { main: main.trim(), sub: sub.trim() };
}

const isLatinOnly = (s) => !/[가-힣]/.test(s) && /[a-z]/i.test(s);

// 후보 하나를 표지 OCR 결과와 비교
export function scoreCandidate(cand, ocr, isbnsSeen = []) {
  const groups = ocr.groups || [];
  const corpus = norm((ocr.lines || []).map((l) => l.text).join(' '));
  const { main, sub } = splitTitle(cand.title, cand.subtitle);
  const mainN = norm(main), subN = norm(sub);
  const ev = { isbn: false, mainLarge: false, mainSmall: false, subOnly: false, author: false, publisher: false, mainCov: 0, subCov: 0, bestGroup: '' };

  if (cand.isbn && isbnsSeen.includes(cand.isbn)) ev.isbn = true;

  // 큰 글씨 줄(그룹)과의 일치
  let bestLarge = 0, bestAny = 0, bestDice = 0;
  for (const g of groups) {
    const gN = norm(g.text);
    const cov = coverage(mainN, gN);
    if (cov > bestAny) bestAny = cov;
    if (g.rel >= 0.5 && cov > bestLarge) { bestLarge = cov; ev.bestGroup = g.text; bestDice = dice(mainN, gN); }
  }
  // 여러 그룹에 나뉜 제목을 위해 전체 문자열과도 비교
  const covAll = coverage(mainN, corpus);
  ev.mainCov = Math.max(bestAny, covAll);
  const lenOk = mainN.length >= 2;
  ev.mainLarge = lenOk && bestLarge >= 0.75;
  ev.mainSmall = lenOk && !ev.mainLarge && ev.mainCov >= 0.75;
  ev.dice = bestDice;
  if (subN) {
    ev.subCov = coverage(subN, corpus);
    ev.subOnly = ev.subCov >= 0.7 && ev.mainCov < 0.6;
  }
  // 영문 부제만 맞는 경우 (예: 표지 아래쪽 작은 영어 제목)
  if (isLatinOnly(cand.title) && !ev.mainLarge && ev.mainCov >= 0.75) ev.mainSmall = true;

  for (const a of cand.authors || []) {
    const an = norm(a);
    if (an.length >= 2 && (corpus.includes(an) || (an.length >= 4 && coverage(an, corpus) >= 0.85))) { ev.author = true; break; }
    // "Yuval Noah Harari" 처럼 성만 맞는 경우는 근거로 쓰지 않는다
  }
  const pn = norm(cand.publisher);
  if (pn.length >= 2 && corpus.includes(pn)) ev.publisher = true;

  const score =
    (ev.isbn ? 5 : 0) +
    (ev.mainLarge ? 3 * ev.mainCov : ev.mainSmall ? 0.8 * ev.mainCov : ev.mainCov * 0.5) +
    (ev.author ? 1.6 : 0) + (ev.publisher ? 0.7 : 0) +
    (ev.subOnly ? 0.2 : 0) + (cand.cover ? 0.05 : 0) + (/[가-힣]/.test(cand.title) ? 0.1 : 0);
  return { ...ev, score };
}

export function evidenceChips(ev) {
  const chips = [];
  if (ev.isbn) chips.push({ ok: true, text: 'ISBN 일치' });
  if (ev.mainLarge) chips.push({ ok: true, text: '표지 큰 글씨 제목 일치' });
  else if (ev.mainSmall) chips.push({ ok: false, text: '작은 글씨에서만 일치' });
  else if (ev.subOnly) chips.push({ ok: false, text: '부제/홍보 문구만 일치' });
  else if (!ev.isbn) chips.push({ ok: false, text: '제목 일치 약함' });
  chips.push(ev.author ? { ok: true, text: '저자 확인' } : { ok: false, text: '저자 확인 안 됨' });
  if (ev.publisher) chips.push({ ok: true, text: '출판사 확인' });
  return chips;
}

// 후보들을 점수순으로 정렬하고 자동 확정 가능 여부를 판단
export function decide(cands, ocr, isbnsSeen = []) {
  const scored = cands.map((c) => ({ cand: c, ev: scoreCandidate(c, ocr, isbnsSeen) }));
  scored.sort((a, b) => b.ev.score - a.ev.score);
  const top = scored[0];
  if (!top) return { status: 'none', ranked: [] };
  const second = scored.find((s) => s !== top && norm(s.cand.title) !== norm(top.cand.title));
  const margin = top.ev.score - (second ? second.ev.score : 0);
  let status = 'ambiguous', reason = '';
  const e = top.ev;
  if (e.isbn) { status = 'confirmed'; reason = 'ISBN 일치'; }
  else if (e.mainLarge && (e.author || e.publisher)) { status = 'confirmed'; reason = '큰 제목과 저자/출판사 일치'; }
  else if (e.mainLarge && e.dice >= 0.85 && norm(splitTitle(top.cand.title).main).length >= 4 && margin >= 1.2) {
    status = 'confirmed'; reason = '큰 제목이 거의 그대로 일치';
  } else {
    reason = e.subOnly ? '부제/홍보 문구만 일치해서 확정하지 않았어요'
      : e.mainSmall ? '작은 글씨에서만 일치해서 확정하지 않았어요'
        : e.mainLarge ? '저자·출판사 근거가 부족해서 확정하지 않았어요' : '표지 제목과 충분히 일치하지 않아요';
  }
  return { status, reason, ranked: scored, top };
}

// 표지와 조금이라도 관련 있는 후보만 보여 준다(제목 일치·저자·출판사·ISBN 중 하나라도 근거가 있어야 함)
export const plausible = (ev) => !!(ev.isbn || ev.author || ev.publisher || ev.mainCov >= 0.5);
