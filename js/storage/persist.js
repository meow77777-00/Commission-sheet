// 자동 저장·프로젝트 열기 (브라우저 저장소 연결)
import { db, collectGarbage, setMirror } from './db.js';
import { connectCloud } from './cloud.js';
import { setAssetHooks, registerBlob, hasAsset, assetBlob } from '../core/assets.js';
import { setFontHooks, activateProjectFonts } from '../core/fonts.js';
import { migrate } from './files.js';
import { debounce, toast, uid, deepClone } from '../util.js';

export function createPersistence(store, { onStatus, onCloudOpen } = {}) {
  let enabled = false;
  let lastSaved = 0;
  // 클라우드: 'connecting' | 'ok' | 'syncing' | 'error' | 'off'(이 화면에서는 쓸 수 없음)
  let cloud = null, cloudState = 'connecting', cloudConn = null, pulled = null;
  let lastStatus = { state: 'idle' };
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
  const status = (s) => { if (s) lastStatus = s; onStatus?.({ ...lastStatus, cloud: cloudState }); };
  const setCloud = (st) => { cloudState = st; status(); };
  const getBlob = async (id) => assetBlob(id) || (await db.getBlob(id).catch(() => null));
  // 한 번도 손대지 않은 새 외관표(시작할 때 자동으로 만든 것)는 클라우드에 올리지 않음
  const worthSync = (p) => !!p && (p.updatedAt || 0) > (p.createdAt || 0);

  // 프로젝트 클라우드 저장: 프로젝트별로 모아서 잠시 뒤 한 번에 (같은 문서를 연달아 쓰지 않도록)
  const pending = new Map();
  let flushTimer = null;
  function queueProject(p) {
    if (!worthSync(p)) return;
    pending.set(p.id, p);
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 1500);
  }
  async function flush() {
    if (!pending.size) return;
    await ready();
    if (!cloud) { pending.clear(); return; }
    const list = [...pending.values()]; pending.clear();
    setCloud('syncing');
    try {
      let failed = 0;
      for (const p of list) failed += (await cloud.saveProject(p, getBlob, { last: p.id === store.project.id })) || 0;
      setCloud(failed ? 'error' : 'ok');
      if (failed) console.warn('cloud: some files not uploaded', failed);
    } catch (e) {
      console.warn('cloud save failed', e);
      setCloud(e?.code === 'quota_exceeded' ? 'full' : 'error');
    }
    if (pending.size) flush();
  }
  const ready = async () => { if (pulled) await pulled; };
  setMirror({
    project: (p) => queueProject(p),
    deleteProject: async (id) => { pending.delete(id); await ready(); cloud?.removeProject(id).catch((e) => console.warn(e)); },
    template: async (t) => { await ready(); cloud?.saveTemplate(t, getBlob).catch((e) => console.warn(e)); },
    deleteTemplate: async (id) => { await ready(); cloud?.removeTemplate(id).catch((e) => console.warn(e)); },
  });

  // 시작 시: 클라우드 → 브라우저 저장소로 내려받기 (더 새것만). 브라우저 쪽이 더 새것은 올림
  async function pull() {
    const [heads, theads, meta] = await Promise.all([cloud.projectHeads(), cloud.templateHeads(), cloud.meta()]);
    const local = await db.listProjects();
    const localMap = new Map(local.map((r) => [r.id, r]));
    const toPush = [];
    for (const hd of heads) {
      const rec = localMap.get(hd.id);
      if (!rec || (rec.updatedAt || 0) < (hd.updatedAt || 0)) {
        try { await db.local.putProject(await cloud.readProject(hd)); } catch (e) { console.warn('cloud read failed', hd.id, e); }
      } else if ((rec.updatedAt || 0) > (hd.updatedAt || 0)) toPush.push(rec.project);
    }
    const inCloud = new Set(heads.map((x) => x.id));
    for (const r of local) if (!inCloud.has(r.id) && worthSync(r.project)) toPush.push(r.project);
    const tLocal = await db.listTemplates();
    const tIds = new Set(tLocal.map((t) => t.id));
    for (const th of theads) if (!tIds.has(th.id)) { try { await db.local.putTemplate(await cloud.readTemplate(th)); } catch (e) { console.warn(e); } }
    const tCloud = new Set(theads.map((x) => x.id));
    for (const t of tLocal) if (!tCloud.has(t.id)) cloud.saveTemplate(t, getBlob).catch((e) => console.warn(e));
    for (const p of toPush) cloud.saveProject(p, getBlob).catch((e) => console.warn(e));
    // 이어서 열 외관표: 클라우드에 기록된 마지막 작업 → 없으면 가장 최근 것
    const fresh = await db.listProjects();
    const byId = new Map(fresh.map((r) => [r.id, r]));
    let target = meta?.lastProjectId && byId.has(meta.lastProjectId) ? meta.lastProjectId : null;
    if (!target && heads.length) target = [...heads].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0].id;
    return target ? byId.get(target) : null;
  }

  async function startCloud() {
    cloud = await (cloudConn || (cloudConn = connectCloud()));
    if (!cloud) { setCloud('off'); return; }
    setCloud('syncing');
    try {
      const rec = await pull();
      const cur = store.project;
      // 사용자가 아직 아무것도 고치지 않았을 때만 클라우드의 마지막 작업으로 바꿔 엶
      if (rec && !store.past.length && (rec.id !== cur.id || (rec.updatedAt || 0) > (cur.updatedAt || 0))) {
        await hydrate(rec.project);
        store.replace(migrate(rec.project));
        await db.setMeta('lastProjectId', rec.id);
        onCloudOpen?.(rec.project);
      } else if (cur && Object.keys(cur.assets || {}).some((id) => !hasAsset(id))) {
        // 열려 있는 외관표에 빠진 사진이 있으면 클라우드에서 채움
        await hydrate(cur, { quiet: true });
        store.emit({ type: 'project', label: 'struct' });
      }
      setCloud('ok');
    } catch (e) { console.warn('cloud pull failed', e); setCloud('error'); }
  }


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
  async function hydrate(project, { quiet = false } = {}) {
    const ids = [...Object.keys(project.assets || {}), ...(project.fonts || []).map((f) => f.assetId)];
    let missing = 0;
    for (const id of ids) {
      if (hasAsset(id)) continue;
      let b = await db.getBlob(id).catch(() => null);
      if (b) { registerBlob(id, b); stored.add(id); continue; }
      // 브라우저 저장소에 없으면 클라우드에서 내려받아 다시 보관
      const c = cloud || (cloudConn ? await cloudConn : null);
      b = c ? await c.fetchBlob(id) : null;
      if (b) { registerBlob(id, b); try { await db.putBlob(id, b); stored.add(id); } catch { /* 무시 */ } } else missing++;
    }
    await activateProjectFonts(project);
    if (missing && !quiet) toast(`사진 ${missing}개를 찾지 못했습니다. 빈 칸에 사진을 다시 올려 주세요`, 5000);
  }

  return {
    get enabled() { return enabled; },
    get lastSaved() { return lastSaved; },
    get cloudState() { return cloudState; },
    cloudIdle: async () => { await ready(); clearTimeout(flushTimer); await flush(); await cloud?.idle(); },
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
      // 클라우드 연결·내려받기는 화면을 막지 않고 뒤에서 진행 (끝나면 필요할 때 마지막 작업을 엶)
      cloudConn = connectCloud();
      pulled = new Promise((res) => setTimeout(() => startCloud().finally(res), 0));
      pulled.then(() => { if (pending.size) flush(); });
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
      if (pulled) pulled.then(() => cloud?.setLast(id).catch(() => {}));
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
