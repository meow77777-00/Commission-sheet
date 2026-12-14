// contenteditable 기반 리치 텍스트 편집기
// 굵게/기울임/밑줄/취소선/글자색/하이라이트/흐리게/글자 크기/정렬/목록/구분선/줄 간격 지원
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
  const inBody = (sel) => sel.rangeCount && body.contains(sel.anchorNode) && body.contains(sel.focusNode);
  const save = () => {
    const sel = window.getSelection();
    if (inBody(sel)) savedRange = sel.getRangeAt(0).cloneRange();
  };
  // 휴대폰에서 손가락으로 글을 고르면 mouseup·keyup이 오지 않아, 예전엔 그 전에 저장해 둔 범위(글 일부)에 서식이 들어갔음
  // → 선택이 바뀔 때마다(selectionchange) 이 편집기 안이면 저장. 편집기가 화면에서 빠지면 듣기를 멈춤
  const onSel = () => { if (!body.isConnected) { document.removeEventListener('selectionchange', onSel); return; } save(); };
  document.addEventListener('selectionchange', onSel);
  const restore = () => {
    const sel = window.getSelection();
    if (inBody(sel) && document.activeElement === body) return; // 지금 선택이 편집기 안이면 그대로 씀
    body.focus();
    if (savedRange) { sel.removeAllRanges(); sel.addRange(savedRange); }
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

  // 버튼을 눌러도 편집기의 포커스·선택이 풀리지 않게 (마우스·터치 모두)
  const keep = (e) => e.preventDefault();
  const btn = (label, title, fn, style) => h('button', { type: 'button', title, html: label, style, onmousedown: keep, onpointerdown: keep, onclick: () => { restore(); fn(); emit(); save(); } });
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
    colorBtn('<span style="background:#fff3a0;padding:0 3px;border-radius:4px">H</span>', '하이라이트', '#fff3a0', (c) => cmd('hiliteColor', c)),
    btn('<span style="text-decoration:line-through;padding:0 2px">H</span>', '하이라이트 지우기', () => clearHighlight(body)),
    btn('<span style="color:#9a9a9a">흐리게</span>', '흐린 글씨 (보충 설명용 회색) — 이미 흐린 글을 고르고 다시 누르면 원래대로', () => toggleDim(body)),
    btn('⌫', '서식 모두 지우기', () => { cmd('removeFormat'); clearHighlight(body); }),
    h('span', { class: 'sep' }),
    sizeSel,
    h('span', { class: 'sep' }),
    btn('<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 3h12M2 6.5h8M2 10h12M2 13.5h8"/></svg>', '왼쪽 정렬', () => cmd('justifyLeft')),
    btn('<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 3h12M4 6.5h8M2 10h12M4 13.5h8"/></svg>', '가운데 정렬', () => cmd('justifyCenter')),
    btn('<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 3h12M6 6.5h8M2 10h12M6 13.5h8"/></svg>', '오른쪽 정렬', () => cmd('justifyRight')),
    h('span', { class: 'sep' }),
    btn('<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 3h7M7 6.5h7M7 10h7M2 13.5h12M2 5l2.5 2.5L2 10"/></svg>', '들여쓰기 (한 글자씩)', () => indent(body, 1)),
    btn('<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 3h7M7 6.5h7M7 10h7M2 13.5h12M4.5 5L2 7.5 4.5 10"/></svg>', '내어쓰기', () => indent(body, -1)),
    h('span', { class: 'sep' }),
    btn('•', '글머리 목록', () => cmd('insertUnorderedList')),
    btn('1.', '번호 목록', () => cmd('insertOrderedList')),
    btn('<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M1.5 8h13"/></svg>', '구분선 넣기', () => { cmd('insertHorizontalRule'); }),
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

// 선택한 블록(문단·목록 항목)을 1em씩 들여쓰기 (최대 6em)
function selectedBlocks(body) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  let blocks = [...body.querySelectorAll('p, div, li')].filter((b) => range.intersectsNode(b) && !b.querySelector('p, div, li'));
  if (!blocks.length) {
    // 블록 없이 글만 있으면 문단으로 감쌈
    let n = range.startContainer;
    while (n && n.parentNode !== body) n = n.parentNode;
    if (n && n !== body) {
      const p = document.createElement('p');
      n.before(p); p.append(n);
      blocks = [p];
    } else if (body.childNodes.length) {
      const p = document.createElement('p');
      p.append(...body.childNodes); body.append(p); blocks = [p];
    }
  }
  return blocks;
}
function indent(body, dir) {
  for (const b of selectedBlocks(body)) {
    const cur = parseFloat(b.style.marginLeft) || 0;
    const next = Math.max(0, Math.min(6, cur + dir));
    b.style.marginLeft = next ? next + 'em' : '';
  }
}
// 선택 영역의 하이라이트(배경색) 제거
function clearHighlight(body) {
  const sel = window.getSelection();
  const range = sel.rangeCount ? sel.getRangeAt(0) : null;
  const all = [...body.querySelectorAll('[style]')];
  const targets = range && !range.collapsed ? all.filter((el) => range.intersectsNode(el)) : all.filter((el) => range && el.contains(range.startContainer));
  // 선택이 하이라이트 일부만 걸쳐도 그 하이라이트 전체를 지움 (부분만 남는 문제 방지)
  for (const el of (targets.length ? targets : [])) {
    el.style.removeProperty('background-color');
    el.style.removeProperty('background');
    if (!el.getAttribute('style')) el.removeAttribute('style');
    if (el.tagName === 'SPAN' && !el.attributes.length) el.replaceWith(...el.childNodes);
  }
  for (const m of body.querySelectorAll('mark')) if (!range || range.intersectsNode(m)) m.replaceWith(...m.childNodes);
}

// 흐리게: 고른 글이 모두 흐린 회색이면 원래 색으로 되돌리고, 아니면 흐리게
const DIM = 'rgb(154, 154, 154)';
function textNodesIn(range) {
  const out = [];
  const root = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (!range.intersectsNode(n) || !n.textContent.trim()) continue;
    if (n === range.startContainer && range.startOffset >= n.length) continue;
    if (n === range.endContainer && range.endOffset === 0) continue;
    out.push(n);
  }
  return out;
}
const isDimEl = (el) => (el.style && el.style.color === DIM) || (el.tagName === 'FONT' && /^#9a9a9a$/i.test(el.getAttribute('color') || ''));
function undim(el) {
  if (el.style) el.style.removeProperty('color');
  if (el.tagName === 'FONT') el.removeAttribute('color');
  if (!el.getAttribute('style')) el.removeAttribute('style');
  if ((el.tagName === 'SPAN' || el.tagName === 'FONT') && !el.attributes.length) el.replaceWith(...el.childNodes);
}
function toggleDim(body) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  const nodes = range.collapsed ? [] : textNodesIn(range);
  const allDim = nodes.length > 0 && nodes.every((t) => getComputedStyle(t.parentElement).color === DIM);
  if (!allDim) { cmd('foreColor', '#9a9a9a'); return; }
  // 되돌리기: 고른 글을 감싼 흐린 칸마다, 고른 부분만 떼어 내 그 칸의 색을 지움(고르지 않은 앞뒤는 흐린 채로 남음)
  const els = [];
  for (const t of nodes) for (let el = t.parentElement; el && el !== body; el = el.parentElement) if (isDimEl(el) && !els.includes(el)) els.push(el);
  const live = range; // Range는 DOM이 바뀌어도 위치를 따라감
  for (const el of els) {
    const r0 = document.createRange(); r0.selectNodeContents(el);
    if (live.compareBoundaryPoints(Range.START_TO_START, r0) > 0) {
      const pre = document.createRange(); pre.setStart(r0.startContainer, r0.startOffset); pre.setEnd(live.startContainer, live.startOffset);
      if (!pre.collapsed && pre.toString()) { const b = el.cloneNode(false); b.append(pre.extractContents()); el.before(b); }
    }
    const r1 = document.createRange(); r1.selectNodeContents(el);
    if (live.compareBoundaryPoints(Range.END_TO_END, r1) < 0) {
      const post = document.createRange(); post.setStart(live.endContainer, live.endOffset); post.setEnd(r1.endContainer, r1.endOffset);
      if (!post.collapsed && post.toString()) { const a = el.cloneNode(false); a.append(post.extractContents()); el.after(a); }
    }
  }
  // 떼어 낸 뒤 한꺼번에 색을 지우고, 고른 글을 다시 선택해 둠(한 번 더 누르면 다시 흐리게)
  const first = nodes[0], last = nodes[nodes.length - 1];
  for (const el of els) undim(el);
  if (first.isConnected && last.isConnected) { const r = document.createRange(); r.setStart(first, 0); r.setEnd(last, last.length); sel.removeAllRanges(); sel.addRange(r); }
}
