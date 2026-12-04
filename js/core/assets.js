// 이미지 에셋 레지스트리
// 프로젝트에는 메타데이터(크기·형식)만 저장하고, 실제 Blob은 여기서 관리한다.
// (7단계에서 IndexedDB 영구 저장이 이 모듈에 연결된다.)
import { uid } from '../util.js';

const blobs = new Map(); // id -> { blob, url }
const hooks = { onAdd: null };

export function setAssetHooks(h) { Object.assign(hooks, h); }

export function loadImageSize(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = rej;
    img.src = url;
  });
}

// 파일/Blob을 등록하고 { id, meta } 반환
export async function addBlob(blob, name = '') {
  const id = uid('img');
  const url = URL.createObjectURL(blob);
  let size;
  try { size = await loadImageSize(url); } catch (e) { URL.revokeObjectURL(url); throw new Error('이미지를 읽을 수 없습니다'); }
  blobs.set(id, { blob, url });
  const meta = { id, mime: blob.type || 'image/png', w: size.w, h: size.h, name, trim: await computeTrim(url, size) };
  if (hooks.onAdd) await hooks.onAdd(id, blob, meta);
  return meta;
}

export function registerBlob(id, blob) {
  if (blobs.has(id)) return;
  blobs.set(id, { blob, url: URL.createObjectURL(blob) });
}

export const assetUrl = (id) => blobs.get(id)?.url || '';
export const assetBlob = (id) => blobs.get(id)?.blob || null;
export const hasAsset = (id) => blobs.has(id);
export const allAssetIds = () => [...blobs.keys()];

export function pickFile(accept = 'image/*', multiple = false) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = () => resolve(multiple ? [...inp.files] : inp.files[0] || null);
    inp.click();
  });
}

// 투명 여백 감지: 그림이 실제로 있는 영역(0~1 비율). 여백이 거의 없으면 null
export async function computeTrim(url, size) {
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const W0 = size?.w || img.naturalWidth, H0 = size?.h || img.naturalHeight;
    const k = Math.min(1, 512 / Math.max(W0, H0));
    const w = Math.max(1, Math.round(W0 * k)), hh = Math.max(1, Math.round(H0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = hh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, hh);
    const d = ctx.getImageData(0, 0, w, hh).data;
    let x0 = w, y0 = hh, x1 = -1, y1 = -1;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null; // 완전히 투명
    // 가장자리가 잘리지 않게 1px 여유
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(hh - 1, y1 + 1);
    const t = { x: x0 / w, y: y0 / hh, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / hh };
    if (t.w > 0.97 && t.h > 0.97) return null;
    return { x: +t.x.toFixed(4), y: +t.y.toFixed(4), w: +t.w.toFixed(4), h: +t.h.toFixed(4) };
  } catch { return null; }
}

// 화면에 쓰는 영역: 사용자가 자른 영역 > 자동 감지한 투명 여백 제외 영역 > 전체
export function effectiveCrop(project, image) {
  if (!image) return null;
  if (image.crop && image.crop.w > 0 && image.crop.h > 0) return image.crop;
  if (project?.design?.autoTrim === false || image.noTrim) return null;
  return project?.assets?.[image.assetId]?.trim || null;
}
