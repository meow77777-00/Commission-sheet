// 모듈별 콘텐츠 편집 폼 (왼쪽 패널)
import { h } from '../util.js';
import { createRichText } from '../editors/richtext.js';
import { field, textInput, checkbox, seg, colorInput, imageSlot, tagEditor, kvEditor, selectInput } from './widgets.js';
import { emptyImage, regionKeys, charKeys, charName } from '../core/schema.js';
// 어느 영역에 있든 모듈 찾기 (아래 섹션이 'below'로 독립)
const findMod = (p, id) => { for (const k of regionKeys(p)) { const m = p.regions[k].modules.find((x) => x.id === id); if (m) return m; } return null; };
import { openDetailEditor, newSheet } from '../editors/detail.js';
import { DETAIL_BASES, BASE_ORDER, detailSVG, sheetTitle } from '../render/detail.js';
import { uid, deepClone, richEmpty as richEmptyStr } from '../util.js';
import { iconBtn, rangeInput } from './widgets.js';
import { openEyedropper, extractPalette } from '../editors/eyedropper.js';
import { openImageEditor } from '../editors/imageedit.js';
import { PALETTE_MAX, CHIP_MODES, chipBackground, EXPR_MAX, exprImg } from '../render/blocks.js';
import { openDrawEditor } from '../editors/draw.js';
import { openMarksEditor } from '../editors/marks.js';
import { newTextBlock, newMoodBlock, newCardGroup, newCardItem, newRelMap, newHeights, profileHeight, heightOf, relHead, squarePic, cardPic, cardSrcKey } from '../render/textsec.js';
import { newBoard, orderedMarks, croppedImg, OD_DEFAULT_COLOR, cardsWidthOf, rowOf, rowScaleOf, rowCountOf, MAX_ROWS, rowRatioOf, viewImg, regionOf } from '../render/outfit.js';
import { addBlob, pickFile, assetUrl } from '../core/assets.js';
import { icon } from './icons.js';
import { toast } from '../util.js';

const EMOJIS = ['🌙', '⭐', '☀️', '🌸', '🌹', '🌻', '🍀', '🌿', '🐈', '🐇', '🦋', '🐦', '🦊', '🐺', '🔑', '🗝️', '🕯️', '☕', '🍎', '🍓', '🎻', '📚', '✉️', '🌊', '❄️', '🔥', '💍', '🎀', '⚔️', '🪞'];

// 손잡이를 끌어 순서 바꾸기 (마우스·터치 공용)
function dragReorder(handle, container, index, onMove) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const rows = [...container.children];
    const row = rows[index];
    row.classList.add('dragging');
    let target = index;
    const move = (ev) => {
      target = rows.length - 1;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) { target = i; break; }
      }
      rows.forEach((r, i) => r.classList.toggle('drop-before', i === target && target !== index && target !== index + 1));
      rows.forEach((r, i) => r.classList.toggle('drop-after', target === rows.length - 1 && i === rows.length - 1 && ev.clientY > r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2));
    };
    const up = (ev) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      rows.forEach((r) => r.classList.remove('dragging', 'drop-before', 'drop-after'));
      const last = rows[rows.length - 1].getBoundingClientRect();
      let to = target;
      if (ev.clientY > last.top + last.height / 2) to = rows.length;
      if (to > index) to -= 1;
      if (to !== index) onMove(index, to);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
}

export function buildModuleForm(store, regionKey, module, ext = {}) {
  const id = module.id;
  const d = module.data;
  // 텍스트 입력: 패널 재생성 없이 반영(label 'input'), 연속 입력은 실행취소 기록 1개로 병합
  const set = (fn, key) => store.update((p) => {
    const m = p.regions[regionKey].modules.find((x) => x.id === id);
    if (m) fn(m.data, m, p);
  }, { label: 'input', mergeKey: key ? id + ':' + key : null });
  // 구조 변경: 패널도 다시 그림
  const setS = (fn) => store.update((p) => {
    const m = p.regions[regionKey].modules.find((x) => x.id === id);
    if (m) fn(m.data, m, p);
  }, { label: 'struct' });
  const P = store.project;

  const titleField = (ph = '제목') => h('div', {},
    h('div', { class: 'row', style: { marginTop: '8px' } },
      textInput(d.title, (v) => set((x) => { x.title = v; }, 'title'), { placeholder: ph }),
      checkbox('제목 표시', d.showTitle, (v) => set((x) => { x.showTitle = v; }))),
    h('div', { class: 'row', style: { marginTop: '4px' } }, h('span', { class: 'flabel', style: { flex: 'none' } }, '제목 태그 색'),
      h('div', { class: 'grow' }, colorInput(d.titleBg, (v) => set((x) => { x.titleBg = v; }, 'tbg'), { allowEmpty: true, placeholder: '비우면 영역 색' }))));
  const rt = (key, ph, mk) => createRichText({ value: d[key], placeholder: ph, onChange: (html) => set((x) => { x[key] = html; }, mk || key) });
  const imgField = (label, getImg, setImg, lockRatio = null) => imageSlot({
    project: P, image: getImg(d), label,
    onEdit: () => openImageEditor(store, { locate: (p) => { const m = p.regions[regionKey].modules.find((x) => x.id === id); return m && getImg(m.data); }, lockRatio: typeof lockRatio === 'function' ? lockRatio() : lockRatio, title: `${label} 자르기·조정` }),
    onSet: (meta) => setS((x, m, p) => { p.assets[meta.id] = meta; setImg(x, { ...emptyImage(), ...getImg(x), assetId: meta.id, crop: null }); }),
    onClear: () => setS((x) => setImg(x, { ...getImg(x), assetId: null, crop: null })),
  });

  switch (module.type) {
    case 'profile':
      return [titleField('프로필'),
        field('표시 방식', seg(d.display || 'table', [['inline', '한 줄 요약 (이름 크게)'], ['table', '항목표']], (v) => set((x) => { x.display = v; }))),
        field('이름 앞 라벨 (한 줄 요약에서)', h('div', { class: 'row' },
          checkbox('표시', !!d.badge?.show, (v) => set((x) => { x.badge = { text: regionKey === 'B' ? 'B' : 'A', ...(x.badge || {}), show: v }; })),
          h('div', { style: { width: '56px' } }, textInput(d.badge?.text ?? (regionKey === 'B' ? 'B' : 'A'), (v) => set((x) => { x.badge = { show: true, ...(x.badge || {}), text: v.slice(0, 3) }; }, 'bdg'), { placeholder: 'A' })),
          h('div', { class: 'grow' }, colorInput(d.badge?.color, (v) => set((x) => { x.badge = { text: regionKey === 'B' ? 'B' : 'A', show: true, ...(x.badge || {}), color: v }; }, 'bdgc'), { allowEmpty: true, placeholder: '영역 색' })))),
        h('div', { class: 'hint' }, '내용을 비운 항목은 외관표에 표시되지 않습니다. 한 줄 요약에서는 ‘원어 이름’은 이름 위에 작게, 이름이 들어간 다른 항목은 크게, 나머지는 값만 | 로 이어집니다.'),
        kvEditor(d.fields, { onChange: (f) => set((x) => { x.fields = f; }, 'fields') })];
    case 'personality':
      return [titleField('성격'),
        field('서술', rt('html', '성격을 자유롭게 적어 주세요')),
        field('키워드 태그', tagEditor(d.tags, { onChange: (t) => set((x) => { x.tags = t; }) })),
        field('태그 모양', seg(d.tagShape, [['pill', '둥근'], ['round', '라운드'], ['square', '각진']], (v) => set((x) => { x.tagShape = v; }))),
        field('태그 채우기', seg(d.tagFill, [['soft', '연하게'], ['solid', '채움'], ['line', '선']], (v) => set((x) => { x.tagFill = v; }))),
        field('태그 기본색 (비우면 영역 색)', colorInput(d.tagColor, (v) => set((x) => { x.tagColor = v; }), { allowEmpty: true }))];
    case 'fullbody':
      return [imgField('전신', (x) => x.image, (x, v) => { x.image = v; }),
        h('div', { class: 'hint' }, '투명 배경 PNG를 권장합니다. 원본 비율 그대로 표시됩니다.')];
    case 'token':
      return [imgField('토큰', (x) => x.image, (x, v) => { x.image = v; }),
        h('div', { class: 'hint' }, '세로로 긴 SD 전신 일러스트. 전신이 없으면 대표 이미지 자리로, 있으면 두상 옆 보조 자리로 자동 배치됩니다.')];
    case 'headshots': {
      const slots = [];
      const ratioOf = (i) => d.ratios?.[i] || d.slotRatio || 1;
      // 같은 순서의 두상은 모든 캐릭터가 같은 비율을 쓰도록 함께 저장
      const setRatio = (i, v) => store.update((p) => {
        for (const k of charKeys(p)) {
          const hm = p.regions[k].modules.find((m) => m.type === 'headshots');
          if (!hm) continue;
          hm.data.ratios = hm.data.ratios || [];
          hm.data.ratios[i] = v;
        }
      }, { label: 'struct' });
      const RATIOS = [['1', '1:1'], ['0.8', '4:5'], ['0.75', '3:4'], ['0.6667', '2:3'], ['1.25', '5:4']];
      for (let i = 0; i < d.max; i++) {
        slots.push(imgField(`두상 ${i + 1}`, (x) => x.images[i] || emptyImage(), (x, v) => { while (x.images.length <= i) x.images.push(emptyImage()); x.images[i] = v; }, () => ((d.fit || 'cover') === 'cover' ? ratioOf(i) : null)));
        if ((d.fit || 'cover') !== 'original') {
          const cur = String(RATIOS.find(([r]) => Math.abs(+r - ratioOf(i)) < 0.01)?.[0] || '1');
          slots.push(h('div', { class: 'row', style: { marginTop: '4px', gap: '6px' } }, h('span', { class: 'flabel', style: { flex: 'none' } }, `${i + 1}번 비율`), h('div', { class: 'grow' }, seg(cur, RATIOS, (v) => setRatio(i, +v)))));
        }
      }
      return [...slots,
        (d.fit || 'cover') !== 'original' ? h('div', { class: 'hint' }, '좌우 길이를 맞추기 위해, 여기서 정한 비율은 반대쪽 캐릭터의 같은 순서 두상에도 똑같이 적용됩니다.') : null,
        field('사진 넣는 방식', seg(d.fit || 'cover', [['cover', '칸 채우기'], ['contain', '전체 보이기'], ['original', '원본 비율']], (v) => set((x) => { x.fit = v; }))),
        field('최대 장수', seg(d.max, [[1, '1장'], [2, '2장'], [3, '3장'], [4, '4장']], (v) => setS((x) => { x.max = +v; while (x.images.length < x.max) x.images.push(emptyImage()); }))),
        h('div', { class: 'hint' }, '비어 있는 칸은 외관표에서 자동으로 제거됩니다.')];
    }
    case 'details': {
      const list = h('div', { class: 'dsheets' });
      d.sheets.forEach((sh, i) => {
        const mv = (dir) => setS((x) => { const j = i + dir; if (j < 0 || j >= x.sheets.length) return; [x.sheets[i], x.sheets[j]] = [x.sheets[j], x.sheets[i]]; });
        list.append(h('div', { class: 'dsheet' },
          h('div', { class: 'dthumb', html: detailSVG(sh), onclick: () => openDetailEditor(store, regionKey, id, sh.id), title: '편집' }),
          h('div', { class: 'dinfo' }, h('b', {}, sheetTitle(sh)), h('span', {}, `요소 ${sh.items.length}개`),
            h('div', { class: 'row', style: { gap: '2px', marginTop: '4px' } },
              h('button', { class: 'btn small', onclick: () => openDetailEditor(store, regionKey, id, sh.id) }, '편집'),
              iconBtn('up', '앞으로', () => mv(-1)), iconBtn('down', '뒤로', () => mv(1)),
              iconBtn('copy', '복제', () => setS((x) => { const c = deepClone(x.sheets[i]); c.id = uid('ds'); c.items.forEach((it) => { it.id = uid('di'); }); x.sheets.splice(i + 1, 0, c); })),
              iconBtn('trash', '삭제', () => setS((x) => { x.sheets.splice(i, 1); }), 'danger')))));
      });
      const picker = h('div', { class: 'dbase-grid' }, BASE_ORDER.map((b) => h('button', {
        type: 'button', title: DETAIL_BASES[b].label,
        onclick: () => {
          const sh = newSheet(b);
          setS((x) => { x.sheets.push(sh); });
          openDetailEditor(store, regionKey, id, sh.id);
        },
      }, h('span', { class: 'dthumb', html: detailSVG({ base: b, items: [] }, { withMarks: false }) }), b === 'earL' ? '왼쪽 귀' : b === 'earR' ? '오른쪽 귀' : DETAIL_BASES[b].label)));
      return [
        list,
        field('도안 추가 (같은 도안도 여러 번 추가 가능)', picker),
        field('카드 크기', h('div', {},
          checkbox('자동', !d.cardSize, (v) => setS((x) => { x.cardSize = v ? null : 240; })),
          d.cardSize ? rangeInput(d.cardSize, { min: 120, max: 600, step: 10 }, (v) => set((x) => { x.cardSize = v; }, 'cs')) : null)),
        checkbox('캡션 표시 (도안 이름·좌우)', d.showCaption !== false, (v) => set((x) => { x.showCaption = v; })),
        h('div', { class: 'hint' }, '도안이 많아지면 외관표에서 자동으로 줄바꿈됩니다. 카드 오른쪽 위의 L/R은 캐릭터 기준 좌우입니다.'),
      ];
    }
    case 'palette': {
      const rows = h('div', { class: 'pal-rows' });
      const moveTo = (from, to) => setS((x) => { const [c] = x.colors.splice(from, 1); x.colors.splice(to, 0, c); });
      d.colors.forEach((c, i) => {
        const grip = h('span', { class: 'grip', title: '끌어서 순서 변경' }, icon('grip'));
        const mode = c.mode || 'solid';
        const prev = h('span', { class: 'pal-prev', style: { background: chipBackground(c) } });
        const refreshPrev = () => { const cur = store.findModule(id)?.module.data.colors[i]; if (cur) prev.style.background = chipBackground(cur); };
        const row = h('div', { class: 'pal-row' },
          h('div', { class: 'row' }, grip, prev,
            h('div', { class: 'grow' }, colorInput(c.hex, (v) => { set((x) => { x.colors[i].hex = v; }, 'hex' + c.id); refreshPrev(); })),
            iconBtn('image', '이미지에서 스포이드로 고르기', () => openEyedropper(P, { onPick: (v) => setS((x) => { x.colors[i].hex = v; }) })),
            iconBtn('trash', '색 삭제', () => setS((x) => { x.colors.splice(i, 1); }), 'danger')),
          h('div', { style: { paddingLeft: '22px', marginTop: '4px' } },
            selectInput(mode, CHIP_MODES, (v) => setS((x) => { const cc = x.colors[i]; cc.mode = v; if (v !== 'solid' && !cc.hex2) cc.hex2 = '#ffffff'; }))),
          mode !== 'solid' ? h('div', { class: 'row', style: { paddingLeft: '22px', marginTop: '4px' } },
            h('span', { class: 'flabel', style: { flex: 'none' } }, '두 번째 색'),
            h('div', { class: 'grow' }, colorInput(c.hex2 || '#ffffff', (v) => { set((x) => { x.colors[i].hex2 = v; }, 'hex2' + c.id); refreshPrev(); })),
            iconBtn('image', '두 번째 색을 이미지에서 고르기', () => openEyedropper(P, { onPick: (v) => setS((x) => { x.colors[i].hex2 = v; }) })),
            iconBtn('reset', '두 색 바꾸기', () => setS((x) => { const cc = x.colors[i]; [cc.hex, cc.hex2] = [cc.hex2 || cc.hex, cc.hex]; }))) : null,
          mode === 'gradient' ? h('div', { style: { paddingLeft: '22px', marginTop: '4px' } },
            seg(String(c.angle ?? 180), [['180', '↓ 위→아래'], ['90', '→ 왼→오'], ['135', '↘ 대각선'], ['45', '↗ 대각선']], (v) => { set((x) => { x.colors[i].angle = +v; }); refreshPrev(); })) : null,
          h('div', { class: 'row', style: { marginTop: '4px', paddingLeft: '22px' } },
            textInput(c.name, (v) => set((x) => { x.colors[i].name = v; }, 'nm' + c.id), { placeholder: '이름 (예: 머리카락)' }),
            textInput(c.usage, (v) => set((x) => { x.colors[i].usage = v; }, 'us' + c.id), { placeholder: '용도 (예: 그림자)' })));
        rows.append(row);
        dragReorder(grip, rows, i, moveTo);
      });
      const newColor = (hex) => ({ id: uid('c'), hex, name: '', usage: '' });
      const regionImg = () => {
        const mods = P.regions[regionKey].modules;
        const im = mods.find((m) => m.type === 'fullbody')?.data.image.assetId || mods.find((m) => m.type === 'token')?.data.image.assetId || mods.find((m) => m.type === 'headshots')?.data.images.find((x) => x.assetId)?.assetId;
        return im && assetUrl(im) ? im : null;
      };
      return [titleField('컬러'),
        rows,
        h('div', { class: 'tool-row', style: { marginTop: '8px' } },
          h('button', { class: 'btn', disabled: d.colors.length >= PALETTE_MAX, onclick: () => setS((x) => { if (x.colors.length < PALETTE_MAX) x.colors.push(newColor(x.colors.length ? x.colors[x.colors.length - 1].hex : '#c8a2a8')); }) }, '+ 색 추가'),
          h('button', { class: 'btn', disabled: d.colors.length >= PALETTE_MAX, onclick: () => openEyedropper(P, { multiple: true, title: `이미지에서 색 고르기 (최대 ${PALETTE_MAX}색)`, onPick: (v) => {
            if (store.findModule(id)?.module.data.colors.length >= PALETTE_MAX) { toast(`색은 최대 ${PALETTE_MAX}개까지입니다`); return; }
            setS((x) => { x.colors.push(newColor(v)); });
          } }) }, '이미지에서 고르기'),
          h('button', { class: 'btn', onclick: async () => {
            const id0 = regionImg();
            if (!id0) { toast('이 캐릭터의 전신·토큰·두상 이미지를 먼저 올려 주세요'); return; }
            const hexes = await extractPalette(id0, 8);
            setS((x) => { for (const hx of hexes) if (x.colors.length < PALETTE_MAX && !x.colors.some((c) => c.hex.toLowerCase() === hx)) x.colors.push(newColor(hx)); });
            toast(`주요 색 ${hexes.length}개를 추출했습니다`);
          } }, '주요 색 자동 추출')),
        field('모양', seg(d.shape, [['circle', '원'], ['round', '둥근 사각'], ['square', '사각'], ['bar', '막대']], (v) => set((x) => { x.shape = v; }))),
        field('칩 크기', rangeInput(d.swatch, { min: 32, max: 160 }, (v) => set((x) => { x.swatch = v; }, 'sw'))),
        field('정렬', seg(d.align || 'start', [['start', '왼쪽'], ['center', '가운데']], (v) => set((x) => { x.align = v; }))),
        checkbox('색상 코드 표시', d.showHex, (v) => set((x) => { x.showHex = v; })),
        checkbox('이름·용도 표시', d.showName, (v) => set((x) => { x.showName = v; })),
        h('div', { class: 'hint' }, `색은 최대 ${PALETTE_MAX}개입니다 (현재 ${d.colors.length}개). 5개까지 한 줄, 6개는 3+3, 7개는 3+4, 8개는 4+4로 놓이고 칸 폭에 맞춰 크기가 줄어듭니다.`),
      ];
    }
    case 'symbols':
    case 'pairSymbols': {
      const list = h('div', { class: 'sym-rows' });
      const moveTo = (from, to) => setS((x) => { const [c] = x.items.splice(from, 1); x.items.splice(to, 0, c); });
      d.items.forEach((it, i) => {
        const grip = h('span', { class: 'grip', title: '끌어서 순서 변경' }, icon('grip'));
        const prev = it.kind === 'image' && it.assetId ? exprImg(it) : h('span', {}, it.kind === 'text' ? (it.value || 'T').slice(0, 2) : (it.value || '✦'));
        let valueCtl;
        if (it.kind === 'image') {
          valueCtl = h('button', { class: 'btn small', onclick: async () => {
            const f = await pickFile('image/*'); if (!f) return;
            try { const meta = await addBlob(f, f.name); setS((x, m, p) => { p.assets[meta.id] = meta; x.items[i].assetId = meta.id; x.items[i].crop = null; }); } catch (e) { toast(e.message); }
          } }, it.assetId ? '이미지 교체' : '이미지 올리기');
          // 1:1 자르기 (칸에 보일 부분 고르기)
          if (it.assetId) valueCtl = h('div', { class: 'row', style: { gap: '4px' } }, valueCtl,
            h('button', { class: 'btn small', onclick: () => openImageEditor(store, { locate: (p) => p.regions[regionKey].modules.find((x) => x.id === id)?.data.items[i], lockRatio: 1, title: `상징물 ${i + 1} 자르기·조정` }) }, '자르기'));
        } else if (it.kind === 'emoji') {
          const pal = h('div', { class: 'emoji-pal' }, EMOJIS.map((em) => h('button', { type: 'button', onclick: () => setS((x) => { x.items[i].value = em; }) }, em)));
          valueCtl = h('div', {}, textInput(it.value, (v) => set((x) => { x.items[i].value = v; }, 'v' + it.id), { placeholder: '이모지 입력 또는 아래에서 선택' }), pal);
        } else {
          valueCtl = textInput(it.value, (v) => set((x) => { x.items[i].value = v; }, 'v' + it.id), { placeholder: '짧은 글자 (예: 7월, ∞)' });
        }
        const row = h('div', { class: 'sym-row' },
          h('div', { class: 'row' }, grip, h('div', { class: 'sym-prev' }, prev),
            h('div', { class: 'grow' }, seg(it.kind, [['image', '사진'], ['emoji', '이모지'], ['text', '글자']], (v) => setS((x) => { x.items[i].kind = v; if (v !== 'image' && !x.items[i].value) x.items[i].value = v === 'emoji' ? '🌙' : '∞'; }))),
            iconBtn('trash', '삭제', () => setS((x) => { x.items.splice(i, 1); }), 'danger')),
          h('div', { style: { paddingLeft: '22px', marginTop: '4px' } }, valueCtl,
            h('div', { class: 'row', style: { marginTop: '4px' } },
              textInput(it.name, (v) => set((x) => { x.items[i].name = v; }, 'n' + it.id), { placeholder: '이름' }),
              textInput(it.desc, (v) => set((x) => { x.items[i].desc = v; }, 'd' + it.id), { placeholder: '설명' })),
            field('개별 크기 (비우면 공통 크기)', h('div', {},
              checkbox('공통 크기 사용', !it.size, (v) => setS((x) => { x.items[i].size = v ? null : x.size; })),
              it.size ? rangeInput(it.size, { min: 32, max: 480 }, (v) => set((x) => { x.items[i].size = v; }, 's' + it.id)) : null))));
        list.append(row);
        dragReorder(grip, list, i, moveTo);
      });
      return [titleField(module.type === 'pairSymbols' ? '페어 상징' : '상징'),
        list,
        h('div', { class: 'tool-row', style: { marginTop: '8px' } },
          h('button', { class: 'btn on', onclick: async () => {
            const files = await pickFile('image/*', true); if (!files?.length) return;
            const metas = [];
            for (const f of files) { try { metas.push(await addBlob(f, f.name)); } catch (e) { toast(e.message); } }
            if (metas.length) setS((x, m, p) => { for (const meta of metas) { p.assets[meta.id] = meta; x.items.push({ id: uid('s'), kind: 'image', assetId: meta.id, value: '', name: '', desc: '', size: null }); } });
          } }, '+ 사진 (여러 장 가능)'),
          h('button', { class: 'btn', onclick: () => setS((x) => { x.items.push({ id: uid('s'), kind: 'emoji', value: '🌙', name: '', desc: '', size: null }); }) }, '+ 이모지'),
          h('button', { class: 'btn', onclick: () => setS((x) => { x.items.push({ id: uid('s'), kind: 'text', value: '∞', name: '', desc: '', size: null }); }) }, '+ 글자')),
        field('공통 크기', rangeInput(d.size, { min: 32, max: 480 }, (v) => set((x) => { x.size = v; }, 'size'))),
        field('정렬', seg(d.align || 'start', [['start', '왼쪽'], ['center', '가운데']], (v) => set((x) => { x.align = v; }))),
        field('사진 칸 모양', seg(d.shape || 'round', [['round', '둥근 네모'], ['circle', '원'], ['square', '네모']], (v) => set((x) => { x.shape = v; }))),
        field('사진 넣는 방식', seg(d.fit || 'cover', [['cover', '칸 채우기'], ['contain', '전체 보이기']], (v) => set((x) => { x.fit = v; }))),
        field('사진 칸 배경색 (비우면 투명)', colorInput(d.cellBg, (v) => set((x) => { x.cellBg = v; }, 'cbg'), { allowEmpty: true })),
        h('div', { class: 'hint' }, '사진 상징물은 1:1 칸에 들어갑니다. ‘자르기’로 칸에 보일 부분을 고를 수 있어요. 캔버스에서 상징물 상자의 손잡이를 끌어도 칸 크기가 같이 바뀝니다.'),
      ];
    }
    case 'expressions': {
      const list = h('div', { class: 'ex-rows' });
      const moveTo = (from, to) => setS((x) => { const [c] = x.items.splice(from, 1); x.items.splice(to, 0, c); });
      // 그리기용 빠른 색: 이 캐릭터 팔레트 색 + 영역 색
      const quickColors = () => {
        const pal = P.regions[regionKey].modules.find((m) => m.type === 'palette');
        const acc = P.regions[regionKey].design?.accent;
        return [...(pal ? pal.data.colors.map((c) => c.hex) : []), ...(acc ? [acc] : [])];
      };
      const draw = (i) => openDrawEditor({
        title: i == null ? '표정 그리기' : `표정 ${i + 1} 그리기`,
        base: i == null ? null : d.items[i],
        swatches: quickColors(), bg: d.cellBg,
        onSave: (meta) => setS((x, m, p) => {
          p.assets[meta.id] = meta;
          if (i == null || !x.items[i]) x.items.push({ id: uid('ex'), assetId: meta.id, crop: null, name: '' });
          else Object.assign(x.items[i], { assetId: meta.id, crop: null });
        }),
      });
      const upload = async (i) => {
        const f = await pickFile('image/*'); if (!f) return;
        try { const meta = await addBlob(f, f.name); setS((x, m, p) => { p.assets[meta.id] = meta; Object.assign(x.items[i], { assetId: meta.id, crop: null }); }); } catch (e) { toast(e.message); }
      };
      d.items.forEach((it, i) => {
        const grip = h('span', { class: 'grip', title: '끌어서 순서 변경' }, icon('grip'));
        const thumb = h('div', { class: 'ex-thumb', title: '눌러서 그리기', onclick: () => draw(i) }, it.assetId ? exprImg(it) : '비어 있음');
        const row = h('div', { class: 'sym-row' },
          h('div', { class: 'row' }, grip, thumb,
            h('div', { class: 'grow' },
              h('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
                h('button', { class: 'btn small', onclick: () => upload(i) }, it.assetId ? '사진 교체' : '사진 올리기'),
                h('button', { class: 'btn small', onclick: () => draw(i) }, it.assetId ? '위에 그리기' : '그리기'),
                it.assetId ? h('button', { class: 'btn small', onclick: () => openImageEditor(store, { locate: (p) => p.regions[regionKey].modules.find((x) => x.id === id)?.data.items[i], lockRatio: 1, title: `표정 ${i + 1} 자르기·조정` }) }, '자르기') : null),
              h('div', { style: { marginTop: '4px' } }, textInput(it.name, (v) => set((x) => { x.items[i].name = v; }, 'n' + it.id), { placeholder: '이름 (예: 웃음, 화남)' }))),
            iconBtn('trash', '칸 삭제', () => setS((x) => { x.items.splice(i, 1); }), 'danger')));
        list.append(row);
        dragReorder(grip, list, i, moveTo);
      });
      const full = d.items.length >= EXPR_MAX;
      return [titleField('표정'),
        list,
        h('div', { class: 'tool-row', style: { marginTop: '8px' } },
          h('button', { class: 'btn on', disabled: full, onclick: async () => {
            const files = await pickFile('image/*', true); if (!files?.length) return;
            const metas = [];
            for (const f of files) { try { metas.push(await addBlob(f, f.name)); } catch (e) { toast(e.message); } }
            if (!metas.length) return;
            const room = EXPR_MAX - (store.findModule(id)?.module.data.items.length || 0);
            if (metas.length > room) toast(`표정 칸은 최대 ${EXPR_MAX}개라 ${Math.max(0, room)}장만 넣었습니다`);
            setS((x, m, p) => { for (const meta of metas.slice(0, Math.max(0, room))) { p.assets[meta.id] = meta; x.items.push({ id: uid('ex'), assetId: meta.id, crop: null, name: '' }); } });
          } }, '+ 사진 (여러 장 가능)'),
          h('button', { class: 'btn', disabled: full, onclick: () => draw(null) }, '+ 그려서 추가')),
        field('칸 크기', rangeInput(d.size || 120, { min: 60, max: 320 }, (v) => set((x) => { x.size = v; }, 'size'))),
        field('모양', seg(d.shape || 'round', [['round', '둥근 네모'], ['circle', '원'], ['square', '네모']], (v) => set((x) => { x.shape = v; }))),
        field('사진 넣는 방식', seg(d.fit || 'cover', [['cover', '칸 채우기'], ['contain', '전체 보이기']], (v) => set((x) => { x.fit = v; }))),
        field('칸 배경색 (비우면 영역 색을 연하게)', colorInput(d.cellBg, (v) => set((x) => { x.cellBg = v; }, 'cbg'), { allowEmpty: true })),
        checkbox('이름 표시', !!d.showName, (v) => set((x) => { x.showName = v; })),
        h('div', { class: 'hint' }, `표정 칸은 최대 ${EXPR_MAX}개입니다. 대표 이미지(전신) 바로 위에 그 폭에 맞춰 놓이고, 사진이 없는 칸은 외관표에서 빠집니다. 칸 크기를 키우면 대표 이미지 폭을 넘어 바깥쪽으로 넓어집니다. 캔버스에서 블록 손잡이로 너비를 바꾸면 칸이 그 너비를 꽉 채웁니다 (‘자동 배치로 되돌리기’로 원래대로).`),
      ];
    }
    case 'textSection': {
      const TB = (x, bid) => x.blocks.find((b) => b.id === bid);
      const cols = Math.max(1, Math.min(3, d.cols || 2));
      const manual = d.colMode === 'manual' && cols > 1;
      const addImgs = async (bid) => {
        const files = await pickFile('image/*', true); if (!files?.length) return;
        const metas = [];
        for (const f of files) { try { metas.push(await addBlob(f, f.name)); } catch (e) { toast(e.message); } }
        if (!metas.length) return;
        setS((x, m, p) => { const b = TB(x, bid); if (!b) return; for (const meta of metas) { p.assets[meta.id] = meta; b.images.push({ id: uid('ti'), assetId: meta.id, crop: null }); } });
      };
      const KIND_LABEL = { text: '글', rel: '관계 요약', mood: '무드보드', card: '프로필 카드', cards: '프로필 카드', relmap: '관계도', heights: '키 비교' };
      const TITLE_PH = { text: '소제목 (예: 관계, 서사, 요청 사항)', rel: '소제목 (선택, 예: 관계)', mood: '소제목 (선택, 예: 무드보드, 분위기)', card: '카드 제목 (선택, 예: 이름)', cards: '묶음 제목 (선택, 예: 등장인물)', relmap: '소제목 (선택, 예: 관계도)', heights: '소제목 (선택, 예: 키 차이)' };
      // 사진 목록 (글 칸·무드보드 공용): 앞으로·자르기·삭제, + 사진
      const imgList = (b) => h('div', { class: 'tb-imgs' },
        (b.images || []).map((im, ii) => h('div', { class: 'tb-img' },
          h('div', { class: 'tb-imgbox' }, h('img', { src: assetUrl(im.assetId), alt: '' })),
          h('div', { class: 'row', style: { gap: '2px' } },
            iconBtn('up', '앞으로', () => ii > 0 && setS((x) => { const a = TB(x, b.id).images; [a[ii - 1], a[ii]] = [a[ii], a[ii - 1]]; })),
            iconBtn('image', '자르기·조정', () => openImageEditor(store, { locate: (p) => TB(findMod(p, id).data, b.id)?.images[ii], title: '사진 자르기·조정' })),
            iconBtn('trash', '사진 삭제', () => setS((x) => { TB(x, b.id).images.splice(ii, 1); }), 'danger')))),
        h('button', { class: 'btn tb-add', onclick: () => addImgs(b.id) }, '+ 사진'));
      const textBody = (b) => {
        const body = createRichText({ value: b.html, minHeight: 120, placeholder: '자유롭게 적어 주세요. 형광펜·글자색·흐리게·구분선·목록을 쓸 수 있어요.', onChange: (html) => set((x) => { const bb = TB(x, b.id); if (bb) bb.html = html; }, 'th' + b.id) });
        return [
          h('div', { style: { marginTop: '8px' } }, body),
          field('사진 (선택, 같은 높이로 나란히)', imgList(b)),
          (b.images || []).length ? field('사진 위치', seg(b.imgPos === 'bottom' ? 'bottom' : 'top', [['top', '글 위'], ['bottom', '글 아래']], (v) => setS((x) => { TB(x, b.id).imgPos = v; }))) : null,
          (b.images || []).length ? field('사진 최대 높이', rangeInput(b.imgH || 520, { min: 160, max: 1400, step: 20 }, (v) => set((x) => { TB(x, b.id).imgH = v; }, 'ih' + b.id))) : null];
      };
      // 관계 요약: 두상은 외관표 A·B 두상에서 자동 (몇 번째 두상인지 고르거나, 이 칸에만 다른 사진)
      const nameOf = (k) => (P.regions[k] ? charName(P, k) : k);
      const relBody = (b) => {
        const nA = nameOf('A'), nB = nameOf('B');
        // 이름 아래 간단한 프로필 (줄바꿈 그대로). '프로필에서 채우기' = 그 캐릭터 프로필 칸의 이름 외 항목을 ' · '로
        const profileLine = (k) => {
          const pm = P.regions[k].modules.find((m) => m.type === 'profile' && m.enabled);
          return (pm?.data.fields || []).filter((f) => String(f.value || '').trim() && !/이름|name/i.test(f.label)).map((f) => f.value.trim()).join(' · ');
        };
        const descBox = (k) => {
          const ta = h('textarea', { class: 'rl-desc-in', rows: 2, placeholder: '이름 아래 간단한 프로필 (줄바꿈 가능, 예: 17세 · 162cm)' });
          ta.value = b['desc' + k] || '';
          ta.addEventListener('input', () => set((x) => { TB(x, b.id)['desc' + k] = ta.value; }, 'd' + k + b.id));
          const fill = profileLine(k);
          return h('div', { style: { marginTop: '6px' } }, ta,
            fill ? h('button', { class: 'btn small', style: { marginTop: '3px' }, title: fill, onclick: () => setS((x) => { TB(x, b.id)['desc' + k] = fill; }) }, '프로필에서 채우기') : null);
        };
        const headPick = (k) => {
          const hm = P.regions[k].modules.find((m) => m.type === 'headshots' && m.enabled);
          const n = (hm?.data.images || []).length;
          const src = b['head' + k] ?? 0;
          const ref = relHead(P, b, k);
          const opts = [...Array.from({ length: Math.max(n, 1) }, (_, i) => [String(i), `외관표 두상 ${i + 1}`]), ['own', '이 칸에만 다른 사진'], ['none', '사진 없이 이름만']];
          const upload = async () => {
            const f = await pickFile('image/*'); if (!f) return;
            try { const meta = await addBlob(f, f.name); setS((x, m, p) => { p.assets[meta.id] = meta; const bb = TB(x, b.id); bb['own' + k] = { assetId: meta.id, crop: null }; bb['head' + k] = 'own'; }); } catch (e) { toast(e.message); }
          };
          return h('div', { class: 'rl-pick' },
            h('div', { class: 'tb-imgbox' + (b.shape === 'circle' ? ' round' : '') }, ref ? squarePic(P, ref) : h('span', { class: 'rl-none' }, src === 'none' ? '이름만' : '두상 없음')),
            h('div', { class: 'grow' },
              h('b', { style: { fontSize: '12px' } }, `${k} · ${k === 'A' ? nA : nB}`),
              selectInput(String(src), opts, (v) => setS((x) => { TB(x, b.id)['head' + k] = /^\d+$/.test(v) ? +v : v; })),
              src === 'own' ? h('div', { class: 'row', style: { gap: '4px', marginTop: '4px' } },
                h('button', { class: 'btn small', onclick: upload }, b['own' + k]?.assetId ? '사진 교체' : '사진 올리기'),
                b['own' + k]?.assetId ? h('button', { class: 'btn small', onclick: () => openImageEditor(store, { locate: (p) => TB(findMod(p, id).data, b.id)?.['own' + k], lockRatio: 1, title: `${k} 사진 자르기·조정` }) }, '자르기') : null) : null,
              src !== 'own' && src !== 'none' && !ref ? h('div', { class: 'hint', style: { margin: '2px 0 0' } }, `${k} 쪽에 두상을 올리면 자동으로 들어가요`) : null,
              descBox(k)));
        };
        return [
          field('관계 이름 (가운데 화살표 위)', textInput(b.relName, (v) => set((x) => { TB(x, b.id).relName = v; }, 'rn' + b.id), { placeholder: '예: 소꿉친구, 동료, 라이벌' })),
          field(`${nA} → ${nB} 한 줄`, textInput(b.lineAB, (v) => set((x) => { TB(x, b.id).lineAB = v; }, 'la' + b.id), { placeholder: '이 사람이 상대에게 하는 말이나 마음' })),
          field(`${nB} → ${nA} 한 줄`, textInput(b.lineBA, (v) => set((x) => { TB(x, b.id).lineBA = v; }, 'lb' + b.id), { placeholder: '이 사람이 상대에게 하는 말이나 마음' })),
          field('관계 태그', tagEditor(b.tags || [], { onChange: (t) => set((x) => { TB(x, b.id).tags = t; }, 'rt' + b.id) })),
          field('두상 · 이름 아래 프로필', h('div', { class: 'rl-picks' }, headPick('A'), headPick('B'))),
          field('두상 크기', rangeInput(b.headSize || 220, { min: 100, max: 420, step: 10 }, (v) => set((x) => { TB(x, b.id).headSize = v; }, 'hs' + b.id))),
          field('두상 모양', seg(b.shape || 'round', [['round', '둥근 네모'], ['circle', '원'], ['square', '네모']], (v) => setS((x) => { TB(x, b.id).shape = v; }))),
          checkbox('두상 아래 이름 표시', b.showNames !== false, (v) => setS((x) => { TB(x, b.id).showNames = v; })),
          checkbox('한 줄 위에 방향 표시 (A → B)', !!b.showDir, (v) => setS((x) => { TB(x, b.id).showDir = v; })),
          h('div', { class: 'hint' }, '관계 요약은 이제 새로 추가할 수 없어요(프로필 카드로 바뀜). 이미 만든 이 칸은 그대로 쓰거나 지울 수 있어요.'),
          h('div', { class: 'hint' }, '이름은 각 캐릭터 프로필의 ‘이름’에서 가져와요. 두상을 바꾸면 여기도 같이 바뀌어요. 빈 줄·빈 태그는 외관표에 나오지 않아요.')];
      };
      // 프로필 카드: 사진(직접 올리기 또는 캐릭터 두상) · 자유 글 = 카드마다 / 모양·비율·폭 = 공통(묶음) — get(x) = 고칠 대상(카드 또는 낱장 칸)
      const cardPhotoText = (c, get, key) => {
        const sk = cardSrcKey(c.src);
        const src = sk ? `${sk.key}:${sk.idx}` : (c.src || 'own');
        const ref = cardPic(P, c);
        const opts = [['own', '직접 올린 사진']];
        for (const k of charKeys(P)) {
          const hm = P.regions[k].modules.find((m) => m.type === 'headshots' && m.enabled);
          (hm?.data.images || []).forEach((im, i) => { if (im?.assetId) opts.push([`${k}:${i}`, `${nameOf(k)} 두상 ${i + 1}`]); });
        }
        opts.push(['none', '사진 없이 글만']);
        const upload = async () => {
          const f = await pickFile('image/*'); if (!f) return;
          try { const meta = await addBlob(f, f.name); setS((x, m, p) => { p.assets[meta.id] = meta; const t = get(x); t.own = { assetId: meta.id, crop: null }; t.src = 'own'; }); } catch (e) { toast(e.message); }
        };
        const note = createRichText({ value: c.html, minHeight: 110, placeholder: '자유롭게 적어 주세요 (프로필, 성격, 설정 등). 형광펜·글자색·흐리게·구분선·목록을 쓸 수 있어요.', onChange: (html) => set((x) => { const t = get(x); if (t) t.html = html; }, 'ch' + key) });
        return [
          field('사진', h('div', { class: 'rl-pick' },
            h('div', { class: 'tb-imgbox' }, ref ? squarePic(P, ref) : h('span', { class: 'rl-none' }, src === 'none' ? '글만' : '사진 없음')),
            h('div', { class: 'grow' },
              selectInput(opts.some((o) => o[0] === src) ? src : 'own', opts, (v) => setS((x) => { get(x).src = v; })),
              src === 'own' ? h('div', { class: 'row', style: { gap: '4px', marginTop: '4px' } },
                h('button', { class: 'btn small', onclick: upload }, c.own?.assetId ? '사진 교체' : '사진 올리기'),
                c.own?.assetId ? h('button', { class: 'btn small', onclick: () => openImageEditor(store, { locate: (p) => get(findMod(p, id).data)?.own, title: '사진 자르기·조정' }) }, '자르기') : null) : null))),
          field('글', note)];
      };
      const cardShared = (b, get, key, withPerRow) => {
        const vert = b.layout === 'v';
        return [
          field('모양', seg(vert ? 'v' : 'h', [['h', '가로형 (사진 왼쪽)'], ['v', '세로형 (사진 위)']], (v) => setS((x) => { get(x).layout = v; }))),
          withPerRow ? field('한 줄에', seg(String(b.perRow || 0), [['0', '자동'], ['1', '1장'], ['2', '2장'], ['3', '3장'], ['4', '4장']], (v) => setS((x) => { get(x).perRow = +v; }))) : null,
          field('사진 비율', seg(b.ratio || 'sq', [['sq', '1:1'], ['34', '3:4'], ['43', '4:3'], ['orig', '원본']], (v) => setS((x) => { get(x).ratio = v; }))),
          field('사진 폭 (카드 폭 대비 %)', vert
            ? rangeInput(b.picWV || 80, { min: 40, max: 100, step: 5 }, (v) => set((x) => { get(x).picWV = v; }, 'pv' + key))
            : rangeInput(b.picWH || 34, { min: 20, max: 60, step: 2 }, (v) => set((x) => { get(x).picWH = v; }, 'ph' + key)))];
      };
      // (예전) 낱장 프로필 카드 — 불러올 때 묶음으로 모이지만, 혹시 남아 있으면 그대로 편집
      const cardBody = (b) => {
        const get = (x) => TB(x, b.id);
        return [...cardShared(b, get, b.id, false), ...cardPhotoText(b, get, b.id)];
      };
      // 프로필 카드 묶음: 공통 설정 + 카드 목록(카드마다 보이기·제목·순서·삭제·사진·글) + 카드 추가
      const nextCardSrc = (x) => {
        const has = (k) => P.regions[k].modules.find((m) => m.type === 'headshots' && m.enabled)?.data.images[0]?.assetId;
        const used = new Set();
        for (const bb of x.blocks) {
          if (bb.kind === 'card') used.add(cardSrcKey(bb.src)?.key);
          if (bb.kind === 'cards') for (const c of bb.cards || []) used.add(cardSrcKey(c.src)?.key);
        }
        const k0 = charKeys(P).find((k) => !P.regions[k].hidden && has(k) && !used.has(k));
        return k0 ? `${k0}:0` : 'own';
      };
      const groupBody = (g) => {
        const getG = (x) => TB(x, g.id);
        const list = g.cards || [];
        return [
          ...cardShared(g, getG, g.id, true),
          h('div', { class: 'pc-subs' }, list.map((c, ci) => {
            const get = (x) => TB(x, g.id)?.cards.find((q) => q.id === c.id);
            const head = h('div', { class: 'row', style: { gap: '4px' } },
              iconBtn(c.hidden ? 'eyeOff' : 'eye', c.hidden ? '다시 보이기' : '이 카드 숨기기', () => setS((x) => { const t = get(x); t.hidden = !t.hidden; })),
              h('div', { class: 'grow' }, textInput(c.title, (v) => set((x) => { const t = get(x); if (t) t.title = v; }, 'ct' + c.id), { placeholder: `카드 ${ci + 1} 제목 (예: 이름)` })),
              iconBtn('up', '앞으로', () => ci > 0 && setS((x) => { const a = TB(x, g.id).cards; [a[ci - 1], a[ci]] = [a[ci], a[ci - 1]]; })),
              iconBtn('down', '뒤로', () => ci < list.length - 1 && setS((x) => { const a = TB(x, g.id).cards; [a[ci + 1], a[ci]] = [a[ci], a[ci + 1]]; })),
              iconBtn('trash', '카드 삭제', () => setS((x) => { TB(x, g.id).cards.splice(ci, 1); }), 'danger'));
            return h('div', { class: 'pc-sub' + (c.hidden ? ' hidden' : '') }, head, ...(c.hidden ? [] : cardPhotoText(c, get, c.id)));
          })),
          h('button', { class: 'btn tb-add', onclick: () => setS((x) => { TB(x, g.id).cards.push(newCardItem(uid, nextCardSrc(x))); }) }, '+ 카드 추가'),
          h('div', { class: 'hint' }, '카드는 이 묶음 안에서 함께 놓여요. ‘한 줄에’로 몇 장씩 놓을지 정해요(자동 = 가로형은 한 장씩 세로로 쌓고, 세로형은 폭에 맞게 나란히). 캐릭터 두상을 고르면 그 캐릭터 색으로 물들어요.')];
      };
      // 관계도: 넣을 캐릭터 · 사람마다 두상 번호와 간단한 소개 · 두 사람마다 방향별 관계 글 · 모양/크기
      const relmapBody = (b) => {
        const get = (x) => TB(x, b.id);
        const all = charKeys(P);
        const keys = all.filter((k) => !(b.exclude || []).includes(k));
        const people = keys.map((k) => {
          const nd = (b.nodes || {})[k] || {};
          const hm = P.regions[k].modules.find((m) => m.type === 'headshots' && m.enabled);
          const n = (hm?.data.images || []).length;
          const head = nd.head ?? 0;
          const ref = head === 'none' ? null : relHead(P, { ['head' + k]: head }, k);
          const opts = [...Array.from({ length: Math.max(n, 1) }, (_, i) => [String(i), `두상 ${i + 1}`]), ['none', '사진 없이 이름만']];
          const ta = h('textarea', { class: 'rl-desc-in', rows: 2, placeholder: '간단한 소개 (줄바꿈 가능)' });
          ta.value = nd.desc || '';
          ta.addEventListener('input', () => set((x) => { const t = get(x); t.nodes = t.nodes || {}; t.nodes[k] = { ...(t.nodes[k] || {}), desc: ta.value }; }, 'rd' + b.id + k));
          return h('div', { class: 'rl-pick' },
            h('div', { class: 'tb-imgbox round' }, ref ? squarePic(P, ref) : h('span', { class: 'rl-none' }, '이름만')),
            h('div', { class: 'grow' },
              h('b', { style: { fontSize: '12px' } }, nameOf(k)),
              selectInput(String(head), opts, (v) => setS((x) => { const t = get(x); t.nodes = t.nodes || {}; t.nodes[k] = { ...(t.nodes[k] || {}), head: v === 'none' ? 'none' : +v }; })),
              h('div', { style: { marginTop: '4px' } }, ta)));
        });
        const pairs = [];
        for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
          const A = keys[i], B = keys[j];
          const inp = (from, to) => textInput((b.links || {})[from + '>' + to] || '', (v) => set((x) => { const t = get(x); t.links = { ...(t.links || {}), [from + '>' + to]: v }; }, 'rl' + b.id + from + to), { placeholder: `${nameOf(from)} → ${nameOf(to)}` });
          pairs.push(h('div', { class: 'rm-pair' }, h('div', { class: 'rm-pair-h' }, `${nameOf(A)} ↔ ${nameOf(B)}`), inp(A, B), inp(B, A)));
        }
        return [
          all.length > 1 ? field('넣을 캐릭터', h('div', { class: 'part-list' }, all.map((k) => checkbox(nameOf(k), keys.includes(k), (v) => setS((x) => {
            const t = get(x); const ex = new Set(t.exclude || []); if (v) ex.delete(k); else ex.add(k); t.exclude = [...ex];
          }))))) : null,
          field('사람마다 (두상 · 간단한 소개)', h('div', { class: 'rl-picks' }, people)),
          keys.length >= 2 ? field('관계 (적은 방향만 화살표가 그려져요)', h('div', { class: 'rm-pairs' }, pairs)) : null,
          field('동그라미 사이 간격 (%)', rangeInput(b.spread || 100, { min: 30, max: 100, step: 5 }, (v) => set((x) => { get(x).spread = v; }, 'rp' + b.id))),
          field('두상 크기', rangeInput(b.headSize || 200, { min: 80, max: 320, step: 10 }, (v) => set((x) => { get(x).headSize = v; }, 'rs' + b.id))),
          field('두상 모양', seg(b.shape || 'circle', [['circle', '원'], ['round', '둥근 네모'], ['square', '네모']], (v) => setS((x) => { get(x).shape = v; }))),
          checkbox('이름 표시', b.showNames !== false, (v) => setS((x) => { get(x).showNames = v; })),
          h('div', { class: 'hint' }, '동그라미는 외관표 캐릭터 수만큼 자동으로 생겨요(2명 양옆, 3명 삼각형, 4명 사각형…). 숨긴 캐릭터도 들어가요 — 빼려면 ‘넣을 캐릭터’에서 끄세요. 위쪽 사람은 소개가 사진 위에, 아래쪽 사람은 아래에 붙어요.')];
      };
      // 키 비교: 넣을 캐릭터 · 사람마다 키(프로필 '키'에서 자동, 직접 넣으면 그 값) · 그림 높이 · 점선 · 이름
      const heightsBody = (b) => {
        const get = (x) => TB(x, b.id);
        const all = charKeys(P);
        const keys = all.filter((k) => !(b.exclude || []).includes(k));
        const rows = keys.map((k) => {
          const pv = profileHeight(P, k);
          const inp = h('input', { type: 'number', class: 'ht-in', min: 1, max: 999, step: 0.1, placeholder: pv ? `${pv} (프로필)` : '키 (cm)', style: { width: '108px', flex: '0 0 108px' } });
          inp.value = (b.manual || {})[k] ?? '';
          inp.addEventListener('input', () => set((x) => { const t = get(x); t.manual = { ...(t.manual || {}) }; const v = parseFloat(inp.value); if (v > 0) t.manual[k] = v; else delete t.manual[k]; }, 'hm' + b.id + k));
          return h('div', { class: 'row ht-row-in', style: { gap: '8px', alignItems: 'center' } },
            h('span', { class: 'dot', style: { background: P.regions[k].design.accent } }),
            h('span', { class: 'ht-nm', style: { flex: '1 1 auto', minWidth: '0', fontSize: '13px', fontWeight: 600, wordBreak: 'keep-all', overflowWrap: 'anywhere' } }, nameOf(k)),
            inp, h('span', { class: 'hint', style: { margin: 0 } }, 'cm'));
        });
        const missing = keys.filter((k) => !heightOf(P, b, k));
        return [
          all.length > 1 ? field('넣을 캐릭터', h('div', { class: 'part-list' }, all.map((k) => checkbox(nameOf(k), keys.includes(k), (v) => setS((x) => {
            const t = get(x); const ex = new Set(t.exclude || []); if (v) ex.delete(k); else ex.add(k); t.exclude = [...ex];
          }))))) : null,
          field('키 (비우면 프로필의 ‘키’)', h('div', { class: 'ht-list' }, rows)),
          missing.length ? h('div', { class: 'hint' }, `키가 없어 빠진 캐릭터: ${missing.map(nameOf).join(', ')} — 프로필의 ‘키’에 적거나 여기에 넣어 주세요.`) : null,
          field('가장 큰 사람 그림 높이', rangeInput(b.maxH || 420, { min: 160, max: 1000, step: 20 }, (v) => set((x) => { get(x).maxH = v; }, 'hx' + b.id))),
          field('순서', seg(b.sort === 'desc' || b.sort === 'asc' ? b.sort : 'order', [['order', '캐릭터 순서'], ['desc', '큰 사람부터'], ['asc', '작은 사람부터']], (v) => setS((x) => { get(x).sort = v; }))),
          b.sort === 'desc' || b.sort === 'asc' ? checkbox(`사이에 ‘${b.sort === 'desc' ? '>' : '<'}’ 표시 (키가 같으면 ‘=’)`, !!b.showCmp, (v) => setS((x) => { get(x).showCmp = v; })) : null,
          field('머리 점선', seg(b.lineMode || (b.showLine === false ? 'none' : 'tallest'), [['tallest', '가장 큰 사람'], ['each', '모두'], ['none', '없음']], (v) => setS((x) => { get(x).lineMode = v; }))),
          checkbox('이름 표시', b.showNames !== false, (v) => setS((x) => { get(x).showNames = v; })),
          h('div', { class: 'hint' }, '캐릭터 수만큼 자동으로 생기고, 각 캐릭터 색으로 칠해져요. 칸 폭이 좁으면 그림이 알아서 작아져요.')];
      };
      const moodBody = (b) => {
        const note = createRichText({ value: b.html, minHeight: 60, placeholder: '짧은 설명 (선택)', onChange: (html) => set((x) => { const bb = TB(x, b.id); if (bb) bb.html = html; }, 'mh' + b.id) });
        return [
          field('사진 (여러 장 가능, 줄마다 높이를 맞춰 꽉 채워요)', imgList(b)),
          field('줄 높이', rangeInput(b.rowH || 300, { min: 120, max: 900, step: 20 }, (v) => set((x) => { TB(x, b.id).rowH = v; }, 'rh' + b.id))),
          field('키워드', tagEditor(b.keywords || [], { onChange: (t) => set((x) => { TB(x, b.id).keywords = t; }, 'kw' + b.id) })),
          (b.keywords || []).length ? field('키워드 위치', seg(b.kwPos === 'top' ? 'top' : 'bottom', [['top', '사진 위'], ['bottom', '사진 아래']], (v) => setS((x) => { TB(x, b.id).kwPos = v; }))) : null,
          field('설명', note)];
      };
      const blockCard = (b, bi) => {
        const kind = KIND_LABEL[b.kind] ? b.kind : 'text';
        const head = h('div', { class: 'row', style: { gap: '4px' } },
          iconBtn(b.hidden ? 'eyeOff' : 'eye', b.hidden ? '다시 보이기' : '숨기기 (내용은 그대로 남아요)', () => setS((x) => { const bb = TB(x, b.id); bb.hidden = !bb.hidden; })),
          kind !== 'text' ? h('span', { class: 'tb-kind ' + kind }, KIND_LABEL[kind]) : null,
          h('div', { class: 'grow' }, textInput(b.title, (val) => set((x) => { const bb = TB(x, b.id); if (bb) bb.title = val; }, 'tt' + b.id), { placeholder: TITLE_PH[kind] })),
          iconBtn('up', '위로', () => bi > 0 && setS((x) => { [x.blocks[bi - 1], x.blocks[bi]] = [x.blocks[bi], x.blocks[bi - 1]]; })),
          iconBtn('down', '아래로', () => bi < d.blocks.length - 1 && setS((x) => { [x.blocks[bi + 1], x.blocks[bi]] = [x.blocks[bi], x.blocks[bi + 1]]; })),
          iconBtn('trash', '칸 삭제', () => setS((x) => { x.blocks.splice(bi, 1); }), 'danger'));
        if (b.hidden) return h('div', { class: 'tb-card hidden' }, head, h('div', { class: 'hint' }, '숨김 — 외관표와 PNG에 나오지 않아요. 내용은 그대로 남아 있어요.'));
        const body = kind === 'rel' ? relBody(b) : kind === 'mood' ? moodBody(b) : kind === 'card' ? cardBody(b) : kind === 'cards' ? groupBody(b) : kind === 'relmap' ? relmapBody(b) : kind === 'heights' ? heightsBody(b) : textBody(b);
        return h('div', { class: 'tb-card kind-' + kind },
          head,
          ...body,
          cols > 1 ? checkbox('단 나누지 않고 한 줄 전체로', !!b.span, (v) => setS((x) => { TB(x, b.id).span = v; })) : null,
          manual && !b.span ? field('놓을 단', seg(String(Math.min(cols - 1, b.col || 0)), Array.from({ length: cols }, (_, k) => [String(k), ['왼쪽', cols === 2 ? '오른쪽' : '가운데', '오른쪽'][k]]), (v) => setS((x) => { TB(x, b.id).col = +v; }))) : null);
      };
      return [
        h('div', { class: 'hint', style: { marginTop: 0 } }, '외관표 전체 아래에 붙는 칸들이에요. 글 칸(관계성·서사·요청 사항 등 자유롭게), 프로필 카드(사진 + 자유 글, 가로형·세로형), 무드보드(사진 여러 장 + 키워드)를 섞어 넣을 수 있어요. 이 섹션을 여러 개 넣어 제목을 따로 달 수도 있어요.'),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          textInput(d.title, (v) => set((x) => { x.title = v; }, 'title'), { placeholder: '섹션 제목' }),
          checkbox('제목 표시', d.showTitle, (v) => set((x) => { x.showTitle = v; }))),
        field('단 나누기', seg(String(cols), [['1', '1단'], ['2', '2단'], ['3', '3단']], (v) => setS((x) => { x.cols = +v; }))),
        cols > 1 ? field('칸 배치', seg(d.colMode === 'manual' ? 'manual' : 'auto', [['auto', '자동 (높이 맞춤)'], ['manual', '칸마다 직접']], (v) => setS((x) => { x.colMode = v; }))) : null,
        cols > 1 ? checkbox('단 사이 구분선', d.divider !== false, (v) => setS((x) => { x.divider = v; })) : null,
        field('글자 크기', rangeInput(Math.round((d.fontScale || 1) * 100), { min: 70, max: 160, step: 5 }, (v) => set((x) => { x.fontScale = v / 100; }, 'fs'))),
        ...d.blocks.map(blockCard),
        h('div', { class: 'tool-row', style: { marginTop: '10px' } },
          h('button', { class: 'btn on', onclick: () => setS((x) => { x.blocks.push(newTextBlock(uid)); }) }, '+ 글 칸'),
          h('button', { class: 'btn on', onclick: () => setS((x) => {
            // 프로필 카드는 한 묶음에 모아요: 묶음이 있으면 거기에 한 장 추가, 없으면 묶음을 새로 (캐릭터 순서대로 아직 카드 없는 사람의 두상)
            const g = x.blocks.find((bb) => bb.kind === 'cards');
            if (g) g.cards.push(newCardItem(uid, nextCardSrc(x)));
            else x.blocks.push(newCardGroup(uid, nextCardSrc(x)));
          }) }, '+ 프로필 카드'),
          h('button', { class: 'btn on', onclick: () => setS((x) => { x.blocks.push(newRelMap(uid)); }) }, '+ 관계도'),
          h('button', { class: 'btn on', onclick: () => setS((x) => { x.blocks.push(newHeights(uid)); }) }, '+ 키 비교'),
          h('button', { class: 'btn on', onclick: () => setS((x) => { x.blocks.push(newMoodBlock(uid)); }) }, '+ 무드보드')),
      ];
    }
    case 'outfitDetail': {
      const B = (x, bid) => x.boards.find((b) => b.id === bid);
      const addViews = async (bid, row = 0) => {
        const files = await pickFile('image/*', true); if (!files?.length) return;
        const metas = [];
        for (const f of files) { try { metas.push(await addBlob(f, f.name)); } catch (e) { toast(e.message); } }
        if (!metas.length) return;
        setS((x, m, p) => {
          const b = B(x, bid); if (!b) return;
          for (const meta of metas) { p.assets[meta.id] = meta; b.views.push({ id: uid('ov'), assetId: meta.id, crop: null, label: '', autoLabel: row === 0, row }); }
          // 첫 줄에서 직접 고치지 않은 이름은 장 수에 맞춰 자동 (2장: 앞·뒤, 3장: 앞·옆·뒤)
          const first = b.views.filter((v) => rowOf(v) === 0);
          const n = first.length, auto = n === 1 ? ['앞'] : n === 2 ? ['앞', '뒤'] : n === 3 ? ['앞', '옆', '뒤'] : [];
          first.forEach((v, i) => { if (v.autoLabel) v.label = auto[i] || ''; });
        });
      };
      // 두 줄 바꾸기 (사진들과 줄 높이 비율을 함께)
      const swapRows = (bid, r1, r2) => setS((x) => {
        const b = B(x, bid); if (!b) return;
        for (const v of b.views) { const r = rowOf(v); if (r === r1) v.row = r2; else if (r === r2) v.row = r1; }
        const sc = [0, 1, 2].map((r) => rowScaleOf(b, r)); [sc[r1], sc[r2]] = [sc[r2], sc[r1]]; b.rowScale = sc;
        const rr = [0, 1, 2].map((r) => rowRatioOf(b, r)); [rr[r1], rr[r2]] = [rr[r2], rr[r1]]; b.rowRatio = rr;
      });
      const boardCard = (b, bi) => {
        const nums = new Map(orderedMarks(b).map((mk, i) => [mk.id, i + 1]));
        const color = b.color || d.markColor || OD_DEFAULT_COLOR;
        const hasViews = b.views.some((v) => v.assetId);
        // 보기 사진들
        const nRows = rowCountOf(b);
        const viewTile = (v, vi) => h('div', { class: 'ob-view' },
          h('div', { class: 'ob-vimg', title: '눌러서 번호 표시하기', onclick: () => openMarksEditor(store, id, b.id, v.id) }, v.assetId ? (() => {
            // 보이는 영역 비율 그대로 칸 안에 (92×110)
            const a = regionOf(P, b, v).a, w = a >= 92 / 110 ? 92 : 110 * a;
            return h('span', { class: 'ob-vin', style: { width: w + 'px', height: w / a + 'px' } }, viewImg(P, b, v));
          })() : null),
          textInput(v.label, (val) => set((x) => { const vv = B(x, b.id)?.views[vi]; if (vv) { vv.label = val; vv.autoLabel = false; } }, 'vl' + v.id), { placeholder: '이름 (앞·교복…)' }),
          textInput(v.desc, (val) => set((x) => { const vv = B(x, b.id)?.views[vi]; if (vv) vv.desc = val; }, 'vd' + v.id), { placeholder: '설명 (선택)' }),
          h('div', { class: 'row', style: { gap: '2px' } },
            iconBtn('up', '앞으로 (왼쪽으로)', () => setS((x) => {
              const vs = B(x, b.id).views; const r = rowOf(vs[vi]);
              let j = vi - 1; while (j >= 0 && rowOf(vs[j]) !== r) j--;
              if (j >= 0) [vs[j], vs[vi]] = [vs[vi], vs[j]];
            })),
            iconBtn('image', '자르기·조정', () => openImageEditor(store, { locate: (p) => B(findMod(p, id).data, b.id)?.views[vi], title: `${v.label || '사진'} 자르기·조정` })),
            iconBtn('trash', '사진 삭제 (이 사진의 표시도 삭제)', () => setS((x) => { const bb = B(x, b.id); bb.marks = bb.marks.filter((mk) => mk.view !== v.id); bb.views.splice(vi, 1); }), 'danger')),
          nRows > 1 ? h('select', { class: 'ob-rowsel', title: '다른 줄로 옮기기', onchange: (e) => setS((x) => { const vv = B(x, b.id)?.views[vi]; if (vv) vv.row = +e.target.value; }) },
            Array.from({ length: nRows }, (_, r) => h('option', { value: r, selected: rowOf(v) === r }, `${r + 1}줄`))) : null);
        const rowBlocks = Array.from({ length: nRows }, (_, r) => {
          const inRow = b.views.map((v, vi) => [v, vi]).filter(([v]) => rowOf(v) === r);
          return h('div', { class: 'ob-rowblock' },
            h('div', { class: 'row', style: { gap: '4px', alignItems: 'center', flexWrap: 'wrap' } },
              h('span', { class: 'hint', style: { margin: 0, flex: 'none' } }, nRows > 1 ? `${r + 1}줄 칸 비율` : '칸 비율'),
              seg(rowRatioOf(b, r), [['orig', '원본'], ['2:3', '2:3'], ['3:4', '3:4'], ['1:1', '1:1']], (val) => setS((x) => { const bb = B(x, b.id); const rr = [0, 1, 2].map((k) => rowRatioOf(bb, k)); rr[r] = val; bb.rowRatio = rr; }))),
            nRows > 1 ? h('div', { class: 'row', style: { gap: '4px', alignItems: 'center' } },
              h('b', { style: { fontSize: '12px', flex: 'none' } }, `${r + 1}줄`),
              h('span', { class: 'hint', style: { margin: 0, flex: 'none' } }, '사진 높이'),
              h('div', { class: 'grow' }, rangeInput(Math.round(rowScaleOf(b, r) * 100), { min: 25, max: 100, step: 5 }, (val) => set((x) => { const bb = B(x, b.id); const sc = [0, 1, 2].map((k) => rowScaleOf(bb, k)); sc[r] = val / 100; bb.rowScale = sc; }, 'rs' + r + b.id))),
              iconBtn('up', '이 줄을 위로', () => r > 0 && swapRows(b.id, r, r - 1)),
              iconBtn('down', '이 줄을 아래로', () => r < nRows - 1 && swapRows(b.id, r, r + 1)),
              !inRow.length ? iconBtn('trash', '빈 줄 삭제', () => setS((x) => { const bb = B(x, b.id); for (const v of bb.views) if (rowOf(v) > r) v.row = rowOf(v) - 1; const sc = [0, 1, 2].map((k) => rowScaleOf(bb, k)); sc.splice(r, 1); sc.push(0.6); bb.rowScale = sc; const rr = [0, 1, 2].map((k) => rowRatioOf(bb, k)); rr.splice(r, 1); rr.push('orig'); bb.rowRatio = rr; bb.rowCount = Math.max(1, nRows - 1); }), 'danger') : null) : null,
            h('div', { class: 'ob-views' }, inRow.map(([v, vi]) => viewTile(v, vi)),
              h('button', { class: 'btn ob-add', onclick: () => addViews(b.id, r), title: nRows > 1 ? `${r + 1}줄에 사진 추가` : '사진 추가 (여러 장 가능)' }, '+ 사진')));
        });
        const viewsEl = h('div', {}, ...rowBlocks,
          nRows < MAX_ROWS ? h('button', { class: 'btn small', style: { marginTop: '6px' }, onclick: () => setS((x) => { const bb = B(x, b.id); bb.rowCount = nRows + 1; }) }, '+ 사진 줄 추가 (머리·액세서리·신발 등)') : null);
        // 표시 목록 (번호 순)
        const rows = h('div', { class: 'od-rows', style: { '--odc': color } }, orderedMarks(b).map((mk) => {
          const thumb = mk.assetId ? h('div', { class: 'od-rthumb' }, h('img', { src: assetUrl(mk.assetId), alt: '' })) : null;
          const upload = async () => {
            const f = await pickFile('image/*'); if (!f) return;
            try { const meta = await addBlob(f, f.name); setS((x, m, p) => { p.assets[meta.id] = meta; const t = B(x, b.id)?.marks.find((y) => y.id === mk.id); if (t) { t.assetId = meta.id; t.crop = null; } }); } catch (e) { toast(e.message); }
          };
          return h('div', { class: 'od-row' },
            h('span', { class: 'od-num' }, String(nums.get(mk.id))),
            h('div', { class: 'grow' },
              textInput(mk.title, (val) => set((x) => { const t = B(x, b.id)?.marks.find((y) => y.id === mk.id); if (t) t.title = val; }, 'mt' + mk.id), { placeholder: mk.kind === 'box' ? '큰 글씨 (예: 등판 문구)' : '큰 글씨 (예: 오른팔 전체)' }),
              h('div', { style: { marginTop: '4px' } }, textInput(mk.desc, (val) => set((x) => { const t = B(x, b.id)?.marks.find((y) => y.id === mk.id); if (t) t.desc = val; }, 'md' + mk.id), { placeholder: '작은 설명 (위치·크기·색 등)' })),
              h('div', { class: 'row', style: { gap: '4px', marginTop: '4px', flexWrap: 'wrap' } },
                h('span', { class: 'hint', style: { margin: 0 } }, mk.kind === 'box' ? '▭ 네모' : '● 핀'),
                h('button', { class: 'btn small', onclick: upload }, mk.assetId ? '확대 사진 교체' : (mk.kind === 'box' ? '확대 사진 따로 올리기' : '확대 사진 올리기')),
                mk.assetId ? h('button', { class: 'btn small', onclick: () => openImageEditor(store, { locate: (p) => B(findMod(p, id).data, b.id)?.marks.find((y) => y.id === mk.id), title: '확대 사진 자르기' }) }, '자르기') : null,
                mk.assetId ? h('button', { class: 'btn small', onclick: () => setS((x) => { const t = B(x, b.id)?.marks.find((y) => y.id === mk.id); if (t) { t.assetId = null; t.crop = null; } }) }, mk.kind === 'box' ? '자동 확대로' : '사진 빼기') : null),
              !(mk.assetId || mk.kind === 'box') ? null
                : (b.cards || 'rows') === 'rows'
                  ? h('div', { style: { marginTop: '4px' } }, checkbox('크게 보기 (한 줄 전체)', (mk.zoom || 1) >= 1.5, (v) => setS((x) => { const t = B(x, b.id)?.marks.find((y) => y.id === mk.id); if (t) t.zoom = v ? 2 : 1; })))
                  : h('div', { class: 'row', style: { marginTop: '4px', gap: '6px' } }, h('span', { class: 'hint', style: { margin: 0, flex: 'none' } }, '확대 사진 크기'),
                    h('div', { class: 'grow' }, rangeInput(Math.round((mk.zoom || 1) * 100), { min: 50, max: 300, step: 10 }, (v) => set((x) => { const t = B(x, b.id)?.marks.find((y) => y.id === mk.id); if (t) t.zoom = v / 100; }, 'mz' + mk.id))))),
            iconBtn('trash', '표시 삭제', () => setS((x) => { const bb = B(x, b.id); bb.marks = bb.marks.filter((y) => y.id !== mk.id); }), 'danger'));
        }));
        const note = createRichText({ value: b.note, placeholder: '메모 — 굵게·색·흐리게는 글자 편집 도구로 (예: 꼭 지켜 주세요 / 자유롭게 해 주셔도 돼요)', onChange: (html) => set((x) => { const bb = B(x, b.id); if (bb) bb.note = html; }, 'note' + b.id) });
        const head = h('div', { class: 'row', style: { gap: '4px' } },
            iconBtn(b.hidden ? 'eyeOff' : 'eye', b.hidden ? '다시 보이기' : '숨기기 (내용은 그대로 남아요)', () => setS((x) => { const bb = B(x, b.id); bb.hidden = !bb.hidden; })),
            h('div', { class: 'grow' }, textInput(b.title, (val) => set((x) => { const bb = B(x, b.id); if (bb) bb.title = val; }, 'bt' + b.id), { placeholder: '보드 제목 (예: 교복, 코트, 문신)' })),
            iconBtn('up', '앞으로', () => bi > 0 && setS((x) => { [x.boards[bi - 1], x.boards[bi]] = [x.boards[bi], x.boards[bi - 1]]; })),
            iconBtn('down', '뒤로', () => bi < d.boards.length - 1 && setS((x) => { [x.boards[bi + 1], x.boards[bi]] = [x.boards[bi], x.boards[bi + 1]]; })),
            iconBtn('trash', '보드 삭제', () => setS((x) => { x.boards.splice(bi, 1); }), 'danger'));
        // 숨긴 보드: 머리줄만 (외관표·PNG에 안 나옴, 내용은 보관)
        if (b.hidden) return h('div', { class: 'ob-card hidden' }, head, h('div', { class: 'hint' }, `숨김 — 외관표와 PNG에 나오지 않아요. 사진 ${b.views.filter((v) => v.assetId).length}장 · 표시 ${b.marks.length}개는 그대로 남아 있어요.`));
        return h('div', { class: 'ob-card' },
          head,
          (() => {
            // 누구의 것: 캐릭터 목록 전체 (추가한 캐릭터 포함). 2명이면 버튼, 더 많으면 고르기 상자
            const ck = charKeys(P);
            const opts = [['', '표시 안 함'], ...ck.map((k) => [k, charName(P, k)])];
            const cur = ck.includes(b.who) ? b.who : '';
            const set1 = (v) => setS((x) => { B(x, b.id).who = v; });
            return field('누구의 것', ck.length <= 2 ? seg(cur, opts, set1) : selectInput(cur, opts, set1));
          })(),
          d.boards.length > 1 && d.boardLayout !== 'stack' ? h('div', { class: 'row', style: { gap: '12px', flexWrap: 'wrap' } },
            checkbox('한 줄 다 쓰기', !!b.full, (v) => setS((x) => { B(x, b.id).full = v; })),
            !b.full && d.boards.indexOf(b) > 0 ? checkbox('이 보드부터 다음 줄로', !!b.breakBefore, (v) => setS((x) => { B(x, b.id).breakBefore = v; })) : null) : null,
          field('사진 (줄마다 같은 높이로 나란히, 최대 3줄)', viewsEl),
          h('div', { class: 'tool-row' },
            h('button', { class: 'btn on', disabled: !hasViews, onclick: () => openMarksEditor(store, id, b.id) }, '번호 표시하기 (네모·핀)')),
          b.marks.length ? field('표시 · 확대 카드 (번호 순)', rows) : h('div', { class: 'hint' }, hasViews ? '‘번호 표시하기’로 사진 위에 네모(영역)나 핀(지점)을 찍으면 여기에 확대 카드가 생겨요.' : '먼저 사진을 올려 주세요.'),
          field('메모', note),
          field('메모 위치', seg(b.notePos === 'top' ? 'top' : 'bottom', [['top', '사진 위'], ['bottom', '사진 아래']], (v) => setS((x) => { B(x, b.id).notePos = v; }))),
          field('확대 카드 배치', seg(b.cards || 'rows', [['rows', '줄 맞춤 (추천)'], ['list', '목록'], ['grid', '격자']], (v) => setS((x) => { const bb = B(x, b.id); bb.cards = v; bb.cardsW = null; }))),
          field('확대 카드 위치', seg(b.cardsAt || 'side', [['side', '사진 옆'], ['below', '사진 아래']], (v) => setS((x) => { B(x, b.id).cardsAt = v; }))),
          (b.cards || 'rows') === 'rows' && (b.cardsAt || 'side') === 'side'
            ? h('div', { class: 'hint' }, '줄 맞춤: 카드들이 사진 높이 안에 들어가도록 크기가 자동으로 맞춰져요. 카드가 작게 느껴지면 칸 폭을 넓히거나 ‘사진 아래’로 바꿔 보세요.') : null,
          (b.cardsAt || 'side') === 'side' ? field('확대 카드 칸 폭', rangeInput(cardsWidthOf(b), { min: 8, max: 46 }, (v) => set((x) => { B(x, b.id).cardsW = v; }, 'cw' + b.id))) : null,
          (b.cards || 'rows') === 'list' || ((b.cards || 'rows') === 'rows' && b.cardsAt === 'below')
            ? field((b.cards || 'rows') === 'rows' ? '카드 줄 높이' : '확대 사진 크기', rangeInput(b.thumb || 5.5, { min: 3, max: 12, step: 0.5 }, (v) => set((x) => { B(x, b.id).thumb = v; }, 'th' + b.id))) : null,
          field('사진 최대 높이', rangeInput(b.viewH || 760, { min: 300, max: 1600, step: 20 }, (v) => set((x) => { B(x, b.id).viewH = v; }, 'vh' + b.id))),
          field('이 보드 표시 색 (비우면 섹션 색)', colorInput(b.color, (v) => set((x) => { B(x, b.id).color = v || null; }, 'bc' + b.id), { allowEmpty: true })));
      };
      const add = (preset) => setS((x) => {
        const b = newBoard(uid);
        if (preset === 'tattoo') { b.title = '문신'; b.cards = 'grid'; }
        // 의상 모음 (의상 정리 · 오마카세 참고): 세로로 길쭉한 2:3 칸을 나란히
        if (preset === 'closet') { b.title = '의상 모음'; b.rowRatio = ['2:3', '2:3', '2:3']; b.viewH = 560; }
        x.boards.push(b);
      });
      return [
        h('div', { class: 'hint', style: { marginTop: 0 } }, '외관표 전체 아래에 붙는 칸이에요. 의상 디테일(번호 표시), 의상 모음·오마카세 참고(사진만), 문신 등에 쓰고, 이 섹션을 여러 개 넣어 제목을 따로 달 수도 있어요.'),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          textInput(d.title, (v) => set((x) => { x.title = v; }, 'title'), { placeholder: '섹션 제목' }),
          checkbox('제목 표시', d.showTitle, (v) => set((x) => { x.showTitle = v; }))),
        field('표시 색 (번호·네모)', colorInput(d.markColor || OD_DEFAULT_COLOR, (v) => set((x) => { x.markColor = v || OD_DEFAULT_COLOR; }, 'mc'))),
        d.boards.length > 1 || d.boardLayout === 'stack' ? field('보드 배치', seg(d.boardLayout || 'row', [['row', '가로로 나란히'], ['stack', '한 줄에 하나씩']], (v) => setS((x) => { x.boardLayout = v; }))) : null,
        d.boardLayout === 'stack' ? h('div', { class: 'hint' }, '한 줄에 하나씩: 보드마다 가로 폭 전체를 써요. 사진을 더 크게 보려면 보드의 ‘사진 최대 높이’를 올려 주세요.') : null,
        d.boards.length > 1 && d.boardLayout !== 'stack' ? field('한 줄에', seg(String(d.boardsPerRow || 0), [['0', '모두 한 줄'], ['2', '2개'], ['3', '3개'], ['4', '4개']], (v) => setS((x) => { x.boardsPerRow = +v; }))) : null,
        d.boards.length > 1 && d.boardLayout !== 'stack' ? h('div', { class: 'hint' }, '보드마다 ‘한 줄 다 쓰기’(혼자 한 줄)나 ‘이 보드부터 다음 줄로’를 켜면 위 2개·아래 1개, 위 2개·아래 2개처럼 놓을 수 있어요.') : null,
        ...d.boards.map(boardCard),
        h('div', { class: 'tool-row', style: { marginTop: '10px' } },
          h('button', { class: 'btn on', onclick: () => add('outfit') }, '+ 의상 디테일 보드'),
          h('button', { class: 'btn', onclick: () => add('closet') }, '+ 의상 모음 보드'),
          h('button', { class: 'btn', onclick: () => add('tattoo') }, '+ 문신 보드')),
      ];
    }
    case 'appearance': {
      const mode = d.mode === 'rows' ? 'rows' : 'single';
      const modeSeg = field('쓰는 방식', seg(mode, [['single', '한 칸에 쓰기'], ['rows', '라벨 붙여 쓰기']], (v) => setS((x) => {
        x.mode = v;
        // 처음 라벨 방식으로 바꿀 때: 기본 라벨 3개, 한 칸에 써 둔 글은 첫 줄로 옮겨 보여 줌(원래 글도 그대로 보관)
        if (v === 'rows' && !(x.rows || []).length) x.rows = [
          { id: uid('ap'), label: 'HAIR', html: richEmptyStr(x.html) ? '' : x.html },
          { id: uid('ap'), label: 'FACE', html: '' },
          { id: uid('ap'), label: 'BODY', html: '' }];
      })));
      if (mode === 'single') return [titleField('외관'), modeSeg, field('외관 설명', rt('html', '외관 특징과 작업 시 참고 사항'))];
      const rows = d.rows || [];
      const mv = (i, dir) => setS((x) => { const j = i + dir; if (j < 0 || j >= x.rows.length) return; [x.rows[i], x.rows[j]] = [x.rows[j], x.rows[i]]; });
      return [titleField('외관'), modeSeg,
        h('div', { class: 'ap-edit' }, rows.map((r, i) => h('div', { class: 'ap-erow' },
          h('div', { class: 'row ap-ehead' },
            textInput(r.label || '', (v) => set((x) => { const rr = x.rows.find((y) => y.id === r.id); if (rr) rr.label = v; }, 'aplab-' + r.id), { placeholder: '라벨 (예: HAIR)' }),
            iconBtn('up', '위로', () => mv(i, -1)), iconBtn('down', '아래로', () => mv(i, 1)),
            iconBtn('trash', '이 줄 삭제', () => setS((x) => { x.rows = x.rows.filter((y) => y.id !== r.id); }), 'danger')),
          createRichText({ value: r.html || '', placeholder: '설명 (글자 꾸미기·줄바꿈 그대로 가능)', onChange: (html) => set((x) => { const rr = x.rows.find((y) => y.id === r.id); if (rr) rr.html = html; }, 'aptxt-' + r.id) })))),
        h('div', { class: 'tool-row' }, h('button', { class: 'btn', onclick: () => setS((x) => { x.rows = [...(x.rows || []), { id: uid('ap'), label: '', html: '' }]; }) }, '+ 줄 추가')),
        field('라벨 위치', seg(d.labelPos || 'left', [['left', '왼쪽'], ['right', '오른쪽'], ['top', '위']], (v) => set((x) => { x.labelPos = v; }))),
        field('라벨 모양', seg(d.labelStyle || 'fill', [['fill', '색 채우기'], ['outline', '테두리'], ['text', '글자만']], (v) => set((x) => { x.labelStyle = v; }))),
        field('라벨 색', colorInput(d.labelColor || '', (v) => set((x) => { x.labelColor = v || null; }, 'aplabcolor'), { allowEmpty: true, placeholder: '캐릭터 색' })),
        (d.labelStyle || 'fill') === 'fill' ? field('라벨 글자색', colorInput(d.labelTextColor || '', (v) => set((x) => { x.labelTextColor = v || null; }, 'aplabtext'), { allowEmpty: true, placeholder: '자동 (잘 보이는 색)' })) : null,
        field('줄 사이 간격', rangeInput(d.rowGap ?? 0.8, { min: 0.2, max: 2.4, step: 0.1 }, (v) => set((x) => { x.rowGap = v; }, 'aprowgap'))),
        h('div', { class: 'hint' }, '‘한 칸에 쓰기’로 돌아가도 각 방식에 써 둔 글은 지워지지 않아요.')];
    }
    case 'callout':
      return [
        field('제목', textInput(d.title, (v) => set((x) => { x.title = v; }, 'title'))),
        field('내용', rt('html', '반드시 지켜야 할 사항')),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          checkbox('아이콘', d.showIcon, (v) => set((x) => { x.showIcon = v; })),
          h('div', { style: { width: '60px' } }, textInput(d.icon, (v) => set((x) => { x.icon = v; }, 'icon'), { placeholder: '!' }))),
        field('배경색', colorInput(d.bg, (v) => set((x) => { x.bg = v; }), { allowEmpty: true })),
        field('테두리색 (비우면 테두리 없음)', colorInput(d.border, (v) => set((x) => { x.border = v; }), { allowEmpty: true })),
        field('글자색', colorInput(d.color, (v) => set((x) => { x.color = v; }), { allowEmpty: true })),
      ];
    case 'pairInfo':
      return [
        field('페어명', textInput(d.title, (v) => set((x) => { x.title = v; }, 'title'))),
        field('부제목', textInput(d.subtitle, (v) => set((x) => { x.subtitle = v; }, 'sub'))),
        field('관계성 키워드', tagEditor(d.keywords, { onChange: (t) => set((x) => { x.keywords = t; }) })),
        field('추가 정보', kvEditor(d.fields, { onChange: (f) => set((x) => { x.fields = f; }, 'fields') })),
      ];
    case 'pairIllust':
      return [imgField('페어 일러스트', (x) => x.image, (x, v) => { x.image = v; }),
        field('최대 가로 비율 (밴드 높이 대비)', selectInput(d.maxWidthRatio, [[0.8, '0.8 (좁게)'], [1, '1.0'], [1.25, '1.25 (기본)'], [1.6, '1.6'], [2, '2.0 (넓게)']], (v) => set((x) => { x.maxWidthRatio = +v; })))];
    case 'relation':
      return [titleField('관계'),
        field('관계성 설명', rt('html', '두 사람의 관계')),
        field('관계성 키워드', tagEditor(d.tags, { onChange: (t) => set((x) => { x.tags = t; }) })),
        field(`${ext.nameA || 'A'} → ${ext.nameB || 'B'} 호칭`, textInput(d.callAtoB, (v) => set((x) => { x.callAtoB = v; }, 'ab'))),
        field(`${ext.nameB || 'B'} → ${ext.nameA || 'A'} 호칭`, textInput(d.callBtoA, (v) => set((x) => { x.callBtoA = v; }, 'ba'))),
        field('서사 제목', textInput(d.storyTitle, (v) => set((x) => { x.storyTitle = v; }, 'st'))),
        field('간단한 서사', rt('story', '간단한 서사'))];
    case 'custom':
      return [
        field('종류', seg(d.kind, [['text', '텍스트'], ['heading', '제목'], ['image', '이미지'], ['divider', '구분선'], ['shape', '도형'], ['deco', '장식']], (v) => setS((x) => { x.kind = v; }))),
        ...(d.kind === 'image' ? [imgField('이미지', (x) => x.image, (x, v) => { x.image = v; })]
          : d.kind === 'divider' || d.kind === 'shape' ? [field('색', colorInput(d.fill, (v) => set((x) => { x.fill = v; }), { allowEmpty: true }))]
            : d.kind === 'deco' ? [field('장식 문자', textInput(d.html, (v) => set((x) => { x.html = v; }, 'html'), { placeholder: '✦ ✧ ✦' }))]
              : [field('내용', rt('html', '내용'))]),
      ];
    default:
      return [h('div', { class: 'hint' }, '이 모듈의 편집기는 다음 단계에서 제공됩니다.')];
  }
}
