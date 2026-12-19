// 서재에서 책(카드 · 책등)을 꾹 눌러 끌어 폴더 아이콘 위에 놓으면 그 폴더로 옮기는 기능.
// 마우스는 6px 넘게 끌면 바로, 터치는 약 0.4초 꾹 누른 뒤에 시작한다(그 전에 손가락이 움직이면 화면 넘기기로 본다).
// 서재 본문(#libBody)은 다시 그려질 때마다 속이 바뀌므로 본문 자체에 이벤트를 한 번만 붙이고(위임), 놓을 자리는 data-folder 로 찾는다.

const HOLD_MS = 380; // 터치: 꾹 누르기 시간
const MOVE_TOUCH = 8; // 터치: 이만큼 움직이면 끌기가 아니라 화면 넘기기
const MOVE_MOUSE = 6; // 마우스: 이만큼 끌면 시작

/**
 * @param {HTMLElement} root 서재 본문(스크롤되는 칸)
 * @param {{ info:(id:string)=>({title:string, thumb?:string}|null), folderName:(id:string)=>string, canDrag:()=>boolean, onDrop:(bookId:string, to:string)=>void }} o
 *   to = 폴더 id 또는 '__new'(새 폴더 만들어 넣기)
 */
export function enableBookDrag(root, o) {
  let d = null; // { id, sx, sy, touch, active, timer, scroller }
  let pos = { x: 0, y: 0 };
  let ghost = null, label = null, over = '', lastDrop = 0, srcEl = null;
  const SEL = '.book-card[data-book]';

  const targetAt = (x, y) => {
    const t = document.elementFromPoint(x, y);
    const tile = t && t.closest('.folder-tile, [data-drop]'); // data-drop: 폴더 안에서 ‘서재로’ 꺼내기
    if (!tile) return '';
    if (tile.dataset.drop) return tile.dataset.drop;
    return tile.id === 'folderNew' ? '__new' : tile.dataset.folder || '';
  };
  const mark = (to) => {
    over = to;
    root.querySelectorAll('.drop-over').forEach((n) => n.classList.remove('drop-over'));
    if (to) {
      const n = to === '__new' ? root.querySelector('#folderNew') : root.querySelector(`[data-drop="${CSS.escape(to)}"]`) || root.querySelector(`.folder-tile[data-folder="${CSS.escape(to)}"]`);
      if (n) n.classList.add('drop-over');
    }
    if (label) {
      label.textContent = to === '__new' ? '새 폴더 만들어 넣기' : to === '__root' ? '폴더에서 꺼내 서재로' : to ? `「${o.folderName(to)}」에 넣기` : (o.idleText ? o.idleText() : '폴더 위에서 손을 떼세요');
      label.classList.toggle('on', !!to);
    }
  };
  const place = () => {
    if (!ghost) return;
    const w = ghost.offsetWidth || 192;
    // 손가락에 가리지 않게 손가락 위쪽, 화면 밖으로 나가지 않게
    ghost.style.left = Math.min(Math.max(8, pos.x - w / 2), window.innerWidth - w - 8) + 'px';
    ghost.style.top = Math.max(8, pos.y - 124) + 'px';
  };
  const activate = () => {
    if (!d || d.active) return;
    d.active = true;
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* 진동 없는 기기 */ }
    const inf = o.info(d.id) || { title: '' };
    ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.setAttribute('data-testid', 'drag-ghost');
    const row = document.createElement('div');
    row.className = 'dg-row';
    if (inf.thumb) { const im = document.createElement('img'); im.src = inf.thumb; im.alt = ''; row.append(im); }
    const t = document.createElement('b');
    t.textContent = inf.title;
    row.append(t);
    label = document.createElement('p');
    label.className = 'dg-label';
    ghost.append(row, label);
    document.body.append(ghost);
    if (srcEl) srcEl.classList.add('dragging');
    mark('');
    place();
    // 위 · 아래 끝으로 끌면 서재가 저절로 넘어간다(폴더가 위에 있을 때 쓴다)
    d.scroller = setInterval(() => {
      const r = root.getBoundingClientRect();
      if (pos.y < r.top + 70) root.scrollTop -= 14;
      else if (pos.y > r.bottom - 70) root.scrollTop += 14;
    }, 16);
  };
  const stop = () => {
    if (d) { clearTimeout(d.timer); clearInterval(d.scroller); }
    if (ghost) ghost.remove();
    if (srcEl) srcEl.classList.remove('dragging');
    root.querySelectorAll('.drop-over').forEach((n) => n.classList.remove('drop-over'));
    ghost = label = srcEl = null;
    over = '';
    d = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', stop);
  };
  function onMove(e) {
    if (!d) return;
    pos = { x: e.clientX, y: e.clientY };
    if (!d.active) {
      const moved = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
      if (moved > (d.touch ? MOVE_TOUCH : MOVE_MOUSE)) { if (d.touch) stop(); else activate(); }
      return;
    }
    place();
    const to = targetAt(e.clientX, e.clientY);
    if (to !== over) mark(to);
  }
  function onUp(e) {
    if (!d) return;
    if (!d.active) return stop();
    lastDrop = Date.now(); // 놓은 직후의 눌림은 책 열기로 치지 않는다(아래 click 가로채기)
    const id = d.id, to = targetAt(e.clientX, e.clientY);
    stop();
    if (to) o.onDrop(id, to);
  }
  root.addEventListener('pointerdown', (e) => {
    if (d || !o.canDrag()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.target.closest(SEL);
    if (!card || !root.contains(card) || e.target.closest('.more')) return;
    const touch = e.pointerType !== 'mouse';
    pos = { x: e.clientX, y: e.clientY };
    srcEl = card;
    d = { id: card.dataset.book, sx: e.clientX, sy: e.clientY, touch, active: false };
    if (touch) d.timer = setTimeout(activate, HOLD_MS);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
  });
  // 끄는 동안 화면이 같이 밀리지 않게(iOS 는 미리 등록해 둔 non-passive 리스너여야 막힌다)
  window.addEventListener('touchmove', (e) => { if (d && d.active) e.preventDefault(); }, { passive: false });
  // 끌었다 놓은 직후의 click 은 버린다(카드 · 책등이 눌려 책이 열리는 것을 막는다)
  root.addEventListener('click', (e) => { if (Date.now() - lastDrop < 250) { e.stopPropagation(); e.preventDefault(); } }, true);
  root.addEventListener('contextmenu', (e) => { if (e.target.closest(SEL)) e.preventDefault(); });
}
