// 패널용 입력 위젯
import { h, toast } from '../util.js';
import { icon } from './icons.js';
import { addBlob, assetUrl, pickFile } from '../core/assets.js';

export const field = (label, ...controls) => h('div', { class: 'field' }, label ? h('label', {}, label) : null, ...controls);

export function textInput(value, onInput, { placeholder = '', type = 'text' } = {}) {
  const el = h('input', { type, value: value ?? '', placeholder });
  el.addEventListener('input', () => onInput(type === 'number' ? +el.value : el.value));
  return el;
}

export function selectInput(value, options, onChange) {
  const el = h('select', {}, options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
  el.addEventListener('change', () => onChange(el.value));
  return el;
}

export function checkbox(label, checked, onChange) {
  const inp = h('input', { type: 'checkbox', checked: !!checked });
  inp.addEventListener('change', () => onChange(inp.checked));
  return h('label', { class: 'check' }, inp, label);
}

export function seg(value, options, onChange) {
  const wrap = h('div', { class: 'seg' });
  for (const [v, l] of options) {
    const b = h('button', { type: 'button', class: String(v) === String(value) ? 'on' : '' }, l);
    b.onclick = () => { wrap.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); onChange(v); };
    wrap.append(b);
  }
  return wrap;
}

export function colorInput(value, onChange, { allowEmpty = false, placeholder = '' } = {}) {
  const c = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#888888' });
  const t = h('input', { type: 'text', value: value || '', placeholder: allowEmpty ? (placeholder || '상속') : '#000000', maxlength: 7 });
  c.addEventListener('input', () => { t.value = c.value; onChange(c.value); });
  t.addEventListener('change', () => {
    let v = t.value.trim();
    if (v && !v.startsWith('#')) v = '#' + v;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map((x) => x + x).join('');
    if (!v && allowEmpty) { onChange(null); return; }
    if (/^#[0-9a-f]{6}$/i.test(v)) { c.value = v; t.value = v; onChange(v.toLowerCase()); }
    else { toast('HEX 형식(#RRGGBB)으로 입력해 주세요'); t.value = value || ''; }
  });
  return h('div', { class: 'color-field' }, c, t);
}

export function rangeInput(value, { min, max, step = 1 }, onInput) {
  const r = h('input', { type: 'range', min, max, step, value });
  const n = h('input', { type: 'number', min, max, step, value });
  r.addEventListener('input', () => { n.value = r.value; onInput(+r.value); });
  n.addEventListener('change', () => { const v = Math.min(max, Math.max(min, +n.value)); r.value = v; n.value = v; onInput(v); });
  return h('div', { class: 'range-row' }, r, n);
}

export function iconBtn(name, title, onClick, cls = '') {
  return h('button', { type: 'button', class: 'ibtn ' + cls, title, onclick: (e) => { e.stopPropagation(); onClick(e); } }, icon(name));
}

// 이미지 업로드 슬롯
export function imageSlot({ project, image, label = '이미지', onSet, onClear, onEdit = null, extra = null }) {
  const has = image && image.assetId && project.assets[image.assetId] && assetUrl(image.assetId);
  const lost = image && image.assetId && project.assets[image.assetId] && !assetUrl(image.assetId);
  let busy = false;
  const upload = async (file) => {
    if (!file || busy) return;
    if (file.type && !/^image\//.test(file.type)) { toast('이미지 파일만 올릴 수 있습니다'); return; }
    busy = true;
    el.classList.add('loading');
    toast('사진 올리는 중…', 8000);
    try { const meta = await addBlob(file, file.name); toast('사진을 올렸습니다', 1200); onSet(meta); }
    catch (e) { toast(e.message); }
    finally { busy = false; el.classList.remove('loading'); }
  };
  const choose = async () => upload(await pickFile('image/*'));
  let el;
  if (!has) {
    el = h('div', { class: 'imgslot empty' + (lost ? ' lost' : ''), onclick: choose }, icon('image'), h('span', {}, lost ? `${label} 사진을 찾을 수 없습니다 · 눌러서 다시 올리기` : `${label} 올리기 (클릭 또는 끌어놓기)`));
  } else {
    const meta = project.assets[image.assetId];
    el = h('div', { class: 'imgslot' },
      h('div', { class: 'thumb' }, h('img', { src: assetUrl(image.assetId), alt: '' })),
      h('div', { class: 'info' }, h('b', {}, label), h('br'), `${meta.w}×${meta.h}`, ` · 비율 ${(meta.w / meta.h).toFixed(2)}`, meta.mime === 'image/png' ? ' · PNG' : '', image.crop ? h('span', { style: { color: 'var(--ui-accent)' } }, ' · 잘림') : ''),
      h('div', { class: 'acts' },
        onEdit ? h('button', { type: 'button', class: 'btn small', onclick: onEdit }, '자르기·조정') : null,
        h('button', { type: 'button', class: 'btn small', onclick: choose }, '교체'),
        h('button', { type: 'button', class: 'btn small danger', onclick: onClear }, '삭제')),
      extra);
  }
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drop'); upload(e.dataTransfer.files[0]); });
  return el;
}

// 태그 편집기
export function tagEditor(tags, { onChange: onChange0, placeholder = '입력 후 Enter', withColor = true }) {
  // 상태 공유 방지: 항상 복사본을 전달
  const onChange = (list) => onChange0(list.map((t) => ({ ...t })));
  const list = h('div', { class: 'chips-edit' });
  let cur = tags.map((t) => ({ ...t }));
  const draw = () => {
    list.replaceChildren(...cur.map((t, i) => {
      const chip = h('span', { class: 'chip-e' });
      if (withColor) {
        const c = h('input', { type: 'color', value: t.color || '#888888', title: '태그 색 (비우면 기본색)' });
        c.addEventListener('change', () => { cur[i] = { ...cur[i], color: c.value }; onChange(cur); });
        chip.append(c);
      }
      chip.append(t.text, h('button', { type: 'button', title: '삭제', onclick: () => { cur.splice(i, 1); draw(); onChange(cur); } }, '×'));
      return chip;
    }));
  };
  const inp = h('input', { type: 'text', placeholder });
  const add = () => {
    const parts = inp.value.split(/[,，]/).map((s) => s.trim().replace(/^#/, '')).filter(Boolean);
    if (!parts.length) return;
    for (const p of parts) cur.push({ id: 't' + Math.random().toString(36).slice(2, 8), text: p, color: null });
    inp.value = '';
    draw(); onChange(cur);
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });
  draw();
  return h('div', {}, h('div', { class: 'row' }, inp, h('button', { type: 'button', class: 'btn', onclick: add }, '추가')), list);
}

// 항목명/내용 목록 편집기
export function kvEditor(fields, { onChange: onChange0, addLabel = '+ 항목 추가', labelPh = '항목명', valuePh = '내용' }) {
  const onChange = (list, k) => onChange0(list.map((f) => ({ ...f })), k);
  const wrap = h('div');
  let cur = fields.map((f) => ({ ...f }));
  const draw = () => {
    wrap.replaceChildren(
      ...cur.map((f, i) => {
        const l = textInput(f.label, (v) => { cur[i].label = v; onChange(cur, 'kv'); }, { placeholder: labelPh });
        const v = textInput(f.value, (x) => { cur[i].value = x; onChange(cur, 'kv'); }, { placeholder: valuePh });
        return h('div', { class: 'kv' }, l, v, iconBtn('trash', '항목 삭제', () => { cur.splice(i, 1); draw(); onChange(cur); }, 'danger'));
      }),
      h('button', { type: 'button', class: 'btn small', style: { marginTop: '6px' }, onclick: () => { cur.push({ id: 'f' + Math.random().toString(36).slice(2, 8), label: '', value: '' }); draw(); onChange(cur); } }, addLabel),
    );
  };
  draw();
  return wrap;
}

export function modal(title, body, { wide = false, footer = null, onClose } = {}) {
  const back = h('div', { class: 'modal-back' });
  const close = () => { back.remove(); onClose?.(); };
  const m = h('div', { class: 'modal' + (wide ? ' wide' : '') },
    h('div', { class: 'modal-head' }, title, iconBtn('close', '닫기', close)),
    h('div', { class: 'modal-body' }, body),
    footer ? h('div', { class: 'modal-foot' }, footer) : null);
  back.append(m);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.body.append(back);
  return { close, el: m };
}
