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

const MAX_SIDE = 2400; // 이보다 큰 사진은 줄여서 보관 (외관표·4배 내보내기에도 충분한 크기)

// 너무 큰 사진(폰 카메라 원본 등)은 줄여서 업로드·저장·표시를 빠르게. 투명 PNG는 PNG로 유지
async function shrinkIfLarge(blob, url, size) {
  if (Math.max(size.w, size.h) <= MAX_SIDE) return null;
  const k = MAX_SIDE / Math.max(size.w, size.h);
  const w = Math.round(size.w * k), hh = Math.round(size.h * k);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, hh);
  const png = /png|gif|webp/i.test(blob.type);
  const out = await new Promise((res) => c.toBlob(res, png ? 'image/png' : 'image/jpeg', 0.92));
  return out ? { blob: out, w, h: hh } : null;
}

// 파일/Blob을 등록하고 메타데이터 반환 (저장소 보관은 뒤에서 따로 진행 → 화면에는 바로 반영)
export async function addBlob(blob, name = '') {
  const id = uid('img');
  let url = URL.createObjectURL(blob);
  let size;
  try { size = await loadImageSize(url); } catch (e) { URL.revokeObjectURL(url); throw new Error('이미지를 읽을 수 없습니다 (지원하지 않는 형식일 수 있습니다)'); }
  try {
    const small = await shrinkIfLarge(blob, url, size);
    if (small) { URL.revokeObjectURL(url); blob = small.blob; url = URL.createObjectURL(blob); size = { w: small.w, h: small.h }; }
  } catch { /* 줄이기 실패 시 원본 사용 */ }
  blobs.set(id, { blob, url });
  const meta = { id, mime: blob.type || 'image/png', w: size.w, h: size.h, name, trim: await computeTrim(url, size) };
  if (hooks.onAdd) Promise.resolve(hooks.onAdd(id, blob, meta)).catch(() => {});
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

// 파일 선택: 입력 요소를 문서에 붙여 둔 채로 열어야 아이폰·아이패드에서 선택 결과가 빠짐없이 전달됨
export function pickFile(accept = 'image/*', multiple = false) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.style.cssText = 'position:fixed;left:-1000px;top:0;width:1px;height:1px;opacity:0;';
    document.body.append(inp);
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); setTimeout(() => inp.remove(), 1000); };
    inp.addEventListener('change', () => finish(multiple ? [...inp.files] : inp.files[0] || null));
    inp.addEventListener('cancel', () => finish(multiple ? [] : null));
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
