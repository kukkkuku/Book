// ISBN 유틸: 체크섬 검증, ISBN-10 → 13, 텍스트에서 ISBN 찾기
export function isbn13Valid(s) {
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += +s[i] * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === +s[12];
}
export function isbn10Valid(s) {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += +s[i] * (10 - i);
  sum += s[9] === 'X' ? 10 : +s[9];
  return sum % 11 === 0;
}
export function isbn10to13(s) {
  const core = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += +core[i] * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}
export function isbn13to10(s) {
  if (!s.startsWith('978')) return null;
  const core = s.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += +core[i] * (10 - i);
  const c = (11 - (sum % 11)) % 11;
  return core + (c === 10 ? 'X' : c);
}
export function normalizeIsbn(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^0-9X]/g, '');
  if (s.length === 13 && isbn13Valid(s) && /^97[89]/.test(s)) return s;
  if (s.length === 10 && isbn10Valid(s)) return isbn10to13(s);
  return null;
}

// OCR 이 숫자를 흔히 헷갈리는 문자들을 숫자로 바꾼다
const CONFUSE = { O: '0', o: '0', Q: '0', D: '0', I: '1', l: '1', '|': '1', i: '1', Z: '2', z: '2', S: '5', s: '5', B: '8', G: '6', g: '9', q: '9' };
function digitize(str) {
  return str.replace(/[OoQDIl|iZzSsBGgq]/g, (c) => CONFUSE[c] || c);
}

// 텍스트(OCR 결과 포함)에서 체크섬이 맞는 ISBN 을 모두 찾는다 (중복 제거, 등장 순)
export function findIsbns(text) {
  const found = [];
  const push = (v) => { if (v && !found.includes(v)) found.push(v); };
  const lines = String(text || '').split(/\n+/);
  const all = [];
  for (const line of lines) {
    all.push(line);
  }
  all.push(lines.join(' '));
  for (const chunk of all) {
    // 1) ISBN 라벨이 있는 경우: 라벨 뒤 숫자·하이픈·공백 덩어리
    const labelRe = /ISBN(?:-1[03])?\s*[:：]?\s*([0-9OoIlSBXx][0-9OoIlSBXx\-\s]{8,22})/gi;
    let m;
    while ((m = labelRe.exec(chunk))) {
      const d = digitize(m[1]).replace(/[^0-9Xx]/g, '').toUpperCase();
      for (const len of [13, 10]) {
        for (let i = 0; i + len <= d.length; i++) {
          const n = normalizeIsbn(d.slice(i, i + len));
          if (n) push(n);
        }
      }
    }
    // 2) 978/979 로 시작하는 13자리 (하이픈·공백 허용)
    const stripped = digitize(chunk).replace(/[^0-9]/g, ' ');
    const compact = chunk.replace(/(?<=\d)[\s\-–.](?=\d)/g, '').replace(/[^0-9]/g, ' ');
    for (const src of [stripped.replace(/\s+/g, ''), ...compact.split(/\s+/), ...digitize(chunk).replace(/(?<=\d)[\s\-–](?=\d)/g, '').split(/[^0-9]+/)]) {
      for (let i = 0; i + 13 <= src.length; i++) {
        const s13 = src.slice(i, i + 13);
        if (/^97[89]/.test(s13) && isbn13Valid(s13)) push(s13);
      }
    }
  }
  return found;
}

export function prettyIsbn(s) {
  if (!s || s.length !== 13) return s || '';
  return `${s.slice(0, 3)}-${s.slice(3, 5)}-${s.slice(5, 9)}-${s.slice(9, 12)}-${s.slice(12)}`;
}
