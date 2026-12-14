// 수동 편집 명령: 자동 배치 결과(layout)를 읽어 사용자 값(module.layout)만 변경한다.
// 엔진은 사용자 값을 덮어쓰지 않으므로 자동 배치와 충돌하지 않는다.
import { uid, deepClone, toast } from '../util.js';
import { MODULE_TYPES, defaultLayout, regionKeys } from './schema.js';

const withModule = (store, moduleId, fn, label = 'struct') => store.update((p) => {
  for (const k of regionKeys(p)) {
    const m = p.regions[k].modules.find((x) => x.id === moduleId);
    if (m) { m.layout = { ...defaultLayout(), ...(m.layout || {}) }; fn(m, p, k); return; }
  }
}, { label });

// 여러 노드(두상 여러 장, 디테일 카드)를 가진 모듈은 흐름 안에서만 조정
export const canGoFree = (layout, moduleId) => layout.nodes.filter((n) => n.moduleId === moduleId).length === 1;

export function moveNode(store, layout, node, dx, dy) {
  if (!dx && !dy) return;
  withModule(store, node.moduleId, (m) => {
    if (m.layout.locked) return;
    if (m.layout.mode === 'free' && m.layout.rect) {
      m.layout.rect.x += dx; m.layout.rect.y += dy;
    } else {
      const offs = m.layout.offsets || (m.layout.offsets = {});
      const o = offs[node.id] || { x: 0, y: 0 };
      offs[node.id] = { x: Math.round(o.x + dx), y: Math.round(o.y + dy) };
      if (!offs[node.id].x && !offs[node.id].y) delete offs[node.id];
    }
  });
}

// 아래 섹션 끌기 = 순서 바꾸기 또는 위 여백: 다른 섹션 가운데를 넘으면 순서 교체, 아니면 끈 만큼 그 섹션 위 여백(gapAbove, 0 이상) — 겹치는 끌기 값은 저장하지 않음
export function moveSection(store, layout, node, dy) {
  const secs = layout.nodes.filter((n) => n.role === 'section').sort((a, b) => a.y - b.y);
  if (!secs.length || !dy) return false;
  // 끄는 섹션은 움직이는 쪽 끝(위로 끌면 윗변, 아래로 끌면 아랫변)이 다른 섹션의 가운데를 넘으면 자리가 바뀜
  const cy = (n) => (n.id === node.id ? (dy < 0 ? n.y + dy : n.y + n.h + dy) : n.y + n.h / 2);
  const order = [...secs].sort((a, b) => cy(a) - cy(b)).map((n) => n.moduleId);
  if (order.join() === secs.map((n) => n.moduleId).join()) {
    // 순서는 그대로 → 끈 만큼 이 섹션 위 여백 (0 아래로는 안 줄어듦, 겹치지 않음)
    let changed = false;
    withModule(store, node.moduleId, (m) => {
      if (m.layout.locked) return;
      const g0 = Math.max(0, m.layout.gapAbove || 0), g1 = Math.max(0, Math.round(g0 + dy));
      if (g1 !== g0) { changed = true; if (g1) m.layout.gapAbove = g1; else delete m.layout.gapAbove; }
    });
    return changed;
  }
  store.update((p) => {
    const arr = p.regions.below?.modules;
    if (!arr) return;
    const slots = arr.map((m, i) => (order.includes(m.id) ? i : -1)).filter((i) => i >= 0);
    const byId = Object.fromEntries(arr.map((m) => [m.id, m]));
    const inBelow = order.filter((id) => byId[id]);
    slots.forEach((slot, k) => { arr[slot] = byId[inBelow[k]]; });
    const mv = byId[node.moduleId]; if (mv?.layout) delete mv.layout.gapAbove; // 자리를 옮기면 그 섹션 위 여백은 처음부터
  }, { label: 'struct' });
  return true;
}

// 모든 두상 크기 함께(design.headshotLink): 한 캐릭터 두상 배율을 바꾸면 모든 캐릭터 두상 배율을 같게 (잠긴 모듈은 그대로)
export function syncHeadshotScale(p, scale) {
  for (const k of regionKeys(p)) for (const m of p.regions[k].modules) {
    if (m.type !== 'headshots') continue;
    m.layout = { ...defaultLayout(), ...(m.layout || {}) };
    if (m.layout.locked) continue;
    if (Math.abs((scale || 1) - 1) < 1e-6) delete m.layout.scale; else m.layout.scale = scale;
  }
}

export const SYM_MIN = 32, SYM_MAX = 480;

// handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
// 이미지: 비율 유지 크기(배율). 글·박스: 너비와 높이를 각각 (높이는 내용보다 작아지지 않음)
export function resizeNode(store, layout, node, newW, corner, newH = null) {
  const oldW = node.w, oldH = node.h;
  const wChanged = Math.abs(newW - oldW) >= 1, hChanged = newH != null && Math.abs(newH - oldH) >= 1;
  if (!wChanged && !hChanged) return;
  withModule(store, node.moduleId, (m, p) => {
    if (m.layout.locked) return;
    const isBlock = node.kind === 'block';
    // 상징물: 상자 크기를 바꾸면 칸(사진) 크기가 같은 비율로 커지고 작아짐 (상자는 늘 칸에 딱 맞음)
    if (isBlock && (m.type === 'symbols' || m.type === 'pairSymbols')) {
      if (!wChanged) return;
      const k = newW / oldW;
      const fit = (v) => Math.max(SYM_MIN, Math.min(SYM_MAX, Math.round(v * k)));
      m.data.size = fit(m.data.size || 130);
      for (const it of m.data.items) if (it.size) it.size = fit(it.size);
      if (m.layout.mode === 'free' && m.layout.rect) {
        const r = m.layout.rect;
        if (corner.includes('w')) r.x += oldW - newW;
        r.w = Math.max(40, Math.round(r.w * k));
      }
      delete m.layout.width;
      return;
    }
    if (m.layout.mode === 'free' && m.layout.rect) {
      const r = m.layout.rect;
      if (wChanged) {
        if (corner.includes('w')) r.x += oldW - newW;
        if (!isBlock && corner.includes('n')) r.y += oldH - oldH * (newW / oldW);
        r.w = Math.max(40, Math.round(newW));
      }
      if (isBlock && hChanged) {
        if (corner.includes('n')) r.y += oldH - newH;
        m.layout.minH = Math.max(0, Math.round(newH));
      }
    } else if (!isBlock) {
      m.layout.scale = Math.max(0.3, Math.min(3, (m.layout.scale || 1) * (newW / oldW)));
      if (m.type === 'headshots' && p.design.headshotLink) syncHeadshotScale(p, m.layout.scale);
    } else {
      if (wChanged) m.layout.width = Math.max(120, Math.round(newW));
      if (hChanged) m.layout.minH = Math.max(0, Math.round(newH));
    }
  });
}

export function rotateNode(store, node, deg) {
  withModule(store, node.moduleId, (m) => {
    if (m.layout.locked || m.layout.mode !== 'free' || !m.layout.rect) return;
    m.layout.rect.rot = Math.round(deg * 10) / 10;
  });
}

export function makeFree(store, layout, moduleId) {
  const node = layout.nodes.find((n) => n.moduleId === moduleId);
  if (!node || !canGoFree(layout, moduleId)) { toast('여러 장으로 구성된 모듈은 자동 배치 안에서만 이동할 수 있습니다'); return; }
  const o = layout.meta.origin[node.region] || { x: 0, y: 0 };
  withModule(store, moduleId, (m) => {
    m.layout.mode = 'free';
    m.layout.rect = { x: Math.round(node.x - o.x), y: Math.round(node.y - o.y), w: Math.round(node.w), rot: 0 };
    m.layout.offsets = {};
  });
}

export function backToFlow(store, moduleId) {
  withModule(store, moduleId, (m) => { m.layout.mode = 'auto'; m.layout.rect = null; });
}

export function resetModule(store, moduleId) {
  withModule(store, moduleId, (m, p) => {
    if (m.layout.locked) { toast('잠긴 모듈입니다. 잠금을 해제한 뒤 복원하세요'); return; }
    m.layout = defaultLayout();
    if (m.type === 'headshots' && p.design.headshotLink) syncHeadshotScale(p, 1);
  });
}

export function resetAll(store) {
  let skipped = 0;
  store.update((p) => {
    for (const k of regionKeys(p)) for (const m of p.regions[k].modules) {
      if (m.layout?.locked) { skipped++; continue; }
      m.layout = defaultLayout();
    }
  }, { label: 'struct' });
  toast(skipped ? `자동 정렬했습니다 (잠긴 모듈 ${skipped}개 제외)` : '모든 모듈을 자동 배치로 되돌렸습니다');
}

export function toggleLock(store, moduleId) {
  withModule(store, moduleId, (m) => { m.layout.locked = !m.layout.locked; });
}

export function zOrder(store, moduleId, op) {
  store.update((p) => {
    const all = regionKeys(p).flatMap((k) => p.regions[k].modules);
    const m = all.find((x) => x.id === moduleId);
    if (!m) return;
    m.layout = { ...defaultLayout(), ...(m.layout || {}) };
    const zs = all.map((x) => x.layout?.z || 0);
    if (op === 'front') m.layout.z = Math.max(...zs) + 1;
    else if (op === 'back') m.layout.z = Math.min(...zs) - 1;
    else if (op === 'up') m.layout.z = (m.layout.z || 0) + 1;
    else m.layout.z = (m.layout.z || 0) - 1;
  }, { label: 'struct' });
}

export function duplicateModule(store, moduleId) {
  const f = store.findModule(moduleId);
  if (!f) return null;
  if (!MODULE_TYPES[f.module.type].multiple) { toast('이 모듈은 영역마다 하나만 둘 수 있습니다'); return null; }
  const c = deepClone(f.module);
  c.id = uid('m');
  c.layout = { ...defaultLayout(), ...(c.layout || {}) };
  if (c.layout.mode === 'free' && c.layout.rect) { c.layout.rect.x += 40; c.layout.rect.y += 40; }
  c.layout.locked = false;
  store.update((p) => {
    const arr = p.regions[f.region].modules;
    arr.splice(arr.findIndex((x) => x.id === moduleId) + 1, 0, c);
  }, { label: 'struct' });
  return c.id;
}

export function deleteModule(store, moduleId) {
  const f = store.findModule(moduleId);
  if (!f) return;
  store.update((p) => { p.regions[f.region].modules = p.regions[f.region].modules.filter((x) => x.id !== moduleId); }, { label: 'struct' });
  store.setUI({ selection: null });
}
