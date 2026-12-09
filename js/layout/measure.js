// 숨겨진 측정용 DOM에서 블록 높이를 측정한다.
// 최종 외관표와 같은 요소·같은 CSS를 사용하므로 측정값 = 실제 렌더 높이 (텍스트 잘림 방지).
let host;
function getHost() {
  if (!host) {
    host = document.getElementById('measure-host');
    host.classList.add('sheet');
  }
  return host;
}

export function measureBlock(el, width) {
  const hst = getHost();
  el.style.position = 'absolute';
  el.style.left = '0';
  el.style.top = '0';
  el.style.width = width + 'px';
  el.style.height = 'auto';
  hst.append(el);
  // 소수점 줄 높이 반올림 차이로 마지막 줄이 잘리지 않도록 2px 여유
  const hgt = Math.ceil(el.getBoundingClientRect().height) + 2;
  el.remove();
  return hgt;
}

// 블록 안 항목들(sel)이 실제로 차지하는 가로 범위 (블록 왼쪽 기준) + 블록 좌우 안쪽 여백
export function measureContentSpan(el, width, sel) {
  const hst = getHost();
  const prev = { position: el.style.position, left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height };
  const parent = el.parentNode, next = el.nextSibling;
  Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: width + 'px', height: 'auto' });
  hst.append(el);
  const r = el.getBoundingClientRect();
  let l = Infinity, rr = -Infinity;
  for (const c of el.querySelectorAll(sel)) { const cr = c.getBoundingClientRect(); l = Math.min(l, cr.left - r.left); rr = Math.max(rr, cr.right - r.left); }
  const cs = getComputedStyle(el);
  const out = l === Infinity ? null : { left: l, right: rr, padL: parseFloat(cs.paddingLeft) || 0, padR: parseFloat(cs.paddingRight) || 0 };
  el.remove();
  Object.assign(el.style, prev);
  if (parent) parent.insertBefore(el, next);
  return out;
}

// 감싼 요소(wrap) 안의 target 이 실제로 차지하는 크기 (글 길이에 맞춘 상자 크기 재기용)
export function measureInWrap(wrap, target) {
  const hst = getHost();
  wrap.style.position = 'absolute'; wrap.style.left = '0'; wrap.style.top = '0';
  hst.append(wrap);
  const r = target.getBoundingClientRect();
  wrap.remove();
  return { w: Math.ceil(r.width) + 2, h: Math.ceil(r.height) + 2 };
}
