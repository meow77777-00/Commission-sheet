// 왼쪽 패널: 캐릭터 A / 페어 / 캐릭터 B 탭, 모듈 추가·편집·삭제
import { h, deepClone, uid } from '../util.js';
import { MODULE_TYPES, createModule, moduleHasContent, placementOf } from '../core/schema.js';
import { buildModuleForm } from './forms.js';
import { iconBtn, field, textInput, selectInput, seg } from './widgets.js';
import { icon } from './icons.js';

export function mountLeftPanel(store, el) {
  let lastSig = '';
  const render = () => {
    const P = store.project;
    const tab = store.ui.tab;
    const region = P.regions[tab];
    const scrollTop = el.scrollTop;
    const nameOf = (k) => {
      const m = P.regions[k].modules.find((x) => x.type === 'profile');
      const f = m?.data.fields.find((x) => x.label === '이름' && x.value.trim());
      return f ? f.value.trim() : P.regions[k].name;
    };

    const tabs = h('div', { class: 'tabs' }, [['A', nameOf('A')], ['pair', '페어'], ['B', nameOf('B')]].map(([k, l]) =>
      h('button', { class: tab === k ? 'on' : '', onclick: () => store.setUI({ tab: k }) },
        k !== 'pair' ? h('span', { class: 'dot', style: { background: P.regions[k].design.accent } }) : null,
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, l))));

    // 영역 설정
    const regionSec = h('div', { class: 'psec' });
    if (tab !== 'pair') {
      const hsMod = region.modules.find((m) => m.type === 'headshots');
      const opts = [['auto', '자동 (전신 › 토큰 › 두상)'], ['fullbody', '전신'], ['token', '토큰']];
      for (let i = 0; i < (hsMod?.data.max || 2); i++) opts.push([`headshot:${i}`, `두상 ${i + 1}`]);
      regionSec.append(
        h('h4', {}, '영역 설정'),
        field('영역 이름', textInput(region.name, (v) => store.update((p) => { p.regions[tab].name = v; }, { label: 'input', mergeKey: tab + ':name' }))),
        field('대표 이미지', selectInput(region.heroOverride || 'auto', opts, (v) => store.update((p) => { p.regions[tab].heroOverride = v; }, { label: 'struct' }))),
        h('div', { class: 'hint' }, '지정한 이미지가 없으면 자동 우선순위로 돌아갑니다.'),
      );
    } else {
      regionSec.append(h('h4', {}, '페어 영역'), h('div', { class: 'hint' }, '중앙 영역의 모든 모듈은 선택 사항입니다. 비어 있으면 중앙 영역이 사라지고 두 캐릭터가 가까워집니다.'));
    }

    // 모듈 추가
    const addSec = h('div', { class: 'psec' }, h('h4', {}, '모듈 추가'));
    const grid = h('div', { class: 'add-grid' });
    for (const [type, def] of Object.entries(MODULE_TYPES)) {
      if (!def.regions.includes(tab)) continue;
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
        if (tab !== 'pair' && def.role === 'info') {
          body.append(field('배치 위치', seg(placementOf(m), [['top', '상단 줄 (페어명 옆)'], ['bottom', '이미지 아래']], (v) => store.update((p) => { const x = p.regions[tab].modules.find((y) => y.id === m.id); if (x) x.placement = v; }, { label: 'struct' }))));
        }
        body.append(...[buildModuleForm(store, tab, m, { nameA: nameOf('A'), nameB: nameOf('B') })].flat().filter(Boolean));
        card.append(body);
      }
      listSec.append(card);
    });

    el.replaceChildren(tabs, regionSec, listSec, addSec);
    el.scrollTop = scrollTop;
  };

  store.subscribe((r) => {
    // 텍스트 입력 중에는 패널을 다시 그리지 않음 (포커스·커서 유지)
    if (r.type === 'project' && r.label === 'input') {
      // 이름 입력 시 탭 라벨만 갱신
      const btns = el.querySelectorAll('.tabs button');
      const nm = (k) => { const m = store.project.regions[k].modules.find((x) => x.type === 'profile'); const f = m?.data.fields.find((x) => x.label === '이름' && x.value.trim()); return f ? f.value.trim() : store.project.regions[k].name; };
      if (btns.length === 3) { btns[0].lastChild.textContent = nm('A'); btns[2].lastChild.textContent = nm('B'); }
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
