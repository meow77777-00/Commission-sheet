// 모듈별 콘텐츠 편집 폼 (왼쪽 패널)
import { h } from '../util.js';
import { createRichText } from '../editors/richtext.js';
import { field, textInput, checkbox, seg, colorInput, imageSlot, tagEditor, kvEditor, selectInput } from './widgets.js';
import { emptyImage } from '../core/schema.js';
import { openDetailEditor, newSheet } from '../editors/detail.js';
import { DETAIL_BASES, BASE_ORDER, detailSVG, sheetTitle } from '../render/detail.js';
import { uid, deepClone } from '../util.js';
import { iconBtn, rangeInput } from './widgets.js';
import { openEyedropper, extractPalette } from '../editors/eyedropper.js';
import { openImageEditor } from '../editors/imageedit.js';
import { PALETTE_MAX } from '../render/blocks.js';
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

  const titleField = (ph = '제목') => h('div', { class: 'row', style: { marginTop: '8px' } },
    textInput(d.title, (v) => set((x) => { x.title = v; }, 'title'), { placeholder: ph }),
    checkbox('제목 표시', d.showTitle, (v) => set((x) => { x.showTitle = v; })));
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
      // 같은 순서의 두상은 좌우(A·B)가 같은 비율을 쓰도록 양쪽에 함께 저장
      const setRatio = (i, v) => store.update((p) => {
        for (const k of ['A', 'B']) {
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
        const row = h('div', { class: 'pal-row' },
          h('div', { class: 'row' }, grip,
            h('div', { class: 'grow' }, colorInput(c.hex, (v) => set((x) => { x.colors[i].hex = v; }, 'hex' + c.id))),
            iconBtn('image', '이미지에서 스포이드로 고르기', () => openEyedropper(P, { onPick: (v) => setS((x) => { x.colors[i].hex = v; }) })),
            iconBtn('trash', '색 삭제', () => setS((x) => { x.colors.splice(i, 1); }), 'danger')),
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
        const prev = it.kind === 'image' && it.assetId ? h('img', { src: assetUrl(it.assetId), alt: '' }) : h('span', {}, it.kind === 'text' ? (it.value || 'T').slice(0, 2) : (it.value || '✦'));
        let valueCtl;
        if (it.kind === 'image') {
          valueCtl = h('button', { class: 'btn small', onclick: async () => {
            const f = await pickFile('image/*'); if (!f) return;
            try { const meta = await addBlob(f, f.name); setS((x, m, p) => { p.assets[meta.id] = meta; x.items[i].assetId = meta.id; }); } catch (e) { toast(e.message); }
          } }, it.assetId ? '이미지 교체' : '이미지 올리기');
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
              it.size ? rangeInput(it.size, { min: 32, max: 320 }, (v) => set((x) => { x.items[i].size = v; }, 's' + it.id)) : null))));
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
        field('공통 크기', rangeInput(d.size, { min: 32, max: 320 }, (v) => set((x) => { x.size = v; }, 'size'))),
        field('정렬', seg(d.align || 'start', [['start', '왼쪽'], ['center', '가운데']], (v) => set((x) => { x.align = v; }))),
      ];
    }
    case 'appearance':
      return [titleField('외관'), field('외관 설명', rt('html', '외관 특징과 작업 시 참고 사항'))];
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
