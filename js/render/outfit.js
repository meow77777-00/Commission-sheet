// 아래 섹션: 의상 디테일 · 문신 보드
// 보드 = 제목(+A/B 표시) / 보기 줄(앞·옆·뒤 사진, 높이 맞춤) + 번호 표시(네모·핀) / 확대 카드 / 메모
// 번호는 보드 안에서 보기 순서 → 표시 순서대로 1, 2, 3…  (앞·뒤를 넘어 이어짐)
import { h } from '../util.js';
import { assetUrl } from '../core/assets.js';
import { sanitizeHtml } from '../editors/sanitize.js';

export const OD_DEFAULT_COLOR = '#e24b4a';

export const newBoard = (uid) => ({ id: uid('ob'), title: '', who: '', color: null, views: [], marks: [], note: '', cards: 'rows', cardsAt: 'side', cardsV: 2, cardsW: null, viewH: 760, thumb: 5.5 });
export const cardsWidthOf = (b) => b.cardsW || (b.cards === 'grid' ? 22 : b.cards === 'list' ? 15 : 24); // em

// 사진 줄 (최대 3줄). view.row = 0,1,2 / board.rowScale[r] = 그 줄 사진 높이 비율 (기본: 1줄 100%, 나머지 60%)
export const MAX_ROWS = 3;
export const rowOf = (v) => Math.max(0, Math.min(MAX_ROWS - 1, v.row || 0));
export const rowScaleOf = (board, r) => (board.rowScale && board.rowScale[r] != null ? board.rowScale[r] : r === 0 ? 1 : 0.6);
export const rowCountOf = (board) => Math.max(1, Math.min(MAX_ROWS, board.rowCount || 1, MAX_ROWS), ...board.views.map((v) => rowOf(v) + 1));
// 줄 순서 → 줄 안 순서로 정렬한 사진들
export const viewsInOrder = (board) => board.views.map((v, i) => ({ v, i })).sort((a, b) => rowOf(a.v) - rowOf(b.v) || a.i - b.i).map((x) => x.v);

// 보드의 표시를 번호 순서대로 (사진 순서(줄→줄 안) → 그 사진 안 표시 순서)
export function orderedMarks(board) {
  const vIdx = new Map(viewsInOrder(board).map((v, i) => [v.id, i]));
  return board.marks.filter((m) => vIdx.has(m.view)).map((m, i) => ({ m, i })).sort((a, b) => vIdx.get(a.m.view) - vIdx.get(b.m.view) || a.i - b.i).map((x) => x.m);
}

const metaOf = (project, id) => project?.assets?.[id] || null;
// 줄마다 사진 칸 비율: 'orig'(원본) | '2:3' | '3:4' | '1:1' (board.rowRatio[r])
export const RATIOS = { '2:3': 2 / 3, '3:4': 3 / 4, '1:1': 1 };
export const rowRatioOf = (board, r) => (board.rowRatio && board.rowRatio[r]) || 'orig';
// 사진이 실제로 보이는 영역(원본 이미지 기준 0~1)과 가로세로비. 줄 비율이 정해져 있으면 (자른 영역의) 가운데를 그 비율로 맞춤
export function regionOf(project, board, view) {
  const mt = metaOf(project, view.assetId);
  const base = view.crop && view.crop.w > 0 ? view.crop : { x: 0, y: 0, w: 1, h: 1 };
  const B = RATIOS[rowRatioOf(board, rowOf(view))];
  if (!mt || !mt.w || !mt.h) return { region: base, a: B || 0.7, full: !B && !(view.crop && view.crop.w > 0) };
  if (B) return { region: cropToBox(base, mt, B), a: B, full: false };
  return { region: base, a: (base.w * mt.w) / (base.h * mt.h), full: !(view.crop && view.crop.w > 0) };
}
// 사진 칸 안 이미지 (보이는 영역만)
export function viewImg(project, board, view, extra = {}) {
  const { region, full } = regionOf(project, board, view);
  return full ? h('img', { src: assetUrl(view.assetId), alt: '', ...extra }) : croppedImg(view.assetId, region);
}

// 이미지의 (x,y,w,h 비율) 영역을 box 비율(B)에 맞게 가운데 기준으로 잘라 상자를 꽉 채움
export function cropToBox(crop, meta, B) {
  let { x, y, w, h: hh } = crop;
  const W = meta?.w || 1, H = meta?.h || 1;
  const C = (w * W) / (hh * H);
  if (C > B) { const nw = (hh * H * B) / W; x += (w - nw) / 2; w = nw; }
  else if (C < B) { const nh = (w * W) / (B * H); y += (hh - nh) / 2; hh = nh; }
  return { x, y, w, h: hh };
}
export function croppedImg(assetId, c) {
  const img = h('img', { src: assetUrl(assetId), alt: '', class: 'crop-img' });
  Object.assign(img.style, { position: 'absolute', width: 100 / c.w + '%', height: 100 / c.h + '%', left: -c.x / c.w * 100 + '%', top: -c.y / c.h * 100 + '%', maxWidth: 'none' });
  return img;
}

// 보기 사진 안의 표시 영역을 원본 이미지 기준 비율로 (보이는 영역 안에서)
function markToImage(project, board, view, m) {
  const c = regionOf(project, board, view).region;
  return { x: c.x + m.x * c.w, y: c.y + m.y * c.h, w: (m.w || 0) * c.w, h: (m.h || 0) * c.h };
}

// 확대 카드 사진 정보: 따로 올린 사진 > 네모 영역 자동 확대 > 없음.  a = 가로세로비
function thumbInfo(project, board, view, m) {
  let src = null, region = null;
  if (m.assetId) { src = m.assetId; region = m.crop && m.crop.w > 0 ? m.crop : { x: 0, y: 0, w: 1, h: 1 }; }
  else if (m.kind === 'box' && view?.assetId && m.w > 0.002 && m.h > 0.002) { src = view.assetId; region = markToImage(project, board, view, m); }
  if (!src) return null;
  const meta = metaOf(project, src);
  const a = meta?.w ? (region.w * meta.w) / (region.h * meta.h) : 1;
  return { src, region, meta, a: Math.max(0.12, Math.min(8, a)) };
}
function thumbBox(info, wEm, hEm) {
  const box = h('div', { class: 'od-thumb', style: { width: wEm + 'em', height: hEm + 'em' } });
  box.append(croppedImg(info.src, cropToBox(info.region, info.meta, wEm / hEm)));
  return box;
}

// ---- 줄 맞춤 배치: 같은 줄 카드는 사진 높이를 맞추고 폭은 비율대로, 줄을 꽉 채움 ----
// 단위는 모두 em(블록 글자 크기). 카드 글은 사진 아래.
const TITLE_EM = 1.25, DESC_EM = 0.95, CAP_GAP = 0.35, ROW_GAP = 0.7, COL_GAP = 0.6;
const textW = (s, em) => [...String(s || '')].reduce((t, ch) => t + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.56), 0) * em;
function captionH(it, w) {
  let hh = 0;
  if (it.title) hh += Math.ceil(textW(it.title, TITLE_EM) / Math.max(1, w) - 1e-6) * TITLE_EM * 1.25;
  if (it.desc) hh += Math.ceil(textW(it.desc, DESC_EM) / Math.max(1, w) - 1e-6) * DESC_EM * 1.4 + (it.title ? 0.1 : 0);
  return hh ? hh + CAP_GAP : 0;
}
// 높이 h일 때 카드 폭 (글자가 너무 좁게 꺾이지 않도록 최소 폭)
const cardW = (it, hh) => Math.max(it.info ? it.info.a * hh : 0, it.tmin);
function solveRow(row, W, hMax) {
  const gaps = COL_GAP * (row.length - 1);
  const total = (hh) => row.reduce((t, it) => t + cardW(it, hh), 0) + gaps;
  if (total(hMax) <= W) return hMax;
  let lo = 0.05, hi = hMax;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (total(mid) <= W) lo = mid; else hi = mid; }
  return lo;
}
function packRows(items, W, H, cap = Infinity) {
  H = Math.min(H, cap);
  const rows = [];
  let cur = [], curW = 0;
  const flush = (last) => {
    if (!cur.length) return;
    // 마지막 줄은 기본 높이 이상으로 늘리지 않음, 다른 줄은 1.3배까지 늘려 채움 (줄 높이가 너무 들쭉날쭉하지 않게)
    // 카드마다 상한(원본 사진이 있는 줄 높이 기준)이 있으면 그 줄 전체가 그 안에서
    const itemCap = Math.min(...cur.map((it) => it.hmax || Infinity));
    const hh = solveRow(cur, W, Math.min(last ? H : Math.min(H * 1.3, cap), itemCap));
    rows.push({ h: hh, items: cur.map((it) => ({ it, w: cardW(it, hh) })) });
    cur = []; curW = 0;
  };
  items.forEach((it, i) => {
    if (it.big) {
      flush(false);
      // 크게: 혼자 한 줄 (사진이 아주 길쭉하면 높이를 제한)
      const hh = Math.min(it.info ? W / it.info.a : H, H * 1.8, cap * 1.5, (it.hmax || Infinity) * 1.5);
      rows.push({ h: hh, items: [{ it, w: Math.min(W, cardW(it, hh)) }] });
      return;
    }
    const b = cardW(it, H);
    if (cur.length && curW + COL_GAP + b > W) flush(false);
    cur.push(it); curW += (cur.length > 1 ? COL_GAP : 0) + b;
    if (i === items.length - 1) flush(true);
  });
  flush(true);
  let total = 0;
  for (const r of rows) { r.cap = Math.max(0, ...r.items.map((x) => captionH(x.it, x.w))); total += r.h + r.cap; }
  total += ROW_GAP * Math.max(0, rows.length - 1);
  return { rows, total };
}
// 카드 전체가 목표 높이 안에 들어가는 가장 큰 기본 줄 높이를 찾음
// cap: 확대 사진 줄 높이 상한 (원본 사진보다 커 보이지 않게)
function fitRows(items, W, target, cap = Infinity) {
  let lo = Math.min(2.5, cap), hi = Math.max(lo + 0.1, Math.min(target, cap));
  if (packRows(items, W, lo, cap).total > target) return packRows(items, W, lo, cap);
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (packRows(items, W, mid, cap).total <= target) lo = mid; else hi = mid; }
  return packRows(items, W, lo, cap);
}

// 확대 카드 사진: 따로 올린 사진 > 네모 영역 자동 확대 > 없음
function cardThumb(project, board, view, m, mode) {
  let src = null, region = null;
  if (m.assetId) { src = m.assetId; region = m.crop && m.crop.w > 0 ? m.crop : { x: 0, y: 0, w: 1, h: 1 }; }
  else if (m.kind === 'box' && view?.assetId && m.w > 0.002 && m.h > 0.002) { src = view.assetId; region = markToImage(project, board, view, m); }
  if (!src) return null;
  const meta = metaOf(project, src);
  const C = meta?.w ? (region.w * meta.w) / (region.h * meta.h) : 1;
  const box = h('div', { class: 'od-thumb' });
  const k = Math.max(0.5, Math.min(3, m.zoom || 1)); // 표시마다 확대 사진 크기 배율
  let B;
  if (mode === 'grid') {
    B = Math.max(0.6, Math.min(2.4, C));
    box.style.aspectRatio = String(B);
    if (k < 1) Object.assign(box.style, { width: k * 100 + '%', margin: '0 auto' });
  } else {
    // 목록: 높이 기준(em), 너무 길쭉하면 폭·높이 한도 안에서 맞춤
    const H0 = (board.thumb || 5.5) * k;
    let w = C * H0, hh = H0;
    if (w > H0 * 2.6) { w = H0 * 2.6; hh = w / C; if (hh < H0 * 0.55) hh = H0 * 0.55; }
    if (w < H0 * 0.5) { w = H0 * 0.5; hh = Math.min(w / C, H0 * 2); }
    B = w / hh;
    Object.assign(box.style, { width: w + 'em', height: hh + 'em' });
    box.dataset.w = w;
  }
  box.append(croppedImg(src, cropToBox(region, meta, B)));
  return box;
}

// 카드 칸 폭: 설정값, 단 목록에서 확대 사진을 키우면 사진 + 글 자리만큼 넓어짐 (단위 em, 카드 글자 크기 기준)
function cardsColumnWidth(board, mode, cards) {
  const base = cardsWidthOf(board);
  if (mode !== 'list') return base;
  const maxThumb = Math.max(0, ...cards.map((c) => parseFloat(c.querySelector('.od-thumb')?.dataset.w || 0)));
  return Math.max(base, maxThumb + 7);
}

// 사진 줄 배치 계산 (단위 em). 줄마다 높이 = viewH × 줄 비율 × s, 가장 넓은 줄이 폭을 정하고 자리가 모자라면 모두 같은 비율(s)로 줄임
const VGAP = 0.5, VROWGAP = 0.6, VLABEL = 1.4, VDESC = 2.4;
function viewRows(project, board, fs) {
  const views = viewsInOrder(board).filter((v) => v.assetId);
  const byRow = new Map();
  for (const v of views) { const r = rowOf(v); if (!byRow.has(r)) byRow.set(r, []); byRow.get(r).push(v); }
  const viewH0 = (board.viewH || 760) / fs;
  const rows = [...byRow.entries()].sort((a, b) => a[0] - b[0]).map(([r, vs]) => {
    const as = vs.map((v) => regionOf(project, board, v).a);
    const labels = vs.some((v) => String(v.label || '').trim()), descs = vs.some((v) => String(v.desc || '').trim());
    // 사진 아래 글 높이(em): 이름 한 줄 + 설명(최대 2줄)
    return { r, views: vs, as, asum: as.reduce((t, x) => t + x, 0) || 1, n: vs.length, scale: rowScaleOf(board, r), labels: labels || descs, capH: (labels ? VLABEL : 0) + (descs ? VDESC : 0) + (labels || descs ? 0 : 0), hasLabel: labels, hasDesc: descs };
  });
  const natW = (row) => row.scale * viewH0 * row.asum + (row.n - 1) * VGAP;
  const desW = rows.length ? Math.max(...rows.map(natW)) : 0;
  const sOf = (w) => Math.min(1, ...rows.map((row) => Math.max(0.05, (w - (row.n - 1) * VGAP) / (row.scale * viewH0 * row.asum))));
  const hOf = (row, w) => row.scale * viewH0 * sOf(w);
  const colH = (w) => rows.reduce((t, row) => t + hOf(row, w) + row.capH, 0) + VROWGAP * Math.max(0, rows.length - 1);
  const mainH = (w) => Math.max(1, ...rows.map((row) => hOf(row, w)));
  return { views, rows, desW, hOf, colH, mainH, labels: rows.some((r) => r.labels) };
}

// '누구의 것' 표시: who = 캐릭터 키(A·B·추가한 캐릭터). 굵은 글자 = 캐릭터 순서의 알파벳(A, B, C…), 그 뒤 이름
function whoBadge(project, who) {
  const keys = project?.chars?.length ? project.chars : ['A', 'B'];
  const i = keys.indexOf(who);
  const r = project?.regions?.[who];
  if (!who || i < 0 || !r) return null;
  const prof = r.modules.find((m) => m.type === 'profile');
  const nm = prof?.data.fields.find((f) => f.label === '이름' && String(f.value || '').trim())?.value.trim();
  const acc = r.design?.accent || (i === 0 ? '#5b7fb8' : '#d77a96');
  return h('span', { class: 'od-who', style: { '--who': acc } }, h('b', {}, String.fromCharCode(65 + i)), nm ? ' ' + nm : '');
}

function renderBoard(project, d, board, ctx = {}) {
  const color = board.color || d.markColor || OD_DEFAULT_COLOR;
  const marks = orderedMarks(board);
  const num = new Map(marks.map((m, i) => [m.id, i + 1]));
  const fs = parseFloat(ctx.el?.style.getPropertyValue('--fs')) || 27;
  const VR = viewRows(project, board, fs);
  const views = VR.views;

  // 사진 줄들: 줄마다 사진 높이를 맞추고(폭 ∝ 가로세로비). 폭 w(em)가 정해진 뒤에 만듦
  const buildViews = (w) => h('div', { class: 'od-views', style: { width: w + 'em', flex: 'none' } }, VR.rows.map((row) => {
    const hh = VR.hOf(row, w);
    return h('div', { class: 'od-vrow' }, row.views.map((v, i) => {
      const a = row.as[i];
      const img = viewImg(project, board, v);
      const pic = h('div', { class: 'od-pic', style: { width: a * hh + 'em', height: hh + 'em' } }, img);
      const over = h('div', { class: 'od-marks png-over' });
      for (const m of marks.filter((x) => x.view === v.id)) {
        const n = num.get(m.id);
        if (m.kind === 'box') {
          over.append(h('div', { class: 'od-box', style: { left: m.x * 100 + '%', top: m.y * 100 + '%', width: m.w * 100 + '%', height: m.h * 100 + '%' } },
            h('span', { class: 'od-num' }, String(n))));
        } else {
          over.append(h('div', { class: 'od-pin', style: { left: m.x * 100 + '%', top: m.y * 100 + '%' } }, h('span', { class: 'od-num' }, String(n))));
        }
      }
      return h('figure', { class: 'od-view', style: { width: a * hh + 'em', flex: 'none' } },
        h('div', { class: 'od-picwrap' }, pic, over),
        row.labels ? h('figcaption', { class: 'od-vcap' },
          row.hasLabel ? h('div', { class: 'od-vlabel' }, String(v.label || '').trim() || '\u00a0') : null,
          row.hasDesc ? h('div', { class: 'od-vdesc' }, String(v.desc || '').trim() || '\u00a0') : null) : null);
    }));
  }));

  const mode = board.cards === 'grid' ? 'grid' : board.cards === 'list' ? 'list' : 'rows';
  const below = board.cardsAt === 'below';
  const vById = new Map(board.views.map((v) => [v.id, v]));
  const hasViews = views.length > 0;
  // 이 보드가 쓸 수 있는 폭(em). 사진이 먼저 자리를 갖고, 확대 카드는 남는 자리 안에서
  const avail = ctx.boardAvail || 999;
  const viewsWdes = VR.desW;
  let viewsW = Math.min(viewsWdes, avail);
  let cardsEl = null, cardsH = null;

  if (mode === 'rows') {
    const items = marks.map((m) => {
      const info = thumbInfo(project, board, vById.get(m.view), m);
      const t = String(m.title || '').trim(), ds = String(m.desc || '').trim();
      if (!info && !t && !ds) return null;
      // 글이 있으면 최소 폭 (짧은 한자 문구 한 줄 정도는 들어가게)
      const tmin = (t || ds) ? Math.min(Math.max(textW(t, TITLE_EM), textW(ds, DESC_EM)) + 0.2, info ? 4.6 : 9) : 0;
      return { m, info, title: t, desc: ds, tmin: info ? tmin : Math.max(tmin, 4), big: (m.zoom || 1) >= 1.5 };
    }).filter(Boolean);
    // 네모 자동 확대는 그 원본 사진이 있는 줄 높이의 60%까지 (작은 줄의 사진이 확대 카드에서 원본보다 커 보이지 않게)
    const rowOfView = new Map(VR.rows.flatMap((row) => row.views.map((v) => [v.id, row])));
    const setItemCaps = (w) => { for (const it of items) { const row = !it.m.assetId && rowOfView.get(it.m.view); it.hmax = row ? VR.hOf(row, w) * 0.6 : null; } };
    if (items.length) {
      let pack, W;
      if (below || !hasViews) {
        // 사진 아래(또는 사진 없음): 사진 줄 폭에 맞춰, 줄 높이는 설정값 (원본 사진 높이의 60%까지)
        W = Math.min(avail, Math.max(viewsW, board.cardsW || 24));
        const cap = hasViews ? VR.mainH(viewsW) * 0.6 : Infinity;
        setItemCaps(viewsW);
        pack = packRows(items, W, (board.thumb || 5.5) * 1.5, cap);
      } else {
        // 사진 옆: 카드 칸은 사진 줄보다 넓지 않게, 보드 폭의 45% 안에서
        const userW = board.cardsW;
        W = Math.min(userW || 24, Math.max(10, viewsWdes), avail * (userW ? 0.6 : 0.45));
        viewsW = Math.min(viewsWdes, avail - W - 1);
        const cap = VR.mainH(viewsW) * 0.55; // 확대 사진 한 줄은 (가장 큰) 원본 사진 높이의 55%까지
        setItemCaps(viewsW);
        const target = VR.colH(viewsW); // 사진 줄 전체 높이 안에
        const Wlim = Math.min(avail - viewsW - 1, Math.max(10, viewsW), 40);
        pack = fitRows(items, W, target, cap);
        const minH = (pk) => Math.min(...pk.rows.filter((r) => !(r.items.length === 1 && r.items[0].it.big)).map((r) => r.h), 99);
        // 카드가 너무 작으면, 넓혀서 실제로 커질 때만 칸을 넓힘
        while (minH(pack) < 4.2 && W + 2 <= Wlim) {
          const next = fitRows(items, W + 2, target, cap);
          if (minH(next) <= minH(pack) + 0.05) break;
          W += 2; pack = next;
        }
        // 사진 높이에 비해 카드가 많이 짧으면 조금 넓혀 키움 (칸 폭을 직접 정했으면 그대로)
        if (!userW) while (pack.total < target * 0.7 && W + 2 <= Wlim) {
          const next = fitRows(items, W + 2, target, cap);
          if (next.total <= pack.total + 0.05) break;
          W += 2; pack = next;
        }
      }
      cardsH = pack.total;
      cardsEl = h('div', { class: 'od-cards rows', style: { width: W + 'em' } }, pack.rows.map((r) => h('div', { class: 'od-crow' + (r.items.length === 1 && r.items[0].it.big ? ' big' : '') },
        r.items.map(({ it, w }) => {
          const n = String(num.get(it.m.id));
          const tw = Math.min(it.info ? it.info.a * r.h : 0, w), th = it.info ? tw / it.info.a : 0;
          return h('div', { class: 'od-card', style: { width: w + 'em' } },
            it.info ? h('div', { class: 'od-thumbwrap' }, thumbBox(it.info, tw, th), h('span', { class: 'od-num od-cnum png-over' }, n)) : h('span', { class: 'od-num od-cnum solo' }, n),
            (it.title || it.desc) ? h('div', { class: 'od-ctext' }, it.title ? h('div', { class: 'od-ctitle' }, it.title) : null, it.desc ? h('div', { class: 'od-cdesc' }, it.desc) : null) : null);
        }))));
    }
  } else {
    const cards = marks.map((m) => {
      const th = cardThumb(project, board, vById.get(m.view), m, mode);
      const t = String(m.title || '').trim(), ds = String(m.desc || '').trim();
      if (!th && !t && !ds) return null;
      return h('div', { class: 'od-card' + (mode === 'grid' && (m.zoom || 1) >= 1.5 ? ' wide' : '') },
        th ? h('div', { class: 'od-thumbwrap' }, th, h('span', { class: 'od-num od-cnum png-over' }, String(num.get(m.id)))) : h('span', { class: 'od-num od-cnum solo' }, String(num.get(m.id))),
        (t || ds) ? h('div', { class: 'od-ctext' }, t ? h('div', { class: 'od-ctitle' }, t) : null, ds ? h('div', { class: 'od-cdesc' }, ds) : null) : null);
    }).filter(Boolean);
    if (cards.length) {
      const cw = below ? null : Math.min(cardsColumnWidth(board, mode, cards), avail * 0.5);
      if (!below && hasViews) viewsW = Math.min(viewsWdes, avail - cw - 1);
      cardsEl = h('div', { class: `od-cards ${mode}`, style: { width: below ? Math.max(viewsW, 20) + 'em' : cw + 'em' } }, cards);
    }
  }
  const viewsEl = hasViews ? buildViews(viewsW) : null;

  const hasCards = !!cardsEl;
  const title = String(board.title || '').trim();
  const badge = whoBadge(ctx.real || project, board.who); // 실제 프로젝트 기준(자리 A/B가 아닌 진짜 캐릭터)
  const noteHtml = sanitizeHtml(board.note || '');
  const hasNote = noteHtml.replace(/<[^>]*>/g, '').trim().length > 0;
  const noteEl = hasNote ? h('div', { class: 'rt od-note', html: noteHtml }) : null;

  // 메모 위치: 'top' = 제목 바로 아래(사진 위) / 그 밖(아래) = 사진 옆에 카드가 있으면 더 짧은 쪽 칸 아래로(빈자리를 채움), 아니면 맨 아래
  const noteTop = board.notePos === 'top' ? noteEl : null;
  let body, noteBottom = noteTop ? null : noteEl;
  if (noteTop) noteTop.classList.add('top');
  if (hasViews && hasCards && !below && !noteTop) {
    const viewsH = VR.colH(viewsW);
    const underCards = cardsH != null ? cardsH < viewsH - 0.5 : true;
    const colL = h('div', { class: 'od-col', style: { width: viewsW + 'em' } }, viewsEl, noteEl && !underCards ? noteEl : null);
    const colR = h('div', { class: 'od-col', style: { width: cardsEl.style.width } }, cardsEl, noteEl && underCards ? noteEl : null);
    noteBottom = null;
    body = h('div', { class: 'od-body' }, colL, colR);
  } else {
    body = h('div', { class: 'od-body' + (hasViews && hasCards ? '' : ' single') + (below ? ' below' : '') }, hasViews ? viewsEl : null, cardsEl);
  }

  return h('div', { class: 'od-board', style: { '--odc': color, '--odh': (board.viewH || 760) + 'px' } },
    (title || badge) ? h('div', { class: 'od-head' }, title ? h('span', { class: 'od-btitle' }, title) : null, badge) : null,
    noteTop,
    (hasViews || hasCards) ? body : null,
    noteBottom);
}

export function renderOutfitDetail(d, ctx = {}) {
  const project = ctx.project;
  const boards = d.boards.filter((b) => !b.hidden).filter((b) => b.views.some((v) => v.assetId) || b.marks.length || (b.title || '').trim() || (b.note || '').replace(/<[^>]*>/g, '').trim());
  const out = [];
  if (d.showTitle && String(d.title || '').trim()) out.push(h('div', { class: 'od-title' }, d.title));
  // 보드마다 쓸 수 있는 폭(em): 각 보드가 원하는 폭(사진 줄 + 카드 칸) 비율대로 섹션 폭을 나눔
  const fs = parseFloat(ctx.el?.style.getPropertyValue('--fs')) || 27;
  const PAD = 2.2, GAP = 1.2;
  const want = boards.map((b) => {
    const vw = viewRows(project, b, fs).desW;
    const hasMarks = b.marks.length > 0;
    if (!vw) return 24 + PAD;
    if (!hasMarks) return vw + PAD;
    if (b.cardsAt === 'below') return Math.max(vw, 20) + PAD;
    return vw + Math.min(b.cardsW || 24, Math.max(10, vw)) + 1 + PAD;
  });
  const full = ctx.sectionW ? ctx.sectionW / fs : Infinity;
  // 한 줄에 하나씩: 보드마다 섹션 폭 전체를 씀 (사진 최대 높이를 키우면 그만큼 크게)
  if (d.boardLayout === 'stack') {
    out.push(h('div', { class: 'od-boards stack' }, boards.map((b, i) => renderBoard(project, d, b, { ...ctx, boardAvail: Math.max(12, Math.min(want[i], full) - PAD) }))));
    return out;
  }
  // 가로로 나란히: 줄로 나눔 — '한 줄에 N개'(boardsPerRow), 보드의 '한 줄 다 쓰기'(full = 혼자 한 줄, 섹션 폭 전체까지), '이 보드부터 다음 줄로'(breakBefore)
  // 줄마다 원하는 폭 비율대로 섹션 폭을 나눔 (줄이 하나면 예전과 똑같은 모양)
  const per = d.boardsPerRow > 0 ? d.boardsPerRow : Infinity;
  const rows = [];
  let cur = [];
  boards.forEach((b, i) => {
    if (b.full) { if (cur.length) rows.push(cur); rows.push([i]); cur = []; return; }
    if (cur.length && (b.breakBefore || cur.length >= per)) { rows.push(cur); cur = []; }
    cur.push(i);
  });
  if (cur.length) rows.push(cur);
  const rowEl = (idx) => {
    const solo = idx.length === 1 && boards[idx[0]].full;
    const total = idx.reduce((t, i) => t + want[i], 0);
    const room = full - GAP * Math.max(0, idx.length - 1);
    const k = Math.min(1, room / Math.max(1, total));
    return h('div', { class: 'od-boards' + (solo ? ' full' : ''), style: { '--nb': idx.length } }, idx.map((i) => renderBoard(project, d, boards[i], { ...ctx, boardAvail: Math.max(12, (solo ? (Number.isFinite(full) ? full : want[i]) : want[i] * k) - PAD) })));
  };
  if (rows.length <= 1) out.push(rowEl(rows[0] || []));
  else out.push(h('div', { class: 'od-rows' }, rows.map(rowEl)));
  return out;
}
