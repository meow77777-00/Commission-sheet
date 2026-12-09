// 외관표 → 고해상도 PNG
// 편집 UI(선택 테두리·핸들·가이드)는 별도 오버레이에 있으므로 외관표 DOM만 복제해서 그린다.
//
// 아이폰·아이패드·맥 사파리(WebKit)는 SVG foreignObject 안의 <img>·배경 이미지를 캔버스에 그릴 때
// 빠뜨리는 경우가 많다(글자·테두리만 나오고 사진이 빈 칸). 그래서
//   - 글·테두리·카드 같은 내용은 사진을 숨긴 채 foreignObject로 그리고,
//   - 사진은 브라우저가 계산한 위치·잘림(둥근 모서리, 칸 채우기/전체 보이기, 자르기)·회전대로 캔버스에 직접 그린다.
// 겹치는 요소의 앞뒤 순서는 레이어 순서(z)와 문서 순서를 따라 '층'으로 나눠 지킨다.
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

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.decoding = 'sync'; i.onload = () => res(i); i.onerror = () => rej(new Error('이미지를 그리지 못했습니다')); i.src = src; });
const nextFrame = (ms = 60) => new Promise((r) => setTimeout(r, ms));

// '16px' / '50%' / '12px 8px' → px (가로 기준 근사)
function radiusPx(v, w, hgt) {
  const t = String(v || '0').trim().split(/\s+/)[0];
  if (t.endsWith('%')) return (parseFloat(t) / 100) * Math.min(w, hgt);
  return parseFloat(t) || 0;
}
function roundRectPath(ctx, x, y, w, hgt, r) {
  const [tl, tr, br, bl] = r.map((v) => Math.max(0, Math.min(v, w / 2, hgt / 2)));
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y); ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + hgt - br); ctx.arcTo(x + w, y + hgt, x + w - br, y + hgt, br);
  ctx.lineTo(x + bl, y + hgt); ctx.arcTo(x, y + hgt, x, y + hgt - bl, bl);
  ctx.lineTo(x, y + tl); ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}
function radiiOf(el, w, hgt) {
  const cs = getComputedStyle(el);
  return [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => radiusPx(v, w, hgt));
}
// object-position '50% 50%' / '10px 20%' → 0~1 비율 또는 px
function posComp(t, free) {
  if (!t) return free / 2;
  if (t.endsWith('%')) return (parseFloat(t) / 100) * free;
  if (t === 'left' || t === 'top') return 0;
  if (t === 'right' || t === 'bottom') return free;
  if (t === 'center') return free / 2;
  return parseFloat(t) || 0;
}

// 그릴 사진 하나의 정보(위치·잘림·맞춤 방식)를 화면 배치에서 읽어 둠
function measureItem(el, top, origin) {
  const r = el.getBoundingClientRect();
  const rect = { x: r.left - origin.x, y: r.top - origin.y, w: r.width, h: r.height };
  const clips = [];
  for (let a = el.parentElement; a; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const ar = a.getBoundingClientRect();
      const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
      const br = parseFloat(cs.borderRightWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
      const cw = ar.width - bl - br, ch = ar.height - bt - bb;
      clips.push({ x: ar.left - origin.x + bl, y: ar.top - origin.y + bt, w: cw, h: ch, r: radiiOf(a, ar.width, ar.height) });
    }
    if (a === top) break;
  }
  let alpha = 1, shadow = null;
  for (let a = el; a; a = a.parentElement) {
    const op = parseFloat(getComputedStyle(a).opacity);
    alpha *= Number.isFinite(op) ? op : 1;
    if (a.classList?.contains('frame-shadow')) shadow = true;
    if (a === top) break;
  }
  const own = el.tagName === 'IMG' ? radiiOf(el, rect.w, rect.h) : [0, 0, 0, 0];
  const cs = el.tagName === 'IMG' ? getComputedStyle(el) : null;
  return { el, rect, clips, alpha, shadow, ownR: own, fit: cs ? cs.objectFit : 'fill', pos: cs ? cs.objectPosition.split(/\s+/) : null };
}

function drawItem(ctx, it, src, nat) {
  const { rect } = it;
  if (rect.w < 0.5 || rect.h < 0.5 || it.alpha <= 0) return;
  ctx.save();
  if (it.rot) { const { cx, cy, deg } = it.rot; ctx.translate(cx, cy); ctx.rotate((deg * Math.PI) / 180); ctx.translate(-cx, -cy); }
  for (const c of it.clips) { roundRectPath(ctx, c.x, c.y, c.w, c.h, c.r); ctx.clip(); }
  if (it.ownR.some((v) => v > 0)) { roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, it.ownR); ctx.clip(); }
  ctx.globalAlpha = it.alpha;
  if (it.shadow) { ctx.shadowColor = 'rgba(40,30,20,.18)'; ctx.shadowBlur = 24 * it.scale; ctx.shadowOffsetY = 10 * it.scale; }
  // object-fit 계산
  let dw = rect.w, dh = rect.h;
  const nw = nat.w || rect.w, nh = nat.h || rect.h;
  if (it.fit === 'cover' || it.fit === 'contain') {
    const k = it.fit === 'cover' ? Math.max(rect.w / nw, rect.h / nh) : Math.min(rect.w / nw, rect.h / nh);
    dw = nw * k; dh = nh * k;
  } else if (it.fit === 'none') { dw = nw; dh = nh; } else if (it.fit === 'scale-down') {
    const k = Math.min(1, rect.w / nw, rect.h / nh); dw = nw * k; dh = nh * k;
  }
  const dx = rect.x + posComp(it.pos?.[0], rect.w - dw);
  const dy = rect.y + posComp(it.pos?.[1] ?? it.pos?.[0], rect.h - dh);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, dx, dy, dw, dh);
  ctx.restore();
}

// 디테일 도안(인라인 SVG): 바탕 사진 + 벡터 표시를 한 장으로 미리 합성
async function composeDetail(svgEl, rect, scale) {
  const cw = Math.max(1, Math.round(rect.w * scale)), ch = Math.max(1, Math.round(rect.h * scale));
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const ctx = c.getContext('2d');
  const sr = svgEl.getBoundingClientRect();
  for (const im of svgEl.querySelectorAll('image')) {
    const href = im.getAttribute('href') || im.getAttribute('xlink:href');
    if (!href) continue;
    try {
      const img = await loadImage(href);
      const ir = im.getBoundingClientRect();
      const bx = (ir.left - sr.left) * scale, by = (ir.top - sr.top) * scale, bw = ir.width * scale, bh = ir.height * scale;
      const k = Math.min(bw / img.naturalWidth, bh / img.naturalHeight); // preserveAspectRatio meet
      const w = img.naturalWidth * k, hh = img.naturalHeight * k;
      ctx.drawImage(img, bx + (bw - w) / 2, by + (bh - hh) / 2, w, hh);
    } catch { /* 그리지 못한 사진은 건너뜀 */ }
  }
  const clone = svgEl.cloneNode(true);
  clone.querySelectorAll('image').forEach((x) => x.remove());
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', cw); clone.setAttribute('height', ch);
  clone.removeAttribute('style'); clone.removeAttribute('class');
  try {
    const vec = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone)));
    ctx.drawImage(vec, 0, 0, cw, ch);
  } catch { /* 벡터 부분은 글 층에서도 그려짐 */ }
  return c;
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
    const sw = Math.round(W * scale), sh = Math.round(H * scale);
    onProgress?.('이미지 준비 중');
    const imgs = [...sheet.querySelectorAll('img')];
    await Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = r; })).then(() => i.decode?.().catch(() => {}))));

    // 맨 위 요소(노드)들: 그리는 순서 = z 순서, 같으면 문서 순서
    const tops = [...sheet.children].filter((el) => el.classList.contains('node'));
    const paint = tops.map((el, i) => ({ el, i, z: parseFloat(el.style.zIndex) || 0 })).sort((a, b) => a.z - b.z || a.i - b.i);
    const origin0 = sheet.getBoundingClientRect();
    // 겹침 판단용 상자 (회전 포함)
    for (const p of paint) { const r = p.el.getBoundingClientRect(); p.box = { x: r.left - origin0.x, y: r.top - origin0.y, w: r.width, h: r.height }; }
    // 회전은 잠시 풀고 측정 → 그릴 때 다시 회전
    for (const p of paint) {
      const m = /rotate\(([-\d.]+)deg\)/.exec(p.el.style.transform || '');
      if (m && +m[1]) { p.rot = +m[1]; p.el.style.transform = 'none'; }
    }
    const origin = sheet.getBoundingClientRect();
    const items = new Map(); // 노드 → 직접 그릴 사진 목록
    for (const p of paint) {
      const list = [];
      for (const im of p.el.querySelectorAll('img')) if (im.naturalWidth) list.push({ ...measureItem(im, p.el, origin), kind: 'img' });
      for (const sv of p.el.querySelectorAll('svg')) if (sv.querySelector('image')) list.push({ ...measureItem(sv, p.el, origin), kind: 'detail', fit: 'fill' });
      if (p.rot) {
        const L = parseFloat(p.el.style.left), T = parseFloat(p.el.style.top), w = parseFloat(p.el.style.width), hh = parseFloat(p.el.style.height);
        for (const it of list) it.rot = { cx: L + w / 2, cy: T + hh / 2, deg: p.rot };
      }
      for (const it of list) it.scale = scale;
      items.set(p.el, list);
      p.type = p.el.classList.contains('node-image') ? 'image' : 'content';
    }
    // 그릴 원본 확보 (글 층을 위해 <img>를 비우기 전에) + 디테일 도안 합성
    for (const list of items.values()) for (const it of list) {
      if (it.kind === 'detail') it.canvas = await composeDetail(it.el, it.rect, scale);
      else { try { it.src = await loadImage(it.el.currentSrc || it.el.src); } catch { it.src = null; } }
    }

    // 층 나누기: 사진 노드 / 글 노드를 번갈아 묶되, 서로 겹치는 것만 순서를 지킴
    const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
    const batches = [];
    for (const p of paint) {
      let j = -1;
      batches.forEach((bt, bi) => { if (bt.list.some((q) => overlap(q.box, p.box))) j = bi; });
      let k = -1;
      for (let bi = Math.max(0, j); bi < batches.length; bi++) if (batches[bi].type === p.type) { k = bi; break; }
      if (k < 0) { batches.push({ type: p.type, list: [] }); k = batches.length - 1; }
      batches[k].list.push(p);
    }

    // 글 층을 그릴 때 사진은 숨김 (자리와 크기는 그대로 유지)
    for (const list of items.values()) for (const it of list) {
      it.el.style.visibility = 'hidden';
      if (it.kind === 'img') { it.el.style.width = it.el.style.width || it.rect.w + 'px'; it.el.style.height = it.el.style.height || it.rect.h + 'px'; it.el.setAttribute('src', BLANK); }
      else it.el.querySelectorAll('image').forEach((x) => x.setAttribute('href', BLANK));
    }
    for (const p of paint) if (p.rot) p.el.style.transform = `rotate(${p.rot}deg)`;
    const bgEl = sheet.querySelector('.sheet-bg');
    const bgInfo = bgEl ? { url: /url\("?([^")]+)"?\)/.exec(bgEl.style.backgroundImage || '')?.[1], size: bgEl.style.backgroundSize, repeat: bgEl.style.backgroundRepeat, opacity: parseFloat(bgEl.style.opacity || '1') } : null;
    bgEl?.remove();
    sheet.style.background = 'transparent';

    // 사용자 폰트
    let fontCss = '';
    for (const f of project.fonts || []) {
      const b = assetBlob(f.assetId);
      if (b) fontCss += `@font-face{font-family:"${f.family}";src:url(${await blobToDataURL(b)});}`;
    }
    const css = (await sheetCSS()) + fontCss;
    sheet.style.position = 'relative';

    onProgress?.('그리는 중');
    const canvas = document.createElement('canvas');
    canvas.width = sw; canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!transparent) {
      ctx.fillStyle = project.design.canvasBg || '#fff'; ctx.fillRect(0, 0, sw, sh);
      // 배경 이미지
      if (bgInfo?.url) {
        try {
          const bi = await loadImage(bgInfo.url);
          ctx.save(); ctx.globalAlpha = bgInfo.opacity;
          const nw = bi.naturalWidth, nh = bi.naturalHeight;
          if (bgInfo.repeat === 'repeat') {
            ctx.scale(scale, scale);
            for (let y = 0; y < H; y += nh) for (let x = 0; x < W; x += nw) ctx.drawImage(bi, x, y);
          } else {
            const k = bgInfo.size === 'contain' ? Math.min(W / nw, H / nh) : Math.max(W / nw, H / nh);
            ctx.scale(scale, scale);
            ctx.drawImage(bi, (W - nw * k) / 2, (H - nh * k) / 2, nw * k, nh * k);
          }
          ctx.restore();
        } catch { /* 배경 이미지 없이 진행 */ }
      }
    }
    ctx.scale(scale, scale);

    // over=true: 사진 위에 올라가야 하는 표시(.png-over, 예: 의상 디테일 번호·네모)만 그림
    const drawContent = async (set, over = false) => {
      for (const p of paint) p.el.style.visibility = !over && set.has(p.el) ? '' : 'hidden';
      for (const el of set) for (const o of el.querySelectorAll('.png-over')) o.style.visibility = over ? 'visible' : 'hidden';
      const xhtml = new XMLSerializer().serializeToString(sheet);
      // 사파리(WebKit)는 SVG viewBox 확대를 foreignObject 안 내용에 적용하지 않음 → 확대는 HTML 쪽 CSS transform으로
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sw}" height="${sh}"><foreignObject x="0" y="0" width="${sw}" height="${sh}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${W}px;height:${H}px;margin:0;padding:0;transform:scale(${scale});transform-origin:0 0"><style>${css.replace(/<\//g, '<\\/')}</style>${xhtml}</div></foreignObject></svg>`;
      const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      await nextFrame();
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(img, 0, 0, sw, sh);
      ctx.restore();
    };
    const drawItems = (p) => {
      for (const it of items.get(p.el) || []) {
        if (it.kind === 'detail') drawItem(ctx, it, it.canvas, { w: it.rect.w, h: it.rect.h });
        else if (it.src) drawItem(ctx, it, it.src, { w: it.src.naturalWidth, h: it.src.naturalHeight });
      }
    };
    let n = 0;
    for (const bt of batches) {
      onProgress?.(`그리는 중 (${++n}/${batches.length})`);
      if (bt.type === 'content') {
        const set = new Set(bt.list.map((p) => p.el));
        await drawContent(set);
        for (const p of bt.list) drawItems(p); // 글 블록 속 사진(상징물·표정·디테일 도안)
        if (bt.list.some((p) => p.el.querySelector('.png-over'))) await drawContent(set, true);
      } else {
        // 사진 노드: 테두리·액자(그림자 등)는 글 층으로, 사진은 직접
        await drawContent(new Set(bt.list.map((p) => p.el)));
        for (const p of bt.list) drawItems(p);
      }
    }
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('PNG를 만들지 못했습니다 (해상도가 너무 클 수 있습니다)');
    return { blob, width: sw, height: sh };
  } finally {
    host.remove();
  }
}
