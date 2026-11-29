// 검증용 예시 자료 (시험 입력일 뿐이며 앱에는 고정 결과가 들어 있지 않다)
export const SAMPLES = {
  sapiens: {
    title: '사피엔스', subtitle: '유인원에서 사이보그까지', authors: ['유발 하라리'], publisher: '김영사', isbn: '9788934972464',
    description: '인류는 어떻게 지구의 지배자가 되었을까. 이 책은 약 7만 년 전 인지 혁명으로 인간이 허구를 믿는 능력을 갖게 되었다고 설명한다. 허구를 공유하는 능력 덕분에 낯선 사람들도 대규모로 협력할 수 있었다. 이어 농업 혁명은 인류를 더 많은 식량과 더 고된 노동의 굴레에 묶어 놓았다. 돈과 제국, 종교는 서로 모르는 사람들을 연결하는 상상의 질서가 되었다. 과학 혁명은 무지를 인정하는 데서 시작되었고 인류에게 전례 없는 힘을 주었다. 저자는 과학과 자본이 손을 잡고 인류의 미래를 바꾸고 있다고 말한다.',
    toc: ['1부 인지 혁명', '2부 농업 혁명', '3부 인류의 통합', '4부 과학 혁명'].join('\n'),
    notes: '',
  },
  habits: {
    title: 'Atomic Habits', subtitle: 'An Easy & Proven Way to Build Good Habits & Break Bad Ones', authors: ['James Clear'], publisher: 'Avery', isbn: '9780735211292',
    description: 'Tiny changes often seem insignificant at first, but they compound into remarkable results. The book argues that habits are the compound interest of self-improvement. Instead of focusing on goals, it says we should focus on systems and the identity we want to build. Each habit can be designed through four steps: make it obvious, make it attractive, make it easy, and make it satisfying. Small environment changes make good habits easier to start and bad habits harder to continue. A habit tracker and a two-minute rule help us stay consistent when motivation is low.',
    toc: '',
    notes: '',
  },
  novel: {
    title: '어린 왕자', subtitle: '', authors: ['앙투안 드 생텍쥐페리'], publisher: '', isbn: '',
    description: '',
    toc: '',
    notes: '어른들은 숫자를 좋아한다. 새 친구 이야기를 하면 어른들은 중요한 것을 묻지 않는다. 길들인다는 것은 관계를 맺는다는 뜻이다. 네가 길들인 것에 대해서는 영원히 책임이 있다. 장미꽃을 소중하게 만드는 것은 그 꽃을 위해 들인 시간이다. 가장 중요한 것은 눈에 보이지 않는다. 사막이 아름다운 것은 어딘가에 우물을 감추고 있기 때문이다.',
  },
  longtoc: {
    title: '아주 긴 목차를 가진 책 이야기', subtitle: '', authors: ['테스트 저자'], publisher: '', isbn: '',
    description: '',
    toc: Array.from({ length: 22 }, (_, i) => `${i + 1}장 ${['시작하는 말', '보이지 않는 것을 보는 법', '작은 습관이 만드는 큰 차이', 'Understanding the Long Tail of Everything', '관계의 기술', '시간을 설계하는 방법', '돈과 마음의 균형', '실패를 대하는 태도', '다시 일어서기', '끝맺음'][i % 10]} ${i + 1}`).join('\n'),
    notes: '',
  },
};
