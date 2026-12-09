// 상단 툴바
import { h, toast } from '../util.js';
import { icon } from './icons.js';

export function mountToolbar(store, el, actions) {
  const btn = (name, label, title, fn, cls = '') => h('button', { class: 'tbtn ' + cls, title, onclick: fn }, icon(name), h('span', { class: 'lbl' }, label));
  const nameInput = h('input', { class: 'pname', value: store.project.name, title: '프로젝트 이름' });
  nameInput.addEventListener('input', () => store.update((p) => { p.name = nameInput.value; }, { label: 'input', mergeKey: 'pname' }));
  const undoB = btn('undo', '', '실행 취소 (Ctrl+Z)', () => store.undo());
  const redoB = btn('redo', '', '다시 실행 (Ctrl+Shift+Z)', () => store.redo());
  const saveState = h('span', { class: 'save-state' });
  const previewB = btn('play', '미리보기', '미리보기 (편집 UI 숨김)', () => actions.togglePreview());
  el.append(
    h('span', { class: 'brand' }, '외관표'),
    nameInput,
    h('span', { class: 'sep' }),
    btn('new', '새로 만들기', '새 프로젝트', actions.newProject),
    btn('save', '저장', '프로젝트 저장', actions.save),
    btn('open', '불러오기', '프로젝트 불러오기', actions.open),
    h('span', { class: 'sep' }),
    undoB, redoB,
    h('span', { class: 'grow' }),
    saveState,
    btn('template', '샘플', '샘플 외관표 불러오기', actions.loadSample),
    previewB,
    (() => { const b = btn('download', '이미지 내보내기', 'PNG로 내보내기', actions.exportImage, 'primary export'); b.append(h('span', { class: 'lbl-s' }, 'PNG')); return b; })(),
  );
  const sync = () => {
    undoB.disabled = !store.past.length;
    redoB.disabled = !store.future.length;
    if (document.activeElement !== nameInput) nameInput.value = store.project.name;
  };
  store.subscribe(sync);
  sync();
  return { setSaveState: (t, st) => { saveState.textContent = t; saveState.dataset.state = st || ''; } };
}

export function bindShortcuts(store, actions) {
  window.addEventListener('keydown', (e) => {
    const editing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !editing) { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
    else if (mod && e.key.toLowerCase() === 'y' && !editing) { e.preventDefault(); store.redo(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); actions.quickSave(); }
    else if (e.key === 'Escape') {
      if (document.body.classList.contains('preview')) actions.togglePreview();
      else if (!editing) store.setUI({ selection: null });
    }
  });
}

