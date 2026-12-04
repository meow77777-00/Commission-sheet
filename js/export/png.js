// 외관표 → 고해상도 PNG
// 편집 UI(선택 테두리·핸들·가이드)는 별도 오버레이에 있으므로 외관표 DOM만 복제해서 그린다.
// 이미지·폰트는 data URL로 내장하고, SVG foreignObject로 감싸 캔버스에 래스터화한다.
import { assetBlob } from '../core/assets.js';
import { blobToDataURL } from '../storage/files.js';
import { computeLayout } from '../layout/engine.js';
import { renderSheet } from '../render/sheet.js';

let cssText = null;
async function sheetCSS() {
  if (cssText == null) cssText = await (await fetch(new URL('../../css/sheet.css', import.meta.url))).text();
  return cssText;
}

// 브라우저 캔버스 한계 (사파리·iOS는 약 1,670만 화소)
export function maxCanvasPixels() {
  const ua = navigator.userAgent;
  const safari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua);
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return safari || ios ? 16_000_000 : 120_000_000;
}

async function urlToData(url, cache) {
  if (!url || url.startsWith('data:')) return url;
  if (cache.has(url)) return cache.get(url);
  const p = (async () => {
    try { return await blobToDataURL(await (await fetch(url)).blob()); } catch { return ''; }
  })();
  cache.set(url, p);
  return p;
}

export async function renderPNG(project, { scale = 1, transparent = false, onProgress } = {}) {
  // 화면과 같은 배치를 독립 호스트에서 새로 그림 (애니메이션·편집 표시 없음)
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-200000px;top:0;';
  document.body.append(host);
  try {
    const layout = computeLayout(project);
    const sheet = renderSheet(project, layout, host, { animate: false });
    const W = layout.width, H = layout.height;
    if (transparent) { sheet.style.background = 'transparent'; sheet.querySelector('.sheet-bg')?.remove(); }
    onProgress?.('이미지 준비 중');
    const cache = new Map();
    // <img>
    for (const img of sheet.querySelectorAll('img')) img.setAttribute('src', await urlToData(img.getAttribute('src'), cache));
    // SVG <image> (디테일 도안의 사용자 이미지)
    for (const im of sheet.querySelectorAll('image')) {
      const href = im.getAttribute('href') || im.getAttribute('xlink:href');
      if (href) im.setAttribute('href', await urlToData(href, cache));
    }
    // 배경 이미지
    for (const el of sheet.querySelectorAll('.sheet-bg')) {
      const m = /url\("?([^")]+)"?\)/.exec(el.style.backgroundImage || '');
      if (m) el.style.backgroundImage = `url("${await urlToData(m[1], cache)}")`;
    }
    // 사용자 폰트
    let fontCss = '';
    for (const f of project.fonts || []) {
      const b = assetBlob(f.assetId);
      if (b) fontCss += `@font-face{font-family:"${f.family}";src:url(${await blobToDataURL(b)});}`;
    }
    onProgress?.('그리는 중');
    const css = (await sheetCSS()) + fontCss;
    sheet.style.position = 'relative';
    const xhtml = new XMLSerializer().serializeToString(sheet);
    const sw = Math.round(W * scale), sh = Math.round(H * scale);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sw}" height="${sh}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${W}px;height:${H}px;margin:0;padding:0"><style>${css.replace(/<\//g, '<\\/')}</style>${xhtml}</div></foreignObject></svg>`;
    const img = new Image();
    img.decoding = 'sync';
    const loaded = new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('이미지를 그리지 못했습니다')); });
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await loaded;
    // 일부 브라우저는 foreignObject 안 이미지를 첫 프레임에 늦게 그림 → 한 박자 쉬고 그림
    await new Promise((r) => setTimeout(r, 120));
    const canvas = document.createElement('canvas');
    canvas.width = sw; canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!transparent) { ctx.fillStyle = project.design.canvasBg || '#fff'; ctx.fillRect(0, 0, sw, sh); }
    ctx.drawImage(img, 0, 0, sw, sh);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('PNG를 만들지 못했습니다 (해상도가 너무 클 수 있습니다)');
    return { blob, width: sw, height: sh };
  } finally {
    host.remove();
  }
}
