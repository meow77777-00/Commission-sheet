// 직접 그리기 편집기 (모달) — 표정 칸 등 정사각형 칸에 손으로 그림
// - 펜/지우개, 색(빠른 색 + 직접 선택), 굵기, 애플펜슬 필압, 실행 취소/다시 실행, 전체 지우기
// - 기존 사진·그림 위에 이어 그릴 수 있음 (저장 시 한 장의 투명 PNG로 합쳐 새 이미지로 저장)
import { h, toast, clamp } from '../util.js';
import { modal, colorInput, rangeInput, seg } from '../ui/widgets.js';
import { assetUrl, addBlob } from '../core/assets.js';

const SIZE = 800; // 저장 해상도 (정사각형)

function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

// base: { assetId, crop } | null, swatches: 빠른 색 목록, bg: 칸 배경색(미리보기용)
export async function openDrawEditor({ title = '직접 그리기', base = null, swatches = [], bg = null, onSave }) {
  const canvas = h('canvas', { class: 'dr-canvas', width: SIZE, height: SIZE });
  const ctx = canvas.getContext('2d');
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // 기존 이미지를 칸 채우기 방식으로 바탕에 그림 (자르기 영역이 있으면 그 부분)
  if (base?.assetId && assetUrl(base.assetId)) {
    try {
      const img = await loadImg(assetUrl(base.assetId));
      const W = img.naturalWidth, H = img.naturalHeight;
      const c = base.crop && base.crop.w > 0 ? base.crop : null;
      let sx = c ? c.x * W : 0, sy = c ? c.y * H : 0, sw = c ? c.w * W : W, sh = c ? c.h * H : H;
      // 정사각형 칸에 가운데 맞춰 채우기
      if (sw > sh) { sx += (sw - sh) / 2; sw = sh; } else if (sh > sw) { sy += (sh - sw) / 2; sh = sw; }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, SIZE, SIZE);
    } catch { toast('기존 이미지를 불러오지 못해 빈 칸에서 시작합니다'); }
  }

  const st = { tool: 'pen', color: swatches[0] || '#333333', width: 10 };
  const undo = [], redo = [];
  const snap = () => ctx.getImageData(0, 0, SIZE, SIZE);
  const pushUndo = () => { undo.push(snap()); if (undo.length > 40) undo.shift(); redo.length = 0; syncBtns(); };

  // 입력 → 캔버스 좌표
  const pt = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * SIZE / r.width, y: (e.clientY - r.top) * SIZE / r.height, p: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5 };
  };
  let drawing = null; // { id, last }
  const scale = () => SIZE / canvas.getBoundingClientRect().width;
  const seg2 = (a, b) => {
    const w = st.width * scale() * (0.45 + 1.1 * b.p) ;
    ctx.save();
    ctx.globalCompositeOperation = st.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = st.color; ctx.lineWidth = Math.max(0.5, w);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.restore();
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (drawing) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pushUndo();
    const p = pt(e);
    drawing = { id: e.pointerId, last: p };
    seg2(p, { ...p, x: p.x + 0.01 }); // 점 찍기
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing || e.pointerId !== drawing.id) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) { const p = pt(ev); seg2(drawing.last, p); drawing.last = p; }
  });
  const end = (e) => { if (drawing && e.pointerId === drawing.id) drawing = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // 도구 막대
  const undoBtn = h('button', { class: 'btn small', onclick: () => { if (!undo.length) return; redo.push(snap()); ctx.putImageData(undo.pop(), 0, 0); syncBtns(); } }, '↶ 실행 취소');
  const redoBtn = h('button', { class: 'btn small', onclick: () => { if (!redo.length) return; undo.push(snap()); ctx.putImageData(redo.pop(), 0, 0); syncBtns(); } }, '↷ 다시 실행');
  function syncBtns() { undoBtn.disabled = !undo.length; redoBtn.disabled = !redo.length; }
  syncBtns();

  const quick = h('div', { class: 'dr-swatches' });
  const colorBox = h('div', { class: 'grow' });
  const drawColors = () => {
    const list = [...new Set([...swatches, '#333333', '#ffffff', '#e0506a', '#4a78c2'].map((c) => c.toLowerCase()))].slice(0, 12);
    quick.replaceChildren(...list.map((c) => h('button', { type: 'button', class: 'dr-sw' + (st.color.toLowerCase() === c && st.tool === 'pen' ? ' on' : ''), style: { background: c }, title: c, onclick: () => { st.color = c; st.tool = 'pen'; drawTools(); drawColors(); drawPicker(); } })));
  };
  const drawPicker = () => colorBox.replaceChildren(colorInput(st.color, (v) => { if (v) { st.color = v; st.tool = 'pen'; drawTools(); drawColors(); } }));
  const toolBox = h('div', {});
  const drawTools = () => toolBox.replaceChildren(seg(st.tool, [['pen', '펜'], ['eraser', '지우개']], (v) => { st.tool = v; drawColors(); }));
  drawTools(); drawColors(); drawPicker();

  const stage = h('div', { class: 'dr-stage' }, canvas);
  if (bg) stage.style.background = bg;
  const body = h('div', { class: 'dr' },
    stage,
    h('div', { class: 'dr-tools' },
      h('div', { class: 'row' }, toolBox, h('span', { class: 'grow' }), undoBtn, redoBtn),
      h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', { class: 'flabel', style: { flex: 'none' } }, '색'), colorBox),
      quick,
      h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', { class: 'flabel', style: { flex: 'none' } }, '굵기'),
        h('div', { class: 'grow' }, rangeInput(st.width, { min: 1, max: 60 }, (v) => { st.width = clamp(+v || 1, 1, 60); }))),
      h('div', { class: 'hint' }, '손가락이나 애플펜슬로 그리세요. 펜슬은 누르는 힘에 따라 굵기가 바뀝니다. 바탕은 투명하게 저장됩니다.')));

  const save = async () => {
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) { toast('그림을 저장하지 못했습니다'); return; }
    let meta;
    try { meta = await addBlob(blob, 'drawing.png'); } catch (e) { toast(e.message); return; }
    dlg.close();
    onSave?.(meta);
  };
  const dlg = modal(title, body, {
    wide: true,
    footer: [
      h('button', { class: 'btn', style: { marginRight: 'auto' }, onclick: () => { pushUndo(); ctx.clearRect(0, 0, SIZE, SIZE); } }, '전체 지우기'),
      h('button', { class: 'btn', onclick: () => dlg.close() }, '취소'),
      h('button', { class: 'btn on', onclick: save }, '저장'),
    ],
  });
  return dlg;
}
