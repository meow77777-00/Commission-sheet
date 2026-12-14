// 왼쪽 패널: 캐릭터 A / 페어 / 캐릭터 B 탭, 모듈 추가·편집·삭제
import { h, deepClone, uid } from '../util.js';
import { MODULE_TYPES, createModule, moduleHasContent, placementOf, charKeys, isCharKey, charName, arrangeOf, MAX_CHARS } from '../core/schema.js';
import { addCharacter, removeCharacter, moveCharacter } from '../storage/files.js';
import { modal } from './widgets.js';
import { buildModuleForm } from './forms.js';
import { iconBtn, field, textInput, selectInput, seg, checkbox } from './widgets.js';
import { icon } from './icons.js';

export function mountLeftPanel(store, el) {
  let lastSig = '';
  const render = () => {
    const P = store.project;
    let tab = store.ui.tab;
    if (!P.regions[tab]) { tab = charKeys(P)[0] || 'pair'; store.ui.tab = tab; }
    const region = P.regions[tab];
    const isChar = isCharKey(P, tab);
    const AR = arrangeOf(P);
    const scrollTop = el.scrollTop;
    const nameOf = (k) => (P.regions[k] ? charName(P, k) : k);

    // 탭: 캐릭터1 | 페어 | 캐릭터2 … | 아래 섹션 (페어 정보는 1·2번 사이 고정)
    const ck = charKeys(P);
    const tabList = [...ck.slice(0, 1).map((k) => [k, nameOf(k)]), ['pair', '페어'], ...ck.slice(1).map((k) => [k, nameOf(k)]), ...(P.regions.below ? [['below', '아래 섹션']] : [])];
    const tabs = h('div', { class: 'tabs' + (tabList.length > 4 ? ' many' : '') }, tabList.map(([k, l]) =>
      h('button', { class: (tab === k ? 'on' : '') + (isCharKey(P, k) && P.regions[k].hidden ? ' off' : '') + (k === 'pair' && !AR.pairActive ? ' off' : ''), dataset: { tab: k }, onclick: () => store.setUI({ tab: k }) },
        isCharKey(P, k) ? h('span', { class: 'dot', style: { background: P.regions[k].design.accent } }) : null,
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, l))),
      ck.length < MAX_CHARS ? h('button', { class: 'tab-add', title: '캐릭터 추가 (첫 번째 캐릭터의 칸 구성만 복사)', onclick: () => {
        let nk = null;
        store.update((p) => { nk = addCharacter(p); }, { label: 'struct' });
        if (nk) store.setUI({ tab: nk });
      } }, '+ 캐릭터') : null);

    // 영역 설정
    const regionSec = h('div', { class: 'psec' });
    if (isChar) {
      const ci = ck.indexOf(tab);
      const confirmDel = () => new Promise((res) => {
        let done = false; const fin = (v) => { if (!done) { done = true; m.close(); res(v); } };
        const m = modal('캐릭터 삭제', h('div', { style: { lineHeight: '1.6' } }, `‘${nameOf(tab)}’ 캐릭터와 적어 둔 내용을 모두 지울까요? 실행 취소로 되돌릴 수 있어요. 내용을 남기고 빼기만 하려면 ‘외관표에 보이기’를 끄세요.`),
          { footer: [h('button', { class: 'btn', onclick: () => fin(false) }, '취소'), h('button', { class: 'btn on danger', onclick: () => fin(true) }, '삭제')], onClose: () => { if (!done) { done = true; res(false); } } });
      });
      regionSec.append(h('div', { class: 'row char-tools', style: { gap: '4px', marginBottom: '6px' } },
        h('span', { class: 'hint', style: { margin: 0, flex: '1' } }, `${ci + 1}번째 캐릭터${ci === 0 ? ' (페어 정보 왼쪽)' : ci === 1 ? ' (페어 정보 오른쪽)' : ''}`),
        iconBtn('left', '앞으로', () => store.update((p) => { moveCharacter(p, tab, -1); }, { label: 'struct' })),
        iconBtn('right', '뒤로', () => store.update((p) => { moveCharacter(p, tab, 1); }, { label: 'struct' })),
        ck.length > 1 ? iconBtn('trash', '캐릭터 삭제', async () => {
          if (!(await confirmDel())) return;
          const k = tab; let ok = false;
          store.update((p) => { ok = removeCharacter(p, k); }, { label: 'struct' });
          if (ok) store.setUI({ tab: charKeys(store.project)[0], selection: null });
        }, 'danger') : null));
      regionSec.append(checkbox('외관표에 보이기', !region.hidden, (v) => store.update((p) => { p.regions[tab].hidden = !v; }, { label: 'struct' })));
      if (region.hidden) regionSec.append(h('div', { class: 'hint' }, '숨긴 캐릭터는 외관표와 PNG에 나오지 않아요. 적어 둔 내용은 그대로 남아 있어요.'));
      const hsMod = region.modules.find((m) => m.type === 'headshots');
      const opts = [['auto', '자동 (전신 › 토큰 › 두상)'], ['fullbody', '전신'], ['token', '토큰']];
      for (let i = 0; i < (hsMod?.data.max || 2); i++) opts.push([`headshot:${i}`, `두상 ${i + 1}`]);
      regionSec.append(
        h('h4', {}, '영역 설정'),
        field('영역 이름', textInput(region.name, (v) => store.update((p) => { p.regions[tab].name = v; }, { label: 'input', mergeKey: tab + ':name' }))),
        field('대표 이미지', selectInput(region.heroOverride || 'auto', opts, (v) => store.update((p) => { p.regions[tab].heroOverride = v; }, { label: 'struct' }))),
        h('div', { class: 'hint' }, '지정한 이미지가 없으면 자동 우선순위로 돌아갑니다.'),
      );
    } else if (tab === 'pair') {
      const setAr = (fn) => store.update((p) => { p.arrange = { ...(p.arrange || {}) }; fn(p.arrange); }, { label: 'struct' });
      regionSec.append(...[h('h4', {}, '배치'),
        AR.n === 2 ? field('두 캐릭터 방향', seg(AR.mode, [['face', '마주보기'], ['one', '한 방향']], (v) => setAr((a) => { a.facing = v; if (v === 'one') a.pairOn = false; }))) : null,
        AR.mode === 'one' || AR.n === 1 ? field('정렬', seg(AR.align === 'right' ? 'right' : 'left', [['left', '왼쪽 정렬 (A 방향)'], ['right', '오른쪽 정렬 (B 방향)']], (v) => setAr((a) => { a.align = v; }))) : null,
        checkbox('페어 정보 사용 (가운데 칸)', AR.pairOn !== false, (v) => setAr((a) => { a.pairOn = v; if (v) a.facing = 'face'; })),
        h('div', { class: 'hint' }, AR.pairActive
          ? '두 캐릭터 사이 가운데에 페어 정보가 들어가요. 모든 칸은 선택 사항이고, 비어 있으면 두 캐릭터가 가까워져요.'
          : (AR.n >= 3 ? '3명 이상일 때는' : AR.n < 2 ? '캐릭터가 2명 보일 때만 가운데 칸을 써요. 지금은' : '페어 정보를 끄거나 한 방향일 때는') + ' 가운데 페어 칸이 쉬고, ‘페어 기본 정보’의 제목·소제목·키워드만 위쪽에 나와요. 적어 둔 내용은 그대로 남아 있고, 다시 2명 마주보기 + 페어 정보 사용이면 돌아와요.')].filter(Boolean));
    } else {
      regionSec.append(h('h4', {}, '아래 섹션'), h('div', { class: 'hint' }, '외관표 전체 아래에 붙는 섹션이에요(의상 자료, 글 자료 등). 캐릭터 수나 배치와 상관없이 항상 맨 아래에 와요.'));
    }

    // 모듈 추가
    const addSec = h('div', { class: 'psec' }, h('h4', {}, '모듈 추가'));
    const grid = h('div', { class: 'add-grid' });
    for (const [type, def] of Object.entries(MODULE_TYPES)) {
      if (!def.regions.includes(isChar ? 'A' : tab)) continue;
      const exists = region.modules.some((m) => m.type === type);
      const pending = def.ready === false;
      grid.append(h('button', {
        disabled: (!def.multiple && exists) || pending,
        title: pending ? '다음 구현 단계에서 제공됩니다' : (!def.multiple && exists ? '이미 추가됨' : ''),
        onclick: () => {
          const m = createModule(type);
          store.update((p) => { p.regions[tab].modules.push(m); }, { label: 'struct' });
          store.ui.openModules[m.id] = true;
          store.setUI({ selection: { moduleId: m.id } });
        },
      }, '+ ' + def.label + (pending ? ' (준비 중)' : '')));
    }
    addSec.append(grid);

    // 사용 중 모듈
    const listSec = h('div', { class: 'psec' }, h('h4', {}, `사용 중인 모듈 (${region.modules.length})`));
    if (!region.modules.length) listSec.append(h('div', { class: 'hint' }, '위에서 필요한 모듈만 추가하세요.'));
    region.modules.forEach((m, i) => {
      const def = MODULE_TYPES[m.type];
      const open = !!store.ui.openModules[m.id];
      const selected = store.ui.selection?.moduleId === m.id;
      const filled = moduleHasContent(m);
      const move = (dir) => store.update((p) => {
        const arr = p.regions[tab].modules; const j = i + dir;
        if (j < 0 || j >= arr.length) return;
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }, { label: 'struct' });
      const card = h('div', { class: 'mcard' + (selected ? ' selected' : '') + (m.enabled ? '' : ' disabled'), dataset: { moduleId: m.id } });
      const title = m.type === 'callout' && m.data.title ? `${def.label} · ${m.data.title}` : m.type === 'custom' ? `${def.label} · ${({ text: '텍스트', heading: '제목', image: '이미지', divider: '구분선', shape: '도형', deco: '장식' })[m.data.kind]}` : def.label;
      const head = h('div', { class: 'mhead', onclick: () => {
        store.ui.openModules[m.id] = !open;
        store.setUI({ selection: { moduleId: m.id } });
      } },
        h('span', { style: { color: '#aaa', display: 'inline-flex', transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: '.15s' } }, icon('down')),
        h('span', { class: 'mtitle' }, title),
        h('span', { class: 'mstatus' + (filled ? '' : ' empty') }, !m.enabled ? '숨김' : filled ? (m.layout.mode === 'free' ? '자유 배치' : '') : '비어 있음'),
        iconBtn(m.enabled ? 'eye' : 'eyeOff', m.enabled ? '숨기기' : '보이기', () => store.update((p) => { const x = p.regions[tab].modules[i]; x.enabled = !x.enabled; }, { label: 'struct' })),
        iconBtn('up', '위로', () => move(-1)),
        iconBtn('down', '아래로', () => move(1)),
        def.multiple ? iconBtn('copy', '복제', () => store.update((p) => {
          const c = deepClone(p.regions[tab].modules[i]); c.id = uid('m');
          if (c.layout.mode === 'free' && c.layout.rect) { c.layout.rect.x += 30; c.layout.rect.y += 30; }
          p.regions[tab].modules.splice(i + 1, 0, c);
        }, { label: 'struct' })) : null,
        iconBtn('trash', '모듈 삭제', () => {
          store.update((p) => { p.regions[tab].modules.splice(i, 1); }, { label: 'struct' });
          if (store.ui.selection?.moduleId === m.id) store.setUI({ selection: null });
        }, 'danger'),
      );
      card.append(head);
      if (open) {
        const body = h('div', { class: 'mbody' });
        if (isChar && def.role === 'info') {
          body.append(field('배치 위치', seg(placementOf(m), [['top', '상단 줄 (페어명 옆)'], ['bottom', '이미지 아래']], (v) => store.update((p) => { const x = p.regions[tab].modules.find((y) => y.id === m.id); if (x) x.placement = v; }, { label: 'struct' }))));
        }
        body.append(...[buildModuleForm(store, tab, m, { nameA: nameOf(ck[0] || 'A'), nameB: nameOf(ck[1] || 'B') })].flat().filter(Boolean));
        card.append(body);
      }
      listSec.append(card);
    });

    lastAccSig = accSig();
    el.replaceChildren(tabs, regionSec, listSec, addSec);
    el.scrollTop = scrollTop;
  };

  let lastAccSig = '';
  function accSig() { const P = store.project; return charKeys(P).map((k) => k + ':' + (P.regions[k].design?.accent || '')).join('|'); }
  store.subscribe((r) => {
    // 텍스트 입력 중에는 패널을 다시 그리지 않음 (포커스·커서 유지)
    if (r.type === 'project' && r.label === 'input') {
      // 캐릭터 색을 바꿨으면(오른쪽 패널) 탭·목록의 색 점도 새로 그림 — 왼쪽 패널에서 글을 쓰는 중이 아닐 때만
      // (예전엔 점이 새로고침 전까지 예전 색으로 남아, 색이 저장되지 않은 것처럼 보였음)
      const sig = accSig();
      if (sig !== lastAccSig && !el.contains(document.activeElement)) { render(); return; }
      // 이름 입력 시 탭 라벨만 갱신
      const btns = el.querySelectorAll('.tabs button');
      for (const b of btns) { const k = b.dataset.tab; if (isCharKey(store.project, k)) b.lastChild.textContent = charName(store.project, k); }
      return;
    }
    if (r.type === 'ui' && !('tab' in r.patch) && !('selection' in r.patch) && !('openModules' in r.patch)) return;
    if (r.type === 'ui' && 'selection' in r.patch && !('tab' in r.patch)) {
      // 선택 변경: 카드 강조만 갱신하고 필요시 펼침
      const id = r.patch.selection?.moduleId;
      const found = id && store.findModule(id);
      if (found && found.region !== store.ui.tab) { store.ui.tab = found.region; }
      if (found && r.patch.fromCanvas) store.ui.openModules[id] = true;
    }
    render();
    if (r.type === 'ui' && r.patch.fromCanvas && r.patch.selection) {
      el.querySelector(`.mcard[data-module-id="${r.patch.selection.moduleId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
  render();
  return { render };
}
