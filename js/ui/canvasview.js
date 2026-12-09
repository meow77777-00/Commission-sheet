// 중앙 작업 영역: 실시간 외관표 렌더, 확대/축소/이동, 선택, 드래그 이동·크기 조절·회전, 스냅 가이드
import { h } from '../util.js';
import { computeLayout } from '../layout/engine.js';
import { renderSheet } from '../render/sheet.js';
import { MODULE_TYPES } from '../core/schema.js';
import { moveNode, resizeNode, rotateNode, moveSection } from '../core/commands.js';
import { icon } from './icons.js';

const SNAP_PX = 7; // 화면 픽셀 기준 스냅 거리

export function mountCanvas(store, { viewport, stage, host, zoomBar }) {
  const overlay = h('div', { id: 'sel-overlay' });
  viewport.append(overlay);
  const emptyHint = h('div', { class: 'empty-hint' }, h('div', {}, h('b', {}, '외관표가 비어 있습니다'), h('br'), '왼쪽 패널에서 이미지를 올리거나 내용을 입력하면', h('br'), '외관표가 자동으로 구성됩니다.', h('br'), h('span', { style: { fontSize: '12px' } }, '상단 ‘샘플’로 예시를 볼 수 있어요.')));
  viewport.parentElement.append(emptyHint);
  const view = { scale: 0.3, tx: 40, ty: 40, fit: true };
  let layout = null, prevRects = null, sheetEl = null, raf = 0;
  let drag = null; // 진행 중인 편집 조작
  const listeners = new Set();

  const applyView = () => {
    stage.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})`;
    zv.textContent = Math.round(view.scale * 100) + '%';
    drawOverlay();
  };
  const fit = () => {
    if (!layout) return;
    const vw = viewport.clientWidth, vh = viewport.clientHeight;
    const m = vw < 600 ? 16 : 48;
    view.scale = Math.max(0.02, Math.min((vw - m * 2) / layout.width, (vh - m * 2) / layout.height, 1.5));
    view.tx = (vw - layout.width * view.scale) / 2;
    view.ty = Math.max(m, (vh - layout.height * view.scale) / 2);
    view.fit = true;
    applyView();
  };
  const zoomAt = (factor, cx, cy) => {
    const ns = Math.min(4, Math.max(0.03, view.scale * factor));
    const k = ns / view.scale;
    view.tx = cx - (cx - view.tx) * k;
    view.ty = cy - (cy - view.ty) * k;
    view.scale = ns;
    view.fit = false;
    applyView();
  };

  const zv = h('span', { class: 'zv' }, '100%');
  const center = () => [viewport.clientWidth / 2, viewport.clientHeight / 2];
  zoomBar.append(
    h('button', { title: '축소', onclick: () => zoomAt(1 / 1.2, ...center()) }, icon('minus')),
    zv,
    h('button', { title: '확대', onclick: () => zoomAt(1.2, ...center()) }, icon('plus')),
    h('button', { class: 'wide', title: '화면에 맞추기', onclick: fit }, '맞추기'),
    h('button', { class: 'wide', title: '실제 크기 100%', onclick: () => { const [cx, cy] = center(); zoomAt(1 / view.scale, cx, cy); } }, '100%'),
  );

  // ---------- 렌더 ----------
  const relayout = () => {
    raf = 0;
    const animate = !!layout;
    layout = computeLayout(store.project);
    sheetEl = renderSheet(store.project, layout, host, { animate, prev: prevRects });
    prevRects = {};
    for (const n of layout.nodes) if (n.id) prevRects[n.id] = { x: n.x, y: n.y };
    const real = layout.nodes.filter((n) => n.kind !== 'deco').length;
    emptyHint.style.display = real ? 'none' : 'grid';
    stage.style.width = layout.width + 'px';
    stage.style.height = layout.height + 'px';
    // 선택한 모듈이 사라졌으면 선택 해제
    const sel = store.ui.selection;
    if (sel?.nodeId && !layout.nodes.some((n) => n.id === sel.nodeId)) {
      const alt = layout.nodes.find((n) => n.moduleId === sel.moduleId);
      store.ui.selection = alt ? { moduleId: sel.moduleId, nodeId: alt.id } : (store.findModule(sel.moduleId) ? { moduleId: sel.moduleId } : null);
    }
    if (view.fit) fit(); else applyView();
    for (const fn of listeners) fn(layout);
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(relayout); };
  store.subscribe((r) => {
    if (r.type === 'project') schedule();
    else if (r.type === 'ui' && 'selection' in r.patch) drawOverlay();
  });

  // ---------- 선택·핸들 오버레이 (화면 좌표) ----------
  const toScreen = (x, y) => [view.tx + x * view.scale, view.ty + y * view.scale];
  const selectedNodes = () => {
    const sel = store.ui.selection;
    if (!layout || !sel) return [];
    const all = layout.nodes.filter((n) => n.moduleId === sel.moduleId);
    const one = sel.nodeId && all.find((n) => n.id === sel.nodeId);
    return one ? [one] : all;
  };
  function boxFor(ns, tmp) {
    const r = tmp || {
      x: Math.min(...ns.map((n) => n.x)), y: Math.min(...ns.map((n) => n.y)),
      w: Math.max(...ns.map((n) => n.x + n.w)) - Math.min(...ns.map((n) => n.x)),
      h: Math.max(...ns.map((n) => n.y + n.h)) - Math.min(...ns.map((n) => n.y)),
      rot: ns.length === 1 ? ns[0].rot || 0 : 0,
    };
    const [sx, sy] = toScreen(r.x, r.y);
    return { left: sx - 1, top: sy - 1, width: r.w * view.scale + 2, height: r.h * view.scale + 2, rot: r.rot || 0 };
  }
  function drawOverlay(hoverId, tmpRect, guides) {
    overlay.replaceChildren();
    if (!layout || document.body.classList.contains('preview')) return;
    if (hoverId && hoverId !== store.ui.selection?.moduleId) {
      const hn = layout.nodes.filter((n) => n.moduleId === hoverId);
      if (hn.length) {
        const b = boxFor(hn);
        overlay.append(h('div', { class: 'sel-box hover', style: { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', transform: `rotate(${b.rot}deg)` } }));
      }
    }
    const ns = selectedNodes();
    if (ns.length) {
      const node = ns.length === 1 ? ns[0] : null;
      const b = boxFor(ns, tmpRect);
      const f = store.findModule(ns[0].moduleId);
      const locked = ns[0].locked;
      const box = h('div', { class: 'sel-box' + (locked ? ' locked' : ''), style: { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', transform: `rotate(${b.rot}deg)` } });
      const tag = [MODULE_TYPES[f?.module.type]?.label || ''];
      if (node?.free) tag.push('자유 배치');
      else if (node?.manual) tag.push('위치 조정됨');
      box.append(h('div', { class: 'sel-label' }, locked ? icon('lock') : null, tag.join(' · '), tmpRect ? ` ${Math.round(tmpRect.w)}×${Math.round(tmpRect.h)}` : ''));
      if (node && !locked) {
        for (const c of node.kind === 'block' ? ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'] : ['nw', 'ne', 'sw', 'se']) {
          box.append(h('div', { class: 'handle h-' + c, dataset: { handle: c } }));
        }
        if (node.free) box.append(h('div', { class: 'handle h-rot', dataset: { handle: 'rot' }, title: '회전' }));
      }
      overlay.append(box);
    }
    // 캔버스 아래 가장자리 손잡이: 끌어서 캔버스를 아래로 늘리기
    if (!document.body.classList.contains('preview')) {
      const [gx, gy] = toScreen(layout.width / 2, layout.height + (drag?.type === 'grow' ? drag.dy || 0 : 0));
      overlay.append(h('div', { class: 'canvas-grow', dataset: { handle: 'grow' }, title: '끌어서 캔버스 아래로 늘리기/줄이기', style: { left: gx + 'px', top: gy + 'px' } }));
      if (drag?.type === 'grow') {
        const [lx] = toScreen(0, 0), [rx] = toScreen(layout.width, 0);
        overlay.append(h('div', { class: 'grow-line', style: { left: lx + 'px', width: rx - lx + 'px', top: gy + 'px' } }));
      }
    }
    for (const g of guides || []) {
      if (g.axis === 'x') { const [sx] = toScreen(g.v, 0); overlay.append(h('div', { class: 'guide gx', style: { left: sx + 'px' } })); }
      else { const [, sy] = toScreen(0, g.v); overlay.append(h('div', { class: 'guide gy', style: { top: sy + 'px' } })); }
    }
  }

  // ---------- 스냅 ----------
  function snap(node, x, y, w, hgt) {
    const tol = SNAP_PX / view.scale;
    const xs = [], ys = [];
    for (const n of layout.nodes) {
      if (n.moduleId === node.moduleId || n.kind === 'deco') continue;
      xs.push(n.x, n.x + n.w / 2, n.x + n.w); ys.push(n.y, n.y + n.h / 2, n.y + n.h);
    }
    xs.push(0, layout.width / 2, layout.width); ys.push(0, layout.height / 2, layout.height);
    const P = store.project.design.padding; xs.push(P, layout.width - P); ys.push(P);
    const best = (cands, edges) => {
      let r = null;
      for (const c of cands) for (const [e, off] of edges) {
        const d = c - e;
        if (Math.abs(d) <= tol && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, v: c };
      }
      return r;
    };
    const bx = best(xs, [[x, 0], [x + w / 2, 0], [x + w, 0]]);
    const by = best(ys, [[y, 0], [y + hgt / 2, 0], [y + hgt, 0]]);
    const guides = [];
    if (bx) { x += bx.d; guides.push({ axis: 'x', v: bx.v }); }
    if (by) { y += by.d; guides.push({ axis: 'y', v: by.v }); }
    return { x, y, guides };
  }

  // ---------- 포인터 ----------
  const pointers = new Map();
  let pan = null, pinch = null, downInfo = null, spaceDown = false;
  const canvasPt = (e) => {
    const r = viewport.getBoundingClientRect();
    return [(e.clientX - r.left - view.tx) / view.scale, (e.clientY - r.top - view.ty) / view.scale];
  };
  const nodeEls = (nodeId) => sheetEl ? [...sheetEl.querySelectorAll(`[data-node-id="${CSS.escape(nodeId)}"]`)] : [];

  viewport.addEventListener('pointerdown', (e) => {
    viewport.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.scale };
      pan = null; downInfo = null; drag = null;
      return;
    }
    const preview = document.body.classList.contains('preview');
    // 핸들
    const hd = e.target.closest?.('[data-handle]');
    if (hd?.dataset.handle === 'grow' && !preview) {
      drag = { type: 'grow', sy: e.clientY, extra0: store.project.design.extraBottom || 0, dy: 0 };
      e.preventDefault();
      return;
    }
    const ns = selectedNodes();
    if (hd && ns.length === 1 && !preview) {
      const n = ns[0];
      drag = { type: hd.dataset.handle === 'rot' ? 'rotate' : 'resize', corner: hd.dataset.handle, node: n, start: canvasPt(e), rect: { x: n.x, y: n.y, w: n.w, h: n.h, rot: n.rot || 0 } };
      e.preventDefault();
      return;
    }
    const target = e.target.closest('[data-node-id]');
    downInfo = { x: e.clientX, y: e.clientY, target };
    if (target && !spaceDown && e.button === 0 && !preview) {
      const node = layout.nodes.find((n) => n.id === target.dataset.nodeId);
      if (node) {
        downInfo.node = node;
        if (!node.locked) drag = { type: 'pending-move', node, start: canvasPt(e), sx: e.clientX, sy: e.clientY };
        return;
      }
    }
    if (!target || spaceDown || e.button === 1 || preview) pan = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    else if (e.pointerType === 'touch') pan = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
  });

  viewport.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = viewport.getBoundingClientRect();
      zoomAt((pinch.s * d / pinch.d) / view.scale, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      return;
    }
    if (drag) {
      if (drag.type === 'grow') {
        // 0 아래로는 줄지 않음 (내용이 잘리지 않게)
        drag.dy = Math.max(-drag.extra0, (e.clientY - drag.sy) / view.scale);
        drawOverlay();
        return;
      }
      const [px, py] = canvasPt(e);
      const n = drag.node;
      if (drag.type === 'pending-move') {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
        drag.type = 'move';
        if (store.ui.selection?.nodeId !== n.id) store.setUI({ selection: { moduleId: n.moduleId, nodeId: n.id }, fromCanvas: true });
      }
      if (drag.type === 'move') {
        let x = n.x + px - drag.start[0], y = n.y + py - drag.start[1];
        let guides = [];
        if (!e.altKey) ({ x, y, guides } = snap(n, x, y, n.w, n.h));
        if (n.role === 'section') { x = n.x; guides = []; } // 아래 섹션은 위아래로만 (놓으면 순서가 바뀜)
        drag.dx = x - n.x; drag.dy = y - n.y;
        for (const el of nodeEls(n.id)) el.style.translate = `${drag.dx}px ${drag.dy}px`;
        drawOverlay(null, { x, y, w: n.w, h: n.h, rot: n.rot || 0 }, guides);
      } else if (drag.type === 'resize') {
        const r = drag.rect, c = drag.corner;
        const dx = px - drag.start[0], dy = py - drag.start[1];
        const keepAspect = n.kind !== 'block';
        let w = r.w, hgt = r.h;
        if (c.includes('e')) w = r.w + dx; else if (c.includes('w')) w = r.w - dx;
        w = Math.max(40, w);
        if (keepAspect) hgt = w * (r.h / r.w);
        else if (c.includes('s')) hgt = r.h + dy;
        else if (c.includes('n')) hgt = r.h - dy;
        hgt = Math.max(20, hgt);
        const x = c.includes('w') ? r.x + r.w - w : r.x;
        const y = c.includes('n') ? r.y + r.h - hgt : r.y;
        drag.newW = w; drag.newH = keepAspect ? null : hgt;
        drawOverlay(null, { x, y, w, h: hgt, rot: r.rot });
      } else if (drag.type === 'rotate') {
        const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
        let deg = Math.atan2(py - cy, px - cx) * 180 / Math.PI + 90;
        const near = Math.round(deg / 15) * 15;
        if (!e.altKey && Math.abs(deg - near) < 4) deg = near;
        deg = ((deg + 540) % 360) - 180;
        drag.deg = deg;
        for (const el of nodeEls(n.id)) el.style.transform = `rotate(${deg}deg)`;
        drawOverlay(null, { x: n.x, y: n.y, w: n.w, h: n.h, rot: deg });
      }
      return;
    }
    if (pan) {
      if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) > 3) viewport.classList.add('panning');
      view.tx = pan.tx + e.clientX - pan.x;
      view.ty = pan.ty + e.clientY - pan.y;
      view.fit = false;
      applyView();
      return;
    }
    if (!pointers.size) drawOverlay(e.target.closest?.('[data-module-id]')?.dataset.moduleId);
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    viewport.classList.remove('panning');
    const d = drag; drag = null;
    if (d && d.type === 'grow') {
      const v = Math.round(Math.max(0, d.extra0 + (d.dy || 0)));
      if (v !== d.extra0) store.update((p) => { p.design.extraBottom = v; }, { label: 'struct' }); else drawOverlay();
      downInfo = null; pan = null;
      return;
    }
    if (d && d.type === 'move') {
      // 아래 섹션은 끌면 순서만 바뀜 (다른 섹션과 겹치지 않게)
      if (d.node.role === 'section') {
        if (!moveSection(store, layout, d.node, Math.round(d.dy || 0))) { for (const el of nodeEls(d.node.id)) el.style.translate = ''; drawOverlay(); }
        downInfo = null; pan = null; return;
      }
      moveNode(store, layout, d.node, Math.round(d.dx || 0), Math.round(d.dy || 0));
      downInfo = null; pan = null;
      return;
    }
    if (d && d.type === 'resize') { if (d.newW) resizeNode(store, layout, d.node, d.newW, d.corner, d.newH); else drawOverlay(); downInfo = null; return; }
    if (d && d.type === 'rotate') { if (d.deg != null) rotateNode(store, d.node, d.deg); downInfo = null; return; }
    if (downInfo && Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) < 5 && !document.body.classList.contains('preview')) {
      const t = downInfo.target;
      store.setUI({ selection: t ? { moduleId: t.dataset.moduleId, nodeId: t.dataset.nodeId } : null, fromCanvas: true });
    }
    pan = null; downInfo = null;
  };
  viewport.addEventListener('dblclick', (e) => {
    // 포인터 캡처 때문에 이벤트 대상이 뷰포트가 되므로, 좌표로 노드를 찾음
    const t = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest?.('#sheet-host [data-node-id]')).find(Boolean);
    if (!t || document.body.classList.contains('preview')) return;
    window.dispatchEvent(new CustomEvent('edit-image', { detail: { moduleId: t.dataset.moduleId, nodeId: t.dataset.nodeId } }));
  });
  viewport.addEventListener('pointerup', end);
  viewport.addEventListener('pointercancel', end);
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
    else { view.tx -= e.deltaX; view.ty -= e.deltaY; view.fit = false; applyView(); }
  }, { passive: false });

  const isEditing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isEditing()) { spaceDown = true; viewport.style.cursor = 'grab'; }
    // 방향키로 미세 이동 (Shift = 10px)
    if (/^Arrow/.test(e.key) && !isEditing() && layout && !document.querySelector('.modal-back')) {
      const ns = selectedNodes();
      if (ns.length !== 1 || ns[0].locked) return;
      e.preventDefault();
      const s = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0;
      const dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
      moveNode(store, layout, ns[0], dx, dy);
    }
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; viewport.style.cursor = ''; } });
  new ResizeObserver(() => { if (view.fit) fit(); else drawOverlay(); }).observe(viewport);

  relayout();
  return {
    get layout() { return layout; },
    get sheet() { return sheetEl; },
    view, fit, relayout, onLayout: (fn) => listeners.add(fn), drawOverlay,
  };
}
