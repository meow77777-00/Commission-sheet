// 자동 저장·프로젝트 열기 (브라우저 저장소 연결)
import { db, collectGarbage } from './db.js';
import { setAssetHooks, registerBlob, hasAsset, assetBlob } from '../core/assets.js';
import { setFontHooks, activateProjectFonts } from '../core/fonts.js';
import { migrate } from './files.js';
import { debounce, toast, uid, deepClone } from '../util.js';

export function createPersistence(store, { onStatus } = {}) {
  let enabled = false;
  let lastSaved = 0;
  const stored = new Set();   // 저장소에 들어간 것이 확인된 파일
  let blobWarned = false;
  // 파일 저장 + 읽어서 확인 (실패하면 한 번 안내)
  async function storeBlob(id, blob) {
    try {
      await db.putBlob(id, blob);
      const back = await db.getBlob(id);
      if (!back || back.size !== blob.size) throw new Error('verify');
      stored.add(id);
      return true;
    } catch (e) {
      console.warn('blob store failed', id, e);
      if (!blobWarned) { blobWarned = true; toast('이 브라우저에서는 사진을 자동 저장하지 못했습니다. ‘저장 → .json 내려받기’로 꼭 보관해 주세요', 6000); }
      return false;
    }
  }
  // 프로젝트가 쓰는 파일 중 아직 저장되지 않은 것을 저장 (예전 저장 실패분 보완)
  async function ensureBlobs(project) {
    const ids = [...Object.keys(project.assets || {}), ...(project.fonts || []).map((f) => f.assetId)];
    for (const id of ids) {
      if (stored.has(id)) continue;
      const b = assetBlob(id);
      if (!b) continue;
      if (await db.hasBlob(id).catch(() => false)) { stored.add(id); continue; }
      await storeBlob(id, b);
    }
  }
  const status = (s) => onStatus?.(s);

  const saveNow = async () => {
    if (!enabled) return false;
    try {
      status({ state: 'saving' });
      await ensureBlobs(store.project);
      await db.putProject(store.project);
      await db.setMeta('lastProjectId', store.project.id);
      lastSaved = Date.now();
      status({ state: 'saved', at: lastSaved });
      return true;
    } catch (e) {
      console.error(e);
      status({ state: 'error', message: /quota/i.test(String(e?.name || e)) ? '저장 공간이 부족합니다' : '저장하지 못했습니다' });
      return false;
    }
  };
  const autosave = debounce(saveNow, 700);

  // 프로젝트에 필요한 이미지·폰트 파일을 저장소에서 꺼내 등록
  async function hydrate(project) {
    const ids = [...Object.keys(project.assets || {}), ...(project.fonts || []).map((f) => f.assetId)];
    let missing = 0;
    for (const id of ids) {
      if (hasAsset(id)) continue;
      const b = await db.getBlob(id).catch(() => null);
      if (b) { registerBlob(id, b); stored.add(id); } else missing++;
    }
    await activateProjectFonts(project);
    if (missing) toast(`사진 ${missing}개를 찾지 못했습니다. 빈 칸에 사진을 다시 올려 주세요`, 5000);
  }

  return {
    get enabled() { return enabled; },
    get lastSaved() { return lastSaved; },
    async init() {
      enabled = await db.available();
      if (!enabled) {
        status({ state: 'off' });
        toast('이 브라우저에서는 자동 저장을 쓸 수 없습니다. ‘저장 → 파일로 내려받기’로 보관해 주세요', 5000);
        return null;
      }
      // 새로 올린 이미지·폰트는 즉시 저장소에 보관 (새로고침해도 사라지지 않음)
      setAssetHooks({ onAdd: (id, blob) => storeBlob(id, blob) });
      setFontHooks({ onAdd: (id, blob) => storeBlob(id, blob) });
      try { await navigator.storage?.persist?.(); } catch { /* 무시 */ }
      store.subscribe((r) => { if (r.type === 'project') autosave(); });
      const lastId = await db.getMeta('lastProjectId');
      const p = lastId ? await db.getProject(lastId) : null;
      if (p) { await hydrate(p); return migrate(p); }
      return null;
    },
    saveNow,
    hydrate,
    async open(id) {
      await saveNow();
      const p = await db.getProject(id);
      if (!p) { toast('프로젝트를 찾지 못했습니다'); return false; }
      await hydrate(p);
      store.replace(migrate(p));
      await db.setMeta('lastProjectId', id);
      return true;
    },
    async startNew(project) {
      await saveNow();
      store.replace(project);
      await saveNow();
    },
    async duplicate(id) {
      const p = await db.getProject(id);
      if (!p) return null;
      const c = deepClone(p);
      c.id = uid('p'); c.name = p.name + ' (사본)'; c.createdAt = c.updatedAt = Date.now();
      await db.putProject(c);
      return c;
    },
    async remove(id) {
      await db.deleteProject(id);
      await collectGarbage().catch(() => {});
    },
  };
}
