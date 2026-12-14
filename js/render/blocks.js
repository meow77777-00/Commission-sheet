// 외관표 텍스트·정보 블록 렌더러 (측정과 최종 출력에 같은 요소를 사용)
import { h, richEmpty, readableOn } from '../util.js';
import { sanitizeHtml } from '../editors/sanitize.js';
import { renderOutfitDetail } from './outfit.js';
import { renderTextSection } from './textsec.js';
import { styleVars, applyVars } from './style.js';
import { assetUrl } from '../core/assets.js';

const rich = (html, cls = 'rt') => h('div', { class: cls, html: sanitizeHtml(html) });

function title(text, show = true, d = null) {
  if (!show || !String(text || '').trim()) return null;
  const el = h('div', { class: 'sb-title' }, h('span', {}, text));
  if (d?.titleBg) { el.style.background = d.titleBg; el.style.color = readableOn(d.titleBg); }
  return el;
}

function tagList(tags, opts = {}) {
  const list = tags.filter((t) => String(t.text || '').trim());
  if (!list.length) return null;
  return h('div', { class: `tags shape-${opts.shape || 'pill'} fill-${opts.fill || 'soft'}` },
    list.map((t) => {
      const el = h('span', { class: 'tag' }, (opts.prefix ?? '') + t.text);
      const c = t.color || opts.color;
      if (c) el.style.setProperty('--tag', c);
      return el;
    }));
}

// 상징물: 사진은 1:1 칸(모서리 모양·칸 채우기/전체 보이기·자르기), 이모지·글자는 그대로
function symbolItems(items, size, align = 'start', d = {}) {
  const shape = d.shape || 'round', fit = d.fit || 'cover';
  return h('div', { class: `symbols align-${align} shape-${shape} fit-${fit}`, style: { '--sym': size + 'px' } },
    items.map((it) => {
      let visual;
      if (it.kind === 'image' && it.assetId) visual = h('div', { class: 'sym-box', style: d.cellBg ? { background: d.cellBg } : null }, exprImg(it));
      else if (it.kind === 'text') visual = h('div', { class: 'sym-text' }, it.value || '');
      else visual = h('div', { class: 'sym-emoji' }, it.value || '✦');
      const s = it.size ? it.size : null;
      const fig = h('figure', { class: 'sym' + (it.name || it.desc ? ' has-text' : '') }, visual,
        it.name ? h('figcaption', { class: 'sym-name' }, it.name) : null,
        it.desc ? h('div', { class: 'sym-desc' }, it.desc) : null);
      if (s) fig.style.setProperty('--sym', s + 'px');
      return fig;
    }));
}

// 표정·상징물 칸 이미지: 자르기 영역(1:1 고정)이 있으면 그 부분만 칸에 채움
export function exprImg(it) {
  const img = h('img', { src: assetUrl(it.assetId), alt: '' });
  const c = it.crop;
  if (c && c.w > 0 && c.h > 0) {
    img.classList.add('ex-crop', 'crop-img');
    Object.assign(img.style, { width: 100 / c.w + '%', height: 100 / c.h + '%', left: -c.x / c.w * 100 + '%', top: -c.y / c.h * 100 + '%' });
  }
  return img;
}

const RENDERERS = {
  textSection(d, el, ctx) { return renderTextSection(d, { ...ctx, el }); },
  outfitDetail(d, el, ctx) { return renderOutfitDetail(d, { ...ctx, el }); },
  profile(d, el) {
    const rows = d.fields.filter((f) => String(f.value || '').trim());
    if (d.display === 'inline') {
      // 한 줄 요약형: '이름'이 들어간 항목은 큰 이름 줄, 나머지는 값만 ' | '로 연결
      el.classList.add('profile-inline');
      const orig = rows.filter((f) => /원어|원문|original|native/i.test(f.label));
      const names = rows.filter((f) => !orig.includes(f) && /이름|name/i.test(f.label));
      const rest = rows.filter((f) => !names.includes(f) && !orig.includes(f));
      const badge = d.badge?.show && String(d.badge.text || '').trim()
        ? h('span', { class: 'pf-badge', style: d.badge.color ? { '--badge': d.badge.color } : null }, d.badge.text.trim()) : null;
      const origEl = orig.length ? h('div', { class: 'pf-orig' + (badge && names.length ? ' after-badge' : '') }, orig.map((f, i) => [i ? h('span', { class: 'pf-sep' }, '|') : null, h('span', {}, f.value)])) : null;
      const nameEls = names.map((f, i) => [i ? h('span', { class: 'pf-sep' }, '|') : null, h('span', {}, f.value)]);
      return [title(d.title, d.showTitle, d),
        // 라벨(A·B…)이 있으면 원어 이름 줄 앞을 라벨 폭만큼 비워 한글 이름 위에 오게 함(.after-badge)
        origEl,
        names.length || badge ? h('div', { class: 'pf-name' }, badge, nameEls) : null,
        rest.length ? h('div', { class: 'pf-line' }, rest.map((f, i) => [i ? h('span', { class: 'pf-sep' }, '|') : null, h('span', {}, f.value)])) : null];
    }
    return [title(d.title, d.showTitle, d),
      h('dl', { class: 'profile' }, rows.map((f) => [h('dt', {}, f.label || ''), h('dd', {}, f.value)]))];
  },
  personality(d) {
    return [title(d.title, d.showTitle, d),
      !richEmpty(d.html) ? rich(d.html) : null,
      tagList(d.tags, { shape: d.tagShape, fill: d.tagFill, color: d.tagColor })];
  },
  appearance(d) {
    if (d.mode !== 'rows') return [title(d.title, d.showTitle, d), rich(d.html)];
    // 라벨 + 설명: 한 표(grid)로 그려서 라벨 칸 폭이 모든 줄에서 같음(가장 긴 라벨 기준)
    const rows = (d.rows || []).filter((r) => String(r.label || '').trim() || !richEmpty(r.html));
    if (!rows.length) return [title(d.title, d.showTitle, d)];
    const pos = ['left', 'right', 'top'].includes(d.labelPos) ? d.labelPos : 'left';
    const ls = ['fill', 'outline', 'text'].includes(d.labelStyle) ? d.labelStyle : 'fill';
    const box = h('div', { class: `ap-rows pos-${pos} ls-${ls}` }, rows.flatMap((r) => [
      h('div', { class: 'ap-lab' + (String(r.label || '').trim() ? '' : ' empty') }, h('span', {}, r.label || '')),
      rich(r.html, 'rt ap-txt')]));
    box.style.setProperty('--ap-gap', (d.rowGap ?? 0.8) + 'em');
    if (d.labelColor) { box.style.setProperty('--ap-lab', d.labelColor); box.style.setProperty('--ap-lab-text', readableOn(d.labelColor)); }
    if (d.labelTextColor) box.style.setProperty('--ap-lab-text', d.labelTextColor);
    return [title(d.title, d.showTitle, d), box];
  },
  callout(d, el) {
    el.classList.add('callout');
    if (d.bg) el.style.setProperty('--callout-bg', d.bg);
    if (d.border) { el.style.setProperty('--callout-color', d.border); el.classList.add('has-border'); }
    if (d.color) el.style.setProperty('--text', d.color);
    const head = (d.title || '').trim() || d.showIcon
      ? h('div', { class: 'callout-head' },
        d.showIcon ? h('span', { class: 'callout-icon' }, d.icon || '!') : null,
        (d.title || '').trim() ? h('span', { class: 'callout-title' }, d.title) : null)
      : null;
    return [head, !richEmpty(d.html) ? rich(d.html) : null];
  },
  palette(d, el, ctx) {
    const colors = d.colors.slice(0, PALETTE_MAX);
    const n = colors.length;
    const split = n <= 5 ? [n] : n === 6 ? [3, 3] : n === 7 ? [3, 4] : [4, 4];
    // 칸 수: 한 줄 최대 개수(최소 4칸) → 4개·5개·8개는 두상 폭에 꽉 맞음
    const cols = Math.max(...split, 4);
    let k = 0;
    const chip = (c) => h('div', { class: 'swatch' },
      h('div', { class: 'chip', style: { background: chipBackground(c) } }),
      (d.showName && c.name) ? h('div', { class: 'sw-name' }, c.name) : null,
      (d.showName && c.usage) ? h('div', { class: 'sw-usage' }, c.usage) : null,
      d.showHex ? h('div', { class: 'sw-hex' }, chipHexText(c)) : null);
    return [title(d.title, d.showTitle, d),
      h('div', { class: `palette shape-${d.shape} align-${d.align || 'start'}`, style: { '--sw': d.swatch + 'px', '--pcols': cols } },
        split.map((cnt) => h('div', { class: 'palette-row' }, colors.slice(k, k += cnt).map(chip))))];
  },
  expressions(d) {
    // 사진(또는 직접 그린 그림)이 있는 칸만 표시 — 빈 칸은 공간째 제거
    const list = d.items.filter((it) => it.assetId).slice(0, EXPR_MAX);
    const grid = h('div', { class: `expr shape-${d.shape || 'round'} fit-${d.fit || 'cover'}`, style: { '--ex': (d.size || 120) + 'px' } },
      list.map((it) => h('figure', { class: 'ex-cell' },
        h('div', { class: 'ex-box', style: d.cellBg ? { background: d.cellBg } : null }, exprImg(it)),
        (d.showName && String(it.name || '').trim()) ? h('figcaption', { class: 'ex-name' }, it.name) : null)));
    return [title(d.title, d.showTitle, d), grid];
  },
  symbols(d) { return [title(d.title, d.showTitle, d), symbolItems(d.items, d.size, d.align, d)]; },
  pairSymbols(d) { return [title(d.title, d.showTitle, d), symbolItems(d.items, d.size, d.align, d)]; },
  relation(d, el, ctx) {
    const calls = [];
    if (d.callAtoB.trim()) calls.push(h('div', { class: 'call' }, h('span', { class: 'call-dir' }, `${ctx.nameA} → ${ctx.nameB}`), h('span', { class: 'call-val' }, d.callAtoB)));
    if (d.callBtoA.trim()) calls.push(h('div', { class: 'call' }, h('span', { class: 'call-dir' }, `${ctx.nameB} → ${ctx.nameA}`), h('span', { class: 'call-val' }, d.callBtoA)));
    const hasDesc = !richEmpty(d.html), hasStory = !richEmpty(d.story);
    return [
      hasDesc ? title(d.title, d.showTitle, d) : null,
      hasDesc ? rich(d.html) : null,
      tagList(d.tags, { shape: 'pill', fill: 'soft' }),
      calls.length ? h('div', { class: 'calls' }, calls) : null,
      hasStory ? title(d.storyTitle || '서사', d.showTitle, d) : null,
      hasStory ? rich(d.story) : null,
    ];
  },
  pairInfo(d, el) {
    el.classList.add('header');
    const fields = d.fields.filter((f) => f.value.trim());
    return [
      d.title.trim() ? h('div', { class: 'pair-title' }, d.title) : null,
      d.subtitle.trim() ? h('div', { class: 'pair-sub' }, d.subtitle) : null,
      tagList(d.keywords, { shape: 'pill', fill: 'soft' }),
      fields.length ? h('div', { class: 'pair-fields' }, fields.map((f) => h('span', { class: 'pf' }, f.label ? h('b', {}, f.label + ' ') : null, f.value))) : null,
    ];
  },
  custom(d, el) {
    el.classList.add('custom-' + d.kind);
    if (d.fill) el.style.setProperty('--fill', d.fill);
    switch (d.kind) {
      case 'heading': return [rich(d.html, 'rt heading')];
      case 'divider': return [h('div', { class: 'divider-line' })];
      case 'shape': return [h('div', { class: 'shape-box shape-' + (d.shape || 'rect') })];
      case 'deco': return [h('div', { class: 'deco' }, d.html ? h('span', {}, d.html.replace(/<[^>]+>/g, '')) : '✦ ✧ ✦')];
      default: return [rich(d.html)];
    }
  },
};

// 모듈 → 블록 요소
export function renderBlock(project, regionKey, module, ctx = {}) {
  const el = h('div', { class: `sb sb-${module.type} side-${regionKey}`, dataset: { moduleId: module.id } });
  applyVars(el, styleVars(project, regionKey, module));
  if (project.design.highlightRound !== false) el.classList.add('hl-round');
  const sc = module.layout?.scale || 1;
  if (sc !== 1) el.style.setProperty('--fs', (parseFloat(el.style.getPropertyValue('--fs')) * sc) + 'px');
  const fn = RENDERERS[module.type];
  if (fn) el.append(...[fn(module.data, el, { ...ctx, project })].flat(Infinity).filter(Boolean));
  return el;
}

export const PALETTE_MAX = 8;
export const EXPR_MAX = 12;
// 색 칸 채우기 방식: 단색 / 그라데이션 / 대각선 반반 / 위아래 반반 / 좌우 반반
export const CHIP_MODES = [['solid', '단색'], ['gradient', '그라데이션'], ['diag', '대각선 반반'], ['halfH', '위·아래 반반'], ['halfV', '좌·우 반반']];
export function chipBackground(c) {
  const a = c.hex, b = c.hex2 || c.hex;
  switch (c.mode) {
    case 'gradient': return `linear-gradient(${c.angle ?? 180}deg, ${a}, ${b})`;
    case 'diag': return `linear-gradient(135deg, ${a} 50%, ${b} 50%)`;
    case 'halfH': return `linear-gradient(180deg, ${a} 50%, ${b} 50%)`;
    case 'halfV': return `linear-gradient(90deg, ${a} 50%, ${b} 50%)`;
    default: return a;
  }
}
export const chipHexText = (c) => (c.mode && c.mode !== 'solid' && c.hex2 ? `${c.hex.toUpperCase()} / ${c.hex2.toUpperCase()}` : c.hex.toUpperCase());
export const isBlockType = (t) => t in RENDERERS;
