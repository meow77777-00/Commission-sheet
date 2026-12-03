// 사용자 폰트 파일(.ttf/.otf/.woff/.woff2) 등록
// 프로젝트에는 { id, family, assetId, mime }만 저장하고, 파일 Blob은 에셋 저장소에 보관한다.
import { uid, toast } from '../util.js';
import { registerBlob, assetBlob } from './assets.js';

const loaded = new Set();
const hooks = { onAdd: null };
export function setFontHooks(h) { Object.assign(hooks, h); }

export async function activateFont(font) {
  if (loaded.has(font.id)) return true;
  const blob = assetBlob(font.assetId);
  if (!blob) return false;
  try {
    const face = new FontFace(font.family, await blob.arrayBuffer());
    await face.load();
    document.fonts.add(face);
    loaded.add(font.id);
    return true;
  } catch (e) {
    console.warn('font load failed', e);
    return false;
  }
}

export async function addFontFile(file) {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) { toast('ttf, otf, woff, woff2 파일만 쓸 수 있습니다'); return null; }
  const id = uid('font');
  const assetId = uid('fontfile');
  registerBlob(assetId, file);
  const family = 'UF ' + file.name.replace(/\.[^.]+$/, '').replace(/["\\]/g, '').slice(0, 40);
  const font = { id, family, assetId, mime: file.type || 'font/' + file.name.split('.').pop().toLowerCase(), name: file.name };
  if (!(await activateFont(font))) { toast('폰트 파일을 읽을 수 없습니다'); return null; }
  if (hooks.onAdd) await hooks.onAdd(assetId, file, font);
  return font;
}

export async function activateProjectFonts(project) {
  const res = await Promise.all((project.fonts || []).map(activateFont));
  return res.some(Boolean);
}
