// 색 테마: 표지 카드·서재 카드·PDF·카드뉴스가 같은 색 묶음을 쓴다
// c1: 기본색, c2: 보조색(그라데이션 끝), accent: 선·따옴표·테두리 같은 강조색, bg: 카드뉴스 추천 배경
export const THEMES = [
  { id: 'ocean',  name: '바다',     c1: '#1f4e6b', c2: '#4aa3b5', accent: '#1f4e6b', bg: 'gradient' },
  { id: 'forest', name: '숲',       c1: '#1f5c46', c2: '#7fb08a', accent: '#1f5c46', bg: 'paper' },
  { id: 'wine',   name: '와인',     c1: '#6b2f3a', c2: '#c0646f', accent: '#6b2f3a', bg: 'gradient' },
  { id: 'sunset', name: '노을',     c1: '#c4512b', c2: '#de7a3e', accent: '#c4512b', bg: 'gradient' },
  { id: 'gold',   name: '밤·금빛',  c1: '#17171a', c2: '#8a6d2b', accent: '#e8d39a', bg: 'night' },
  { id: 'lilac',  name: '라벤더',   c1: '#5d4b9e', c2: '#a995e0', accent: '#5d4b9e', bg: 'gradient' },
  { id: 'sakura', name: '벚꽃',     c1: '#e58fb0', c2: '#f9d3e0', accent: '#c25a85', bg: 'marker' },
  { id: 'mint',   name: '민트',     c1: '#5bbfae', c2: '#c4ece3', accent: '#2f8f7f', bg: 'solid' },
  { id: 'cream',  name: '크림·잉크', c1: '#efe3c6', c2: '#d8c49a', accent: '#8a5a1f', bg: 'paper' },
  { id: 'mono',   name: '모노',     c1: '#121212', c2: '#5a5a5a', accent: '#121212', bg: 'solid' },
  { id: 'plum',   name: '자두',     c1: '#5b2a6e', c2: '#b06ab3', accent: '#5b2a6e', bg: 'frame' },
  { id: 'amber',  name: '호박',     c1: '#a85f00', c2: '#e39a2d', accent: '#a85f00', bg: 'stripe' },
  { id: 'olive',  name: '올리브',   c1: '#4a5a2e', c2: '#9bb26b', accent: '#4a5a2e', bg: 'chalk' },
  { id: 'teal',   name: '청록',     c1: '#0f6b6b', c2: '#5cc7c0', accent: '#0f6b6b', bg: 'wave' },
  { id: 'coral',  name: '코랄',     c1: '#d9544f', c2: '#f7a58f', accent: '#d9544f', bg: 'tape' },
  { id: 'sky',    name: '하늘',     c1: '#4f94d6', c2: '#bfe0f7', accent: '#2d6fb3', bg: 'bokeh' },
  { id: 'lemon',  name: '레몬',     c1: '#f2c230', c2: '#fbe89a', accent: '#a47f00', bg: 'notebook' },
  { id: 'cherry', name: '체리',     c1: '#9c1c3b', c2: '#e0607a', accent: '#9c1c3b', bg: 'frame' },
  { id: 'cocoa',  name: '코코아',   c1: '#4a2c20', c2: '#9a6a4f', accent: '#4a2c20', bg: 'kraft' },
  { id: 'slate',  name: '슬레이트', c1: '#3d4a5c', c2: '#8fa1b8', accent: '#3d4a5c', bg: 'spine' },
  { id: 'dawn',   name: '새벽',     c1: '#2b3a67', c2: '#f2a8a0', accent: '#f2a8a0', bg: 'aurora' },
  { id: 'mist', name: '안개',     c1: '#7d6fb5', c2: '#d9d2f0', accent: '#5d4b9e', bg: 'aurora' },
  { id: 'moss',   name: '이끼',     c1: '#2f5d3a', c2: '#a9cf9a', accent: '#2f5d3a', bg: 'notebook' },
  { id: 'ice',    name: '얼음',     c1: '#8cc4e6', c2: '#e3f3fb', accent: '#2d6fb3', bg: 'glow' },
  { id: 'cobalt', name: '코발트',   c1: '#2456c8', c2: '#78a6f2', accent: '#2456c8', bg: 'gradient' },
  { id: 'denim',  name: '데님',     c1: '#3a5f8f', c2: '#9ebbdb', accent: '#3a5f8f', bg: 'stripe' },
  { id: 'navy',   name: '남색',     c1: '#14264f', c2: '#4764a6', accent: '#14264f', bg: 'frame' },
  { id: 'sprout', name: '새싹',     c1: '#86c95f', c2: '#d6f0c0', accent: '#3f8a2a', bg: 'dots' },
  { id: 'sage',   name: '세이지',   c1: '#7c9a82', c2: '#cadbc8', accent: '#4d6b55', bg: 'paper' },
  { id: 'pine',   name: '소나무',   c1: '#0f3b2e', c2: '#2f7a5a', accent: '#0f3b2e', bg: 'frame' },
  { id: 'rose',   name: '로즈',     c1: '#d94f86', c2: '#f4a3c3', accent: '#b02f66', bg: 'tape' },
  { id: 'grape',  name: '포도',     c1: '#6a3fb5', c2: '#aa8fe8', accent: '#6a3fb5', bg: 'aurora' },
  { id: 'berry',  name: '베리',     c1: '#8e2a63', c2: '#d46a9e', accent: '#8e2a63', bg: 'ribbon' },
  { id: 'aubergine', name: '가지',  c1: '#2e1a47', c2: '#6a4a9a', accent: '#2e1a47', bg: 'night' },
  { id: 'ink',    name: '먹',       c1: '#1d2733', c2: '#4a5d73', accent: '#1d2733', bg: 'paper' },
];
export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const lum = (h) => { const [r, g, b] = hex(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
export const mixHex = (h, to, t) => { const a = hex(h), b = hex(to); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; };

// 책에 저장된 색을 {c1, c2, accent, light}로 풀어 준다 (테마가 없고 색만 있으면 단색으로 본다)
export function bookColors(book) {
  const t = book && THEME_BY_ID[book.theme];
  const ok = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
  const c1 = t ? t.c1 : ok(book && book.color) ? book.color : null;
  if (!c1) return null;
  const c2 = t ? t.c2 : ok(book && book.color2) ? book.color2 : null;
  const accent = t ? t.accent : c1;
  const light = (lum(c1) + lum(c2 || c1)) / 2 > 0.6; // 밝은 색이면 글자를 어둡게
  return { c1, c2, accent, light, theme: t ? t.id : '' };
}
