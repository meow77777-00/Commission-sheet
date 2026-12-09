// 앱 진입점
import { Store } from './core/store.js';
import { starterProject } from './core/schema.js';
import { buildSampleProject } from './core/sample.js';
import { mountToolbar, bindShortcuts } from './ui/toolbar.js';
import { createPersistence } from './storage/persist.js';
import { openSaveDialog, openProjectsDialog, openExportDialog } from './ui/dialogs.js';
import { mountLeftPanel } from './ui/leftpanel.js';
import { mountRightPanel } from './ui/rightpanel.js';
import { mountCanvas } from './ui/canvasview.js';
import { computeLayout } from './layout/engine.js';
import { deleteModule, duplicateModule, toggleLock } from './core/commands.js';
import { imageTarget, openImageEditor } from './editors/imageedit.js';
import { toast, h } from './util.js';
import { computeTrim, assetUrl } from './core/assets.js';
import { modal } from './ui/widgets.js';

function confirmModal(title, text, okLabel = '확인') {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; m.close(); resolve(v); } };
    const m = modal(title, h('div', { style: { lineHeight: '1.6' } }, text), {
      footer: [h('button', { class: 'btn', onclick: () => finish(false) }, '취소'), h('button', { class: 'btn on', onclick: () => finish(true) }, okLabel)],
      onClose: () => { if (!done) { done = true; resolve(false); } },
    });
  });
}

const store = new Store(starterProject());

const actions = {
  newProject: async () => {
    if (!(await confirmModal('새 외관표', '새 외관표를 시작할까요? 지금 작업은 자동 저장되어 ‘불러오기’에서 다시 열 수 있습니다.', '새로 만들기'))) return;
    await persist.startNew(starterProject());
    store.setUI({ tab: 'A', selection: null });
    canvas.view.fit = true;
  },
  save: () => openSaveDialog(store, persist),
  quickSave: async () => { if (await persist.saveNow()) toast('저장했습니다'); else openSaveDialog(store, persist); },
  open: () => openProjectsDialog(store, persist, { onOpened: () => { store.setUI({ tab: 'A', selection: null }); canvas.view.fit = true; canvas.relayout(); } }),
  exportImage: () => openExportDialog(store, canvas),
  loadSample: async () => {
    try {
      const p = await buildSampleProject();
      p.id = 'p_sample'; // 샘플은 하나만 보관 (다시 불러오면 덮어씀)
      await persist.startNew(p);
      store.setUI({ tab: 'A', selection: null });
      canvas.view.fit = true;
      canvas.relayout();
      toast('샘플 외관표를 불러왔습니다');
    } catch (e) { console.error(e); toast('샘플을 불러오지 못했습니다'); }
  },
  togglePreview: () => {
    document.body.classList.toggle('preview');
    store.setUI({ selection: null });
    requestAnimationFrame(() => canvas.fit());
  },
};

const toolbar = mountToolbar(store, document.getElementById('toolbar'), actions);
const CLOUD_TEXT = { connecting: '클라우드 연결 중', syncing: '클라우드 동기화 중…', ok: '클라우드 ✓', error: '클라우드 저장 실패', full: '클라우드 공간 부족' };
const persist = createPersistence(store, {
  onStatus: (s) => {
    let t = s.state === 'saving' ? '저장 중…' : s.state === 'saved' ? `자동 저장됨 ${new Date(s.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : s.state === 'off' ? '자동 저장 꺼짐' : s.message || '';
    const c = CLOUD_TEXT[s.cloud];
    if (c) t = t ? `${t} · ${c}` : c;
    toolbar.setSaveState(t, s.cloud === 'error' || s.cloud === 'full' ? 'error' : s.state);
  },
  onCloudOpen: (p) => {
    store.setUI({ tab: 'A', selection: null });
    canvas.view.fit = true; canvas.relayout();
    toast(`클라우드에 저장된 ‘${p.name}’을 불러왔습니다`);
  },
});
mountLeftPanel(store, document.getElementById('left-panel'));
const canvas = mountCanvas(store, {
  viewport: document.getElementById('viewport'),
  stage: document.getElementById('stage'),
  host: document.getElementById('sheet-host'),
  zoomBar: document.getElementById('zoom-bar'),
});
mountRightPanel(store, document.getElementById('right-panel'), canvas);
bindShortcuts(store, actions);
// 편집 단축키: Delete 삭제, Ctrl+D 복제, Ctrl+L 잠금
window.addEventListener('keydown', (e) => {
  const editing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  const sel = store.ui.selection?.moduleId;
  if (editing || !sel || document.body.classList.contains('preview') || document.querySelector('.modal-back')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteModule(store, sel); toast('모듈을 삭제했습니다 (Ctrl+Z로 되돌리기)'); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); const id = duplicateModule(store, sel); if (id) store.setUI({ selection: { moduleId: id } }); }
  else if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); toggleLock(store, sel); }
});

// 캔버스에서 이미지를 더블클릭하면 자르기·조정
window.addEventListener('edit-image', (e) => {
  const t = imageTarget(store.project, e.detail.moduleId, e.detail.nodeId);
  if (t) openImageEditor(store, { ...t, title: (t.label ? t.label + ' ' : '') + '자르기·조정' });
});

// 모바일 패널 전환
document.querySelectorAll('#mobile-tabs button').forEach((b) => b.addEventListener('click', () => {
  document.body.dataset.pane = b.dataset.pane;
  document.querySelectorAll('#mobile-tabs button').forEach((x) => x.classList.toggle('on', x === b));
  if (b.dataset.pane === 'canvas') requestAnimationFrame(() => canvas.fit());
}));
document.body.dataset.pane = 'canvas';

// 테스트·디버그용 핸들
window.__app = { store, canvas, actions, computeLayout, persist };

// 예전에 올린 이미지는 투명 여백 정보가 없으므로 불러올 때 한 번 계산해 둠
let backfilling = false;
async function backfillTrim() {
  if (backfilling) return;
  backfilling = true;
  try {
    const todo = Object.values(store.project.assets || {}).filter((a) => !('trim' in a) && assetUrl(a.id));
    if (!todo.length) return;
    const res = {};
    for (const a of todo) res[a.id] = await computeTrim(assetUrl(a.id), a);
    store.update((p) => { for (const [id, t] of Object.entries(res)) if (p.assets[id]) p.assets[id].trim = t; }, { label: 'struct', record: false });
  } finally { backfilling = false; }
}
store.subscribe((r) => { if (r.type === 'project' && r.label === 'replace') setTimeout(backfillTrim, 0); });

// 시작: 마지막으로 작업한 외관표 불러오기 (없으면 기본 대형으로 새로 시작)
(async () => {
  const last = await persist.init();
  if (last) { store.replace(last); canvas.view.fit = true; canvas.relayout(); }
  else if (persist.enabled) await persist.saveNow();
  window.__app.ready = true;
})();
