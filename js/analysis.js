// 분석 모델 만들기: 확인된 자료(소개·목차·내가 넣은 자료)에서만 내용을 가져온다. 지어내지 않는다.
import { analyzeText, SRC_LABEL, josa } from './textproc.js';

export const COMMANDS = [
  { id: 'themes', cmd: '/themes', name: '핵심 주제', short: '주제', desc: '중심 메시지와 핵심 주제를 그림과 함께' },
  { id: 'chaptermap', cmd: '/chaptermap', name: '장별 지도', short: '장별', desc: '책을 중심에 두고 장을 가지처럼 연결 (목차 필요)' },
  { id: 'visualnote', cmd: '/visualnote', name: '비주얼 노트', short: '노트', desc: '장면 삽화·짧은 설명·화살표 그림 노트' },
  { id: 'mentalmodel', cmd: '/mentalmodel', name: '사고 모델', short: '모델', desc: '개념·도식·내 판단에 적용할 질문' },
  { id: 'mindmap', cmd: '/mindmap', name: '손글씨 지도', short: '손글씨', desc: '크림색 점 노트에 손글씨 마인드맵' },
];
export const CMD_BY_ID = Object.fromEntries(COMMANDS.map((c) => [c.id, c]));

// 키워드 → 그림(아이콘) 이름
const ICON_RULES = [
  [/돈|금융|투자|경제|부자|자본|재무|money|econom|invest|wealth|capital|market|시장|가격|소비/i, 'coin'],
  [/시간|습관|루틴|하루|일상|time|habit|routine|day/i, 'clock'],
  [/사람|인간|관계|사회|공동체|인류|조직|팀|리더|people|human|social|relation|team|leader/i, 'people'],
  [/마음|감정|사랑|행복|공감|심리|heart|love|emotion|happy|feel/i, 'heart'],
  [/뇌|생각|사고|지능|인지|의식|기억|mind|brain|think|cogni|memory|intellig/i, 'brain'],
  [/목표|성공|성장|도전|실행|goal|success|growth|achiev|action/i, 'flag'],
  [/질문|문제|의문|왜|호기심|question|problem|why|curio/i, 'question'],
  [/아이디어|창의|발견|혁신|통찰|idea|creat|discover|innovat|insight/i, 'bulb'],
  [/길|여정|방향|선택|전략|계획|path|journey|direction|choice|strateg|plan/i, 'compass'],
  [/기술|과학|기계|시스템|도구|방법|tech|science|machine|system|tool|method|algorithm/i, 'gear'],
  [/역사|문명|혁명|전쟁|history|civiliz|revolution|war|ancient/i, 'mountain'],
  [/자연|환경|생명|생태|씨앗|nature|environment|life|ecolog|seed|plant/i, 'plant'],
  [/대화|말|언어|소통|설득|이야기|talk|language|communicat|story|speak|convers/i, 'chat'],
  [/안전|위험|보호|신뢰|리스크|risk|safe|protect|trust|security/i, 'shield'],
  [/균형|공정|정의|윤리|도덕|balance|fair|justice|ethic|moral/i, 'balance'],
  [/분석|관찰|조사|연구|데이터|search|analy|observ|research|data/i, 'search'],
  [/집|가정|가족|공간|home|family|house|space/i, 'house'],
  [/미래|우주|혁신적|도약|future|space|rocket|launch/i, 'rocket'],
  [/책|독서|글쓰기|공부|학습|교육|book|read|writ|learn|study|educat/i, 'book'],
  [/바다|흐름|변화|물결|wave|flow|change|stream|ocean/i, 'wave'],
  [/별|꿈|이상|희망|star|dream|hope|ideal/i, 'star'],
];
const ICON_CYCLE = ['bulb', 'compass', 'book', 'people', 'gear', 'plant', 'flag', 'search', 'star', 'brain'];

export function pickIcon(text, i = 0, used = new Set()) {
  for (const [re, name] of ICON_RULES) if (re.test(text) && !used.has(name)) return name;
  for (let k = 0; k < ICON_CYCLE.length; k++) {
    const n = ICON_CYCLE[(i + k) % ICON_CYCLE.length];
    if (!used.has(n)) return n;
  }
  return ICON_CYCLE[i % ICON_CYCLE.length];
}

function clip(s, max) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const k = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf(' '), cut.lastIndexOf('、'));
  return (k > max * 0.55 ? cut.slice(0, k) : cut).replace(/[,\s、]+$/, '') + '…';
}

// 문장에서 키워드가 든 절(clause)을 짧게 뽑는다
function clauseFor(sentence, keyword, max) {
  const parts = sentence.split(/[,，、;；]|\s(?:그리고|하지만|그러나|그러면서|but|and|which|while)\s/i).map((p) => p.trim()).filter(Boolean);
  const kw = keyword.split(' ')[0];
  const hit = parts.find((p) => p.includes(kw)) || parts[0] || sentence;
  return clip(hit.replace(/[.!?。]+$/, ''), max);
}

export function basisLabel(srcs) {
  const set = [...new Set(srcs)];
  return set.map((s) => SRC_LABEL[s] || s).join(' · ');
}

// 문장을 먼저 고르고, 그 문장 안에 실제로 들어 있는 핵심어를 이름표로 붙인다 (이름표와 문장이 어긋나지 않도록)
function chooseSentencesForKeywords(A, count) {
  const labels = [];
  const picks = [];
  const kwMap = new Map(A.keywords.map((k) => [k.w, k]));
  const cands = [...A.sentences].filter((s) => s.hit.length).sort((a, b) => b.score - a.score);
  for (const s of cands) {
    if (picks.length >= count) break;
    const ks = s.hit.map((h) => kwMap.get(h)).filter(Boolean).sort((a, b) => b.score - a.score);
    const k = ks.find((x) => !labels.some((u) => u === x.w || u.includes(x.w) || x.w.includes(u)));
    if (!k) continue;
    labels.push(k.w);
    picks.push({ keyword: k.w, sentence: s });
  }
  return picks;
}

export function describeSupply(m, A) {
  const toc = (m.toc || []).filter((t) => t.level === 0).length;
  return { sentences: A.nSent, chars: A.chars, toc, hasDesc: !!(m.description || '').trim(), hasNotes: !!(m.notes || '').trim() };
}

function insufficient(type, m, A, why) {
  const have = describeSupply(m, A);
  return {
    ok: false, type, have,
    title: type === 'chaptermap' ? '목차가 필요해요' : '분석할 자료가 부족해요',
    why,
    needs: type === 'chaptermap'
      ? ['책의 목차를 한 줄에 한 장씩 붙여넣거나', '목차 페이지를 찍어서 글자로 읽어 넣어주세요', '확인되지 않은 장 제목은 만들지 않아요']
      : ['책 페이지를 사진으로 찍어 추가하면 그 글자를 읽어 분석해요', '또는 책 소개글이나 서평·메모를 몇 문장 더 넣어주세요', '또는 목차를 4줄 이상 넣어주세요'],
  };
}

const MIN_WEIGHTED = 360; // 분석에 필요한 최소 자료 분량(내 자료 글자 수 + 공개 소개글 × 0.4)

export function buildModel(type, book) {
  const m = {
    title: book.title, subtitle: book.subtitle, authors: book.authors || [],
    description: book.description || '', wiki: book.wiki || [], notes: book.notes || '', toc: book.toc || [],
    pages: (book.pages || []).filter((p) => (p.text || '').trim()),
  };
  const A = analyzeText(m);
  const topChapters = m.toc.filter((t) => t.level === 0);

  if (type === 'chaptermap') {
    if (topChapters.length < 2) return insufficient(type, m, A, topChapters.length ? '확인된 장이 1개뿐이에요' : '확인된 목차가 없어요');
    return {
      ok: true, type, title: book.title, authors: book.authors,
      chapters: topChapters.map((t) => ({ label: t.label, title: t.title })),
      source: book.tocSource || '입력한 목차',
      hiddenSub: m.toc.length - topChapters.length,
    };
  }

  // 소개글 몇 줄로는 껍데기뿐인 이미지가 된다. 책 안의 내용(찍은 페이지·내 메모)이 충분하거나, 소개글이 아주 길 때만 만든다.
  const chars = (srcs) => A.sentences.filter((x) => srcs.includes(x.src)).reduce((q, x) => q + x.text.length, 0);
  const ownChars = chars(['page', 'user']), pubChars = chars(['desc', 'wiki']);
  const weighted = ownChars + pubChars * 0.4;
  if (weighted < MIN_WEIGHTED || A.keywords.filter((k) => k.count >= 2).length < 3) {
    const r = insufficient(type, m, A, `지금 확인된 자료: 소개글 ${pubChars}자 · 내가 찍은 페이지·메모 ${ownChars}자`);
    r.have = { ...r.have, ownChars, pubChars, need: MIN_WEIGHTED };
    r.title = '내용이 아직 부족해요';
    r.needs = [`책 안의 내용을 사진으로 찍어 추가해 주세요 (본문 한두 쪽, 약 ${MIN_WEIGHTED}자 이상)`, '또는 읽으면서 기억하고 싶은 문장·메모를 자료 입력에 적어 주세요', '소개글만으로는 책을 기억하는 데 쓸 만한 이미지가 되지 않아서 만들지 않아요'];
    return r;
  }

  const srcs = [];
  if (A.sentences.some((s) => s.src === 'desc')) srcs.push('desc');
  if (A.sentences.some((s) => s.src === 'wiki')) srcs.push('wiki');
  if (A.sentences.some((s) => s.src === 'user')) srcs.push('user');
  if (A.sentences.some((s) => s.src === 'page')) srcs.unshift('page');
  if (topChapters.length) srcs.push('toc');

  // 키워드가 너무 적은 경우(목차만 있는 경우 포함)에도 목차 제목을 근거 문장처럼 사용
  const tocAsSent = topChapters.map((t, i) => ({ text: t.title, src: 'toc', i: 1000 + i, score: 0.5, hit: [] }));
  const pickSet = A.sentences.length >= 3 ? A : { ...A, sentences: tocAsSent.map((s) => ({ ...s, hit: A.keywords.filter((k) => s.text.includes(k.w.split(' ')[0])).map((k) => k.w) })) };

  const base = { ok: true, type, title: book.title, authors: book.authors, basis: basisLabel(srcs).replace('내가 찍은 페이지', `내가 찍은 페이지 ${m.pages.length}장`), srcs };
  const used = new Set();
  const iconOf = (text, i) => { const n = pickIcon(text, i, used); used.add(n); return n; };

  if (type === 'themes') {
    // 중심 메시지: 소개글 앞부분 + 핵심어 점수가 높은 문장
    const lead = A.sentences.filter((s) => s.src !== 'user' || A.sentences.every((x) => x.src === 'user'));
    const cand = (lead.length ? lead : A.sentences).slice(0, 6).sort((a, b) => b.score - a.score)[0];
    let picks = chooseSentencesForKeywords(pickSet, 5);
    if (cand) picks = picks.filter((p) => p.sentence.i !== cand.i);
    if (picks.length < 2) {
      // 키워드 문장이 모자라면 점수 높은 문장으로 채움
      const extra = pickSet.sentences.filter((s) => (!cand || s.i !== cand.i) && !picks.some((p) => p.sentence.i === s.i)).sort((a, b) => b.score - a.score).slice(0, 4 - picks.length);
      extra.forEach((s) => picks.push({ keyword: (s.hit[0] || A.keywords[0]?.w || '핵심'), sentence: s }));
    }
    return {
      ...base,
      message: cand ? { text: clip(cand.text, 150), src: cand.src } : { text: topChapters.length ? `목차에서 보이는 흐름: ${topChapters.slice(0, 3).map((t) => t.title).join(' → ')}` : '', src: 'toc' },
      themes: picks.slice(0, 5).map((p, i) => ({
        label: p.keyword, text: clip(p.sentence.text, 86), src: p.sentence.src, icon: iconOf(p.keyword + p.sentence.text, i),
      })),
      heroIcon: pickIcon((A.keywords[0] || {}).w || book.title, 0),
    };
  }

  if (type === 'visualnote') {
    let scenes = [];
    if (A.sentences.length >= 3) {
      const chosen = A.sentences.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, 4).sort((a, b) => a.i - b.i);
      scenes = chosen.map((s, i) => ({ n: i + 1, text: clip(s.text, 72), tag: s.hit[0] || '', src: s.src, icon: iconOf((s.hit[0] || '') + s.text, i) }));
    }
    if (scenes.length < 3 && topChapters.length >= 3) {
      const n = Math.min(4, topChapters.length);
      const idx = Array.from({ length: n }, (_, k) => Math.round((k * (topChapters.length - 1)) / Math.max(1, n - 1)));
      scenes = [...new Set(idx)].map((ix, i) => ({ n: i + 1, text: topChapters[ix].title, tag: topChapters[ix].label || `${ix + 1}`, src: 'toc', icon: iconOf(topChapters[ix].title, i), fromToc: true }));
    }
    if (scenes.length < 2) return insufficient(type, m, A, '장면으로 만들 문장이 충분하지 않아요');
    return { ...base, scenes };
  }

  if (type === 'mentalmodel') {
    const picks = chooseSentencesForKeywords(pickSet, 4);
    if (picks.length < 2) return insufficient(type, m, A, '개념으로 뽑을 핵심어가 충분하지 않아요');
    const concepts = picks.map((p, i) => ({
      name: p.keyword, evidence: clip(p.sentence.text, 90), src: p.sentence.src, pos: p.sentence.i, icon: iconOf(p.keyword + p.sentence.text, i),
    }));
    const ordered = [...concepts].sort((a, b) => a.pos - b.pos);
    const [c1, c2, c3] = ordered;
    const q = [];
    q.push(`지금 내 결정에서 ‘${c1.name}’${josa(c1.name, '은/는')} 어느 정도 고려되고 있을까? (0~10점)`);
    q.push(c2 ? `‘${c1.name}’${josa(c1.name, '과/와')} ‘${c2.name}’ 중 요즘 더 놓치고 있는 쪽은?` : `‘${c1.name}’을 놓치지 않으려면 무엇부터 확인할까?`);
    const last = c3 || c2 || c1;
    q.push(`‘${last.name}’${josa(last.name, '을/를')} 이번 주 안에 확인해 볼 작은 행동 하나는?`);
    return { ...base, concepts, ordered, questions: q };
  }

  if (type === 'mindmap') {
    const picks = chooseSentencesForKeywords(pickSet, 4);
    if (picks.length < 2) return insufficient(type, m, A, '핵심 생각으로 뽑을 핵심어가 충분하지 않아요');
    const branches = picks.slice(0, 4).map((p, i) => ({
      heading: p.keyword, note: clauseFor(p.sentence.text, p.keyword, 46), src: p.sentence.src, icon: iconOf(p.keyword + p.sentence.text, i),
    }));
    const k1 = branches[0].heading, k2 = branches[1] ? branches[1].heading : '';
    return {
      ...base, branches,
      question: k2 ? `${k1}${josa(k1, '과/와')} ${k2}, 내 삶에서 오늘 하나만 바꾼다면 무엇일까?` : `${k1}${josa(k1, '을/를')} 위해 오늘 내가 할 수 있는 한 가지는?`,
    };
  }
  throw new Error('알 수 없는 분석 유형: ' + type);
}
