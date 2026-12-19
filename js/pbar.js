// 쪽 위치 막대: 「2 ━━━━──── 22」 한 줄. 막대를 누르거나 끌면 그 쪽으로 간다.
// 책 화면 · 사진 여러 장 편집 · 카드 편집이 같은 모양을 쓴다.
//   const bar = pageBar({ n, i, label: '쪽', onPick: (j, final) => {...}, live: true });
//   bar.el 을 붙이고, 쪽이 바뀌면 bar.set(i) · 전체가 바뀌면 bar.set(i, n)
// live: 끄는 동안에도 onPick(j, false) 를 부른다 (false 면 손을 뗄 때만 onPick(j, true))

export function pageBar({ n = 1, i = 0, label = '쪽', onPick = () => {}, live = true } = {}) {
  const root = document.createElement('div');
  root.className = 'pbar';
  root.setAttribute('role', 'slider');
  root.tabIndex = 0;
  root.setAttribute('aria-label', `${label} 위치`);
  root.setAttribute('aria-valuemin', '1');
  root.innerHTML = '<b class="pbar-n"></b><span class="pbar-track"><i></i></span><span class="pbar-t"></span>';
  const cur = root.querySelector('.pbar-n'), tot = root.querySelector('.pbar-t'), track = root.querySelector('.pbar-track'), fill = track.firstChild;
  let N = Math.max(1, n), I = 0, drag = null;
  const paint = (k) => {
    cur.textContent = String(k + 1); tot.textContent = String(N);
    fill.style.width = `${((k + 1) / N) * 100}%`;
    root.setAttribute('aria-valuemax', String(N)); root.setAttribute('aria-valuenow', String(k + 1));
    root.setAttribute('aria-valuetext', `${N}${label} 중 ${k + 1}${label}`);
  };
  const set = (k, nn) => { if (nn != null) N = Math.max(1, nn); I = Math.max(0, Math.min(N - 1, k | 0)); if (!drag) paint(I); };
  const at = (x) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(N - 1, Math.floor(((x - r.left) / Math.max(1, r.width)) * N))); };
  root.addEventListener('pointerdown', (e) => {
    if (N < 2) return;
    e.preventDefault(); e.stopPropagation();
    try { root.setPointerCapture(e.pointerId); } catch (err) { /* 없음 */ }
    drag = { k: at(e.clientX) }; root.classList.add('on'); paint(drag.k);
    if (live && drag.k !== I) onPick(drag.k, false);
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = at(e.clientX); if (k === drag.k) return;
    drag.k = k; paint(k); if (live) onPick(k, false);
  });
  const end = () => { if (!drag) return; const k = drag.k; drag = null; root.classList.remove('on'); I = k; paint(k); onPick(k, true); };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  root.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!d) return; e.preventDefault();
    const k = Math.max(0, Math.min(N - 1, I + d)); if (k !== I) { I = k; paint(k); onPick(k, true); }
  });
  ['click', 'touchstart'].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation(), { passive: true }));
  set(i, n);
  return { el: root, set, get index() { return I; } };
}
