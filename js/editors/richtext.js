// contenteditable 기반 리치 텍스트 편집기
// 굵게/기울임/밑줄/취소선/글자색/하이라이트/글자 크기/정렬/목록/줄 간격 지원
import { h } from '../util.js';
import { sanitizeHtml } from './sanitize.js';

const SIZES = [['0.8em', '작게'], ['0.9em', '조금 작게'], ['1em', '보통'], ['1.2em', '크게'], ['1.45em', '아주 크게'], ['1.8em', '제목']];
const SPACING = [['1.15', '줄 간격 좁게'], ['1.3', '줄 간격 보통'], ['1.7', '줄 간격 넓게']];

function cmd(name, val = null) {
  document.execCommand('styleWithCSS', false, true);
  document.execCommand(name, false, val);
}

export function createRichText({ value = '', placeholder = '', onChange, minHeight }) {
  const body = h('div', { class: 'rte-body', contenteditable: 'true', 'data-placeholder': placeholder });
  body.innerHTML = sanitizeHtml(value);
  if (minHeight) body.style.minHeight = minHeight + 'px';
  let savedRange = null;
  const save = () => {
    const sel = window.getSelection();
    if (sel.rangeCount && body.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
  };
  const restore = () => {
    body.focus();
    if (savedRange) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(savedRange); }
  };
  const emit = () => {
    // 빈 편집기에 남는 <br> 정리
    if (body.textContent.trim() === '' && !body.querySelector('li')) { if (body.innerHTML !== '') body.innerHTML = ''; }
    onChange?.(sanitizeHtml(body.innerHTML));
  };
  body.addEventListener('input', emit);
  body.addEventListener('keyup', save);
  body.addEventListener('mouseup', save);
  body.addEventListener('blur', save);
  body.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  body.addEventListener('paste', (e) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
    else document.execCommand('insertText', false, text);
  });

  const btn = (label, title, fn, style) => h('button', { type: 'button', title, html: label, style, onmousedown: (e) => e.preventDefault(), onclick: () => { restore(); fn(); emit(); save(); } });
  const colorBtn = (label, title, def, fn) => {
    const bar = h('i', { style: { background: def } });
    const inp = h('input', { type: 'color', value: def, title });
    inp.addEventListener('input', () => { bar.style.background = inp.value; });
    inp.addEventListener('change', () => { restore(); fn(inp.value); emit(); });
    const lab = h('label', { class: 'cbtn', title, onmousedown: save }, h('span', { html: label }), bar, inp);
    return lab;
  };
  const sizeSel = h('select', { title: '글자 크기', onmousedown: save, onchange: () => {
    restore();
    applySize(body, sizeSel.value);
    sizeSel.value = '';
    emit();
  } }, h('option', { value: '' }, '크기'), SIZES.map(([v, l]) => h('option', { value: v }, l)));
  const spaceSel = h('select', { title: '줄 간격', onmousedown: save, onchange: () => {
    restore();
    applyLineHeight(body, spaceSel.value);
    spaceSel.value = '';
    emit();
  } }, h('option', { value: '' }, '간격'), SPACING.map(([v, l]) => h('option', { value: v }, l)));

  const bar = h('div', { class: 'rte-bar' },
    btn('<b>B</b>', '굵게 (Ctrl+B)', () => cmd('bold')),
    btn('<i>I</i>', '기울임 (Ctrl+I)', () => cmd('italic')),
    btn('<u>U</u>', '밑줄 (Ctrl+U)', () => cmd('underline')),
    btn('<s>S</s>', '취소선', () => cmd('strikeThrough')),
    h('span', { class: 'sep' }),
    colorBtn('A', '글자색', '#c0392b', (c) => cmd('foreColor', c)),
    colorBtn('<span style="background:#fff3a0;padding:0 2px">H</span>', '하이라이트', '#fff3a0', (c) => cmd('hiliteColor', c)),
    btn('⌫', '서식 지우기', () => cmd('removeFormat')),
    h('span', { class: 'sep' }),
    sizeSel,
    h('span', { class: 'sep' }),
    btn('⇤', '왼쪽 정렬', () => cmd('justifyLeft')),
    btn('↔', '가운데 정렬', () => cmd('justifyCenter')),
    btn('⇥', '오른쪽 정렬', () => cmd('justifyRight')),
    h('span', { class: 'sep' }),
    btn('•', '글머리 목록', () => cmd('insertUnorderedList')),
    btn('1.', '번호 목록', () => cmd('insertOrderedList')),
    spaceSel,
  );
  const root = h('div', { class: 'rte' }, bar, body);
  root.setValue = (v) => { if (document.activeElement !== body) body.innerHTML = sanitizeHtml(v); };
  return root;
}

function applySize(body, size) {
  if (!size) return;
  document.execCommand('styleWithCSS', false, false);
  document.execCommand('fontSize', false, '7');
  for (const f of body.querySelectorAll('font[size="7"]')) {
    const span = document.createElement('span');
    span.style.fontSize = size;
    span.append(...f.childNodes);
    f.replaceWith(span);
  }
  // Chrome이 styleWithCSS 상태에서 xxx-large로 넣는 경우 보정
  for (const sp of body.querySelectorAll('span')) {
    if (sp.style.fontSize === 'xxx-large' || sp.style.fontSize === '-webkit-xxx-large') sp.style.fontSize = size;
  }
}

function applyLineHeight(body, lh) {
  if (!lh) return;
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  let blocks = [...body.querySelectorAll('p, div, li')].filter((b) => range.intersectsNode(b));
  if (!blocks.length) {
    // 블록이 없는 평문이면 문단으로 감쌈
    if (body.childNodes.length) {
      const p = document.createElement('p');
      p.append(...body.childNodes);
      body.append(p);
      blocks = [p];
    }
  }
  for (const b of blocks) b.style.lineHeight = lh;
}
