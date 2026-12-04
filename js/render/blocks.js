// 외관표 텍스트·정보 블록 렌더러 (측정과 최종 출력에 같은 요소를 사용)
import { h, richEmpty } from '../util.js';
import { sanitizeHtml } from '../editors/sanitize.js';
import { styleVars, applyVars } from './style.js';
import { assetUrl } from '../core/assets.js';

const rich = (html, cls = 'rt') => h('div', { class: cls, html: sanitizeHtml(html) });

function title(text, show = true) {
  if (!show || !String(text || '').trim()) return null;
  return h('div', { class: 'sb-title' }, h('span', {}, text));
}

function tagList(tags, opts = {}) {
  const list = tags.filter((t) => String(t.text || '').trim());
  if (!list.length) return null;
  return h('div', { class: `tags shape-${opts.shape || 'pill'} fill-${opts.fill || 'soft'}` },
    list.map((t) => {
      const el = h('span', { class: 'tag' }, (opts.prefix ?? '#') + t.text);
      const c = t.color || opts.color;
      if (c) el.style.setProperty('--tag', c);
      return el;
    }));
}

function symbolItems(items, size, align = 'start') {
  return h('div', { class: 'symbols align-' + align, style: { '--sym': size + 'px' } },
    items.map((it) => {
      let visual;
      if (it.kind === 'image' && it.assetId) visual = h('img', { class: 'sym-img', src: assetUrl(it.assetId), alt: '' });
      else if (it.kind === 'text') visual = h('div', { class: 'sym-text' }, it.value || '');
      else visual = h('div', { class: 'sym-emoji' }, it.value || '✦');
      const s = it.size ? it.size : null;
      const fig = h('figure', { class: 'sym' }, visual,
        it.name ? h('figcaption', { class: 'sym-name' }, it.name) : null,
        it.desc ? h('div', { class: 'sym-desc' }, it.desc) : null);
      if (s) fig.style.setProperty('--sym', s + 'px');
      return fig;
    }));
}

const RENDERERS = {
  profile(d, el) {
    const rows = d.fields.filter((f) => String(f.value || '').trim());
    if (d.display === 'inline') {
      // 한 줄 요약형: '이름'이 들어간 항목은 큰 이름 줄, 나머지는 값만 ' | '로 연결
      el.classList.add('profile-inline');
      const orig = rows.filter((f) => /원어|원문|original|native/i.test(f.label));
      const names = rows.filter((f) => !orig.includes(f) && /이름|name/i.test(f.label));
      const rest = rows.filter((f) => !names.includes(f) && !orig.includes(f));
      return [title(d.title, d.showTitle),
        orig.length ? h('div', { class: 'pf-orig' }, orig.map((f, i) => [i ? h('span', { class: 'pf-sep' }, '|') : null, h('span', {}, f.value)])) : null,
        names.length ? h('div', { class: 'pf-name' }, names.map((f, i) => [i ? h('span', { class: 'pf-sep' }, '|') : null, h('span', {}, f.value)])) : null,
        rest.length ? h('div', { class: 'pf-line' }, rest.map((f, i) => [i ? h('span', { class: 'pf-sep' }, '|') : null, h('span', {}, f.value)])) : null];
    }
    return [title(d.title, d.showTitle),
      h('dl', { class: 'profile' }, rows.map((f) => [h('dt', {}, f.label || ''), h('dd', {}, f.value)]))];
  },
  personality(d) {
    return [title(d.title, d.showTitle),
      !richEmpty(d.html) ? rich(d.html) : null,
      tagList(d.tags, { shape: d.tagShape, fill: d.tagFill, color: d.tagColor })];
  },
  appearance(d) {
    return [title(d.title, d.showTitle), rich(d.html)];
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
    const cols = Math.max(...split);
    let k = 0;
    const chip = (c) => h('div', { class: 'swatch' },
      h('div', { class: 'chip', style: { background: c.hex } }),
      (d.showName && c.name) ? h('div', { class: 'sw-name' }, c.name) : null,
      (d.showName && c.usage) ? h('div', { class: 'sw-usage' }, c.usage) : null,
      d.showHex ? h('div', { class: 'sw-hex' }, c.hex.toUpperCase()) : null);
    return [title(d.title, d.showTitle),
      h('div', { class: `palette shape-${d.shape} align-${d.align || 'start'}`, style: { '--sw': d.swatch + 'px', '--pcols': cols } },
        split.map((cnt) => h('div', { class: 'palette-row' }, colors.slice(k, k += cnt).map(chip))))];
  },
  symbols(d) { return [title(d.title, d.showTitle), symbolItems(d.items, d.size, d.align)]; },
  pairSymbols(d) { return [title(d.title, d.showTitle), symbolItems(d.items, d.size, d.align)]; },
  relation(d, el, ctx) {
    const calls = [];
    if (d.callAtoB.trim()) calls.push(h('div', { class: 'call' }, h('span', { class: 'call-dir' }, `${ctx.nameA} → ${ctx.nameB}`), h('span', { class: 'call-val' }, d.callAtoB)));
    if (d.callBtoA.trim()) calls.push(h('div', { class: 'call' }, h('span', { class: 'call-dir' }, `${ctx.nameB} → ${ctx.nameA}`), h('span', { class: 'call-val' }, d.callBtoA)));
    const hasDesc = !richEmpty(d.html), hasStory = !richEmpty(d.story);
    return [
      hasDesc ? title(d.title, d.showTitle) : null,
      hasDesc ? rich(d.html) : null,
      tagList(d.tags, { shape: 'pill', fill: 'soft' }),
      calls.length ? h('div', { class: 'calls' }, calls) : null,
      hasStory ? title(d.storyTitle || '서사', d.showTitle) : null,
      hasStory ? rich(d.story) : null,
    ];
  },
  pairInfo(d, el) {
    el.classList.add('header');
    const fields = d.fields.filter((f) => f.value.trim());
    return [
      d.title.trim() ? h('div', { class: 'pair-title' }, d.title) : null,
      d.subtitle.trim() ? h('div', { class: 'pair-sub' }, d.subtitle) : null,
      tagList(d.keywords, { shape: 'pill', fill: 'line' }),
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
  const sc = module.layout?.scale || 1;
  if (sc !== 1) el.style.setProperty('--fs', (parseFloat(el.style.getPropertyValue('--fs')) * sc) + 'px');
  const fn = RENDERERS[module.type];
  if (fn) el.append(...[fn(module.data, el, ctx)].flat(Infinity).filter(Boolean));
  return el;
}

export const PALETTE_MAX = 8;
export const isBlockType = (t) => t in RENDERERS;
