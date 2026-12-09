// 프로젝트 상태 + 명령 + 실행취소/다시실행
// 프로젝트는 JSON 직렬화 가능한 순수 데이터(이미지는 assetId로만 참조)이므로 스냅샷 기반 기록이 가볍다.
import { deepClone } from '../util.js';
import { regionKeys } from './schema.js';

const MAX_HISTORY = 150;

export class Store {
  constructor(project) {
    this.project = project;
    this.ui = { tab: 'A', selection: null, zoom: null, openModules: {} };
    this.past = [];
    this.future = [];
    this.listeners = new Set();
    this._mergeKey = null;
    this._mergeTime = 0;
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason) { for (const fn of this.listeners) fn(reason); }

  // mutate(fn(draft)) : 프로젝트를 변경. mergeKey가 같고 1.2초 이내면 기록을 합침(타이핑 등).
  update(fn, { label = '', mergeKey = null, record = true } = {}) {
    const before = JSON.stringify(this.project);
    const draft = deepClone(this.project);
    fn(draft);
    const after = JSON.stringify(draft);
    if (after === before) return;
    if (record) {
      const now = Date.now();
      const merge = mergeKey && mergeKey === this._mergeKey && now - this._mergeTime < 1200;
      if (!merge) {
        this.past.push(before);
        if (this.past.length > MAX_HISTORY) this.past.shift();
      }
      this.future = [];
      this._mergeKey = mergeKey;
      this._mergeTime = now;
    }
    draft.updatedAt = Date.now();
    this.project = JSON.parse(after); // 외부 객체와 참조를 끊어 상태 오염 방지
    this.project.updatedAt = draft.updatedAt;
    this.emit({ type: 'project', label });
  }

  replace(project, { keepHistory = false } = {}) {
    if (keepHistory) this.past.push(JSON.stringify(this.project));
    else { this.past = []; this.future = []; }
    this.project = project;
    this.ui.selection = null;
    this.emit({ type: 'project', label: 'replace' });
  }

  undo() {
    if (!this.past.length) return false;
    this.future.push(JSON.stringify(this.project));
    this.project = JSON.parse(this.past.pop());
    this._mergeKey = null;
    this.emit({ type: 'project', label: 'undo' });
    return true;
  }
  redo() {
    if (!this.future.length) return false;
    this.past.push(JSON.stringify(this.project));
    this.project = JSON.parse(this.future.pop());
    this._mergeKey = null;
    this.emit({ type: 'project', label: 'redo' });
    return true;
  }
  setUI(patch) {
    Object.assign(this.ui, patch);
    this.emit({ type: 'ui', patch });
  }
  // 헬퍼
  findModule(id, p = this.project) {
    for (const key of regionKeys(p)) {
      const m = p.regions[key].modules.find((x) => x.id === id);
      if (m) return { module: m, region: key };
    }
    return null;
  }
}
