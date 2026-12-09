// 저장·불러오기·템플릿·내보내기 대화상자
import { h, toast } from '../util.js';
import { modal, textInput, checkbox, seg } from './widgets.js';
import { db, storageEstimate } from '../storage/db.js';
import { projectToFile, fileToProject, saveFile, safeName, projectToTemplate, projectFromTemplate, applyTemplateDesign } from '../storage/files.js';
import { renderPNG, maxCanvasPixels } from '../export/png.js';
import { pickFile, assetUrl } from '../core/assets.js';
import { starterProject, regionKeys, charKeys, MODULE_TYPES } from '../core/schema.js';
import { computeLayout } from '../layout/engine.js';
import { uid } from '../util.js';

const fmtTime = (t) => {
  const d = new Date(t);
  const same = d.toDateString() === new Date().toDateString();
  return same ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
};
const fmtSize = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + 'GB' : b > 1e6 ? (b / 1e6).toFixed(1) + 'MB' : Math.round(b / 1e3) + 'KB');

// 프로젝트 대표 이미지 (목록 썸네일용)
function thumbOf(project) {
  for (const k of regionKeys(project)) for (const m of project.regions[k].modules) {
    const id = m.data?.image?.assetId || m.data?.images?.find?.((x) => x.assetId)?.assetId;
    if (id) return id;
  }
  return null;
}

// ---------- 저장 ----------
export function openSaveDialog(store, persist) {
  const P = store.project;
  const stat = h('div', { class: 'hint', style: { marginTop: 0 } });
  const refresh = () => {
    stat.textContent = persist.enabled
      ? `이 브라우저에 자동 저장되고 있습니다${persist.lastSaved ? ` (마지막 저장 ${fmtTime(persist.lastSaved)})` : ''}. 올린 이미지도 함께 보관되어 새로고침해도 사라지지 않습니다.`
      : '이 브라우저에서는 자동 저장을 쓸 수 없습니다. 아래 ‘파일로 내려받기’로 보관해 주세요.';
    const cs = persist.cloudState;
    stat.textContent += cs === 'ok' || cs === 'syncing'
      ? ' 내 계정의 클라우드에도 함께 저장되어, 앱을 껐다 켜거나 다른 기기에서 열어도 이어서 작업할 수 있습니다 (나만 볼 수 있음).'
      : cs === 'error' || cs === 'full'
        ? ' 클라우드 저장에 실패했습니다. 중요한 작업은 ‘파일로 내려받기’로도 보관해 주세요.'
        : cs === 'off' ? ' 이 화면에서는 클라우드 저장을 쓸 수 없어, 앱을 지우거나 저장소가 비워지면 사라질 수 있습니다.' : '';
  };
  refresh();
  const tplName = textInput(P.name + ' 템플릿', () => {}, { placeholder: '템플릿 이름' });
  const body = h('div', {},
    stat,
    h('div', { class: 'save-grid' },
      h('div', { class: 'save-card' },
        h('b', {}, '지금 저장'),
        h('p', {}, '자동 저장을 기다리지 않고 바로 저장합니다.'),
        h('button', { class: 'btn', disabled: !persist.enabled, onclick: async () => { if (await persist.saveNow()) { refresh(); toast('저장했습니다'); } } }, '브라우저에 저장')),
      h('div', { class: 'save-card' },
        h('b', {}, '프로젝트 파일로 내려받기'),
        h('p', {}, '이미지·폰트까지 담긴 .json 파일입니다. 다른 기기로 옮기거나 백업할 때 사용하세요.'),
        h('button', { class: 'btn on', onclick: async (e) => {
          const btn = e.currentTarget; btn.disabled = true; btn.textContent = '파일 만드는 중…';
          try { const blob = await projectToFile(store.project); if (await saveFile(safeName(store.project.name) + '.json', blob)) toast(`프로젝트 파일 (${fmtSize(blob.size)})`); }
          catch (err) { toast(err.message || '파일을 만들지 못했습니다'); }
          btn.disabled = false; btn.textContent = '.json 내려받기';
        } }, '.json 내려받기')),
      h('div', { class: 'save-card' },
        h('b', {}, '템플릿으로 저장'),
        h('p', {}, '디자인·모듈 구성·배치만 저장합니다 (사진·글 내용 제외). 다른 캐릭터·페어에 다시 쓸 수 있습니다.'),
        tplName,
        h('button', { class: 'btn', style: { marginTop: '6px' }, disabled: !persist.enabled, onclick: async () => {
          const t = projectToTemplate(store.project, tplName.value.trim() || '템플릿');
          await db.putTemplate(t);
          toast(`템플릿 '${t.name}'을 저장했습니다`);
        } }, '템플릿 저장')),
    ),
  );
  modal('저장', body, { wide: true });
}

// ---------- 불러오기 (프로젝트 목록·파일·템플릿) ----------
export async function openProjectsDialog(store, persist, { onOpened } = {}) {
  let tab = 'projects';
  const content = h('div');
  const tabs = h('div', { class: 'seg', style: { marginBottom: '12px' } });
  const est = h('div', { class: 'hint' });
  const dlg = modal('불러오기', h('div', {}, tabs, content, est), { wide: true });
  const done = () => { dlg.close(); onOpened?.(); };

  async function drawProjects() {
    const list = persist.enabled ? await db.listProjects() : [];
    const grid = h('div', { class: 'proj-grid' });
    grid.append(h('button', { class: 'proj-card new', onclick: async () => {
      const p = starterProject(); p.id = uid('p');
      await persist.startNew(p); done(); toast('새 외관표를 시작했습니다');
    } }, h('div', { class: 'proj-thumb' }, '+'), h('b', {}, '새 외관표')));
    grid.append(h('button', { class: 'proj-card new', onclick: async () => {
      const f = await pickFile('.json,application/json'); if (!f) return;
      try {
        const p = await fileToProject(f, persist.enabled ? (id, b) => db.putBlob(id, b) : null);
        // 같은 id가 이미 있으면 사본으로
        if (list.some((x) => x.id === p.id)) p.id = uid('p');
        await persist.startNew(p); await persist.hydrate(p); done(); toast(`'${p.name}'을 불러왔습니다`);
      } catch (e) { toast(e.message); }
    } }, h('div', { class: 'proj-thumb' }, '⇪'), h('b', {}, '파일에서 불러오기'), h('span', {}, '.json 프로젝트 파일')));
    for (const it of list) {
      const th = thumbOf(it.project);
      const cur = it.id === store.project.id;
      grid.append(h('div', { class: 'proj-card' + (cur ? ' current' : '') },
        h('div', { class: 'proj-thumb', onclick: async () => { if (!cur) { await persist.open(it.id); } done(); } }, th && assetUrl(th) ? h('img', { src: assetUrl(th), alt: '' }) : '—'),
        h('b', {}, it.name || '이름 없음'), h('span', {}, (cur ? '지금 편집 중 · ' : '') + fmtTime(it.updatedAt)),
        h('div', { class: 'row', style: { gap: '4px', marginTop: '6px' } },
          h('button', { class: 'btn small', disabled: cur, onclick: async () => { await persist.open(it.id); done(); } }, '열기'),
          h('button', { class: 'btn small', onclick: async () => { await persist.duplicate(it.id); drawProjects(); } }, '복제'),
          h('button', { class: 'btn small danger', disabled: cur, title: cur ? '편집 중인 프로젝트는 삭제할 수 없습니다' : '', onclick: async (e) => {
            const b = e.currentTarget;
            if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 삭제'; return; }
            await persist.remove(it.id); drawProjects();
          } }, '삭제'))));
    }
    content.replaceChildren(grid, !persist.enabled ? h('div', { class: 'hint' }, '이 브라우저에서는 저장 목록을 쓸 수 없습니다. 파일에서 불러오기는 가능합니다.') : null);
  }

  async function drawTemplates() {
    const list = persist.enabled ? await db.listTemplates() : [];
    if (!list.length) { content.replaceChildren(h('div', { class: 'hint' }, '저장한 템플릿이 없습니다. ‘저장 → 템플릿으로 저장’으로 지금 디자인을 템플릿으로 남길 수 있습니다.')); return; }
    content.replaceChildren(h('div', { class: 'tpl-list' }, list.map((t) => h('div', { class: 'tpl-row' },
      h('div', { class: 'grow' }, h('b', {}, t.name), h('div', { class: 'hint', style: { margin: 0 } }, `${fmtTime(t.createdAt)} · 모듈 ${Object.values(t.project.regions).reduce((n, r) => n + (r?.modules?.length || 0), 0)}개`)),
      h('button', { class: 'btn small', onclick: async () => { await persist.hydrate(t.project); await persist.startNew(projectFromTemplate(t, t.name + ' 새 외관표')); done(); toast('템플릿으로 새 외관표를 시작했습니다'); } }, '새 외관표로 시작'),
      h('button', { class: 'btn small', onclick: async () => { await persist.hydrate(t.project); store.update((p) => { applyTemplateDesign(p, t); }, { label: 'struct' }); done(); toast('현재 외관표에 템플릿 디자인을 적용했습니다 (Ctrl+Z로 되돌리기)'); } }, '지금 외관표에 디자인만 적용'),
      h('button', { class: 'btn small danger', onclick: async () => { await db.deleteTemplate(t.id); drawTemplates(); } }, '삭제')))));
  }

  const draw = () => {
    tabs.replaceChildren(...[['projects', '저장된 외관표'], ['templates', '템플릿']].map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } }, l)));
    (tab === 'projects' ? drawProjects() : drawTemplates()).catch((e) => toast(e.message));
  };
  draw();
  const e = await storageEstimate();
  if (e?.quota) est.textContent = `브라우저 저장 공간 사용량 ${fmtSize(e.used)} / ${fmtSize(e.quota)}. 이 기기·이 브라우저에만 저장되므로 중요한 작업은 파일로도 내려받아 두세요.`;
}

// ---------- PNG 내보내기 ----------
// 내보낼 부분: 외관표(캐릭터·페어) / 아래 섹션 각각. 고른 부분만 남긴 복사본으로 내보냄 (화면·숨김 설정은 그대로)
export function exportParts(project, layout) {
  const parts = [];
  if (layout.nodes.some((n) => n.kind !== 'deco' && n.region !== 'below')) parts.push({ id: 'sheet', label: '외관표 (캐릭터·페어)', short: '외관표' });
  const seen = new Set();
  for (const n of layout.nodes) {
    if (n.role !== 'section' || seen.has(n.moduleId)) continue;
    seen.add(n.moduleId);
    const m = project.regions.below?.modules.find((x) => x.id === n.moduleId) || project.regions.pair?.modules.find((x) => x.id === n.moduleId);
    if (!m) continue;
    const t = String(m.data.title || '').trim();
    const base = m.type === 'outfitDetail' ? '의상' : m.type === 'textSection' ? '서사' : '섹션';
    parts.push({ id: m.id, label: t ? `${t}` : base, short: t || base });
  }
  return parts;
}
// sectionW: 지금 전체 외관표에서 아래 섹션의 폭 → 섹션만 따로 내보내도 같은 폭 (인원이 바뀌면 그때의 전체 폭을 따라감)
export function sheetSectionWidth(layout) {
  const ws = layout.nodes.filter((n) => n.role === 'section').map((n) => n.w);
  return ws.length ? Math.max(...ws) : 0;
}
export function projectForParts(project, parts, sel, sectionW = 0) {
  if (parts.every((pt) => sel[pt.id])) return project;
  const p = JSON.parse(JSON.stringify(project));
  if (sectionW > 0) p._sectionW = sectionW;
  if (!sel.sheet) {
    for (const k of charKeys(p)) p.regions[k].hidden = true;
    for (const m of p.regions.pair?.modules || []) if (MODULE_TYPES[m.type]?.role !== 'section') m.enabled = false;
  }
  for (const pt of parts) {
    if (pt.id === 'sheet' || sel[pt.id]) continue;
    for (const k of ['below', 'pair']) { const m = p.regions[k]?.modules.find((x) => x.id === pt.id); if (m) m.enabled = false; }
  }
  return p;
}

export function openExportDialog(store, canvas) {
  const parts = exportParts(store.project, canvas.layout);
  const sel = Object.fromEntries(parts.map((pt) => [pt.id, true]));
  let W = canvas.layout.width, H = canvas.layout.height;
  const maxPx = maxCanvasPixels();
  const scales = [1, 1.5, 2, 3, 4];
  let scale = scales.filter((s) => W * H * s * s <= maxPx).includes(2) ? 2 : 1;
  let transparent = !!store.project.design.transparentExport;
  const info = h('div', { class: 'hint' });
  const opts = h('div');
  const status = h('div', { class: 'hint', style: { minHeight: '1.4em' } });
  const chosen = () => parts.filter((pt) => sel[pt.id]);
  const secW = sheetSectionWidth(canvas.layout);
  const target = () => projectForParts(store.project, parts, sel, secW);
  const resize = () => {
    if (!chosen().length) return;
    const L = chosen().length === parts.length ? canvas.layout : computeLayout(target());
    W = L.width; H = L.height;
    if (W * H * scale * scale > maxPx) scale = [...scales].reverse().find((s) => W * H * s * s <= maxPx) || 1;
  };
  const draw = () => {
    opts.replaceChildren(
      parts.length > 1 ? h('div', { class: 'flabel' }, '내보낼 부분') : null,
      parts.length > 1 ? h('div', { class: 'part-list' }, parts.map((pt) => checkbox(pt.label, !!sel[pt.id], (v) => { sel[pt.id] = v; resize(); draw(); }))) : null,
      parts.length > 1 ? h('div', { class: 'hint', style: { marginTop: '2px' } }, '고른 부분만 한 장으로 내보내요. 따로 내보내도 지금 전체 외관표와 같은 폭이에요. 화면의 숨기기 설정은 바뀌지 않아요. 예) 외관표 + 서사 한 장, 의상만 따로 한 장.') : null,
      h('div', { class: 'flabel' }, '해상도'),
      h('div', { class: 'res-grid' }, scales.map((s) => {
        const ok = W * H * s * s <= maxPx;
        return h('button', { class: 'res-btn' + (scale === s ? ' on' : ''), disabled: !ok, title: ok ? '' : '이 브라우저의 캔버스 한계를 넘습니다', onclick: () => { scale = s; draw(); } },
          h('b', {}, s + '배'), h('span', {}, `${Math.round(W * s)} × ${Math.round(H * s)}px`));
      })),
      checkbox('투명 배경 (배경색·배경 이미지 제외)', transparent, (v) => { transparent = v; store.update((p) => { p.design.transparentExport = v; }, { label: 'input' }); }),
    );
    info.textContent = '선택 테두리·핸들·가이드 같은 편집 표시는 이미지에 들어가지 않습니다.';
    go.disabled = !chosen().length;
    status.textContent = chosen().length ? '' : '내보낼 부분을 하나 이상 골라 주세요.';
  };
  const go = h('button', { class: 'btn on', onclick: async () => {
    if (!chosen().length) return;
    go.disabled = true;
    try {
      const { blob, width, height } = await renderPNG(target(), { scale, transparent, onProgress: (t) => { status.textContent = t + '…'; } });
      status.textContent = `${width} × ${height}px · ${fmtSize(blob.size)}`;
      const all = chosen().length === parts.length;
      const suffix = all ? '' : '_' + chosen().map((pt) => pt.short).join('+');
      if (await saveFile(safeName(store.project.name + suffix) + '.png', blob)) toast('PNG를 저장했습니다');
    } catch (e) { console.error(e); status.textContent = e.message || '내보내지 못했습니다'; }
    go.disabled = false;
  } }, 'PNG 내보내기');
  draw();
  modal('이미지 내보내기', h('div', {}, opts, info, status), { footer: [go] });
}
