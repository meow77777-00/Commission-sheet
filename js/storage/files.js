// 프로젝트 파일(.json) 저장·불러오기, 다운로드, 템플릿 변환
import { assetBlob, registerBlob, hasAsset } from '../core/assets.js';
import { MODULE_TYPES, defaultLayout, SCHEMA_VERSION, defaultArrange, regionKeys, charKeys, CHAR_COLORS, MAX_CHARS } from '../core/schema.js';
import { uid, deepClone, toast } from '../util.js';

export const FILE_FORMAT = 'appearance-sheet-project';

export const blobToDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob);
});
// data: URL → Blob. fetch(data:)는 Claude 아티팩트 안에서 보안 정책으로 막혀 아이폰 사파리에서 'Load failed'가 났음 → 직접 풀어 씀
export async function dataURLToBlob(url) {
  const m = /^data:([^,]*?)(;base64)?,(.*)$/s.exec(String(url || ''));
  if (!m) throw new Error('프로젝트 파일 안의 이미지 데이터를 읽을 수 없습니다');
  const type = m[1] || 'application/octet-stream';
  if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type });
  const bin = atob(m[3].replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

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
  // 의상 자료 보드: 예전(목록형 기본) 데이터는 줄 맞춤 카드로 한 번 전환
  for (const m of [...(p.regions?.pair?.modules || []), ...(p.regions?.below?.modules || [])]) {
    if (m.type !== 'outfitDetail') continue;
    for (const b of m.data.boards || []) {
      if (!b.cardsV) { if (!b.cards || b.cards === 'list') b.cards = 'rows'; b.cardsAt = b.cardsAt || 'side'; b.cardsV = 2; }
    }
  }
  // n인 구조: 캐릭터 목록 · 아래 섹션 독립 영역 · 배치 방식 (예전 페어 저장본은 ['A','B'] + 페어 아래 섹션을 'below'로 옮김, 디자인 그대로)
  p.chars = (Array.isArray(p.chars) && p.chars.length ? p.chars : ['A', 'B']).filter((k, i, a) => p.regions[k] && a.indexOf(k) === i && k !== 'pair' && k !== 'below');
  if (!p.chars.length) p.chars = ['A', 'B'].filter((k) => p.regions[k]);
  if (!p.regions.below) {
    const pr = p.regions.pair;
    const isSec = (m) => MODULE_TYPES[m.type]?.role === 'section';
    p.regions.below = { key: 'below', name: '아래 섹션', design: deepClone(pr?.design || {}), modules: (pr?.modules || []).filter(isSec) };
    if (pr) pr.modules = pr.modules.filter((m) => !isSec(m));
  }
  p.arrange = { ...defaultArrange(), ...(p.arrange || {}) };
  // 프로필 카드(낱장)들을 섹션마다 한 묶음으로 모음 (첫 카드 자리에, 첫 카드의 모양·비율·폭을 공통으로)
  for (const k of ['below', 'pair']) for (const m of p.regions[k]?.modules || []) {
    if (m.type !== 'textSection' || !Array.isArray(m.data?.blocks)) continue;
    // 12/8 첫 묶음 변환이 '한 줄 전체'로 만들어 2단이 깨졌던 것 되돌림 (v 표시가 없는 묶음 = 그때 만든 것)
    for (const b of m.data.blocks) if (b.kind === 'cards' && !b.v) { b.span = false; b.v = 2; }
    const bl = m.data.blocks, singles = bl.filter((b) => b.kind === 'card');
    if (!singles.length) continue;
    const f = singles[0];
    const grp = { id: uid('tb'), kind: 'cards', v: 2, hidden: false, col: f.col || 0, span: !!f.span, title: '', layout: f.layout === 'h' ? 'h' : 'v', perRow: 0,
      ratio: f.ratio || 'sq', picWH: f.picWH || 34, picWV: f.picWV || 80,
      cards: singles.map((c) => ({ id: c.id, hidden: !!c.hidden, title: c.title || '', html: c.html || '', src: c.src || 'own', own: c.own || null })) };
    const at = bl.indexOf(f);
    m.data.blocks = bl.filter((b) => b.kind !== 'card');
    m.data.blocks.splice(Math.min(at, m.data.blocks.length), 0, grp);
  }
  for (const k of p.chars) p.regions[k].hidden = !!p.regions[k].hidden;
  for (const k of regionKeys(p)) {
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
    case 'appearance': x.html = ''; x.rows = (x.rows || []).map((r) => ({ ...r, id: uid('ap'), html: '' })); break; // 라벨 이름은 남기고 글만 비움
    case 'fullbody': case 'token': case 'pairIllust': clearImg(x.image); break;
    case 'headshots': x.images.forEach(clearImg); break;
    case 'details': x.sheets = x.sheets.map((s) => ({ ...s, id: uid('ds'), items: [], uploadAssetId: null })); break;
    case 'palette': x.colors = []; break;
    case 'callout': x.html = ''; break;
    case 'symbols': case 'pairSymbols': case 'expressions': x.items = []; break;
    case 'textSection': x.blocks = x.blocks.map((b) => {
      // 칸 구조·소제목·설정은 남기고 글·사진·태그 비움 (관계 요약 두상은 외관표에서 자동이라 그대로)
      if (b.kind === 'rel') return { ...b, id: uid('tb'), relName: '', lineAB: '', lineBA: '', descA: '', descB: '', tags: [], ownA: null, ownB: null, headA: b.headA === 'own' ? 0 : b.headA, headB: b.headB === 'own' ? 0 : b.headB };
      if (b.kind === 'card') return { ...b, id: uid('tb'), html: '', own: null };
      if (b.kind === 'heights') return { ...b, id: uid('tb'), manual: {} };
      if (b.kind === 'relmap') return { ...b, id: uid('tb'), links: {}, nodes: Object.fromEntries(Object.entries(b.nodes || {}).map(([k, v]) => [k, { ...v, desc: '' }])) };
      if (b.kind === 'cards') return { ...b, id: uid('tb'), cards: (b.cards || []).map((c) => ({ ...c, id: uid('pc'), html: '', own: null, src: c.src === 'own' ? 'own' : c.src })) };
      if (b.kind === 'mood') return { ...b, id: uid('tb'), images: [], keywords: [], html: '' };
      return { ...b, id: uid('tb'), html: '', images: [] };
    }); break;
    case 'outfitDetail': x.boards = x.boards.map((b) => ({ ...b, id: uid('ob'), views: b.views.map((v) => ({ ...v, id: uid('ov'), assetId: null, crop: null })), marks: [], note: '' })); break;
    case 'pairInfo': x.title = ''; x.subtitle = ''; x.keywords = []; x.fields = x.fields.map((f) => ({ ...f, id: uid('f'), value: '' })); break;
    case 'relation': x.html = ''; x.story = ''; x.callAtoB = ''; x.callBtoA = ''; x.tags = []; break;
    case 'custom': if (x.kind === 'image') clearImg(x.image); else if (x.kind === 'text' || x.kind === 'heading') x.html = ''; break;
    default: break;
  }
  return x;
}

// ---------- 캐릭터 추가: 첫 번째 캐릭터의 칸 구성만 복사 (내용·수동 배치는 비움, 색은 안 겹치게) ----------
export function addCharacter(p) {
  const ck = charKeys(p);
  if (ck.length >= MAX_CHARS) return null;
  const src = p.regions[ck[0]];
  let k; do { k = uid('c'); } while (p.regions[k]);
  const used = new Set(ck.map((x) => (p.regions[x].design?.accent || '').toLowerCase()));
  const accent = CHAR_COLORS.find((c) => !used.has(c.toLowerCase())) || CHAR_COLORS[ck.length % CHAR_COLORS.length];
  const modules = (src?.modules || []).map((m) => ({ ...deepClone(m), id: uid('m'), data: stripData(m.type, m.data), layout: defaultLayout() }));
  // 모든 두상 크기 함께가 켜져 있으면 새 캐릭터 두상도 같은 배율로 시작
  if (p.design?.headshotLink) {
    const sc = src?.modules.find((m) => m.type === 'headshots')?.layout?.scale;
    const hm = modules.find((m) => m.type === 'headshots');
    if (hm && sc && sc !== 1) hm.layout.scale = sc;
  }
  p.regions[k] = { key: k, name: `캐릭터 ${ck.length + 1}`, design: { ...deepClone(src?.design || {}), accent }, heroOverride: 'auto', hidden: false, modules };
  p.chars = [...ck, k];
  return k;
}
export function removeCharacter(p, k) {
  const ck = charKeys(p);
  if (ck.length <= 1 || !ck.includes(k)) return false;
  p.chars = ck.filter((x) => x !== k);
  delete p.regions[k];
  return true;
}
export function moveCharacter(p, k, dir) {
  const ck = [...charKeys(p)]; const i = ck.indexOf(k), j = i + dir;
  if (i < 0 || j < 0 || j >= ck.length) return false;
  [ck[i], ck[j]] = [ck[j], ck[i]]; p.chars = ck; return true;
}

export function projectToTemplate(project, name) {
  const p = deepClone(project);
  for (const k of regionKeys(p)) for (const m of p.regions[k].modules) m.data = stripData(m.type, m.data);
  // 배경 이미지·사용자 폰트는 디자인의 일부로 유지
  const keep = new Set([p.design.bgImage].filter(Boolean));
  p.assets = Object.fromEntries(Object.entries(p.assets).filter(([id]) => keep.has(id)));
  return { id: uid('tpl'), name, createdAt: Date.now(), project: p };
}

// 템플릿으로 새 프로젝트 시작
export function projectFromTemplate(tpl, name) {
  const p = deepClone(tpl.project);
  p.id = uid('p'); p.name = name || tpl.name; p.createdAt = Date.now(); p.updatedAt = Date.now();
  migrate(p);
  for (const k of regionKeys(p)) for (const m of p.regions[k].modules) m.id = uid('m');
  return p;
}

// 현재 프로젝트에 템플릿의 디자인만 적용 (내용 유지)
export function applyTemplateDesign(project, tpl) {
  const t = tpl.project;
  project.design = { ...deepClone(t.design) };
  for (const id of Object.keys(t.assets || {})) project.assets[id] = t.assets[id];
  const fontIds = new Set((project.fonts || []).map((f) => f.id));
  for (const f of t.fonts || []) if (!fontIds.has(f.id)) project.fonts.push(f);
  const tc = t.chars && t.chars.length ? t.chars : ['A', 'B'];
  const pc = charKeys(project);
  const pairs = [...pc.map((k, i) => [k, tc[i]]).filter((x) => x[1]), ['pair', 'pair'], ['below', t.regions.below ? 'below' : 'pair']];
  for (const [k, tk] of pairs) {
    if (!project.regions[k] || !t.regions[tk]) continue;
    project.regions[k].design = deepClone(t.regions[tk].design || {});
    for (const m of project.regions[k].modules) {
      const src = t.regions[tk].modules.find((x) => x.type === m.type);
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
