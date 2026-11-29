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

export const SAPIENS_DESC = '인류는 어떻게 지구의 지배자가 되었을까. 이 책은 약 7만 년 전 인지 혁명으로 인간이 허구를 믿는 능력을 갖게 되었다고 설명한다. 허구를 공유하는 능력 덕분에 낯선 사람들도 대규모로 협력할 수 있었다. 이어 농업 혁명은 인류를 더 많은 식량과 더 고된 노동의 굴레에 묶어 놓았다. 돈과 제국, 종교는 서로 모르는 사람들을 연결하는 상상의 질서가 되었다. 과학 혁명은 무지를 인정하는 데서 시작되었고 인류에게 전례 없는 힘을 주었다.';

export const DB_ROWS = {
  sapiens: vol('gb-sapiens', '사피엔스', '유인원에서 사이보그까지', ['유발 하라리'], '김영사', '2015-11-23', '9788934972464', SAPIENS_DESC),
  sapiensEn: vol('gb-sapiens-en', 'Sapiens', 'A Brief History of Humankind', ['Yuval Noah Harari'], 'Harper', '2015-05-15', '9780062316110', 'A different edition of the same title in English.', 'en'),
  origin: vol('gb-origin', '인류의 기원', '', ['홍길동'], '예시출판', '2019-01-01', '9788900000001', ''),
  origin2: vol('gb-origin2', '인류의 기원과 진화', '', ['다른 저자'], '다른출판', '2018-01-01', '9788900000002', ''),
  prince: vol('gb-prince', '어린 왕자', '', ['앙투안 드 생텍쥐페리'], '문학동네', '2007-05-01', '9788937460449', '사막에 불시착한 조종사가 별에서 온 어린 왕자를 만나는 이야기.'),
  habits: vol('gb-habits', 'Atomic Habits', 'An Easy & Proven Way to Build Good Habits & Break Bad Ones', ['James Clear'], 'Avery', '2018-10-16', '9780735211292', 'Tiny changes often seem insignificant at first, but they compound into remarkable results. The book argues that habits are the compound interest of self-improvement. Instead of focusing on goals, it says we should focus on systems and the identity we want to build. Each habit can be designed through four steps: make it obvious, make it attractive, make it easy, and make it satisfying. Small environment changes make good habits easier to start and bad habits harder to continue.', 'en'),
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
