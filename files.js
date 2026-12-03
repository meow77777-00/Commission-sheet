// 프로젝트 파일(.json) 저장·불러오기, 다운로드, 템플릿 변환
import { assetBlob, registerBlob, hasAsset } from '../core/assets.js';
import { MODULE_TYPES, defaultLayout, SCHEMA_VERSION } from '../core/schema.js';
import { uid, deepClone, toast } from '../util.js';

export const FILE_FORMAT = 'appearance-sheet-project';

export const blobToDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob);
});
export async function dataURLToBlob(url) { return (await fetch(url)).blob(); }

// 파일 내려받기: 아티팩트 안에서는 downloads 기능, 그 밖에서는 일반 다운로드 링크
let dlNs;
async function downloadsNs() {
  if (dlNs !== undefined) return dlNs;
  try { dlNs = window.claude?.use ? await window.claude.use('downloads') : null; } catch { dlNs = null; }
  return dlNs;
}
// 페이지 로드 직후 미리 준비 (클릭 시점에 바로 쓸 수 있게)
setTimeout(() => { downloadsNs(); }, 0);

export async function saveFile(filename, blob) {
  const ns = await downloadsNs();
  if (ns) {
    try { await ns.save({ filename, data: blob }); return true; }
    catch (e) {
      const code = e?.code;
      if (code === 'declined') toast('저장을 취소했습니다');
      else if (code === 'rate_limited') toast('이미 저장 확인 창이 열려 있습니다. 잠시 후 다시 시도해 주세요');
      else if (code === 'host_unavailable') toast('이 앱에서는 파일을 저장할 수 없습니다. 브라우저나 컴퓨터에서 열어 주세요');
      else toast('파일을 저장하지 못했습니다' + (e?.message ? ` (${e.message})` : ''));
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export const safeName = (s) => (String(s || '외관표').replace(/[\\/:*?"<>|]+/g, '_').trim() || '외관표').slice(0, 80);

// 프로젝트 → 이미지·폰트까지 담은 하나의 JSON 파일
export async function projectToFile(project) {
  const files = {};
  const ids = new Set([...Object.keys(project.assets || {}), ...(project.fonts || []).map((f) => f.assetId)]);
  for (const id of ids) {
    const b = assetBlob(id);
    if (b) files[id] = await blobToDataURL(b);
  }
  const data = { format: FILE_FORMAT, version: SCHEMA_VERSION, savedAt: new Date().toISOString(), project, files };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

// 파일 → 프로젝트 (파일 Blob을 등록하고 onBlob으로 영구 저장)
export async function fileToProject(file, onBlob) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('프로젝트 파일을 읽을 수 없습니다'); }
  if (data?.format !== FILE_FORMAT || !data.project?.regions) throw new Error('외관표 프로젝트 파일이 아닙니다');
  for (const [id, url] of Object.entries(data.files || {})) {
    if (hasAsset(id)) continue;
    const blob = await dataURLToBlob(url);
    registerBlob(id, blob);
    if (onBlob) await onBlob(id, blob);
  }
  return migrate(data.project);
}

// 저장 형식 버전 차이 보정 (이후 버전에서 항목이 추가돼도 이전 파일을 열 수 있게)
export function migrate(p) {
  p.schemaVersion = SCHEMA_VERSION;
  p.fonts = p.fonts || [];
  p.assets = p.assets || {};
  for (const k of ['A', 'pair', 'B']) {
    const r = p.regions[k];
    r.design = r.design || {};
    r.modules = (r.modules || []).filter((m) => MODULE_TYPES[m.type]);
    for (const m of r.modules) {
      m.data = { ...MODULE_TYPES[m.type].create(), ...m.data };
      m.style = m.style || {};
      m.layout = { ...defaultLayout(), ...(m.layout || {}) };
    }
  }
  return p;
}

// ---------- 템플릿: 디자인·모듈 구성·배치만 남기고 내용은 비움 ----------
function stripData(type, d) {
  const x = deepClone(d);
  const clearImg = (im) => im && Object.assign(im, { assetId: null, crop: null });
  switch (type) {
    case 'profile': x.fields = x.fields.map((f) => ({ ...f, id: uid('f'), value: '' })); break;
    case 'personality': x.html = ''; x.tags = []; break;
    case 'appearance': x.html = ''; break;
    case 'fullbody': case 'token': case 'pairIllust': clearImg(x.image); break;
    case 'headshots': x.images.forEach(clearImg); break;
    case 'details': x.sheets = x.sheets.map((s) => ({ ...s, id: uid('ds'), items: [], uploadAssetId: null })); break;
    case 'palette': x.colors = []; break;
    case 'callout': x.html = ''; break;
    case 'symbols': case 'pairSymbols': x.items = []; break;
    case 'pairInfo': x.title = ''; x.subtitle = ''; x.keywords = []; x.fields = x.fields.map((f) => ({ ...f, id: uid('f'), value: '' })); break;
    case 'relation': x.html = ''; x.story = ''; x.callAtoB = ''; x.callBtoA = ''; x.tags = []; break;
    case 'custom': if (x.kind === 'image') clearImg(x.image); else if (x.kind === 'text' || x.kind === 'heading') x.html = ''; break;
    default: break;
  }
  return x;
}

export function projectToTemplate(project, name) {
  const p = deepClone(project);
  for (const k of ['A', 'pair', 'B']) for (const m of p.regions[k].modules) m.data = stripData(m.type, m.data);
  // 배경 이미지·사용자 폰트는 디자인의 일부로 유지
  const keep = new Set([p.design.bgImage].filter(Boolean));
  p.assets = Object.fromEntries(Object.entries(p.assets).filter(([id]) => keep.has(id)));
  return { id: uid('tpl'), name, createdAt: Date.now(), project: p };
}

// 템플릿으로 새 프로젝트 시작
export function projectFromTemplate(tpl, name) {
  const p = deepClone(tpl.project);
  p.id = uid('p'); p.name = name || tpl.name; p.createdAt = Date.now(); p.updatedAt = Date.now();
  for (const k of ['A', 'pair', 'B']) for (const m of p.regions[k].modules) m.id = uid('m');
  return migrate(p);
}

// 현재 프로젝트에 템플릿의 디자인만 적용 (내용 유지)
export function applyTemplateDesign(project, tpl) {
  const t = tpl.project;
  project.design = { ...deepClone(t.design) };
  for (const id of Object.keys(t.assets || {})) project.assets[id] = t.assets[id];
  const fontIds = new Set((project.fonts || []).map((f) => f.id));
  for (const f of t.fonts || []) if (!fontIds.has(f.id)) project.fonts.push(f);
  for (const k of ['A', 'pair', 'B']) {
    project.regions[k].design = deepClone(t.regions[k].design || {});
    for (const m of project.regions[k].modules) {
      const src = t.regions[k].modules.find((x) => x.type === m.type);
      if (!src) continue;
      m.style = deepClone(src.style || {});
      m.layout = { ...deepClone(src.layout || defaultLayout()) };
      if (src.placement) m.placement = src.placement;
      // 표현 설정(모양·크기·표시 여부 등)만 가져오고 내용은 유지
      const pres = ['display', 'showTitle', 'tagShape', 'tagFill', 'tagColor', 'shape', 'showHex', 'showName', 'swatch', 'align', 'size', 'fit', 'slotRatio', 'max', 'cardSize', 'showCaption', 'maxWidthRatio', 'showIcon', 'icon', 'bg', 'border', 'color'];
      for (const key of pres) if (key in src.data) m.data[key] = deepClone(src.data[key]);
    }
  }
  return project;
}
