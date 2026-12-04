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
