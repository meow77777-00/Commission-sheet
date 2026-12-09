// 외관 디테일 그래픽 편집기 (모달)
// 선화 도안 위에 점·흉터·피어싱·액세서리·문신·자유 그리기·화살표·텍스트를 배치하고
// 이동·크기 조절·회전·색 변경·복제·삭제한다. 변경은 즉시 외관표에 반영된다.
import { h, uid, deepClone, toast } from '../util.js';
import { modal, field, colorInput, rangeInput, textInput, seg, selectInput, checkbox } from '../ui/widgets.js';
import { DETAIL_BASES, BASE_ORDER, ITEM_TYPES, ITEM_ORDER, TATTOO_SHAPES, detailSVG, itemSVG, sheetSide, sheetTitle } from '../render/detail.js';
import { addBlob, pickFile } from '../core/assets.js';

const KEEP_ASPECT = new Set(['mole', 'studPiercing', 'ringPiercing', 'tattoo', 'label', 'draw']);
const STROKED = new Set(['scar', 'ringPiercing', 'earring', 'ring', 'necklace', 'tattoo', 'draw', 'arrow']);

export function newSheet(base) {
  return { id: uid('ds'), base, mirror: false, side: null, uploadAssetId: null, caption: '', items: [] };
}

export function openDetailEditor(store, regionKey, moduleId, sheetId) {
  const find = (p) => p.regions[regionKey]?.modules.find((m) => m.id === moduleId)?.data.sheets.find((s) => s.id === sheetId);
  let sheet = deepClone(find(store.project));
  if (!sheet) return;
  let sel = null;        // 선택한 요소 id
  let tool = 'select';   // 'select' | 'draw'
  let drag = null;

  const commit = (mergeKey) => store.update((p) => {
    const s = find(p);
    if (s) Object.assign(s, deepClone(sheet));
  }, { label: 'input', mergeKey: mergeKey ? `detail:${sheet.id}:${mergeKey}` : null });
  const item = () => sheet.items.find((x) => x.id === sel);

  // ---------- 레이아웃 ----------
  const art = h('div', { class: 'de-art' });
  const stageWrap = h('div', { class: 'de-stage' }, art);
  const toolsEl = h('div', { class: 'de-tools' });
  const propsEl = h('div', { class: 'de-props' });
  const topEl = h('div', { class: 'de-top' });
  const body = h('div', { class: 'de' }, topEl, h('div', { class: 'de-main' }, toolsEl, stageWrap, propsEl));
  const dlg = modal('외관 디테일 편집', body, {
    wide: true,
    footer: [h('span', { class: 'hint', style: { marginRight: 'auto' } }, '요소를 끌어 옮기고, 모서리로 크기, 위쪽 원으로 회전합니다. Delete 삭제 · Ctrl+D 복제 · Shift 비율 고정'), h('button', { class: 'btn on', onclick: () => dlg.close() }, '완료')],
    onClose: () => { unsub(); window.removeEventListener('keydown', onKey, true); store.emit({ type: 'project', label: 'struct' }); },
  });
  dlg.el.classList.add('de-modal');

  // ---------- 상단: 도안 설정 ----------
  function drawTop() {
    const b = DETAIL_BASES[sheet.base];
    topEl.replaceChildren(
      h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
        h('div', { style: { width: '150px' } }, selectInput(sheet.base, BASE_ORDER.map((k) => [k, k === 'earL' ? '왼쪽 귀' : k === 'earR' ? '오른쪽 귀' : DETAIL_BASES[k].label]), (v) => { sheet.base = v; commit(); drawAll(); })),
        b.sided ? h('div', {}, seg(sheet.mirror ? 'm' : 'n', [['n', sheet.base === 'eye' ? '오른쪽 눈' : sheet.base === 'faceSide' ? '왼쪽 옆얼굴' : '왼손'], ['m', sheet.base === 'eye' ? '왼쪽 눈' : sheet.base === 'faceSide' ? '오른쪽 옆얼굴' : '오른손']], (v) => { sheet.mirror = v === 'm'; commit(); drawAll(); })) : null,
        sheet.base === 'upload' ? h('button', { class: 'btn', onclick: async () => {
          const f = await pickFile('image/*'); if (!f) return;
          try { const meta = await addBlob(f, f.name); store.update((p) => { p.assets[meta.id] = meta; }, { label: 'input' }); sheet.uploadAssetId = meta.id; commit(); drawAll(); } catch (e) { toast(e.message); }
        } }, sheet.uploadAssetId ? '이미지 교체' : '도안 이미지 올리기') : null,
        sheet.base === 'upload' ? h('div', {}, seg(sheet.side || '', [['', '좌우 없음'], ['L', '왼쪽'], ['R', '오른쪽']], (v) => { sheet.side = v || null; commit(); drawAll(); })) : null,
        h('div', { style: { flex: '1', minWidth: '160px' } }, textInput(sheet.caption, (v) => { sheet.caption = v; commit('cap'); }, { placeholder: `캡션 (비우면 '${sheetTitle({ ...sheet, caption: '' })}')` })),
      ),
      b.front ? h('div', { class: 'hint' }, '정면 도안입니다. 그림 왼쪽이 캐릭터의 오른쪽(R), 그림 오른쪽이 캐릭터의 왼쪽(L)입니다.') : null,
      b.back ? h('div', { class: 'hint' }, '뒷모습 도안입니다. 그림 왼쪽이 캐릭터의 왼쪽(L), 그림 오른쪽이 캐릭터의 오른쪽(R)입니다.') : null,
    );
  }

  // ---------- 도구 ----------
  function drawTools() {
    toolsEl.replaceChildren(
      h('div', { class: 'flabel' }, '요소 추가'),
      ...ITEM_ORDER.map((k) => h('button', {
        class: 'de-tool' + (tool === 'draw' && k === 'draw' ? ' on' : ''),
        onclick: () => {
          if (k === 'draw') { tool = tool === 'draw' ? 'select' : 'draw'; sel = null; drawAll(); if (tool === 'draw') toast('캔버스 위에 끌어서 그리세요'); return; }
          tool = 'select';
          const T = ITEM_TYPES[k];
          // 새 요소는 겹치지 않게 조금씩 비켜서 배치
          const n = sheet.items.length % 6;
          const it = { id: uid('di'), kind: k, x: 500 + (n % 3 - 1) * 120, y: 420 + Math.floor(n / 3) * 160, w: T.w, h: T.h, rot: 0, color: T.color, sw: 6 };
          if (k === 'label') it.text = T.text;
          if (k === 'tattoo') it.shape = 'star';
          sheet.items.push(it); sel = it.id; commit(); drawAll();
        },
      }, h('span', { class: 'de-ico', html: toolIcon(k) }), ITEM_TYPES[k].label)),
    );
  }

  // ---------- 캔버스 ----------
  let svg;
  function drawArt() {
    art.innerHTML = detailSVG(sheet);
    svg = art.querySelector('svg');
    // 얇은 선도 잡기 쉽도록 투명 히트 영역 추가
    const hits = sheet.items.map((it) => {
      const w = Math.max(it.w, 44), hh = Math.max(it.h, 44);
      return `<rect data-hit="${it.id}" x="${-w / 2}" y="${-hh / 2}" width="${w}" height="${hh}" fill="transparent" transform="translate(${it.x} ${it.y}) rotate(${it.rot || 0})" style="cursor:move"/>`;
    }).join('');
    svg.insertAdjacentHTML('beforeend', `<g class="de-hits">${hits}</g><g class="de-sel"></g><g class="de-ink"></g>`);
    svg.style.cursor = tool === 'draw' ? 'crosshair' : 'default';
    drawSel();
  }
  const unit = () => 1000 / (svg?.getBoundingClientRect().width || 1000);
  function drawSel() {
    const g = svg?.querySelector('.de-sel');
    if (!g) return;
    const it = item();
    if (!it) { g.innerHTML = ''; return; }
    const u = unit(), hs = 9 * u, w = it.w + 16 * u, hh = it.h + 16 * u;
    const corner = (cx, cy, c) => `<rect data-h="${c}" x="${cx - hs}" y="${cy - hs}" width="${hs * 2}" height="${hs * 2}" rx="${hs * 0.4}" fill="#fff" stroke="#2f6fde" stroke-width="${2 * u}" style="cursor:nwse-resize"/>`;
    g.innerHTML = `<g transform="translate(${it.x} ${it.y}) rotate(${it.rot || 0})">
      <rect x="${-w / 2}" y="${-hh / 2}" width="${w}" height="${hh}" fill="none" stroke="#2f6fde" stroke-width="${2 * u}" stroke-dasharray="${6 * u} ${4 * u}"/>
      <line x1="0" y1="${-hh / 2}" x2="0" y2="${-hh / 2 - 26 * u}" stroke="#2f6fde" stroke-width="${2 * u}"/>
      <circle data-h="rot" cx="0" cy="${-hh / 2 - 30 * u}" r="${hs}" fill="#fff" stroke="#2f6fde" stroke-width="${2 * u}" style="cursor:grab"/>
      ${corner(-w / 2, -hh / 2, 'nw')}${corner(w / 2, -hh / 2, 'ne')}${corner(-w / 2, hh / 2, 'sw')}${corner(w / 2, hh / 2, 'se')}</g>`;
  }
  const pt = (e) => {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const r = p.matrixTransform(svg.getScreenCTM().inverse());
    return [r.x, r.y];
  };
  const updateItemEl = (it) => {
    const old = svg.querySelector(`g[data-item="${CSS.escape(it.id)}"]`);
    if (old) old.outerHTML = itemSVG(it);
    const hit = svg.querySelector(`[data-hit="${CSS.escape(it.id)}"]`);
    if (hit) hit.setAttribute('transform', `translate(${it.x} ${it.y}) rotate(${it.rot || 0})`);
    drawSel();
  };

  art.addEventListener('pointerdown', (e) => {
    if (!svg) return;
    art.setPointerCapture(e.pointerId);
    const [x, y] = pt(e);
    if (tool === 'draw') { drag = { type: 'draw', pts: [[x, y]] }; return; }
    const hd = e.target.closest('[data-h]');
    const it = item();
    if (hd && it) {
      drag = { type: hd.dataset.h === 'rot' ? 'rot' : 'resize', corner: hd.dataset.h, start: [x, y], orig: { ...it } };
      return;
    }
    const hit = e.target.closest('[data-hit]');
    if (hit) {
      sel = hit.dataset.hit;
      drag = { type: 'move', start: [x, y], orig: { ...item() } };
      drawSel(); drawProps();
      return;
    }
    sel = null; drawSel(); drawProps();
  });
  art.addEventListener('pointermove', (e) => {
    if (!drag || !svg) return;
    const [x, y] = pt(e);
    if (drag.type === 'draw') {
      drag.pts.push([x, y]);
      const d = drag.pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
      svg.querySelector('.de-ink').innerHTML = `<path d="${d}" fill="none" stroke="${ITEM_TYPES.draw.color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
      return;
    }
    const it = item(); if (!it) return;
    const o = drag.orig;
    if (drag.type === 'move') {
      it.x = Math.round(o.x + x - drag.start[0]); it.y = Math.round(o.y + y - drag.start[1]);
    } else if (drag.type === 'resize') {
      // 중심 고정, 요소 로컬 좌표에서 크기 계산
      const a = -(o.rot || 0) * Math.PI / 180;
      const dx = x - o.x, dy = y - o.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      let w = Math.max(8, Math.abs(lx) * 2 - 16 * unit()), hh = Math.max(8, Math.abs(ly) * 2 - 16 * unit());
      if (KEEP_ASPECT.has(it.kind) || e.shiftKey) { const k = Math.max(w / o.w, hh / o.h); w = o.w * k; hh = o.h * k; }
      it.w = Math.round(w); it.h = Math.round(hh);
    } else if (drag.type === 'rot') {
      let deg = Math.atan2(y - o.y, x - o.x) * 180 / Math.PI + 90;
      const near = Math.round(deg / 15) * 15;
      if (Math.abs(deg - near) < 5) deg = near;
      it.rot = Math.round(((deg + 540) % 360) - 180);
    }
    drag.moved = true;
    updateItemEl(it);
  });
  const endDrag = () => {
    const d = drag; drag = null;
    if (!d) return;
    if (d.type === 'draw') {
      svg.querySelector('.de-ink').innerHTML = '';
      if (d.pts.length < 3) return;
      const xs = d.pts.map((p) => p[0]), ys = d.pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const w = Math.max(x1 - x0, 6), hh = Math.max(y1 - y0, 6);
      const step = Math.max(1, Math.floor(d.pts.length / 300));
      const points = d.pts.filter((_, i) => i % step === 0).map(([px, py]) => [+((px - x0) / w).toFixed(4), +((py - y0) / hh).toFixed(4)]);
      const it = { id: uid('di'), kind: 'draw', x: Math.round(x0 + w / 2), y: Math.round(y0 + hh / 2), w: Math.round(w), h: Math.round(hh), rot: 0, color: ITEM_TYPES.draw.color, sw: 6, points };
      sheet.items.push(it); sel = it.id;
      commit(); drawArt(); drawProps();
      return;
    }
    if (d.moved) { commit(); drawProps(); }
  };
  art.addEventListener('pointerup', endDrag);
  art.addEventListener('pointercancel', endDrag);

  // ---------- 속성 ----------
  function drawProps() {
    const it = item();
    if (!it) {
      propsEl.replaceChildren(h('div', { class: 'flabel' }, '요소 목록'),
        sheet.items.length ? h('div', { class: 'de-list' }, sheet.items.map((x) => h('button', { class: 'de-li', onclick: () => { sel = x.id; drawSel(); drawProps(); } },
          h('span', { class: 'sw', style: { background: x.color } }), ITEM_TYPES[x.kind].label + (x.kind === 'label' ? ` · ${x.text}` : '')))) : h('div', { class: 'hint' }, '왼쪽에서 요소를 추가하세요. 같은 도안에 여러 요소를 함께 놓을 수 있습니다.'));
      return;
    }
    const upd = (fn, key) => { fn(it); updateItemEl(it); commit(key); };
    propsEl.replaceChildren(...[
      h('div', { class: 'flabel', style: { fontSize: '13px', color: 'var(--ui-text)' } }, ITEM_TYPES[it.kind].label),
      it.kind === 'label' ? field('텍스트', textInput(it.text, (v) => upd((x) => { x.text = v; x.w = Math.max(60, Math.round(v.length * x.h * 0.85)); }, 'text'))) : null,
      it.kind === 'tattoo' ? field('모양', selectInput(it.shape || 'star', Object.entries(TATTOO_SHAPES), (v) => upd((x) => { x.shape = v; }))) : null,
      it.kind === 'tattoo' ? checkbox('색 채우기', it.fill !== false, (v) => upd((x) => { x.fill = v; })) : null,
      it.kind === 'label' ? checkbox('흰 테두리 (가독성)', !!it.bg, (v) => upd((x) => { x.bg = v; })) : null,
      field('색', colorInput(it.color, (v) => upd((x) => { x.color = v; }, 'color'))),
      STROKED.has(it.kind) ? field('선 굵기', rangeInput(it.sw || 6, { min: 1, max: 30 }, (v) => upd((x) => { x.sw = v; }, 'sw'))) : null,
      field('너비', rangeInput(it.w, { min: 6, max: 1000 }, (v) => upd((x) => { if (KEEP_ASPECT.has(x.kind)) x.h = Math.round(x.h * v / x.w); x.w = v; }, 'w'))),
      !KEEP_ASPECT.has(it.kind) ? field('높이', rangeInput(it.h, { min: 6, max: 1000 }, (v) => upd((x) => { x.h = v; }, 'h'))) : null,
      field('회전 (°)', rangeInput(it.rot || 0, { min: -180, max: 180 }, (v) => upd((x) => { x.rot = v; }, 'rot'))),
      h('div', { class: 'tool-row', style: { marginTop: '12px' } },
        h('button', { class: 'btn', onclick: dup }, '복제'),
        h('button', { class: 'btn', onclick: () => order(1) }, '앞으로'),
        h('button', { class: 'btn', onclick: () => order(-1) }, '뒤로'),
        h('button', { class: 'btn danger', onclick: del }, '삭제')),
      h('button', { class: 'btn block', style: { marginTop: '10px' }, onclick: () => { sel = null; drawSel(); drawProps(); } }, '선택 해제'),
    ].filter(Boolean));
  }
  function dup() { const it = item(); if (!it) return; const c = { ...deepClone(it), id: uid('di'), x: it.x + 30, y: it.y + 30 }; sheet.items.push(c); sel = c.id; commit(); drawArt(); drawProps(); }
  function del() { if (!sel) return; sheet.items = sheet.items.filter((x) => x.id !== sel); sel = null; commit(); drawArt(); drawProps(); }
  function order(d) {
    const i = sheet.items.findIndex((x) => x.id === sel); const j = i + d;
    if (i < 0 || j < 0 || j >= sheet.items.length) return;
    [sheet.items[i], sheet.items[j]] = [sheet.items[j], sheet.items[i]]; commit(); drawArt();
  }

  function drawAll() { drawTop(); drawTools(); drawArt(); drawProps(); }

  const onKey = (e) => {
    const editing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if (editing) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); e.stopImmediatePropagation(); del(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && sel) { e.preventDefault(); e.stopImmediatePropagation(); dup(); }
    else if (/^Arrow/.test(e.key) && sel) {
      e.preventDefault(); e.stopImmediatePropagation();
      const s = e.shiftKey ? 20 : 4, it = item();
      it.x += e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0;
      it.y += e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
      updateItemEl(it); commit('nudge');
    }
  };
  window.addEventListener('keydown', onKey, true);
  // 실행 취소/다시 실행 시 편집기 내용 동기화
  const unsub = store.subscribe((r) => {
    if (r.type !== 'project' || (r.label !== 'undo' && r.label !== 'redo')) return;
    const s = find(store.project);
    if (!s) { dlg.close(); return; }
    sheet = deepClone(s);
    if (!sheet.items.some((x) => x.id === sel)) sel = null;
    drawAll();
  });
  drawAll();
  new ResizeObserver(() => drawSel()).observe(art);
  return dlg;
}

function toolIcon(k) {
  const T = ITEM_TYPES[k];
  if (k === 'label') return '<svg viewBox="0 0 24 24"><text x="12" y="17" font-size="15" font-weight="800" text-anchor="middle" fill="currentColor" font-family="sans-serif">Aa</text></svg>';
  if (k === 'draw') return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 17c3-6 6 2 9-4s5-3 9-8"/></svg>';
  const it = { id: 'i', kind: k, x: 0, y: 0, w: T.w, h: T.h, rot: 0, color: 'currentColor', sw: 6, shape: 'star', text: 'T' };
  const s = Math.max(T.w, T.h) * 1.15;
  return `<svg viewBox="${-s / 2} ${-s / 2} ${s} ${s}">${itemSVG(it)}</svg>`;
}
