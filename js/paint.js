// 붓결이 살아 있는 일러스트 배경 (따뜻한 수채·유화 느낌). 앱이 직접 그리는 그림이라 어떤 크기에서도 선명하다.
// draw(g, W, H, rand) → 글자색 묶음. rand 가 같으면 같은 그림이 나온다.
const LIGHT = { ink: '#2d241c', sub: 'rgba(45,36,28,.74)', accent: 'rgba(45,36,28,.45)', rule: 'rgba(45,36,28,.3)' };
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixc = (a, b, t) => { const p = hx(a), q = hx(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(',')})`; };
const lerp = (a, b, t) => a + (b - a) * t;

// 붓 자국: 정해진 방향으로 길쭉한 반투명 선을 흩뿌린다 (현재 클립 영역 안에서)
function strokes(g, r, box, colors, n, len, wid, ang, alpha) {
  g.save(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = lerp(box[0], box[2], r()), y = lerp(box[1], box[3], r()), a = ang + (r() - 0.5) * 0.25, l = len * (0.4 + r() * 0.9);
    g.globalAlpha = alpha * (0.5 + r() * 0.7); g.strokeStyle = colors[(r() * colors.length) | 0]; g.lineWidth = wid * (0.5 + r());
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.restore();
}
// 모양 하나를 칠한다: 바탕색 + 붓 자국 (pathFn 이 경로를 만든다)
function paintShape(g, r, pathFn, box, base, tints, o = {}) {
  const { n = 900, len = 90, wid = 14, ang = -Math.PI / 2.2, alpha = 0.22, edge = 0 } = o;
  g.save(); pathFn(); g.fillStyle = base; g.fill(); g.clip();
  strokes(g, r, box, tints, n, len, wid, ang, alpha);
  if (edge) { g.strokeStyle = tints[0]; g.globalAlpha = 0.4; g.lineWidth = edge; pathFn(); g.stroke(); }
  g.restore();
}
// 굽이치는 언덕 경로
function hill(g, r, W, H, baseY, amp, fr, jitter = 0) {
  const ph = r() * 6, ph2 = r() * 6;
  g.beginPath(); g.moveTo(-10, H + 10); g.lineTo(-10, baseY);
  for (let x = -10; x <= W + 10; x += 12) g.lineTo(x, baseY - Math.sin(x / fr + ph) * amp - Math.sin(x / (fr * 0.37) + ph2) * amp * 0.28 + (jitter ? (r() - 0.5) * jitter : 0));
  g.lineTo(W + 10, H + 10); g.closePath();
}
const blobPath = (g, r, cx, cy, rx, ry, n = 12, wob = 0.14) => {
  const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, k = 1 + (r() - 0.5) * 2 * wob; pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
  g.beginPath(); g.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2);
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  g.closePath();
};
// 종이 결 + 아주 작은 알갱이, 글이 앉는 자리에 은은한 막
function finish(g, W, H, r, veil, amt = 0.045) {
  g.save(); g.globalAlpha = amt; for (let y = 0; y < H; y += 4) { g.fillStyle = r() > 0.5 ? '#fff' : '#000'; g.fillRect(0, y, W, 1); } g.restore();
  g.save(); g.globalAlpha = amt * 1.4; const n = Math.round(W * H / 110); for (let i = 0; i < n; i++) { g.fillStyle = r() > 0.5 ? '#fff' : '#000'; g.fillRect(r() * W, r() * H, 1.6, 1.6); } g.restore();
  const sh = g.createLinearGradient(0, H * 0.22, 0, H * 0.7);
  sh.addColorStop(0, `rgba(${veil},0)`); sh.addColorStop(0.4, `rgba(${veil},.3)`); sh.addColorStop(0.7, `rgba(${veil},.3)`); sh.addColorStop(1, `rgba(${veil},0)`);
  g.fillStyle = sh; g.fillRect(0, 0, W, H);
  const bt = g.createLinearGradient(0, H * 0.84, 0, H); // 아래 책 이름 줄이 어두운 그림 위에서도 읽히도록
  bt.addColorStop(0, `rgba(${veil},0)`); bt.addColorStop(0.35, `rgba(${veil},.62)`); bt.addColorStop(1, `rgba(${veil},.72)`);
  g.fillStyle = bt; g.fillRect(0, H * 0.84, W, H * 0.16);
}
const dust = (g, r, W, H, n, color, u) => { for (let i = 0; i < n; i++) { g.fillStyle = color; g.globalAlpha = 0.4 + r() * 0.5; g.beginPath(); g.arc(r() * W, r() * H, (1 + r() * 2.2) * u, 0, 7); g.fill(); } g.globalAlpha = 1; };

export const PAINTS = {
  dusk: { name: '노을 언덕', draw(g, W, H, r) {
    const u = W / 810, box = [0, 0, W, H];
    const sky = g.createLinearGradient(0, 0, 0, H * 0.7); sky.addColorStop(0, '#fcefd2'); sky.addColorStop(0.55, '#f8d3ac'); sky.addColorStop(1, '#f2a98a');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * 0.72, H * 0.5, 0, W * 0.72, H * 0.5, W * 0.6); glow.addColorStop(0, 'rgba(255,244,205,.95)'); glow.addColorStop(1, 'rgba(255,244,205,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    const layers = [['#f2c4a2', 0.6, 60, ['#f8dcc0', '#eab392']], ['#e9a587', 0.68, 70, ['#f2c0a2', '#d98a70']], ['#d98a70', 0.77, 80, ['#e9a587', '#b9645f']], ['#b96a62', 0.88, 70, ['#d98a70', '#8f4a58']]];
    layers.forEach(([c, by, amp, t], i) => {
      paintShape(g, r, () => hill(g, r, W, H, H * by, amp * u, (190 + i * 30) * u, 3), box, c, t, { n: 1100, len: 130 * u, wid: 16 * u, ang: -Math.PI / 2.3 + i * 0.1, alpha: 0.2, edge: 3 * u });
    });
    for (let i = 0; i < 5; i++) { // 둥근 나무
      const x = W * (0.12 + r() * 0.78), y = H * (0.74 + r() * 0.1), s = (36 + r() * 30) * u;
      g.fillStyle = '#7e4553'; g.fillRect(x - 3 * u, y, 6 * u, s * 1.6);
      paintShape(g, r, () => blobPath(g, r, x, y, s * 1.1, s * 1.35), [x - s * 1.2, y - s * 1.4, x + s * 1.2, y + s * 1.4], '#c9705f', ['#e08f78', '#a85563', '#f0b08e'], { n: 160, len: s * 0.9, wid: 7 * u, ang: -Math.PI / 2.4, alpha: 0.35 });
    }
    dust(g, r, W, H, 50, '#fff0b8', u);
    finish(g, W, H, r, '255,236,210');
    return LIGHT;
  } },
  sunroom: { name: '창가 햇살', draw(g, W, H, r) {
    const u = W / 810, box = [0, 0, W, H];
    const wall = g.createLinearGradient(0, 0, W, H * 0.8); wall.addColorStop(0, '#f3dfa0'); wall.addColorStop(1, '#fbf0c4'); g.fillStyle = wall; g.fillRect(0, 0, W, H);
    strokes((g.save(), g), r, box, ['#f7e7b0', '#e8cd88', '#fff6d0'], 700, 150 * u, 26 * u, 0.2, 0.18); g.restore();
    // 창문으로 들어온 빛이 벽에 만든 기울어진 네모와 창살 그림자
    g.save(); g.translate(W * 0.05, H * 0.1); g.transform(1, 0.12, -0.18, 1, 0, 0);
    g.fillStyle = 'rgba(255,248,214,.8)'; g.fillRect(W * 0.22, 0, W * 0.62, H * 0.52);
    g.fillStyle = 'rgba(190,150,70,.22)'; g.fillRect(W * 0.22, H * 0.25, W * 0.62, 16 * u); g.fillRect(W * 0.5, 0, 16 * u, H * 0.52);
    g.restore();
    // 왼쪽 커튼: 세로로 접힌 주름
    const cw = W * 0.2; for (let i = 0; i < 6; i++) { const x = i * cw / 6; paintShape(g, r, () => { g.beginPath(); g.rect(x, 0, cw / 6 + 2, H * 0.86); }, box, i % 2 ? '#e9b98a' : '#f0c79a', ['#d99f70', '#fbd9b0'], { n: 90, len: 160 * u, wid: 10 * u, ang: Math.PI / 2, alpha: 0.28 }); }
    // 바닥 선반과 화분
    paintShape(g, r, () => { g.beginPath(); g.rect(0, H * 0.88, W, H * 0.12); }, box, '#c89462', ['#a87646', '#e0b283'], { n: 300, len: 120 * u, wid: 12 * u, ang: 0.02, alpha: 0.25 });
    const px = W * 0.7, py = H * 0.88;
    g.fillStyle = '#c4604d'; g.beginPath(); g.moveTo(px - 54 * u, py); g.lineTo(px + 54 * u, py); g.lineTo(px + 40 * u, py - 74 * u); g.lineTo(px - 40 * u, py - 74 * u); g.closePath(); g.fill();
    for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.34, l = (120 + r() * 70) * u; g.save(); g.translate(px, py - 74 * u); g.rotate(a); g.fillStyle = i % 2 ? '#6f9a5a' : '#8db56f'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.4, -l * 0.28, l, 0); g.quadraticCurveTo(l * 0.4, l * 0.28, 0, 0); g.fill(); g.restore(); }
    g.save(); g.globalAlpha = 0.1; g.fillStyle = '#6a4a20'; // 잎 그림자
    for (let i = 0; i < 6; i++) { g.save(); g.translate(W * (0.78 + r() * 0.2), H * (0.5 + r() * 0.3)); g.rotate(r() * 6); g.beginPath(); g.ellipse(0, 0, 60 * u, 20 * u, 0, 0, 7); g.fill(); g.restore(); } g.restore();
    dust(g, r, W, H, 40, '#fffbe0', u);
    finish(g, W, H, r, '255,246,214');
    return LIGHT;
  } },
  seawindow: { name: '바다 창', draw(g, W, H, r) {
    const u = W / 810, box = [0, 0, W, H];
    g.fillStyle = '#ecdca4'; g.fillRect(0, 0, W, H); strokes((g.save(), g), r, box, ['#f5e9bd', '#dcc88a', '#fbf2cc'], 900, 140 * u, 22 * u, 0.12, 0.2); g.restore();
    const wx = W * 0.09, wy = H * 0.05, ww = W * 0.82, wh = H * 0.3, rad = 70 * u;
    const win = () => { g.beginPath(); g.moveTo(wx + rad, wy); g.lineTo(wx + ww - rad, wy); g.quadraticCurveTo(wx + ww, wy, wx + ww, wy + rad); g.lineTo(wx + ww, wy + wh); g.lineTo(wx, wy + wh); g.lineTo(wx, wy + rad); g.quadraticCurveTo(wx, wy, wx + rad, wy); g.closePath(); };
    g.save(); win(); g.clip();
    const sky = g.createLinearGradient(0, wy, 0, wy + wh * 0.62); sky.addColorStop(0, '#aecbee'); sky.addColorStop(1, '#e6eff9'); g.fillStyle = sky; g.fillRect(wx, wy, ww, wh);
    for (let i = 0; i < 9; i++) { const cx = wx + ww * (i / 8) + (r() - 0.5) * 60 * u, cy = wy + wh * (0.34 + r() * 0.16); paintShape(g, r, () => blobPath(g, r, cx, cy, (95 + r() * 60) * u, (44 + r() * 20) * u, 10, 0.2), [cx - 160 * u, cy - 70 * u, cx + 160 * u, cy + 70 * u], '#f6f9fd', ['#ffffff', '#cddcf0'], { n: 60, len: 70 * u, wid: 10 * u, ang: 0.1, alpha: 0.4 }); }
    const hy = wy + wh * 0.62; paintShape(g, r, () => { g.beginPath(); g.rect(wx, hy, ww, wh); }, [wx, hy, wx + ww, wy + wh], '#5a86ae', ['#6f9bc0', '#43729c', '#8db3d3'], { n: 380, len: 130 * u, wid: 9 * u, ang: 0.03, alpha: 0.3 });
    g.restore();
    g.strokeStyle = '#c8b06a'; g.lineWidth = 10 * u; win(); g.stroke(); // 창틀
    g.fillStyle = '#4a5a6e'; g.fillRect(wx, wy + wh * 0.5, ww, 8 * u); // 난간 선
    paintShape(g, r, () => { g.beginPath(); g.rect(0, H * 0.7, W, H * 0.3); }, box, '#6b7b4c', ['#556338', '#82925f', '#46532f'], { n: 800, len: 150 * u, wid: 8 * u, ang: Math.PI / 2, alpha: 0.3 });
    paintShape(g, r, () => blobPath(g, r, W * 0.76, H * 0.84, 110 * u, 56 * u, 12, 0.1), [W * 0.6, H * 0.78, W * 0.92, H * 0.9], '#e8934f', ['#f3b37a', '#c9733a'], { n: 120, len: 60 * u, wid: 9 * u, ang: 0.4, alpha: 0.4 }); // 방석
    finish(g, W, H, r, '255,244,210');
    return LIGHT;
  } },
  mist: { name: '안개 숲', draw(g, W, H, r) {
    const u = W / 810, box = [0, 0, W, H];
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#eef2e4'); sky.addColorStop(0.6, '#cfdcc9'); sky.addColorStop(1, '#a9c1b0'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,248,220,.7)'; g.beginPath(); g.arc(W * 0.7, H * 0.16, 70 * u, 0, 7); g.fill();
    const layers = [['#c6d6c3', 0.5, 50, 0.85], ['#a9c1b0', 0.6, 60, 0.9], ['#86a898', 0.7, 70, 0.95], ['#5f8a78', 0.82, 60, 1]];
    layers.forEach(([c, by, amp, al], i) => { g.save(); g.globalAlpha = al; paintShape(g, r, () => hill(g, r, W, H, H * by, amp * u, (170 + i * 35) * u, 2), box, c, [mixc(c, '#ffffff', 0.35), mixc(c, '#1f4a3c', 0.3)], { n: 900, len: 120 * u, wid: 16 * u, ang: -Math.PI / 2.1, alpha: 0.2 }); g.restore();
      const m = g.createLinearGradient(0, H * by - 90 * u, 0, H * by + 30 * u); m.addColorStop(0, 'rgba(244,248,236,0)'); m.addColorStop(1, 'rgba(244,248,236,.5)'); g.fillStyle = m; g.fillRect(0, H * by - 90 * u, W, 120 * u); });
    const pine = (x, y, s) => { g.fillStyle = '#6a4a3a'; g.fillRect(x - 3 * u, y - s * 0.1, 6 * u, s * 0.25); for (let k = 0; k < 4; k++) { const w = s * (0.34 + k * 0.1), t = y - s * (0.95 - k * 0.22); g.fillStyle = k % 2 ? '#2f5a4a' : '#3b6b57'; g.beginPath(); g.moveTo(x, t - s * 0.25); g.lineTo(x + w, t + s * 0.2); g.lineTo(x - w, t + s * 0.2); g.closePath(); g.fill(); } };
    [[0.08, 0.9, 260], [0.2, 0.93, 200], [0.9, 0.9, 280], [0.78, 0.94, 190]].forEach(([x, y, s]) => pine(W * x, H * y, s * u));
    dust(g, r, W, H, 36, '#fffbe8', u);
    finish(g, W, H, r, '240,246,232');
    return { ...LIGHT, ink: '#24352c', sub: 'rgba(36,53,44,.74)' };
  } },
};

// 처음 만든 시안에서 고른 두 장: 수채 번짐, 종이 오리기
const AGRAIN = (g, r, W, H, amt = 0.05) => finish(g, W, H, r, '255,245,225', amt);
PAINTS.wash = { name: '수채 번짐', app: true, draw(g, W, H, r) {
  const u = W / 810;
  g.fillStyle = '#f6efe3'; g.fillRect(0, 0, W, H);
  const cols = [['255,176,150', 0.5], ['168,205,190', 0.5], ['150,190,225', 0.45], ['255,214,140', 0.45], ['205,170,215', 0.4]];
  for (let i = 0; i < 9; i++) {
    const [c, al] = cols[i % cols.length], x = r() * W, y = r() * H, R = (170 + r() * 230) * u;
    g.save(); g.globalCompositeOperation = 'multiply';
    const gr = g.createRadialGradient(x, y, R * 0.1, x, y, R); gr.addColorStop(0, `rgba(${c},${al})`); gr.addColorStop(0.85, `rgba(${c},${al * 0.75})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; blobPath(g, r, x, y, R, R * (0.7 + r() * 0.4), 16, 0.22); g.fill();
    g.strokeStyle = `rgba(${c},${al * 0.6})`; g.lineWidth = 3 * u; g.stroke(); g.restore();
  }
  for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(120,100,80,${0.03 + r() * 0.05})`; g.fillRect(r() * W, r() * H, (1 + r() * 2) * u, (8 + r() * 24) * u); }
  AGRAIN(g, r, W, H, 0.05);
  return { ...LIGHT, ink: '#2c3a40', sub: 'rgba(44,58,64,.74)' };
} };
PAINTS.papercut = { name: '종이 오리기', app: true, draw(g, W, H, r) {
  const u = W / 810;
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#f7dcc0'); bg.addColorStop(0.6, '#f0b99a'); bg.addColorStop(1, '#e6937f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff4dc'; g.beginPath(); g.arc(W * 0.7, H * 0.18, 88 * u, 0, 7); g.fill();
  const layers = [['#d98772', H * 0.64, 55], ['#b5606a', H * 0.72, 62], ['#7d4764', H * 0.81, 70], ['#472d52', H * 0.9, 58]];
  layers.forEach(([c, y, amp0], i) => {
    const amp = amp0 * u;
    g.save(); g.shadowColor = 'rgba(40,10,30,.35)'; g.shadowBlur = 22 * u; g.shadowOffsetY = -6 * u; g.fillStyle = c;
    g.beginPath(); g.moveTo(0, H); g.lineTo(0, y);
    const ph = r() * 6, fr = (160 + i * 40 + r() * 60) * u;
    for (let x = 0; x <= W; x += 12) g.lineTo(x, y - Math.sin(x / fr + ph) * amp * 0.5 - Math.sin(x / (fr * 0.43) + ph * 2) * amp * 0.2);
    g.lineTo(W, H); g.closePath(); g.fill(); g.restore();
  });
  for (let i = 0; i < 24; i++) { g.fillStyle = 'rgba(255,244,220,.65)'; g.beginPath(); g.arc(r() * W, r() * H * 0.5, (1.5 + r() * 3.5) * u, 0, 7); g.fill(); }
  AGRAIN(g, r, W, H, 0.06);
  return { ...LIGHT, ink: '#3b2430', sub: 'rgba(59,36,48,.74)' };
} };
for (const k of ['dusk', 'sunroom', 'mist']) PAINTS[k].app = true;
export const PAINT_IDS = Object.keys(PAINTS);
