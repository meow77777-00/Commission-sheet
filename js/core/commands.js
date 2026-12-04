// 수동 편집 명령: 자동 배치 결과(layout)를 읽어 사용자 값(module.layout)만 변경한다.
// 엔진은 사용자 값을 덮어쓰지 않으므로 자동 배치와 충돌하지 않는다.
import { uid, deepClone, toast } from '../util.js';
import { MODULE_TYPES, defaultLayout } from './schema.js';

const withModule = (store, moduleId, fn, label = 'struct') => store.update((p) => {
  for (const k of ['A', 'pair', 'B']) {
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

// corner: 'nw' | 'ne' | 'sw' | 'se'
export function resizeNode(store, layout, node, newW, corner) {
  const oldW = node.w;
  if (Math.abs(newW - oldW) < 1) return;
  withModule(store, node.moduleId, (m) => {
    if (m.layout.locked) return;
    if (m.layout.mode === 'free' && m.layout.rect) {
      const r = m.layout.rect;
      const ratio = newW / oldW;
      if (corner.includes('w')) r.x += oldW - newW;
      if (corner.includes('n') && node.kind === 'image') r.y += node.h - node.h * ratio;
      r.w = Math.max(40, newW);
    } else if (node.kind === 'image' || node.kind === 'detail') {
      m.layout.scale = Math.max(0.3, Math.min(3, (m.layout.scale || 1) * (newW / oldW)));
    } else {
      m.layout.width = Math.max(200, Math.round(newW));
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
  withModule(store, moduleId, (m) => {
    if (m.layout.locked) { toast('잠긴 모듈입니다. 잠금을 해제한 뒤 복원하세요'); return; }
    m.layout = defaultLayout();
  });
}

export function resetAll(store) {
  let skipped = 0;
  store.update((p) => {
    for (const k of ['A', 'pair', 'B']) for (const m of p.regions[k].modules) {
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
    const all = ['A', 'pair', 'B'].flatMap((k) => p.regions[k].modules);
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
