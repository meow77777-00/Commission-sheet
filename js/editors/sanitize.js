// 리치 텍스트 HTML 정제 (허용 태그/스타일만 유지)
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'SPAN', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'FONT', 'MARK', 'HR']);
const STYLE_KEYS = ['color', 'background-color', 'font-size', 'text-align', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'margin-bottom', 'line-height', 'margin-left'];
const FONT_SIZE_MAP = { 1: '0.7em', 2: '0.85em', 3: '1em', 4: '1.2em', 5: '1.45em', 6: '1.8em', 7: '2.2em' };

export function sanitizeHtml(html) {
  if (!html) return '';
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  clean(tpl.content);
  return tpl.innerHTML;
}

function clean(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 3) continue;
    if (child.nodeType !== 1) { child.remove(); continue; }
    clean(child);
    let el = child;
    if (!ALLOWED.has(el.tagName)) {
      // 허용되지 않은 태그는 내용만 남김
      el.replaceWith(...el.childNodes);
      continue;
    }
    if (el.tagName === 'FONT') {
      const span = document.createElement('span');
      if (el.getAttribute('color')) span.style.color = el.getAttribute('color');
      const sz = el.getAttribute('size');
      if (sz && FONT_SIZE_MAP[sz]) span.style.fontSize = FONT_SIZE_MAP[sz];
      if (el.style.backgroundColor) span.style.backgroundColor = el.style.backgroundColor;
      span.append(...el.childNodes);
      el.replaceWith(span);
      el = span;
    }
    const style = el.getAttribute('style');
    for (const a of [...el.attributes]) el.removeAttribute(a.name);
    if (style) {
      const tmp = document.createElement('span');
      tmp.setAttribute('style', style);
      const out = [];
      for (const k of STYLE_KEYS) {
        const v = tmp.style.getPropertyValue(k);
        if (v && !/url\(|expression/i.test(v)) out.push(`${k}:${v}`);
      }
      if (out.length) el.setAttribute('style', out.join(';'));
    }
  }
}
