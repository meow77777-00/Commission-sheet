// 클라우드 저장 (아티팩트의 계정별 저장소)
// 아이폰 Claude 앱 등에서는 앱을 끄면 브라우저 저장소(IndexedDB)가 통째로 지워질 수 있다.
// 그래서 프로젝트·템플릿은 내 계정 전용 공간(data/users/<내 id>/)에, 이미지·폰트 파일은 아티팩트 파일 저장소에
// 함께 보관하고, 시작할 때 브라우저 저장소로 다시 내려받는다. 다른 사람(아티팩트 주인 포함)은 볼 수 없다.
//
// 문서 구성 (모두 data/users/<id>/ 아래):
//   meta              { lastProjectId, at }
//   amap              { map: { 로컬 파일 id: 클라우드 파일 id } }
//   p~<프로젝트 id>   { kind: 'project', id, name, updatedAt, n }   — 본문은 조각 문서로 나눔 (문서당 256KiB 제한)
//   pc~<id>~<i>       { s: JSON 조각 }
//   t~<템플릿 id> / tc~<id>~<i>  — 템플릿도 같은 방식
const CHUNK = 60000; // 글자 수 (한글·이스케이프를 감안해도 256KiB 안쪽)

const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res(null), ms))]);

export async function connectCloud({ timeout = 12000 } = {}) {
  const c = window.claude;
  if (!c?.use) return null;
  try {
    const got = await withTimeout(Promise.all([c.use('db'), c.use('assets'), c.use('user')]), timeout);
    if (!got) return null;
    const [db, assets, user] = got;
    if (!db || !user) return null;
    const uid = await withTimeout(user.id(), timeout);
    if (!uid) return null;
    return createCloud(db, assets, uid);
  } catch (e) { console.warn('cloud connect failed', e); return null; }
}

function createCloud(fdb, assets, uid) {
  const base = 'data/users/' + uid;
  const col = () => fdb.collection(base);
  const ref = (id) => col().doc(id);
  let amap = null;      // 로컬 파일 id → 클라우드 파일 id
  let amapDirty = false;
  let chain = Promise.resolve(); // 쓰기는 하나씩 차례로 (같은 문서 동시 쓰기 방지)
  const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

  // 일시적 오류는 한 번 다시 시도
  async function retry(fn) {
    try { return await fn(); } catch (e) {
      if (e?.code === 'unavailable' || e?.code === 'resource_exhausted') { await new Promise((r) => setTimeout(r, 600 + Math.random() * 900)); return fn(); }
      throw e;
    }
  }

  async function loadMap() {
    if (amap) return amap;
    const s = await retry(() => ref('amap').get());
    amap = { ...((s.exists && s.data()?.map) || {}) };
    return amap;
  }
  async function saveMap() {
    if (!amapDirty) return;
    amapDirty = false;
    await retry(() => ref('amap').set({ map: amap }));
  }

  // 프로젝트가 쓰는 이미지·폰트 파일을 클라우드에 올림 (이미 올린 것은 건너뜀)
  async function ensureAssets(project, getBlob) {
    await loadMap();
    const ids = [...Object.keys(project.assets || {}), ...(project.fonts || []).map((f) => f.assetId)];
    let failed = 0;
    for (const id of ids) {
      if (!id || amap[id]) continue;
      if (!assets) { failed++; continue; }
      const blob = await getBlob(id);
      if (!blob) continue; // 이 기기에도 없는 파일
      try {
        const r = await retry(() => assets.upload(blob));
        if (r?.id) { amap[id] = r.id; amapDirty = true; }
      } catch (e) { console.warn('asset upload failed', id, e); failed++; }
    }
    await saveMap();
    return failed;
  }

  async function writeChunked(prefix, obj, head) {
    const json = JSON.stringify(obj);
    const parts = [];
    for (let i = 0; i < json.length; i += CHUNK) parts.push(json.slice(i, i + CHUNK));
    const prev = await retry(() => ref(prefix + '~' + obj.id).get());
    const oldN = prev.exists ? prev.data()?.n || 0 : 0;
    for (let i = 0; i < parts.length; i++) { const s = parts[i]; await retry(() => ref(prefix + 'c~' + obj.id + '~' + i).set({ s })); }
    // 조각을 모두 쓴 다음 머리 문서를 씀 → 읽는 쪽은 항상 완성된 본문을 봄
    await retry(() => ref(prefix + '~' + obj.id).set({ ...head, id: obj.id, n: parts.length }));
    for (let i = parts.length; i < oldN; i++) await retry(() => ref(prefix + 'c~' + obj.id + '~' + i).delete());
  }
  async function readChunked(prefix, head) {
    let json = '';
    for (let i = 0; i < head.n; i++) {
      const s = await retry(() => ref(prefix + 'c~' + head.id + '~' + i).get());
      if (!s.exists) throw new Error('missing chunk');
      json += s.data().s;
    }
    return JSON.parse(json);
  }
  async function removeChunked(prefix, id) {
    const prev = await retry(() => ref(prefix + '~' + id).get());
    const n = prev.exists ? prev.data()?.n || 0 : 0;
    await retry(() => ref(prefix + '~' + id).delete());
    for (let i = 0; i < n; i++) await retry(() => ref(prefix + 'c~' + id + '~' + i).delete());
  }
  async function heads(kind) {
    const q = await retry(() => col().where('kind', '==', kind).get());
    return q.docs.map((d) => d.data()).filter(Boolean);
  }

  return {
    uid,
    hasUpload: !!assets,
    async meta() { const s = await retry(() => ref('meta').get()); return s.exists ? s.data() : null; },
    projectHeads: () => heads('project'),
    templateHeads: () => heads('template'),
    readProject: (head) => readChunked('p', head),
    readTemplate: (head) => readChunked('t', head),
    saveProject: (project, getBlob, { last = false } = {}) => serial(async () => {
      const failed = await ensureAssets(project, getBlob);
      await writeChunked('p', project, { kind: 'project', name: project.name || '', updatedAt: project.updatedAt || Date.now() });
      if (last) await retry(() => ref('meta').set({ lastProjectId: project.id, at: Date.now() }));
      return failed;
    }),
    saveTemplate: (t, getBlob) => serial(async () => {
      if (t.project) await ensureAssets(t.project, getBlob);
      await writeChunked('t', t, { kind: 'template', name: t.name || '', updatedAt: t.createdAt || Date.now() });
    }),
    setLast: (id) => serial(() => retry(() => ref('meta').set({ lastProjectId: id, at: Date.now() }))),
    removeProject: (id) => serial(() => removeChunked('p', id)),
    removeTemplate: (id) => serial(() => removeChunked('t', id)),
    // 클라우드 파일 내려받기 (없으면 null)
    async fetchBlob(localId) {
      await loadMap();
      const cid = amap[localId];
      if (!cid) return null;
      try {
        const r = await fetch('/_blob/' + encodeURIComponent(cid));
        if (!r.ok) return null;
        return await r.blob();
      } catch { return null; }
    },
    idle: () => chain,
  };
}
