// 화면 색: 「system」(기기 설정 따라가기, 기본) · 「light」(밝게) · 「dark」(어둡게). 이 기기에만 저장한다.
// 실제 색은 html의 data-scheme(light · dark)에 따라 css/app.css가 바꾼다. 처음 그릴 때 깜빡이지 않게 index.html 머리의 짧은 스크립트도 같은 일을 한다.
// 아이폰 앱에서는 앱 창에도 알려(ios/Atlas/NativeBridge.swift Scheme) 상태 막대 글씨 색 · 바탕이 함께 바뀐다.
import { isNative, nativeCall } from './native.js';

const KEY = 'atlas-scheme';
const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;

export function getScheme() {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch (e) { return 'system'; }
}
export function applyScheme() {
  const m = getScheme();
  const dark = m === 'dark' || (m === 'system' && !!(mq && mq.matches));
  document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#171513' : '#f4efeb';
}
export function setScheme(m) {
  try { if (m === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch (e) { /* 이번엔 적용 */ }
  applyScheme();
  if (isNative) nativeCall('scheme', { mode: m }).catch(() => {});
}
if (mq) (mq.addEventListener ? mq.addEventListener('change', applyScheme) : mq.addListener(applyScheme));
applyScheme();
if (isNative) nativeCall('scheme', { mode: getScheme() }).catch(() => {});
