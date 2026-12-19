// 공유 · 내보내기 형식 고르기: 「이미지(PNG)」 또는 「PDF 한 파일」. 고르면 'png' | 'pdf', 닫으면 null
export function pickFormat({ n = 1, title = '어떻게 내보낼까요?' } = {}) {
  return new Promise((done) => {
    const back = document.createElement('div');
    back.style.cssText = 'position:fixed;inset:0;z-index:200;background:rgba(30,28,26,.35);display:flex;align-items:flex-end;justify-content:center';
    const sh = document.createElement('div');
    sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', title);
    sh.style.cssText = 'width:100%;max-width:520px;background:#FBF8F5;border-radius:24px 24px 0 0;padding:20px 16px calc(16px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(0,0,0,.2);font-family:var(--font,inherit);color:#1E1C1A';
    const opt = (fmt, head, sub, svg) => `<button data-f="${fmt}" style="all:unset;box-sizing:border-box;display:flex;align-items:center;gap:14px;width:100%;padding:14px 16px;margin-top:10px;border-radius:18px;background:#fff;box-shadow:0 2px 10px rgba(70,45,25,.10);cursor:pointer">
      <span style="flex:none;width:40px;height:40px;border-radius:12px;background:#F4EFEA;display:grid;place-items:center">${svg}</span>
      <span style="display:flex;flex-direction:column;gap:2px"><b style="font-size:16px;font-weight:800">${head}</b><small style="font-size:13px;color:#6E675E">${sub}</small></span></button>`;
    const sv = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E1C1A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    sh.innerHTML = `<b style="display:block;font-size:18px;font-weight:800;padding:0 4px">${title}</b>`
      + opt('png', n > 1 ? `이미지 ${n}장 (PNG)` : '이미지 (PNG)', '사진 앱에 저장하거나 그대로 보내요', sv('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5" stroke="#F0655B"/>'))
      + opt('pdf', n > 1 ? `PDF 한 파일 (${n}쪽)` : 'PDF', '파일 앱에 저장하거나 문서로 보내요', sv('<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/><path d="M8.5 14h7M8.5 17h4.5" stroke="#F0655B"/>'))
      + `<button data-f="" style="all:unset;box-sizing:border-box;display:block;width:100%;text-align:center;margin-top:12px;padding:12px;font-size:15px;font-weight:700;color:#6E675E;cursor:pointer">취소</button>`;
    back.append(sh); document.body.append(back);
    const end = (v) => { back.remove(); done(v); };
    back.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) end(b.dataset.f || null); else if (e.target === back) end(null); });
  });
}
