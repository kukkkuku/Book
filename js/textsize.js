// 글자 크기: 아이폰 · 아이패드의 「설정 → 디스플레이 및 밝기 → 텍스트 크기」를 따른다.
// 아이폰의 본문 글자 크기(-apple-system-body, 기본 17pt)를 재서 배율을 --ts 로 둔다. css/app.css의 글자 크기가 모두 이 배율을 곱한다.
// 화면이 깨지지 않게 0.88 ~ 1.3배로 묶는다. 사진 편집기 · 카드 편집기는 단추가 빽빽하고 두 손가락 조작이 있어 배율을 쓰지 않는다(css에서 뺐다).
// 화면 전체를 확대(zoom)하지 않고 글자만 키우므로 손가락 위치 계산(두 손가락 확대 · 이동)은 그대로다.
import { isNative } from './native.js';

const ua = navigator.userAgent;
const appleTouch = isNative || /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

export function applyTextSize() {
  if (!appleTouch || !document.body) return;
  const probe = document.createElement('span');
  probe.textContent = '가';
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;font:-apple-system-body';
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize) || 17;
  probe.remove();
  const ts = Math.min(1.3, Math.max(0.88, px / 17));
  document.documentElement.style.setProperty('--ts', ts.toFixed(3));
  return ts;
}
// 설정에서 텍스트 크기를 바꾸고 돌아오면 다시 잰다
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') applyTextSize(); });
