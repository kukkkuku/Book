// 검증용 Google Books 응답 모형(실제 API 형식). 이 샌드박스에서는 Google Books 공용 한도(429)가 소진되어 있어
// 실제 응답을 받을 수 없으므로, 응답 "형식"을 같게 만든 고정 응답으로 앱의 처리 로직만 검증한다.
const vol = (id, title, subtitle, authors, publisher, date, isbn13, description, lang = 'ko') => ({
  id,
  volumeInfo: {
    title, subtitle, authors, publisher, publishedDate: date, description, language: lang,
    industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn13 }],
    imageLinks: { thumbnail: `http://books.google.com/books/content?id=${id}&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api` },
    infoLink: `https://books.google.com/books?id=${id}`,
  },
});

export const SAPIENS_DESC = '인류는 어떻게 지구의 지배자가 되었을까. 이 책은 약 7만 년 전 인지 혁명으로 인간이 허구를 믿는 능력을 갖게 되었다고 설명한다. 허구를 공유하는 능력 덕분에 낯선 사람들도 대규모로 협력할 수 있었다. 이어 농업 혁명은 인류를 더 많은 식량과 더 고된 노동의 굴레에 묶어 놓았다. 돈과 제국, 종교는 서로 모르는 사람들을 연결하는 상상의 질서가 되었다. 과학 혁명은 무지를 인정하는 데서 시작되었고 인류에게 전례 없는 힘을 주었다. 인지 혁명 이후 인류는 이야기와 신화를 통해 집단을 이루고 규모를 키웠다. 농업 혁명으로 정착 생활이 시작되자 인류는 밀과 쌀에 길들여졌다는 해석도 나온다. 이 책은 농업 혁명을 인류 역사상 가장 큰 사기라고 부른다. 제국은 여러 민족을 하나의 질서 아래 묶어 협력의 범위를 넓혔다. 돈은 서로 믿지 못하는 사람들 사이에서도 거래가 가능하도록 만든 가장 보편적인 상호 신뢰 체계이다. 종교는 인간이 만든 질서에 초인간적 정당성을 부여하여 사회를 유지시켰다. 과학 혁명은 지식이 늘어날 수 있다는 믿음에서 출발하였고 이후 자본과 제국이 과학을 후원했다. 저자는 인류가 행복해졌는지를 묻고 역사의 방향을 되돌아보게 한다. 인지 혁명과 농업 혁명, 과학 혁명이라는 세 개의 큰 사건이 이 책의 뼈대이다. 인류가 사냥꾼에서 농부로, 다시 과학자로 바뀌는 과정에서 협력의 규모는 계속 커졌다. 협력의 규모가 커질수록 공유하는 허구도 정교해져서 국가와 기업과 화폐 같은 상상의 질서가 현실을 움직인다. 저자는 이런 상상의 질서가 인류의 힘이자 한계라고 말한다. 인류의 힘은 협력에서 나오고 협력은 허구에서 나온다는 것이 이 책의 중심 주장이다. 독자는 역사를 사건의 나열이 아니라 협력 방식의 변화로 읽게 된다. 이 책은 인류의 과거를 이해하는 틀을 제시하면서 미래의 선택에 대해서도 생각할 거리를 남긴다. 저자는 기술과 자본이 인류의 조건을 다시 바꾸고 있다고 경고한다.';

export const DB_ROWS = {
  sapiens: vol('gb-sapiens', '사피엔스', '유인원에서 사이보그까지', ['유발 하라리'], '김영사', '2015-11-23', '9788934972464', SAPIENS_DESC),
  sapiensEn: vol('gb-sapiens-en', 'Sapiens', 'A Brief History of Humankind', ['Yuval Noah Harari'], 'Harper', '2015-05-15', '9780062316110', 'A different edition of the same title in English.', 'en'),
  origin: vol('gb-origin', '인류의 기원', '', ['홍길동'], '예시출판', '2019-01-01', '9788900000001', ''),
  origin2: vol('gb-origin2', '인류의 기원과 진화', '', ['다른 저자'], '다른출판', '2018-01-01', '9788900000002', ''),
  prince: vol('gb-prince', '어린 왕자', '', ['앙투안 드 생텍쥐페리'], '문학동네', '2007-05-01', '9788937460449', '사막에 불시착한 조종사가 별에서 온 어린 왕자를 만나는 이야기.'),
  habits: vol('gb-habits', 'Atomic Habits', 'An Easy & Proven Way to Build Good Habits & Break Bad Ones', ['James Clear'], 'Avery', '2018-10-16', '9780735211292', 'Tiny changes often seem insignificant at first, but they compound into remarkable results. The book argues that habits are the compound interest of self-improvement. Instead of focusing on goals, it says we should focus on systems and the identity we want to build. Each habit can be designed through four steps: make it obvious, make it attractive, make it easy, and make it satisfying. Small environment changes make good habits easier to start and bad habits harder to continue. A habit tracker and a two-minute rule help us stay consistent when motivation is low. Identity change comes from the votes we cast with our habits every day. Habits shape identity, and identity shapes habits in a loop that keeps repeating. The habit loop has four parts: cue, craving, response and reward. Good habits become attractive when we bundle them with something we already enjoy. Systems matter more than goals because goals only set a direction while systems decide the progress. Environment design is the invisible hand that shapes human behavior, so changing the room changes the habit. Small wins compound because each repetition adds a tiny improvement that stacks over months and years. Keystone habits start a chain reaction that makes later habits easier to build and keep.', 'en'),
};

// URL → Google Books 응답
export function googleResponse(url) {
  const q = decodeURIComponent(new URL(url).searchParams.get('q') || '');
  const items = [];
  const has = (...w) => w.some((x) => q.includes(x));
  if (has('9788934972464')) items.push(DB_ROWS.sapiens);
  else if (has('사피엔스')) items.push(DB_ROWS.sapiens, DB_ROWS.sapiensEn);
  else if (has('9780735211292') || /atomic habits/i.test(q)) items.push(DB_ROWS.habits);
  else if (has('인류의 기원')) items.push(DB_ROWS.origin, DB_ROWS.origin2);
  else if (has('류의 기원') || has('Brief History')) items.push(DB_ROWS.sapiensEn, DB_ROWS.sapiens);
  else if (has('어린왕자') || has('어린 왕자')) items.push(DB_ROWS.prince);
  return { kind: 'books#volumes', totalItems: items.length, items };
}
