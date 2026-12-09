// 의상 디테일 보드의 번호 표시 편집기 (모달)
// - 네모: 사진 위를 끌어서 영역 표시 (확대 카드에 그 부분이 자동으로 잘려 들어감)
// - 핀: 눌러서 지점 표시 (문신 위치 등)
// - 표시를 눌러 선택 → 끌어서 이동, 네모는 모서리로 크기 조절. 번호는 보기 순서 → 표시 순서로 자동
import { h, uid, deepClone, clamp } from '../util.js';
import { modal, seg, textInput, colorInput, rangeInput, checkbox } from '../ui/widgets.js';
import { assetUrl } from '../core/assets.js';
import { regionKeys } from '../core/schema.js';
import { orderedMarks, OD_DEFAULT_COLOR, viewsInOrder, regionOf, viewImg } from '../render/outfit.js';

export function openMarksEditor(store, moduleId, boardId, viewId = null) {
  const findMod = (p) => regionKeys(p).map((k) => p.regions[k].modules.find((m) => m.id === moduleId)).find(Boolean);
  const find = (p) => findMod(p)?.data.boards.find((b) => b.id === boardId);
  let board = deepClone(find(store.project));
  if (!board) return;
  const views = () => viewsInOrder(board).filter((v) => v.assetId);
  let vid = viewId && views().some((v) => v.id === viewId) ? viewId : views()[0]?.id;
  if (!vid) return;
  let tool = 'box';      // 'box' | 'pin' | 'select'
  let sel = null;
  let drag = null;

  const commit = (mk) => store.update((p) => { const b = find(p); if (b) Object.assign(b, deepClone(board)); }, { label: 'input', mergeKey: mk ? `marks:${boardId}:${mk}` : null });
  const color = () => board.color || findMod(store.project)?.data.markColor || OD_DEFAULT_COLOR;
  const view = () => board.views.find((v) => v.id === vid);
  const mark = () => board.marks.find((m) => m.id === sel);
  const numOf = () => new Map(orderedMarks(board).map((m, i) => [m.id, i + 1]));
  // 시트와 같은 '보이는 영역' (줄 비율·자르기 반영)
  const aspect = (v) => regionOf(store.project, board, v).a;

  // ---------- 화면 ----------
  const tabsEl = h('div', { class: 'mk-tabs' });
  const toolEl = h('div', { class: 'mk-toolrow' });
  const pic = h('div', { class: 'mk-pic' });
  const over = h('div', { class: 'mk-over' });
  const stage = h('div', { class: 'mk-stage' }, h('div', { class: 'mk-frame' }, pic, over));
  const side = h('div', { class: 'mk-side' });
  const body = h('div', { class: 'mk' }, tabsEl, toolEl, h('div', { class: 'mk-main' }, stage, side));
  const dlg = modal('번호 표시하기', body, {
    wide: true,
    footer: [h('span', { class: 'hint', style: { marginRight: 'auto' } }, '네모: 끌어서 영역 표시 · 핀: 눌러서 지점 표시 · 표시를 눌러 선택 후 이동, 네모는 모서리로 크기 조절'), h('button', { class: 'btn on', onclick: () => dlg.close() }, '완료')],
    onClose: () => { window.removeEventListener('keydown', onKey, true); store.emit({ type: 'project', label: 'struct' }); },
  });
  dlg.el.classList.add('mk-modal');

  function drawTabs() {
    tabsEl.replaceChildren(...views().map((v, i) => h('button', { class: 'mk-tab' + (v.id === vid ? ' on' : ''), onclick: () => { vid = v.id; sel = null; drawAll(); } },
      h('span', { class: 'mk-tabimg', style: { aspectRatio: String(aspect(v)) } }, viewImg(store.project, board, v)),
      h('span', {}, String(v.label || '').trim() || `사진 ${i + 1}`))));
    if (views().length < 2) tabsEl.style.display = 'none';
  }
  function drawTools() {
    toolEl.replaceChildren(
      seg(tool, [['box', '▭ 네모'], ['pin', '● 핀'], ['select', '✋ 선택·이동']], (v) => { tool = v; stage.dataset.tool = v; }),
      h('span', { class: 'grow' }),
      h('span', { class: 'flabel', style: { flex: 'none' } }, '이 보드 표시 색'),
      h('div', { style: { width: '120px' } }, colorInput(board.color, (v) => { board.color = v || null; commit('color'); drawOver(); drawSide(); }, { allowEmpty: true, placeholder: '섹션 색' })),
    );
    stage.dataset.tool = tool;
  }
  function drawPic() {
    const v = view();
    const a = aspect(v);
    pic.style.aspectRatio = String(a);
    stage.style.setProperty('--mka', a);
    pic.replaceChildren(viewImg(store.project, board, v, { draggable: 'false' }));
  }
  function drawOver() {
    const nums = numOf();
    over.style.setProperty('--odc', color());
    over.replaceChildren(...board.marks.filter((m) => m.view === vid).map((m) => {
      const n = h('span', { class: 'od-num' }, String(nums.get(m.id)));
      const on = m.id === sel;
      if (m.kind === 'box') {
        const el = h('div', { class: 'od-box mk-mark' + (on ? ' sel' : ''), dataset: { id: m.id }, style: { left: m.x * 100 + '%', top: m.y * 100 + '%', width: m.w * 100 + '%', height: m.h * 100 + '%' } }, n);
        if (on) for (const c of ['nw', 'ne', 'sw', 'se']) el.append(h('span', { class: 'mk-h mk-' + c, dataset: { corner: c } }));
        return el;
      }
      return h('div', { class: 'od-pin mk-mark' + (on ? ' sel' : ''), dataset: { id: m.id }, style: { left: m.x * 100 + '%', top: m.y * 100 + '%' } }, n);
    }));
  }
  function drawSide() {
    const nums = numOf();
    const list = orderedMarks(board);
    const m = mark();
    side.replaceChildren(
      m ? h('div', { class: 'mk-selbox', style: { '--odc': color() } },
        h('div', { class: 'row' }, h('span', { class: 'od-num' }, String(nums.get(m.id))), h('b', {}, m.kind === 'box' ? '네모 표시' : '핀 표시'), h('span', { class: 'grow' }),
          h('button', { class: 'btn small danger', onclick: () => { board.marks = board.marks.filter((x) => x.id !== m.id); sel = null; commit(); drawAll(); } }, '삭제')),
        h('div', { style: { marginTop: '6px' } }, textInput(m.title, (v) => { m.title = v; commit('t' + m.id); drawList(); }, { placeholder: '큰 글씨 (예: 등판 문구, 오른팔 전체)' })),
        h('div', { style: { marginTop: '4px' } }, textInput(m.desc, (v) => { m.desc = v; commit('d' + m.id); }, { placeholder: '작은 설명 (예: 왼쪽 가슴, 캐릭터 기준)' })),
        !(m.kind === 'box' || m.assetId) ? null
          : (board.cards || 'rows') === 'rows'
            ? h('div', { style: { marginTop: '6px' } }, checkbox('크게 보기 (한 줄 전체)', (m.zoom || 1) >= 1.5, (v) => { m.zoom = v ? 2 : 1; commit(); }))
            : h('div', { class: 'row', style: { marginTop: '6px', gap: '6px' } }, h('span', { class: 'flabel', style: { flex: 'none' } }, '확대 사진 크기'),
              h('div', { class: 'grow' }, rangeInput(Math.round((m.zoom || 1) * 100), { min: 50, max: 300, step: 10 }, (v) => { m.zoom = v / 100; commit('z' + m.id); }))),
        m.kind === 'pin' ? h('div', { class: 'hint' }, '핀의 확대 사진은 왼쪽 패널에서 따로 올릴 수 있어요 (문신 도안 등).') : h('div', { class: 'hint' }, '네모 영역이 확대 카드에 자동으로 들어갑니다.'))
        : h('div', { class: 'hint', style: { marginTop: 0 } }, tool === 'select' ? '표시를 눌러 선택하세요.' : '사진 위에 표시를 추가하세요.'),
      h('div', { class: 'mk-listhead' }, `표시 ${list.length}개`),
      listEl);
    drawList();
  }
  const listEl = h('div', { class: 'mk-list' });
  function drawList() {
    const nums = numOf();
    listEl.replaceChildren(...orderedMarks(board).map((m) => h('button', { class: 'mk-li' + (m.id === sel ? ' on' : ''), style: { '--odc': color() }, onclick: () => { if (m.view !== vid) { vid = m.view; } sel = m.id; drawAll(); } },
      h('span', { class: 'od-num' }, String(nums.get(m.id))), h('span', { class: 'mk-lt' }, String(m.title || '').trim() || (m.kind === 'box' ? '(네모)' : '(핀)')))));
  }
  function drawAll() { drawTabs(); drawPic(); drawOver(); drawSide(); }

  // ---------- 조작 ----------
  const pt = (e) => {
    const r = over.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };
  over.addEventListener('pointerdown', (e) => {
    if (drag) return;
    e.preventDefault();
    const p = pt(e);
    const corner = e.target.dataset?.corner;
    const hitEl = e.target.closest('.mk-mark');
    over.setPointerCapture(e.pointerId);
    if (corner && mark()) {
      const m = mark();
      drag = { kind: 'resize', id: m.id, corner, fx: corner.includes('w') ? m.x + m.w : m.x, fy: corner.includes('n') ? m.y + m.h : m.y, pid: e.pointerId };
      return;
    }
    if (hitEl && (tool === 'select' || hitEl.dataset.id === sel)) {
      sel = hitEl.dataset.id;
      const m = mark();
      drag = { kind: 'move', id: m.id, sx: p.x, sy: p.y, ox: m.x, oy: m.y, pid: e.pointerId, moved: false };
      drawOver(); drawSide();
      return;
    }
    if (hitEl && tool !== 'select') {
      // 다른 표시를 누르면 선택만
      sel = hitEl.dataset.id; drawOver(); drawSide();
      return;
    }
    if (tool === 'pin') {
      const m = { id: uid('mk'), view: vid, kind: 'pin', x: p.x, y: p.y, w: 0, h: 0, title: '', desc: '', assetId: null, crop: null };
      board.marks.push(m); sel = m.id; commit(); drawOver(); drawSide();
      drag = { kind: 'move', id: m.id, sx: p.x, sy: p.y, ox: m.x, oy: m.y, pid: e.pointerId, moved: false };
      return;
    }
    if (tool === 'box') {
      const m = { id: uid('mk'), view: vid, kind: 'box', x: p.x, y: p.y, w: 0, h: 0, title: '', desc: '', assetId: null, crop: null };
      board.marks.push(m); sel = m.id;
      drag = { kind: 'new', id: m.id, fx: p.x, fy: p.y, pid: e.pointerId };
      drawOver();
      return;
    }
    sel = null; drawOver(); drawSide();
  });
  over.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    e.preventDefault();
    const p = pt(e);
    const m = board.marks.find((x) => x.id === drag.id);
    if (!m) return;
    if (drag.kind === 'move') {
      const dx = p.x - drag.sx, dy = p.y - drag.sy;
      if (Math.abs(dx) + Math.abs(dy) > 0.003) drag.moved = true;
      m.x = clamp(drag.ox + dx, 0, 1 - m.w); m.y = clamp(drag.oy + dy, 0, 1 - m.h);
    } else {
      m.x = Math.min(drag.fx, p.x); m.y = Math.min(drag.fy, p.y);
      m.w = Math.abs(p.x - drag.fx); m.h = Math.abs(p.y - drag.fy);
    }
    drawOver();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; drag = null;
    const m = board.marks.find((x) => x.id === d.id);
    if (d.kind === 'new' && m && (m.w < 0.012 || m.h < 0.012)) {
      // 너무 작으면 취소
      board.marks = board.marks.filter((x) => x.id !== m.id); sel = null; drawOver(); drawSide(); return;
    }
    if (d.kind !== 'move' || d.moved) commit();
    drawOver(); drawSide();
  };
  over.addEventListener('pointerup', end);
  over.addEventListener('pointercancel', end);
  const onKey = (e) => {
    if (!sel || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); board.marks = board.marks.filter((x) => x.id !== sel); sel = null; commit(); drawAll(); }
  };
  window.addEventListener('keydown', onKey, true);

  drawTools();
  drawAll();
  return dlg;
}
