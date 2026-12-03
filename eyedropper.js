// 업로드한 일러스트에서 색 추출: 스포이드(클릭) + 주요 색 자동 추출
import { h, toast } from '../util.js';
import { modal } from '../ui/widgets.js';
import { assetUrl } from '../core/assets.js';

const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

// 프로젝트에서 쓰이는 이미지 목록 (최근 것 먼저)
function projectImages(project) {
  return Object.values(project.assets || {}).filter((a) => assetUrl(a.id)).reverse();
}

// 스포이드 모달: 이미지를 클릭해 색을 고르면 onPick(hex) 호출. multiple이면 여러 번 고를 수 있음.
export function openEyedropper(project, { onPick, multiple = false, title = '이미지에서 색 추출' } = {}) {
  const imgs = projectImages(project);
  if (!imgs.length) { toast('먼저 이미지를 올려 주세요 (전신·두상·토큰 등)'); return; }
  let current = imgs[0].id;
  const canvas = h('canvas', { class: 'ed-canvas' });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const lens = h('div', { class: 'ed-lens' });
  const info = h('div', { class: 'ed-info' }, '이미지 위를 눌러 색을 고르세요');
  const picked = h('div', { class: 'ed-picked' });
  const thumbs = h('div', { class: 'ed-thumbs' });
  const wrap = h('div', { class: 'ed-wrap' }, canvas, lens);

  async function show(id) {
    current = id;
    thumbs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    const img = await loadImg(assetUrl(id));
    const max = 1400;
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  const sample = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * canvas.width);
    const y = Math.floor((e.clientY - r.top) / r.height * canvas.height);
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
    // 3×3 평균으로 노이즈 완화
    const d = ctx.getImageData(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3).data;
    let R = 0, G = 0, B = 0, A = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 20) continue; R += d[i]; G += d[i + 1]; B += d[i + 2]; A += d[i + 3]; n++; }
    if (!n) return { transparent: true, px: e.clientX - r.left, py: e.clientY - r.top };
    return { color: hex(Math.round(R / n), Math.round(G / n), Math.round(B / n)), px: e.clientX - r.left, py: e.clientY - r.top };
  };
  canvas.addEventListener('pointermove', (e) => {
    const s = sample(e);
    if (!s) { lens.style.display = 'none'; return; }
    lens.style.display = 'block';
    lens.style.left = s.px + canvas.offsetLeft + 'px'; lens.style.top = s.py + canvas.offsetTop + 'px';
    lens.style.background = s.color || 'transparent';
    info.textContent = s.color ? s.color.toUpperCase() : '투명한 부분';
  });
  canvas.addEventListener('pointerleave', () => { lens.style.display = 'none'; });
  canvas.addEventListener('click', (e) => {
    const s = sample(e);
    if (!s?.color) return;
    onPick(s.color);
    picked.append(h('span', { class: 'ed-chip', style: { background: s.color }, title: s.color }));
    if (!multiple) dlg.close();
    else toast(`${s.color.toUpperCase()} 추가`);
  });
  for (const a of imgs) {
    thumbs.append(h('button', { type: 'button', dataset: { id: a.id }, onclick: () => show(a.id) }, h('img', { src: assetUrl(a.id), alt: '' })));
  }
  const native = 'EyeDropper' in window ? h('button', { class: 'btn', onclick: async () => {
    try { const r = await new window.EyeDropper().open(); onPick(r.sRGBHex); if (!multiple) dlg.close(); } catch (e) { /* 취소 또는 미지원 */ }
  } }, '화면 어디서나 고르기') : null;
  const dlg = modal(title, h('div', { class: 'ed' }, thumbs, wrap, h('div', { class: 'row', style: { marginTop: '8px' } }, info, h('span', { class: 'grow' }), picked)), {
    wide: true,
    footer: [native, h('button', { class: 'btn on', onclick: () => dlg.close() }, '완료')].filter(Boolean),
  });
  show(current);
  return dlg;
}

// 이미지의 주요 색 자동 추출 (투명·거의 흰색 제외, 비슷한 색은 합침)
export async function extractPalette(assetId, count = 6) {
  const img = await loadImg(assetUrl(assetId));
  const c = document.createElement('canvas');
  const k = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (r > 245 && g > 245 && b > 245) continue;
    const key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
    const e = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(key, e);
  }
  const list = [...buckets.values()].map((e) => ({ n: e.n, r: e.r / e.n, g: e.g / e.n, b: e.b / e.n })).sort((a, b) => b.n - a.n);
  const out = [];
  for (const e of list) {
    if (out.some((o) => Math.hypot(o.r - e.r, o.g - e.g, o.b - e.b) < 48)) continue;
    out.push(e);
    if (out.length >= count) break;
  }
  return out.map((e) => hex(Math.round(e.r), Math.round(e.g), Math.round(e.b)));
}
