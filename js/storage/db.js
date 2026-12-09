// 브라우저 저장소(IndexedDB): 프로젝트·이미지/폰트 파일·템플릿·설정
// 이 기기·이 브라우저에만 저장되므로, 다른 기기로 옮기거나 백업할 때는 프로젝트 파일(.json)을 사용한다.
const DB_NAME = 'appearance-sheet';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(DB_NAME, VERSION); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      if (!db.objectStoreNames.contains('templates')) db.createObjectStore('templates', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('저장소가 다른 탭에서 사용 중입니다'));
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((r) => { out = r; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('저장 실패'));
  });
}
const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// 클라우드 저장 연결: 브라우저 저장소에 쓰고 지울 때 클라우드에도 같은 변경을 전달 (persist.js가 설정)
const mirror = {};
export function setMirror(m) { Object.assign(mirror, m); }
const putProjectLocal = (project) => tx('projects', 'readwrite', (s) => s.put({ id: project.id, name: project.name, updatedAt: project.updatedAt || Date.now(), project }));
const putTemplateLocal = (t) => tx('templates', 'readwrite', (s) => s.put(t));

export const db = {
  available: async () => { try { await open(); return true; } catch { return false; } },
  // 클라우드에서 내려받은 내용을 다시 클라우드로 보내지 않고 브라우저에만 저장
  local: { putProject: putProjectLocal, putTemplate: putTemplateLocal },
  // 프로젝트
  putProject: async (project) => { await putProjectLocal(project); mirror.project?.(project); },
  getProject: async (id) => (await tx('projects', 'readonly', (s) => req2p(s.get(id))))?.project || null,
  getProjectRecord: (id) => tx('projects', 'readonly', (s) => req2p(s.get(id))),
  listProjects: async () => {
    const all = await tx('projects', 'readonly', (s) => req2p(s.getAll()));
    return (all || []).map((r) => ({ id: r.id, name: r.name, updatedAt: r.updatedAt, project: r.project })).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  deleteProject: async (id) => { await tx('projects', 'readwrite', (s) => s.delete(id)); mirror.deleteProject?.(id); },
  // 이미지·폰트 파일
  // 사파리(특히 아이폰·아이패드 앱 안)는 IndexedDB에 Blob을 넣으면 실패하는 경우가 있어
  // 바이트 배열(ArrayBuffer)과 형식으로 나눠 저장한다.
  putBlob: async (id, blob) => {
    const rec = { buf: await blob.arrayBuffer(), type: blob.type || '', size: blob.size };
    return tx('blobs', 'readwrite', (s) => s.put(rec, id));
  },
  getBlob: async (id) => {
    const v = await tx('blobs', 'readonly', (s) => req2p(s.get(id)));
    if (!v) return null;
    if (v instanceof Blob) return v; // 이전 형식
    if (v.buf) return new Blob([v.buf], { type: v.type || '' });
    return null;
  },
  hasBlob: async (id) => !!(await tx('blobs', 'readonly', (s) => req2p(s.getKey(id)))),
  blobKeys: () => tx('blobs', 'readonly', (s) => req2p(s.getAllKeys())),
  deleteBlob: (id) => tx('blobs', 'readwrite', (s) => s.delete(id)),
  // 템플릿
  putTemplate: async (t) => { await putTemplateLocal(t); mirror.template?.(t); },
  listTemplates: async () => ((await tx('templates', 'readonly', (s) => req2p(s.getAll()))) || []).sort((a, b) => b.createdAt - a.createdAt),
  deleteTemplate: async (id) => { await tx('templates', 'readwrite', (s) => s.delete(id)); mirror.deleteTemplate?.(id); },
  getTemplate: (id) => tx('templates', 'readonly', (s) => req2p(s.get(id))),
  // 설정
  getMeta: (k) => tx('meta', 'readonly', (s) => req2p(s.get(k))),
  setMeta: (k, v) => tx('meta', 'readwrite', (s) => s.put(v, k)),
};

// 프로젝트들이 참조하지 않는 파일 정리
export async function collectGarbage() {
  const used = new Set();
  for (const p of await db.listProjects()) {
    for (const id of Object.keys(p.project.assets || {})) used.add(id);
    for (const f of p.project.fonts || []) used.add(f.assetId);
  }
  for (const t of await db.listTemplates()) {
    for (const id of Object.keys(t.project?.assets || {})) used.add(id);
    for (const f of t.project?.fonts || []) used.add(f.assetId);
  }
  let n = 0;
  for (const k of await db.blobKeys()) if (!used.has(k)) { await db.deleteBlob(k); n++; }
  return n;
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { used: e.usage || 0, quota: e.quota || 0 } : null;
  } catch { return null; }
}
