// 오른쪽 패널: 선택 모듈의 배치·디자인 / 선택이 없으면 전체·영역 디자인
import { h, toast } from '../util.js';
import { MODULE_TYPES, emptyImage, defaultDesign, defaultRegionDesign, regionKeys, charKeys, charName } from '../core/schema.js';
import { FONT_LABELS, resolveStyle } from '../render/style.js';
import { field, colorInput, rangeInput, selectInput, seg, checkbox, imageSlot } from './widgets.js';
import { icon } from './icons.js';
import { pickFile } from '../core/assets.js';
import { addFontFile } from '../core/fonts.js';
import { imageTarget, openImageEditor } from '../editors/imageedit.js';
import { makeFree, backToFlow, resetModule, resetAll, toggleLock, zOrder, duplicateModule, deleteModule, canGoFree, syncHeadshotScale } from '../core/commands.js';

// 상속 가능한 설정 항목: 직접 지정하지 않으면 상위(전체 → 영역 → 모듈) 값을 사용
function ofield(label, own, inherited, build, onSet) {
  const isOwn = own !== undefined && own !== null;
  const wrap = h('div', { class: 'ofield' + (isOwn ? '' : ' inherited') });
  const head = h('div', { class: 'ohead' });
  const setHead = (o) => {
    wrap.classList.toggle('inherited', !o);
    head.replaceChildren(h('span', {}, label), o
      ? h('button', { type: 'button', onclick: () => onSet(undefined, true) }, '상속으로 되돌리기')
      : h('span', { class: 'inherit-tag' }, '상속됨'));
  };
  setHead(isOwn);
  wrap.append(head, h('div', { class: 'ctl' }, build(isOwn ? own : inherited, (v) => { onSet(v); setHead(true); })));
  return wrap;
}

const fontOptions = (project) => [...Object.entries(FONT_LABELS), ...(project.fonts || []).map((f) => [f.id, f.name || f.family])];

// 영역/모듈 공용 디자인 필드
function styleFields(project, obj, inh, set) {
  // 배경·테두리를 직접 정하면 '글자만' 상태를 자동으로 풀어 바로 보이게 함
  const CARD_KEYS = new Set(['cardBg', 'cardOpacity', 'borderColor', 'borderWidth', 'shadow']);
  const f = (label, key, build) => ofield(label, obj[key], inh[key], build, (v, reset) => {
    set(key, v, reset);
    if (!reset && v != null && CARD_KEYS.has(key)) set('cardless', false, false);
  });
  return [
    f('강조 색 (라벨·태그)', 'accent', (v, cb) => colorInput(v, cb)),
    f('라벨 색', 'labelColor', (v, cb) => colorInput(v, cb)),
    f('글자색', 'textColor', (v, cb) => colorInput(v, cb)),
    f('폰트', 'font', (v, cb) => selectInput(v, fontOptions(project), cb)),
    f('카드 배경', 'cardBg', (v, cb) => colorInput(v, cb)),
    f('카드 불투명도', 'cardOpacity', (v, cb) => rangeInput(v ?? 1, { min: 0, max: 1, step: 0.05 }, cb)),
    f('테두리 색', 'borderColor', (v, cb) => colorInput(v, cb)),
    f('테두리 두께', 'borderWidth', (v, cb) => rangeInput(v, { min: 0, max: 8, step: 0.5 }, cb)),
    f('모서리 둥글기', 'radius', (v, cb) => rangeInput(v, { min: 0, max: 60 }, cb)),
    f('안쪽 여백 배율', 'padding', (v, cb) => rangeInput(v ?? 1, { min: 0.3, max: 2.5, step: 0.05 }, cb)),
    f('그림자', 'shadow', (v, cb) => seg(v, [['none', '없음'], ['soft', '약하게'], ['strong', '강하게']], cb)),
    f('카드 없이 글자만', 'cardless', (v, cb) => checkbox('배경·테두리 숨김', v, cb)),
  ];
}

export function mountRightPanel(store, el, canvas) {
  let regionTab = 'all';
  const g = (fn, key) => store.update((p) => fn(p.design), { label: 'input', mergeKey: key ? 'design:' + key : null });

  const globalPanel = () => {
    const P = store.project, D = P.design;
    if (regionTab !== 'all' && !P.regions[regionTab]) regionTab = 'all';
    const ck = charKeys(P);
    const tabs = h('div', { class: 'rp-tabs' }, [['all', '전체'], ...ck.slice(0, 1).map((k) => [k, charName(P, k).slice(0, 6)]), ['pair', '페어'], ...ck.slice(1).map((k) => [k, charName(P, k).slice(0, 6)]), ...(P.regions.below ? [['below', '아래']] : [])].map(([k, l]) =>
      h('button', { class: regionTab === k ? 'on' : '', onclick: () => { regionTab = k; render(); } }, l)));
    if (regionTab !== 'all') return [h('div', { class: 'rp-title' }, '영역 디자인', h('small', {}, regionTab === 'pair' ? '중앙 페어' : regionTab === 'below' ? '아래 섹션' : charName(P, regionTab))), tabs, ...regionPanel(regionTab)];
    return [
      h('div', { class: 'rp-title' }, '캔버스 디자인', h('small', {}, '선택 없음')), tabs,
      h('div', { class: 'psec' }, h('h4', {}, '배경'),
        field('배경색', colorInput(D.canvasBg, (v) => g((d) => { d.canvasBg = v; }, 'bg'))),
        field('배경 이미지', imageSlot({
          project: P, image: { assetId: D.bgImage }, label: '배경',
          onSet: (meta) => store.update((p) => { p.assets[meta.id] = meta; p.design.bgImage = meta.id; }, { label: 'struct' }),
          onClear: () => store.update((p) => { p.design.bgImage = null; }, { label: 'struct' }),
        })),
        D.bgImage ? field('배경 이미지 맞춤', seg(D.bgFit, [['cover', '채우기'], ['contain', '맞추기'], ['tile', '바둑판']], (v) => g((d) => { d.bgFit = v; }))) : null,
        D.bgImage ? field('배경 이미지 불투명도', rangeInput(D.bgOpacity ?? 1, { min: 0, max: 1, step: 0.05 }, (v) => g((d) => { d.bgOpacity = v; }, 'bgop'))) : null,
      ),
      h('div', { class: 'psec' }, h('h4', {}, '색상'),
        field('테마 색', colorInput(D.theme, (v) => g((d) => { d.theme = v; }, 'theme'))),
        ...ck.map((k) => field(`${charName(P, k)} 색`, colorInput(P.regions[k].design.accent, (v) => store.update((p) => { p.regions[k].design.accent = v; }, { label: 'input', mergeKey: 'acc' + k })))),
        field('글자색', colorInput(D.textColor, (v) => g((d) => { d.textColor = v; }, 'text'))),
        field('카드 배경', colorInput(D.cardBg, (v) => g((d) => { d.cardBg = v; }, 'card'))),
        field('카드 불투명도', rangeInput(D.cardOpacity, { min: 0, max: 1, step: 0.05 }, (v) => g((d) => { d.cardOpacity = v; }, 'cardop'))),
      ),
      h('div', { class: 'psec' }, h('h4', {}, '글꼴'),
        field('폰트', selectInput(D.font, fontOptions(P), (v) => g((d) => { d.font = v; }))),
        field('기본 글자 크기', rangeInput(D.fontSize, { min: 16, max: 40 }, (v) => g((d) => { d.fontSize = v; }, 'fs'))),
        h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: async () => {
          const file = await pickFile('.ttf,.otf,.woff,.woff2');
          if (!file) return;
          const font = await addFontFile(file);
          if (font) { store.update((p) => { p.fonts = [...(p.fonts || []), font]; p.design.font = font.id; }, { label: 'struct' }); toast(`'${font.name}' 폰트를 적용했습니다`); }
        } }, '+ 폰트 파일 올리기 (ttf·otf·woff)'),
        (P.fonts || []).length ? h('div', { class: 'hint' }, '올린 폰트: ' + P.fonts.map((f) => f.name).join(', ')) : null,
      ),
      h('div', { class: 'psec' }, h('h4', {}, '테두리 · 모서리 · 구분선'),
        field('테두리 두께', rangeInput(D.borderWidth, { min: 0, max: 6, step: 0.5 }, (v) => g((d) => { d.borderWidth = v; }, 'bw'))),
        field('테두리 색', colorInput(D.borderColor, (v) => g((d) => { d.borderColor = v; }, 'bc'))),
        field('카드 모서리', rangeInput(D.radius, { min: 0, max: 60 }, (v) => g((d) => { d.radius = v; }, 'rad'))),
        field('이미지 모서리', rangeInput(D.imageRadius, { min: 0, max: 80 }, (v) => g((d) => { d.imageRadius = v; }, 'irad'))),
        field('그림자', seg(D.shadow, [['none', '없음'], ['soft', '약하게'], ['strong', '강하게']], (v) => g((d) => { d.shadow = v; }))),
        field('두상 프레임', seg(D.headshotFrame, [['none', '없음'], ['card', '카드'], ['round', '둥글게'], ['circle', '원']], (v) => g((d) => { d.headshotFrame = v; }))),
        checkbox('하이라이트 모서리 둥글게', D.highlightRound !== false, (v) => store.update((p) => { p.design.highlightRound = v; }, { label: 'struct' })),
        checkbox('글 칸에 배경·테두리 표시', D.cardless === false, (v) => store.update((p) => { p.design.cardless = !v; }, { label: 'struct' })),
        checkbox('구분선 표시', D.divider, (v) => g((d) => { d.divider = v; })),
        D.divider ? field('구분선 색 (비우면 테마 색)', colorInput(D.dividerColor, (v) => g((d) => { d.dividerColor = v; }, 'dc'), { allowEmpty: true })) : null,
      ),
      h('div', { class: 'psec' }, h('h4', {}, '배치'),
        checkbox('이미지 투명 여백 자동 정리', D.autoTrim !== false, (v) => store.update((p) => { p.design.autoTrim = v; }, { label: 'struct' })),
        h('div', { class: 'hint' }, 'PNG 바깥의 투명한 빈 부분을 빼고 실제 그림 크기로 배치합니다. 원본은 그대로입니다.'),
        field('이미지 띠 높이', rangeInput(D.bandHeight, { min: 400, max: 1600, step: 10 }, (v) => g((d) => { d.bandHeight = v; }, 'band'))),
        field('영역 간격', rangeInput(D.gap, { min: 8, max: 80 }, (v) => g((d) => { d.gap = v; }, 'gap'))),
        field('두상 사진 사이 간격', rangeInput(D.headshotGap ?? 7, { min: 0, max: 60 }, (v) => g((d) => { d.headshotGap = v; }, 'hsg'))),
        field('캔버스 아래로 늘리기 (px)', rangeInput(D.extraBottom || 0, { min: 0, max: 3000, step: 10 }, (v) => g((d) => { d.extraBottom = v; }, 'xb'))),
        h('div', { class: 'hint' }, '캔버스 아래 가장자리의 손잡이를 끌어도 늘릴 수 있습니다.'),
        field('캔버스 바깥 여백', rangeInput(D.padding, { min: 0, max: 240 }, (v) => g((d) => { d.padding = v; }, 'pad'))),
        field('전신 ↔ 페어 일러스트 겹침', rangeInput(D.heroOverlap, { min: 0, max: 0.4, step: 0.01 }, (v) => g((d) => { d.heroOverlap = v; }, 'ov'))),
        field('좌우 균형 허용 차이', rangeInput(D.balanceThreshold, { min: 0, max: 0.6, step: 0.05 }, (v) => g((d) => { d.balanceThreshold = v; }, 'bal'))),
        h('div', { class: 'hint' }, '좌우 분량 차이가 이 값 이하면 카드 하단선을 맞추고, 크면 자연스러운 비대칭으로 둡니다.'),
        h('button', { class: 'btn block', style: { marginTop: '10px' }, onclick: () => resetAll(store) }, '전체 자동 정렬 (잠긴 모듈 제외)'),
      ),
      h('div', { class: 'psec' }, h('h4', {}, '기본 디자인'),
        h('div', { class: 'hint', style: { marginTop: 0 } }, '예전에 저장한 외관표에 최신 기본 디자인(색·글자 크기·간격·칸 모양)을 다시 적용합니다. 글·사진·배치는 그대로이고, 실행 취소로 되돌릴 수 있습니다.'),
        h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: () => {
          store.update((p) => {
            const keep = { bgImage: p.design.bgImage, font: p.design.font };
            p.design = { ...defaultDesign(), ...keep };
            for (const k of regionKeys(p)) {
              p.regions[k].design = { ...defaultRegionDesign(k), ...(p.regions[k].design?.accent ? { accent: p.regions[k].design.accent } : {}) };
              for (const m of p.regions[k].modules) {
                const def = MODULE_TYPES[m.type];
                m.style = { ...(def.defaultStyle || {}) };
                const fresh = def.create();
                for (const key of ['showTitle', 'display', 'shape', 'showHex', 'showName', 'swatch']) if (key in fresh && key in m.data) m.data[key] = fresh[key];
                if (def.placement && !m.placement) m.placement = def.placement;
              }
            }
          }, { label: 'struct' });
          toast('최신 기본 디자인을 적용했습니다 (Ctrl+Z로 되돌리기)');
        } }, '최신 기본 디자인으로 맞추기')),
    ];
  };

  const regionPanel = (key) => {
    const P = store.project;
    const r = P.regions[key].design || {};
    // 영역 상속값 = 전체 설정
    const base = resolveStyle({ ...P, regions: { ...P.regions, [key]: { ...P.regions[key], design: {} } } }, key, null);
    const set = (k, v, reset) => store.update((p) => {
      const d = p.regions[key].design || (p.regions[key].design = {});
      if (v === undefined || v === null) delete d[k]; else d[k] = v;
    }, { label: reset ? 'struct' : 'input', mergeKey: reset ? null : 'rd:' + key + k });
    return [h('div', { class: 'psec' }, h('h4', {}, '영역 전체에 적용'), h('div', { class: 'hint' }, '이 영역의 모든 모듈에 적용됩니다. 모듈에서 따로 지정한 값이 있으면 그 값이 우선합니다.'),
      ...styleFields(P, r, base, set))];
  };

  const modulePanel = (found) => {
    const { module: m, region } = found;
    const P = store.project;
    const def = MODULE_TYPES[m.type];
    const L = m.layout || {};
    const layout = canvas.layout;
    const nodes = layout ? layout.nodes.filter((n) => n.moduleId === m.id) : [];
    const setL = (fn, key) => store.update((p) => { const x = p.regions[region].modules.find((y) => y.id === m.id); if (x) fn(x); }, { label: key ? 'input' : 'struct', mergeKey: key ? m.id + ':' + key : null });
    const isImage = ['fullbody', 'token', 'headshots', 'pairIllust'].includes(m.type) || (m.type === 'custom' && m.data.kind === 'image');
    const isFree = L.mode === 'free' && L.rect;
    const manual = isFree || Object.keys(L.offsets || {}).length > 0 || (L.scale || 1) !== 1 || !!L.width;
    const out = [h('div', { class: 'rp-title' }, def.label, h('small', {}, region === 'pair' ? '페어' : region === 'below' ? '아래 섹션' : charName(P, region)))];

    // 배치
    const tb = (name, label, fn, on) => h('button', { class: 'btn' + (on ? ' on' : ''), onclick: fn }, icon(name), label);
    const lay = h('div', { class: 'psec' }, h('h4', {}, '배치'),
      h('div', { class: 'hint', style: { marginTop: 0, marginBottom: '8px' } },
        !nodes.length ? '내용이 없어 외관표에 표시되지 않는 모듈입니다.'
          : isFree ? '자유 배치: 자동 흐름에서 빠져 지정한 위치에 겹쳐 표시됩니다. 소속 영역이 움직이면 함께 움직입니다.'
            : manual ? '자동 배치 안에서 위치·크기를 조정한 상태입니다. 복원하기 전까지 유지됩니다.'
              : '자동 배치 중입니다. 캔버스에서 끌어 위치를 옮기거나 모서리 핸들로 크기를 바꿀 수 있습니다.'),
      h('div', { class: 'tool-row' },
        tb(L.locked ? 'lock' : 'unlock', L.locked ? '잠금 해제' : '위치·크기 잠금', () => toggleLock(store, m.id), L.locked),
        tb('reset', '자동 배치 복원', () => resetModule(store, m.id)),
        nodes.length ? (isFree ? tb('reset', '흐름으로 되돌리기', () => backToFlow(store, m.id))
          : (layout && canGoFree(layout, m.id) ? tb('copy', '자유 배치로 분리', () => makeFree(store, layout, m.id)) : null)) : null,
      ),
      h('div', { class: 'flabel', style: { marginTop: '10px' } }, '레이어 순서'),
      h('div', { class: 'seg', style: { marginTop: '4px' } },
        h('button', { onclick: () => zOrder(store, m.id, 'front') }, '맨 앞'),
        h('button', { onclick: () => zOrder(store, m.id, 'up') }, '앞으로'),
        h('button', { onclick: () => zOrder(store, m.id, 'down') }, '뒤로'),
        h('button', { onclick: () => zOrder(store, m.id, 'back') }, '맨 뒤')),
      h('div', { class: 'tool-row', style: { marginTop: '10px' } },
        def.multiple ? tb('copy', '복제 (Ctrl+D)', () => { const id = duplicateModule(store, m.id); if (id) store.setUI({ selection: { moduleId: id } }); }) : null,
        tb('trash', '모듈 삭제', () => deleteModule(store, m.id))),
    );
    out.push(lay);

    // 크기
    const sz = h('div', { class: 'psec' }, h('h4', {}, '크기'));
    if (isFree) {
      sz.append(field('너비 (px)', rangeInput(Math.round(L.rect.w), { min: 40, max: 3000 }, (v) => setL((x) => { x.layout.rect.w = v; }, 'rw'))),
        field('회전 (°)', rangeInput(L.rect.rot || 0, { min: -180, max: 180 }, (v) => setL((x) => { x.layout.rect.rot = v; }, 'rot'))));
    }
    if (isImage) {
      const linked = m.type === 'headshots' && !!P.design.headshotLink;
      if (!isFree) sz.append(field('이미지 크기 배율', rangeInput(L.scale || 1, { min: 0.3, max: 2.5, step: 0.05 }, (v) => (linked
          ? store.update((p) => syncHeadshotScale(p, v), { label: 'input', mergeKey: 'hs-scale-all' })
          : setL((x) => { x.layout.scale = v; }, 'scale')))),
        h('div', { class: 'hint' }, '원본 비율을 유지한 채 크기만 바뀌고, 주변 요소는 자동으로 재배치됩니다.'));
      if (m.type === 'headshots' && !isFree) {
        sz.append(checkbox('모든 캐릭터 두상 크기 함께 맞추기', linked, (v) => store.update((p) => {
          p.design.headshotLink = v;
          // 켤 때: 지금 보고 있는 캐릭터의 두상 크기로 모두 맞춤
          if (v) syncHeadshotScale(p, p.regions[region].modules.find((y) => y.id === m.id)?.layout?.scale || 1);
        }, { label: 'struct' })),
          h('div', { class: 'hint' }, linked
            ? '켜져 있어요: 어느 캐릭터의 두상 크기를 바꿔도(배율·모서리 끌기·자동 배치 복원) 모든 캐릭터 두상이 같은 크기로 바뀝니다. 두상 장수가 달라 한 사람이 줄어들어야 하면 모두 그 크기에 맞춥니다.'
            : '켜면 지금 캐릭터의 두상 크기로 모든 캐릭터 두상을 맞추고, 이후 한 번에 함께 조절됩니다.'));
      }
    } else {
      sz.append(field('글자 크기 배율', rangeInput(L.scale || 1, { min: 0.5, max: 2.5, step: 0.05 }, (v) => setL((x) => { x.layout.scale = v; }, 'scale'))));
      if (!isFree) {
        const colW = nodes[0]?.w || 600;
        sz.append(field('너비', h('div', {},
          checkbox('자동 (단 너비에 맞춤)', !L.width, (v) => setL((x) => { x.layout.width = v ? null : Math.round(colW * 0.8); })),
          L.width ? rangeInput(L.width, { min: 120, max: 2400, step: 10 }, (v) => setL((x) => { x.layout.width = v; }, 'w')) : null)));
      }
      sz.append(field('높이', h('div', {},
        checkbox('자동 (내용에 맞춤)', !L.minH, (v) => setL((x) => { x.layout.minH = v ? 0 : Math.round((nodes[0]?.h || 200) + 60); })),
        L.minH ? rangeInput(L.minH, { min: 40, max: 3000, step: 10 }, (v) => setL((x) => { x.layout.minH = v; }, 'mh')) : null)),
        h('div', { class: 'hint' }, '캔버스에서 선택한 뒤 네 변·모서리 손잡이를 끌어도 너비·높이를 바꿀 수 있습니다. 높이는 내용보다 작아지지 않아 글자가 잘리지 않습니다.'));
    }
    out.push(sz);

    // 이미지 프레임
    if (isImage) {
      const imgs = m.type === 'headshots' ? m.data.images.map((im, i) => [im, i]).filter(([im]) => im.assetId) : [[m.data.image, null]];
      const fs = h('div', { class: 'psec' }, h('h4', {}, '이미지 프레임'));
      for (const [im, i] of imgs) {
        const t = imageTarget(P, m.id, i == null ? null : `${m.id}:${i}`);
        if (t) fs.append(h('button', { class: 'btn block', style: { marginBottom: '6px' }, onclick: () => openImageEditor(store, { ...t, title: (i == null ? '' : `두상 ${i + 1} `) + '자르기·조정' }) }, (i == null ? '' : `두상 ${i + 1} `) + '자르기·조정'));
      }
      for (const [im, i] of imgs) {
        const pick = (x) => (i == null ? x.data.image : x.data.images[i]);
        const lab = i == null ? '' : `두상 ${i + 1} `;
        fs.append(
          field(lab + '프레임', seg(im.frame || 'none', [['none', '기본'], ['card', '카드'], ['round', '둥글게'], ['circle', '원'], ['shadow', '그림자'], ['polaroid', '폴라로이드']], (v) => setL((x) => { pick(x).frame = v; }))),
          field(lab + '모서리 (비우면 전체 설정)', rangeInput(im.radius ?? P.design.imageRadius, { min: 0, max: 200 }, (v) => setL((x) => { pick(x).radius = v; }, 'ir' + i))),
          field(lab + '테두리 색', colorInput(im.border, (v) => setL((x) => { pick(x).border = v; }, 'ib' + i), { allowEmpty: true })),
        );
      }
      out.push(fs);
    } else {
      // 모듈 디자인 (상속값 = 영역 결과)
      const inh = resolveStyle(P, region, null);
      inh.padding = P.regions[region].design?.padding ?? 1;
      const set = (k, v, reset) => store.update((p) => {
        const x = p.regions[region].modules.find((y) => y.id === m.id);
        if (!x) return;
        x.style = x.style || {};
        if (v === undefined || v === null) delete x.style[k]; else x.style[k] = v;
      }, { label: reset ? 'struct' : 'input', mergeKey: reset ? null : 'ms:' + m.id + k });
      out.push(h('div', { class: 'psec' }, h('h4', {}, '모듈 디자인'), ...styleFields(P, m.style || {}, inh, set)));
    }
    out.push(h('div', { class: 'psec' }, h('button', { class: 'btn block', onclick: () => store.setUI({ selection: null }) }, '선택 해제 · 캔버스 설정 보기')));
    return out;
  };

  const render = () => {
    const sel = store.ui.selection?.moduleId;
    const found = sel && store.findModule(sel);
    const st = el.scrollTop;
    el.replaceChildren(...(found ? modulePanel(found) : globalPanel()).filter(Boolean));
    el.scrollTop = st;
  };
  store.subscribe((r) => {
    if (r.type === 'project' && r.label === 'input') return;
    if (r.type === 'ui' && !('selection' in r.patch)) return;
    if (r.type === 'ui' && r.patch.selection?.moduleId && r.patch.selection.moduleId === render.last) { return; }
    render.last = r.type === 'ui' ? r.patch.selection?.moduleId : render.last;
    render();
  });
  // 레이아웃이 바뀌면(이동·크기) 상태 문구 갱신
  canvas.onLayout(() => { if (store.ui.selection && !el.contains(document.activeElement)) render(); });
  render();
}
