// Scene → 최종 외관표 DOM (편집 UI 요소 없음)
import { h } from '../util.js';
import { assetUrl, effectiveCrop } from '../core/assets.js';
import { renderDetailCard } from './detail.js';
import { hexToRgba } from '../util.js';

// 이미지 렌더: 자르기 영역이 있으면 원본 픽셀 크기 기준으로 확대·이동해 상자에 맞춤 (왜곡 없음)
export function renderImage(project, image, w, hgt, fit) {
  const wrap = h('div', { class: 'img-wrap' });
  if (!assetUrl(image.assetId)) {
    wrap.classList.add('img-missing');
    wrap.append(h('span', {}, '사진 없음 · 다시 올려 주세요'));
    return wrap;
  }
  const img = h('img', { src: assetUrl(image.assetId), alt: '', draggable: false });
  const c = effectiveCrop(project, image);
  const meta = project.assets[image.assetId];
  if (c && c.w > 0 && c.h > 0 && meta) {
    wrap.classList.add('cropped');
    const cw = c.w * meta.w, ch = c.h * meta.h;
    const s = fit === 'contain' ? Math.min(w / cw, hgt / ch) : Math.max(w / cw, hgt / ch);
    Object.assign(img.style, {
      position: 'absolute', maxWidth: 'none', objectFit: 'fill',
      width: meta.w * s + 'px', height: meta.h * s + 'px',
      left: (-c.x * meta.w * s + (w - cw * s) / 2) + 'px',
      top: (-c.y * meta.h * s + (hgt - ch * s) / 2) + 'px',
    });
  }
  wrap.append(img);
  return wrap;
}

export function renderSheet(project, layout, host, { animate = false, prev = null } = {}) {
  const D = project.design;
  const sheet = h('div', { class: 'sheet', style: { width: layout.width + 'px', height: layout.height + 'px' } });
  sheet.style.background = D.canvasBg;
  if (D.bgImage) {
    const bg = h('div', { class: 'sheet-bg' });
    Object.assign(bg.style, { backgroundImage: `url("${assetUrl(D.bgImage)}")`, backgroundSize: D.bgFit === 'tile' ? 'auto' : D.bgFit, backgroundRepeat: D.bgFit === 'tile' ? 'repeat' : 'no-repeat', backgroundPosition: 'center', opacity: D.bgOpacity ?? 1 });
    sheet.append(bg);
  }
  for (const n of layout.nodes) {
    let el;
    if (n.kind === 'deco') {
      el = h('div', { class: 'node deco-divider' });
      el.style.setProperty('--line', D.dividerColor || hexToRgba(D.theme, 0.35));
    } else if (n.kind === 'image') {
      el = h('div', { class: `node node-image role-${n.role}` });
      const frame = n.image.frame && n.image.frame !== 'none' ? n.image.frame : (n.role === 'shot' ? D.headshotFrame : D.imageFrame);
      el.classList.add('frame-' + (frame || 'none'));
      if (n.fit) {
        el.classList.add('fit-' + n.fit);
        const f = n.image.focus;
        if (f) el.style.setProperty('--focus', `${f.x * 100}% ${f.y * 100}%`);
      }
      const rad = n.image.radius ?? D.imageRadius;
      el.style.setProperty('--img-radius', rad + 'px');
      el.style.setProperty('--img-border', n.image.border || D.borderColor);
      el.append(renderImage(project, n.image, n.w, n.h, n.fit));
    } else if (n.kind === 'block') {
      el = n.el;
      el.classList.add('node');
      el.style.height = n.h + 'px';
    } else if (n.kind === 'detail') {
      el = h('div', { class: 'node node-detail' });
      el.append(renderDetailCard(project, n.region, n.sheet, n.w, { showCaption: n.showCaption }));
    }
    if (!el) continue;
    Object.assign(el.style, { position: 'absolute', left: n.x + 'px', top: n.y + 'px', width: n.w + 'px', zIndex: n.z || 1 });
    if (n.kind !== 'deco') el.style.height = n.h + 'px';
    if (n.rot) el.style.transform = `rotate(${n.rot}deg)`;
    if (n.moduleId) { el.dataset.moduleId = n.moduleId; el.dataset.nodeId = n.id; }
    if (animate && prev && n.id && prev[n.id]) {
      const p = prev[n.id];
      const dx = p.x - n.x, dy = p.y - n.y;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' });
      }
    }
    sheet.append(el);
  }
  host.replaceChildren(sheet);
  return sheet;
}
