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
