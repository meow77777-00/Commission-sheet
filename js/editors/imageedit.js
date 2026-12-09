// 이미지 자르기·조정 편집기 (모달)
// - 자르기: 원본은 그대로 두고 자르기 영역(정규화 좌표)만 저장 → 언제든 되돌릴 수 있음
// - 회전·반전·밝기·대비·채도: '적용' 시 새 이미지로 만들어 저장 (원본 에셋은 실행 취소용으로 유지)
// - 고정 비율 칸(두상 등)은 칸 비율로 자르기 비율이 잠김
import { h, toast, clamp } from '../util.js';
import { modal, rangeInput } from '../ui/widgets.js';
import { assetUrl, addBlob } from '../core/assets.js';
import { regionKeys } from '../core/schema.js';

const RATIOS = [['free', '자유'], ['orig', '원본'], ['1', '1:1'], ['0.8', '4:5'], ['0.75', '3:4'], ['0.6667', '2:3'], ['1.7778', '16:9']];

function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

// 모듈·노드에서 편집할 이미지 위치를 찾음
export function imageTarget(project, moduleId, nodeId) {
  for (const k of regionKeys(project)) {
    const m = project.regions[k].modules.find((x) => x.id === moduleId);
    if (!m) continue;
    const find = (p) => p.regions[k].modules.find((x) => x.id === moduleId);
    if (m.type === 'headshots') {
      const idx = nodeId && nodeId.includes(':') ? +nodeId.split(':').pop() : m.data.images.findIndex((im) => im.assetId);
      if (idx < 0) return null;
      const fit = m.data.fit || 'cover';
      return { locate: (p) => find(p).data.images[idx], lockRatio: fit === 'cover' ? (m.data.slotRatio || 1) : null, label: `두상 ${idx + 1}` };
    }
    if (['fullbody', 'token', 'pairIllust'].includes(m.type) || (m.type === 'custom' && m.data.kind === 'image')) {
      return { locate: (p) => find(p).data.image, lockRatio: null, label: '' };
    }
  }
  return null;
}

export async function openImageEditor(store, { locate, lockRatio = null, title = '이미지 자르기·조정' }) {
  const ref0 = locate(store.project);
  if (!ref0?.assetId) { toast('먼저 이미지를 올려 주세요'); return; }
  const meta0 = store.project.assets[ref0.assetId];
  let img;
  try { img = await loadImg(assetUrl(ref0.assetId)); } catch (e) { toast('이미지를 불러오지 못했습니다'); return; }

  // 상태
  const st = { rot: 0, flipX: false, flipY: false, b: 100, c: 100, s: 100 };
  let ratio = lockRatio ? String(lockRatio) : 'free';
  let crop = ref0.crop ? { ...ref0.crop } : { x: 0, y: 0, w: 1, h: 1 };

  const tW = () => (st.rot % 180 ? img.naturalHeight : img.naturalWidth);
  const tH = () => (st.rot % 180 ? img.naturalWidth : img.naturalHeight);
  const ratioVal = () => (ratio === 'free' ? null : ratio === 'orig' ? tW() / tH() : +ratio);

  // 변환된 이미지를 캔버스에 그림
  function drawTransformed(canvas, scale) {
    const w = Math.round(tW() * scale), hh = Math.round(tH() * scale);
    canvas.width = w; canvas.height = hh;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, hh);
    ctx.save();
    ctx.filter = `brightness(${st.b}%) contrast(${st.c}%) saturate(${st.s}%)`;
    ctx.translate(w / 2, hh / 2);
    ctx.rotate(st.rot * Math.PI / 180);
    ctx.scale(st.flipX ? -1 : 1, st.flipY ? -1 : 1);
    const iw = img.naturalWidth * scale, ih = img.naturalHeight * scale;
    ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }

  // ---------- UI ----------
  const view = h('canvas', { class: 'ie-canvas' });
  const box = h('div', { class: 'ie-box' }, ...['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((c) => h('div', { class: 'ie-h ie-' + c, dataset: { h: c } })), h('div', { class: 'ie-grid' }));
  const stage = h('div', { class: 'ie-stage' }, view, box);
  const stageWrap = h('div', { class: 'ie-wrap' }, stage);
  const info = h('span', { class: 'hint', style: { margin: 0 } });

  function fitCropToRatio(center = true) {
    const r = ratioVal();
    if (!r) return;
    // 정규화 좌표에서의 비율 = r * tH / tW
    const nr = r * tH() / tW();
    let w = crop.w, hh = crop.h;
    if (w / hh > nr) w = hh * nr; else hh = w / nr;
    if (w > 1) { w = 1; hh = w / nr; }
    if (hh > 1) { hh = 1; w = hh * nr; }
    const cx = crop.x + crop.w / 2, cy = crop.y + crop.h / 2;
    crop = { w, h: hh, x: clamp(center ? cx - w / 2 : crop.x, 0, 1 - w), y: clamp(center ? cy - hh / 2 : crop.y, 0, 1 - hh) };
  }
  function maxCrop() { crop = { x: 0, y: 0, w: 1, h: 1 }; fitCropToRatio(); }

  function render() {
    const maxW = Math.min(stageWrap.clientWidth - 24 || 800, 1000), maxH = Math.min(window.innerHeight * 0.58, 720);
    const scale = Math.min(maxW / tW(), maxH / tH(), 1);
    drawTransformed(view, scale);
    view.style.width = view.width + 'px'; view.style.height = view.height + 'px';
    placeBox();
  }
  function placeBox() {
    const W = view.width, H = view.height;
    Object.assign(box.style, { left: crop.x * W + 'px', top: crop.y * H + 'px', width: crop.w * W + 'px', height: crop.h * H + 'px' });
    const pw = Math.round(crop.w * tW()), ph = Math.round(crop.h * tH());
    info.textContent = `자른 크기 ${pw}×${ph}px` + (lockRatio ? ' · 칸 비율에 고정됨' : '');
  }

  // 자르기 상자 드래그
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    const hd = e.target.closest('[data-h]');
    if (!hd && !e.target.closest('.ie-box')) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    drag = { mode: hd ? hd.dataset.h : 'move', sx: e.clientX, sy: e.clientY, c0: { ...crop } };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / view.width, dy = (e.clientY - drag.sy) / view.height;
    const c0 = drag.c0, m = drag.mode, MIN = 0.03;
    if (m === 'move') {
      crop = { ...c0, x: clamp(c0.x + dx, 0, 1 - c0.w), y: clamp(c0.y + dy, 0, 1 - c0.h) };
    } else {
      let x0 = c0.x, y0 = c0.y, x1 = c0.x + c0.w, y1 = c0.y + c0.h;
      if (m.includes('w')) x0 = clamp(x0 + dx, 0, x1 - MIN);
      if (m.includes('e')) x1 = clamp(x1 + dx, x0 + MIN, 1);
      if (m.includes('n')) y0 = clamp(y0 + dy, 0, y1 - MIN);
      if (m.includes('s')) y1 = clamp(y1 + dy, y0 + MIN, 1);
      const r = ratioVal();
      if (r) {
        // 비율 고정: 움직인 축 기준으로 다른 축을 맞춤 (반대편 모서리 고정)
        const nr = r * tH() / tW();
        let w = x1 - x0, hh = y1 - y0;
        if (m === 'n' || m === 's') w = hh * nr; else hh = w / nr;
        if (m.includes('w')) x0 = x1 - w; else x1 = x0 + w;
        if (m.includes('n')) y0 = y1 - hh; else y1 = y0 + hh;
        if (m === 'n' || m === 's') { const cx = c0.x + c0.w / 2; x0 = cx - w / 2; x1 = cx + w / 2; }
        if (m === 'e' || m === 'w') { const cy = c0.y + c0.h / 2; y0 = cy - hh / 2; y1 = cy + hh / 2; }
        if (x0 < 0 || y0 < 0 || x1 > 1 || y1 > 1) return; // 경계를 넘으면 무시
      }
      crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    placeBox();
  });
  const end = () => { drag = null; };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  const ratioSeg = h('div', { class: 'seg' }, RATIOS.map(([v, l]) => {
    const b = h('button', { type: 'button', class: ratio === v ? 'on' : '', disabled: !!lockRatio && v !== String(lockRatio) }, l);
    b.onclick = () => { if (lockRatio) return; ratio = v; ratioSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); fitCropToRatio(); placeBox(); };
    return b;
  }));
  if (lockRatio && !RATIOS.some(([v]) => v === String(lockRatio))) ratioSeg.prepend(h('button', { class: 'on', type: 'button' }, `칸 비율 ${lockRatio}`));
  const tbtn = (label, fn) => h('button', { type: 'button', class: 'btn', onclick: () => { fn(); render(); } }, label);
  const rotate = (d) => { st.rot = (st.rot + d + 360) % 360; maxCrop(); };
  const sliders = h('div', { class: 'ie-adj' },
    h('label', {}, '밝기', rangeInput(st.b, { min: 30, max: 180 }, (v) => { st.b = v; render(); })),
    h('label', {}, '대비', rangeInput(st.c, { min: 30, max: 180 }, (v) => { st.c = v; render(); })),
    h('label', {}, '채도', rangeInput(st.s, { min: 0, max: 200 }, (v) => { st.s = v; render(); })));

  const body = h('div', { class: 'ie' },
    h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px', marginBottom: '8px' } },
      h('span', { class: 'flabel' }, '자르기 비율'), ratioSeg,
      h('span', { class: 'grow' }),
      tbtn('⟲ 90°', () => rotate(-90)), tbtn('⟳ 90°', () => rotate(90)),
      tbtn('좌우 반전', () => { st.flipX = !st.flipX; crop = { ...crop, x: 1 - crop.x - crop.w }; }),
      tbtn('상하 반전', () => { st.flipY = !st.flipY; crop = { ...crop, y: 1 - crop.y - crop.h }; })),
    stageWrap,
    h('div', { class: 'row', style: { marginTop: '8px', flexWrap: 'wrap', gap: '10px' } }, info, h('span', { class: 'grow' }), sliders),
    h('div', { class: 'hint' }, '상자를 끌어 위치를, 모서리·가장자리를 끌어 크기를 조절합니다. 자르기는 원본을 지우지 않아 언제든 되돌릴 수 있습니다.'),
  );

  const apply = async () => {
    const changed = st.rot || st.flipX || st.flipY || st.b !== 100 || st.c !== 100 || st.s !== 100;
    const full = crop.w > 0.999 && crop.h > 0.999;
    const finalCrop = full ? null : { x: +crop.x.toFixed(5), y: +crop.y.toFixed(5), w: +crop.w.toFixed(5), h: +crop.h.toFixed(5) };
    let newMeta = null;
    if (changed) {
      // 보정 내용을 원본 해상도로 구워 새 이미지 생성 (투명 배경 유지)
      const maxSide = 8192;
      const scale = Math.min(1, maxSide / Math.max(tW(), tH()));
      const c = document.createElement('canvas');
      drawTransformed(c, scale);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      if (!blob) { toast('이미지를 만들지 못했습니다'); return; }
      try { newMeta = await addBlob(blob, (meta0?.name || 'image').replace(/\.[^.]+$/, '') + '-edit.png'); } catch (e) { toast(e.message); return; }
    }
    store.update((p) => {
      if (newMeta) p.assets[newMeta.id] = newMeta;
      const im = locate(p);
      if (!im) return;
      if (newMeta) im.assetId = newMeta.id;
      im.crop = finalCrop;
    }, { label: 'struct' });
    dlg.close();
    toast(changed ? '보정과 자르기를 적용했습니다' : finalCrop ? '자르기를 적용했습니다' : '자르기를 해제했습니다');
  };

  const dlg = modal(title, body, {
    wide: true,
    footer: [
      h('button', { class: 'btn', style: { marginRight: 'auto' }, onclick: () => { st.rot = 0; st.flipX = st.flipY = false; st.b = st.c = st.s = 100; sliders.querySelectorAll('input').forEach((i) => { i.value = i.type === 'range' || i.type === 'number' ? (i.closest('label').textContent.startsWith('채도') ? 100 : 100) : i.value; }); maxCrop(); render(); } }, '원래대로'),
      h('button', { class: 'btn', onclick: () => dlg.close() }, '취소'),
      h('button', { class: 'btn on', onclick: apply }, '적용'),
    ],
  });
  if (lockRatio && !ref0.crop) { crop = { x: 0, y: 0, w: 1, h: 1 }; fitCropToRatio(); }
  requestAnimationFrame(render);
  const ro = new ResizeObserver(() => render());
  ro.observe(stageWrap);
  return dlg;
}
