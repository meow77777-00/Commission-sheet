// 동적 레이아웃 엔진
// 프로젝트 상태(활성 모듈, 이미지 비율, 텍스트 분량, 우선순위, 사용자 지정)를 받아
// 절대 좌표 노드 목록(Scene)을 계산한다. 조합별 고정 템플릿은 없다.
import { MODULE_TYPES, moduleHasContent, placementOf, visibleChars, arrangeOf, charName } from '../core/schema.js';
import { renderBlock } from '../render/blocks.js';
import { measureBlock, measureContentSpan } from './measure.js';
import { clamp } from '../util.js';
import { effectiveCrop } from '../core/assets.js';

const INFO_MIN_W = 540;      // 정보 블록 최소 폭 (가독성)
const CENTER_INFO_MIN_W = 600;
const COL_MIN_W = 440;       // 2단 분할 시 단 최소 폭
const TEXT_MIN_W = 260;      // 글 블록을 놓을 수 있는 최소 폭
const TOP_TEXT_MIN_W = 520;  // 상단 줄 글 블록 최소 폭 (이름 줄이 한 줄에 들어가도록)

export function imageAspect(project, image) {
  const meta = image && project.assets[image.assetId];
  if (!meta || !meta.w || !meta.h) return 1;
  const c = effectiveCrop(project, image);
  if (c) return (c.w * meta.w) / (c.h * meta.h);
  return meta.w / meta.h;
}

function profileName(project, key) {
  const m = project.regions[key].modules.find((x) => x.type === 'profile' && x.enabled);
  const f = m?.data.fields.find((x) => x.label.trim() === '이름' && x.value.trim());
  return f ? f.value.trim() : (key === 'A' ? 'A' : 'B');
}

const isFree = (m) => m.layout?.mode === 'free' && m.layout.rect;
const scaleOf = (m) => clamp(m?.layout?.scale || 1, 0.3, 3);

// ---------- 1~2단계: 유효 모듈 판정 + 이미지 역할 결정 ----------
export function analyzeSide(project, key) {
  const region = project.regions[key];
  const flow = [], free = [];
  for (const m of region.modules) {
    if (!moduleHasContent(m)) continue;
    (isFree(m) ? free : flow).push(m);
  }
  const cands = [];
  const fb = flow.find((m) => m.type === 'fullbody');
  const tk = flow.find((m) => m.type === 'token');
  const hs = flow.find((m) => m.type === 'headshots');
  if (fb) cands.push({ src: 'fullbody', module: fb, image: fb.data.image, key: fb.id });
  if (tk) cands.push({ src: 'token', module: tk, image: tk.data.image, key: tk.id });
  if (hs) hs.data.images.forEach((im, i) => {
    if (im.assetId && i < (hs.data.max || 2)) cands.push({ src: 'headshot', idx: i, module: hs, image: im, key: hs.id + ':' + i });
  });
  for (const c of cands) {
    if (c.src === 'headshot' && (hs.data.fit || 'cover') !== 'original') { c.aspect = hs.data.ratios?.[c.idx] || hs.data.slotRatio || 1; c.fit = hs.data.fit || 'cover'; }
    else c.aspect = imageAspect(project, c.image);
  }

  let hero = null;
  const ov = region.heroOverride || 'auto';
  if (ov !== 'auto') {
    hero = cands.find((c) => (ov === c.src) || (ov.startsWith('headshot:') && c.src === 'headshot' && c.idx === +ov.split(':')[1])) || null;
  }
  if (!hero) hero = cands.find((c) => c.src === 'fullbody') || cands.find((c) => c.src === 'token') || cands.find((c) => c.src === 'headshot') || null;

  const vsup = cands.filter((c) => c !== hero && c.src !== 'headshot');
  const shots = cands.filter((c) => c !== hero && c.src === 'headshot');
  const details = flow.find((m) => m.type === 'details') || null;
  const infoAll = flow.filter((m) => MODULE_TYPES[m.type]?.role === 'info');
  const top = infoAll.filter((m) => placementOf(m) === 'top');
  const info = infoAll.filter((m) => placementOf(m) !== 'top');
  return { key, hero, vsup, shots, details, info, top, free, hasAny: !!(hero || details || infoAll.length) };
}

export function analyzeCenter(project) {
  const region = project.regions.pair;
  const flow = [], free = [];
  for (const m of region.modules) {
    if (!moduleHasContent(m)) continue;
    (isFree(m) ? free : flow).push(m);
  }
  const header = flow.find((m) => m.type === 'pairInfo') || null;
  const illust = flow.find((m) => m.type === 'pairIllust') || null;
  const isSection = (m) => MODULE_TYPES[m.type]?.role === 'section';
  const info = flow.filter((m) => m.type !== 'pairInfo' && m.type !== 'pairIllust' && !isSection(m));
  // 아래 섹션: 독립 영역 'below' (예전 저장본처럼 페어에 남은 섹션도 함께)
  const below = (project.regions.below?.modules || []).filter((m) => moduleHasContent(m) && !isFree(m));
  const sections = [...flow.filter(isSection), ...below.filter(isSection)];
  return { header, illust, info, free, sections };
}

// 두상 한 칸 폭: 기본 H×0.34(두상을 쌓은 높이가 H×0.85를 넘으면 그 안에 맞게 줄임, 최소 H×0.18) × 배율
function shotColW(project, s, H) {
  const shots = s.shots;
  if (!shots.length) return 0;
  const invSum = shots.reduce((t, c) => t + 1 / c.aspect, 0);
  const SG = project.design.headshotGap ?? 7;
  const target = H * 0.85;
  // 기본 크기(배율 1)를 먼저 띠 안에 맞추고, 사용자가 정한 배율은 그 위에 곱함 → 배율을 바꾸면 늘 그만큼 커지고 작아짐
  let cw = H * 0.34;
  if (cw * invSum + (shots.length - 1) * SG > target + 0.5) cw = Math.max((target - (shots.length - 1) * SG) / invSum, H * 0.18);
  return cw * scaleOf(shots[0].module);
}
// 모든 두상 크기 함께: 보이는 캐릭터의 두상 폭 중 가장 작은 값으로 통일
function linkedShotW(project) {
  if (!project.design.headshotLink) return null;
  const H = project.design.bandHeight;
  const ws = visibleChars(project).map((k) => shotColW(project, analyzeSide(project, k), H)).filter((w) => w > 0);
  return ws.length ? Math.min(...ws) : null;
}

// ---------- 3단계: 캐릭터 비주얼 영역 크기·배치 (A 기준 로컬 좌표, 바깥=0) ----------
function sizeSide(project, s, H, G) {
  const items = [];
  let heroBox = null;
  if (s.hero) {
    const vertical = s.hero.src !== 'headshot';
    const a = s.hero.aspect;
    let hh = vertical ? H : H * 0.6;
    let hw = hh * a;
    const maxW = vertical ? H * 0.95 : H * 0.8;
    if (hw > maxW) { hw = maxW; hh = hw / a; }
    const sc = scaleOf(s.hero.module);
    heroBox = { w: hw * sc, h: hh * sc, vertical };
  }

  // 보조 세로 열(토큰 등), 두상 스택, 디테일 그리드를 상호 의존적으로 수렴 계산
  const shots = s.shots;
  const invSum = shots.reduce((t, c) => t + 1 / c.aspect, 0);
  const SG = project.design.headshotGap ?? 7; // 두상 사이 간격 (다른 간격과 별도)
  const nDet = s.details ? s.details.data.sheets.length : 0;
  const card = s.details ? (s.details.data.cardSize || H * 0.26) * scaleOf(s.details) : 0;
  // 상단 영역(두상 스택 + 보조 세로 이미지) 높이 목표: 디테일 첫 줄까지 밴드 높이 H 안에 들어가도록
  const topTarget = nDet ? Math.max(H - card - G, H * 0.45) : H * 0.85;
  // 두상 폭: 디테일 도안과 상관없이 정함(도안을 넣거나 키워도 두상이 줄지 않음 → 도안은 두상 아래로 밀려 띠가 길어짐).
  // '모든 두상 크기 함께'를 켜면 보이는 캐릭터 모두 같은 폭(가장 좁게 계산된 사람 기준)
  let cw = shots.length ? (project._hsCw ?? shotColW(project, s, H)) : 0;
  let stackH = 0, cols = 0, rows = 0, detH = 0, detW = 0;
  if (shots.length) stackH = cw * invSum + (shots.length - 1) * SG;
  let vH = (shots.length || nDet) ? Math.min(topTarget, H * 0.85) : H * 0.8;
  if (shots.length) vH = Math.min(vH, stackH);
  const vsizes = s.vsup.map((c) => {
    let hh = vH * scaleOf(c.module), ww = hh * c.aspect;
    if (ww > H * 0.55) { ww = H * 0.55; hh = ww / c.aspect; }
    return { w: ww, h: hh };
  });
  const vW = vsizes.reduce((t, v) => t + v.w, 0) + Math.max(0, vsizes.length - 1) * G;
  const zoneTopW = cw + (cw && vW ? G : 0) + vW;
  if (nDet) {
    // 도안이 많으면 상단 영역 폭만큼(최소 2칸) 채우고 아래로 줄바꿈 → 밴드가 세로로 늘어남
    cols = clamp(Math.floor((zoneTopW + G) / (card + G)), Math.min(2, nDet), nDet);
    rows = Math.ceil(nDet / cols);
    detH = rows * card + (rows - 1) * G;
    detW = cols * card + (cols - 1) * G;
  }

  // 로컬 배치
  let y = 0;
  if (shots.length) {
    for (const c of shots) {
      const hh = cw / c.aspect;
      items.push({ cand: c, role: 'shot', x: 0, y, w: cw, h: hh });
      y += hh + SG;
    }
  }
  let vx = cw ? cw + G : 0, vMaxH = 0;
  s.vsup.forEach((c, i) => {
    const { w: ww, h: hh } = vsizes[i];
    items.push({ cand: c, role: 'vsup', x: vx, y: 0, w: ww, h: hh });
    vx += ww + G;
    vMaxH = Math.max(vMaxH, hh);
  });
  const topAreaH = Math.max(stackH, vMaxH);
  const zoneW = Math.max(zoneTopW, nDet ? detW : 0);
  if (nDet) {
    const dy = topAreaH ? topAreaH + G : 0;
    s.details.data.sheets.forEach((sh, i) => {
      const r = Math.floor(i / cols), c = i % cols;
      items.push({ role: 'detail', module: s.details, sheet: sh, index: i, x: c * (card + G), y: dy + r * (card + G), w: card, h: card });
    });
  }
  const zoneH = topAreaH + (nDet ? (topAreaH ? G : 0) + detH : 0);
  let width = zoneW;
  if (heroBox) {
    const hx = zoneW ? zoneW + G : 0;
    items.push({ cand: s.hero, role: 'hero', x: hx, y: 0, w: heroBox.w, h: heroBox.h });
    width = hx + heroBox.w;
  }
  // 세로 열(로컬 x 범위): 두상 열 / 보조 세로 이미지 열 / 대표 이미지 열 (디테일 그리드는 바깥 열 기준)
  const colR = [];
  const pushCol = (x0, x1) => { if (x1 - x0 > 1) colR.push([x0, x1]); };
  if (shots.length) pushCol(0, cw);
  for (const it of items) if (it.role === 'vsup') pushCol(it.x, it.x + it.w);
  if (!shots.length && nDet) pushCol(0, Math.min(detW, s.vsup.length ? (items.find((i) => i.role === 'vsup')?.x || detW) - G : detW));
  if (heroBox) pushCol(width - heroBox.w, width);
  colR.sort((a, b) => a[0] - b[0]);
  return { items, w: width, h: Math.max(heroBox ? heroBox.h : 0, zoneH), hero: heroBox, cols: colR };
}

// ---------- 정보 블록 배치 (1단/2단 자동) ----------
function makeBlocks(project, regionKey, mods, ctx) {
  return mods.map((m) => {
    if (m.type === 'custom' && m.data.kind === 'image') return { module: m, image: m.data.image, aspect: imageAspect(project, m.data.image) };
    return { module: m, el: renderBlock(project, regionKey, m, ctx) };
  });
}

function blockHeight(b, w) {
  if (b.image) {
    const sc = scaleOf(b.module);
    let ww = w * Math.min(sc, 1), hh = ww / b.aspect;
    const maxH = 720 * sc;
    if (hh > maxH) { hh = maxH; ww = hh * b.aspect; }
    b._img = { w: ww, h: hh };
    return hh;
  }
  b._mw = b._mw || {};
  if (b._mw[w] == null) b._mw[w] = measureBlock(b.el, w);
  // 사용자가 늘린 높이 (내용보다 작아지지는 않음 → 글자 잘림 방지)
  return Math.max(b._mw[w], b.module.layout?.minH || 0);
}

function layoutInfo(blocks, width, G) {
  const r = layoutInfo0(blocks, width, G);
  r.w = width;
  return r;
}
function layoutInfo0(blocks, width, G) {
  if (!blocks.length || width <= 0) return { cols: [], h: 0 };
  const one = blocks.map((b) => blockHeight(b, width));
  const oneH = one.reduce((t, v) => t + v, 0) + (blocks.length - 1) * G;
  let best = { cols: [{ x: 0, w: width, items: blocks.map((b, i) => ({ b, h: one[i] })) }], h: oneH };
  if (blocks.length >= 2 && width >= COL_MIN_W * 2 + G) {
    const cw = (width - G) / 2;
    const hs = blocks.map((b) => blockHeight(b, cw));
    let bestK = 1, bestH = Infinity;
    for (let k = 1; k < blocks.length; k++) {
      const h1 = hs.slice(0, k).reduce((t, v) => t + v, 0) + (k - 1) * G;
      const h2 = hs.slice(k).reduce((t, v) => t + v, 0) + (blocks.length - k - 1) * G;
      const mh = Math.max(h1, h2);
      if (mh < bestH) { bestH = mh; bestK = k; }
    }
    if (bestH < oneH * 0.82) {
      best = {
        cols: [
          { x: 0, w: cw, items: blocks.slice(0, bestK).map((b, i) => ({ b, h: hs[i] })) },
          { x: cw + G, w: cw, items: blocks.slice(bestK).map((b, i) => ({ b, h: hs[bestK + i] })) },
        ],
        h: bestH,
      };
    }
  }
  return best;
}

// 상단 줄: 공간이 허락하는 만큼 블록을 가로로 나란히 (k단, 순서 유지, 가장 높은 단 최소화)
function layoutRow(blocks, width, G) {
  if (!blocks.length || width <= 0) return { cols: [], h: 0, w: width };
  const n = blocks.length;
  const k = Math.max(1, Math.min(n, Math.floor((width + G) / (COL_MIN_W + G))));
  const cw = (width - (k - 1) * G) / k;
  const hs = blocks.map((b) => blockHeight(b, cw));
  // 연속 분할 탐색 (블록 수가 적어 전수 탐색)
  let best = null;
  const rec = (start, left, acc) => {
    if (left === 1) {
      const parts = [...acc, [start, n]];
      const hh = Math.max(...parts.map(([a, b]) => hs.slice(a, b).reduce((t, v) => t + v, 0) + (b - a - 1) * G));
      if (!best || hh < best.h) best = { h: hh, parts };
      return;
    }
    for (let e = start + 1; e <= n - left + 1; e++) rec(e, left - 1, [...acc, [start, e]]);
  };
  rec(0, k, []);
  return {
    w: width, h: best.h,
    cols: best.parts.map(([a, b], i) => ({ x: i * (cw + G), w: cw, items: blocks.slice(a, b).map((bl, j) => ({ b: bl, h: hs[a + j] })) })),
  };
}

function placeInfo(info, x0, y0, G, targetH, nodes, regionKey, threshold = 0, mirror = false) {
  for (const col0 of info.cols) {
    const col = mirror ? { ...col0, x: info.w - col0.x - col0.w } : col0;
    const n = col.items.length;
    const colH = col.items.reduce((t, it) => t + it.h, 0) + (n - 1) * G;
    // 분량 차이가 작으면 단의 마지막 카드를 늘려 하단선을 맞춤 (시각적 균형). 차이가 크면 자연스러운 비대칭 유지
    let grow = 0;
    const last = col.items[n - 1];
    if (targetH && targetH > colH && (targetH - colH) / targetH <= threshold && last && !last.b.image) grow = targetH - colH;
    let y = y0;
    for (const it of col.items) {
      const { b } = it;
      if (b.image) {
        const iw = b._img.w, ih = b._img.h;
        nodes.push({ kind: 'image', id: b.module.id, moduleId: b.module.id, region: regionKey, role: 'info-image', image: b.image, aspect: b.aspect, x: x0 + col.x + (col.w - iw) / 2, y, w: iw, h: ih, z: 2 });
      } else {
        let hh = it.h + (it === last ? grow : 0);
        // 사용자가 지정한 너비 (단 폭 이내, 바깥쪽 정렬)
        const uw = b.module.layout?.width;
        let bw = col.w, bx = x0 + col.x;
        if (uw && uw < col.w) {
          bw = Math.max(200, uw);
          if (mirror) bx += col.w - bw;
          hh = blockHeight(b, bw) + (it === last ? grow : 0);
        }
        nodes.push({ kind: 'block', id: b.module.id, moduleId: b.module.id, region: regionKey, role: 'info', el: b.el, x: bx, y, w: bw, h: hh, z: 2 });
      }
      y += it.h + G;
    }
  }
}

// 상단 줄 채우기: 글 블록(이름·성격 등)은 캐릭터 영역 전체 폭에서 바깥쪽 끝에 정렬 (A는 왼쪽, B는 오른쪽).
// 팔레트 같은 칩 블록은 두상 열 바로 위에 두상 폭에 꽉 맞게 놓는다.
// 표정 칸은 대표 이미지(전신) 열 바로 위에 그 폭에 맞춘다.
// 각 블록은 자기 가로 범위와 겹치는 블록들 위에 쌓인다 (서로 다른 열의 팔레트·표정은 같은 높이에 나란히).
const COMPACT = new Set(['palette', 'symbols', 'expressions']);

// 표정 격자: 열 수는 폭 w 안에서 칸 크기(size)에 맞춰 정하고(폭이 모자라면 75%까지 줄여 더 넣음) 줄마다 개수를 고르게.
// 칸 크기를 키우면 격자가 그만큼 넓어짐 (대표 이미지 폭을 넘으면 바깥쪽으로 퍼짐)
function exprGrid(b, w) {
  const grid = b.el.querySelector('.expr');
  const n = grid ? grid.children.length : 1;
  const size = b.module.data.size || 120;
  const fs = parseFloat(b.el.style.getPropertyValue('--fs')) || 27;
  const g = fs * 0.32;
  let cols = clamp(Math.floor((w + g) / (Math.min(size, w) * 0.75 + g)), 1, Math.max(1, n));
  const rows = Math.ceil(n / cols);
  cols = Math.ceil(n / rows);
  return { cols, g, size, gw: cols * size + (cols - 1) * g };
}
// 칸 크기(px)를 격자에 적용
function setupExprFill(b, cols, cell) {
  const grid = b.el.querySelector('.expr');
  if (!grid) return;
  const key = cols + ':' + Math.round(cell);
  if (grid.dataset.fillKey === key) return;
  grid.dataset.fillKey = key;
  grid.classList.add('fill');
  grid.style.setProperty('--excols', cols);
  grid.style.setProperty('--exmax', Math.floor(cell * 100) / 100 + 'px');
  b._mw = {};
}
// 표정 블록의 폭과 칸 크기: 사용자가 블록 너비를 직접 바꿨으면 그 너비를 칸이 꽉 채움
function exprBox(b, baseW, maxW) {
  const uw = b.module.layout?.width;
  if (uw) {
    const w = Math.min(Math.max(120, uw), maxW);
    const { cols, g } = exprGrid(b, w);
    setupExprFill(b, cols, (w - (cols - 1) * g) / cols);
    return w;
  }
  let { cols, g, size, gw } = exprGrid(b, Math.min(baseW, maxW));
  // 칸이 커서 세로로 길게 쌓이면, 옆으로 자리가 있는 만큼 열을 늘림 (줄마다 고르게)
  const n = b.el.querySelector('.expr')?.children.length || 1;
  for (let guard = 0; guard < 12 && cols < n && Math.ceil(n / cols) > cols && (cols + 1) * size + cols * g <= maxW; guard++) {
    cols++;
    cols = Math.ceil(n / Math.ceil(n / cols));
    gw = cols * size + (cols - 1) * g;
  }
  const w = Math.min(gw, maxW);
  setupExprFill(b, cols, Math.min(size, (w - (cols - 1) * g) / cols));
  return w;
}

function packTop(blocks, cols, G, key, side, heroCol = null) {
  if (!cols.length) return null;
  const full = [cols[0][0], cols[cols.length - 1][1]];
  const hasShots = side && side.w > 0 && side.items.some((i) => i.role === 'shot');
  const outer = hasShots ? (key === 'A' ? cols[0] : cols[cols.length - 1]) : null;
  const text = blocks.filter((b) => !COMPACT.has(b.module.type));
  const chips = blocks.filter((b) => COMPACT.has(b.module.type));
  const placed = [];
  // 가로 범위가 겹치는 이미 놓인 블록들 위의 높이
  const baseFor = (x0, x1) => placed.reduce((m, pl) => (Math.min(pl.x1, x1) - Math.max(pl.x0, x0) > 1 ? Math.max(m, pl.base + pl.h + G) : m), 0);
  // 아래(이미지 쪽)부터: 칩 블록 → 글 블록
  for (const b of [...chips].reverse()) {
    let r = full;
    if (outer && b.module.type === 'palette') {
      r = outer;
      if (!b.el.querySelector('.palette.fill')) { b.el.querySelector('.palette')?.classList.add('fill'); b._mw = {}; }
    } else if (b.module.type === 'expressions') {
      // 대표 이미지(전신) 가운데 위에 놓고, 넓어지면 바깥쪽으로 퍼짐 (페어명 쪽으로는 넘어가지 않음)
      const gw = exprBox(b, heroCol ? heroCol.w : full[1] - full[0], full[1] - full[0]);
      const c = heroCol ? heroCol.c : (full[0] + full[1]) / 2;
      const x0 = clamp(c - gw / 2, full[0], Math.max(full[0], full[1] - gw));
      r = [x0, x0 + gw];
    }
    const hh = blockHeight(b, r[1] - r[0]);
    placed.push({ b, x0: r[0], x1: r[1], base: baseFor(r[0], r[1]), h: hh });
  }
  // 글 블록: 전체 폭, 또는 (더 낮게 놓일 수 있으면) 높은 칩 블록(표정 등)을 피한 옆자리.
  // → 표정 칸이 팔레트보다 높아도 글과 팔레트 사이에 빈 여백이 생기지 않음
  for (const b of [...text].reverse()) {
    const cands = [full];
    for (const pl of placed) {
      const r = key === 'B' ? [pl.x1 + G, full[1]] : [full[0], pl.x0 - G];
      if (r[1] - r[0] >= TOP_TEXT_MIN_W) cands.push(r);
    }
    let best = null;
    for (const r of cands) {
      const fw = r[1] - r[0];
      const uw = b.module.layout?.width;
      const w = uw && uw < fw ? Math.max(120, uw) : fw;
      const x0 = key === 'B' ? r[1] - w : r[0];
      const hh = blockHeight(b, w);
      const base = baseFor(x0, x0 + w);
      if (!best || base + hh < best.base + best.h - 0.5) best = { b, x0, x1: x0 + w, base, h: hh };
    }
    placed.push(best);
  }
  return { h: Math.max(0, ...placed.map((pl) => pl.base + pl.h)), placed };
}

// ---------- 메인 ----------
// 보이는 캐릭터 목록·배치 방식에 따라: 1~2명 마주보기 = 페어 배치(A 자리·B 자리에 실제 캐릭터를 끼워 계산 후 키를 되돌림)
const EMPTY_REGION = (key) => ({ key, name: '', design: {}, heroOverride: 'auto', modules: [], hidden: false });
// 페어 정보가 비활성일 때: '페어 기본 정보'의 제목·소제목·키워드만 위쪽에 (나머지 페어 칸은 안 보임, 내용은 그대로)
function headerOnlyPair(pair) {
  const mods = (pair?.modules || []).filter((m) => m.type === 'pairInfo' && m.enabled).map((m) => ({ ...m, layout: { ...m.layout, mode: 'flow' }, data: { ...m.data, fields: [] } }));
  return { ...(pair || EMPTY_REGION('pair')), modules: mods };
}
export function computeLayout(project) {
  const lw = linkedShotW(project);
  if (lw != null) project = { ...project, _hsCw: lw };
  const ar = arrangeOf(project);
  const vis = visibleChars(project);
  let kA = null, kB = null;
  if (vis.length === 1) { if (ar.align === 'right') kB = vis[0]; else kA = vis[0]; }
  else if (vis.length >= 2) { kA = vis[0]; kB = vis[1]; }
  if (ar.mode === 'one' && vis.length >= 2) return layoutGroup(project, vis, ar.align === 'right');
  return layoutFace(project, kA, kB, ar.pairActive);
}

// unit = 다인 배치용 캐릭터 한 명 단위 (페어 칸·제목·아래 섹션 없이)
function layoutFace(project, kA, kB, pairActive, unit = false) {
  const view = { ...project, regions: { ...project.regions,
    A: kA ? project.regions[kA] : EMPTY_REGION('A'),
    B: kB ? project.regions[kB] : EMPTY_REGION('B'),
    pair: unit ? EMPTY_REGION('pair') : pairActive ? project.regions.pair : headerOnlyPair(project.regions.pair),
    ...(unit ? { below: EMPTY_REGION('below') } : {}) } };
  const ctx = { nameA: kA ? charName(project, kA) : 'A', nameB: kB ? charName(project, kB) : 'B', keyA: kA, keyB: kB, real: project };
  const L = layoutPairCore(view, ctx);
  // 자리 키(A/B) → 실제 캐릭터 키
  const map = { A: kA || 'A', B: kB || 'B' };
  for (const n of L.nodes) if (n.region === 'A' || n.region === 'B') n.region = map[n.region];
  const o = L.meta.origin;
  L.meta.origin = { ...o, [map.A]: o.A, [map.B]: o.B };
  L.meta.hero = { [map.A]: L.meta.heroA, [map.B]: L.meta.heroB };
  L.meta.slots = { A: kA, B: kB };
  return L;
}

// ---------- 다인(한 방향) 배치 ----------
// 캐릭터마다 한 명짜리 외관표처럼 계산(왼쪽 정렬 = A 방향, 오른쪽 정렬 = B 방향으로 뒤집음) → 한 줄에 GROUP_PER_ROW명씩,
// 같은 줄은 이미지 띠(bandTop)를 맞춤. 맨 위 = 페어 기본 정보의 제목·소제목·키워드, 맨 아래 = 아래 섹션
export const GROUP_PER_ROW = 3;
function layoutGroup(project, vis, right) {
  const D = project.design;
  const G = D.gap, P = D.padding;
  const ctx = { nameA: charName(project, vis[0]), nameB: charName(project, vis[1] || vis[0]), real: project };
  const units = vis.map((k) => {
    const L = layoutFace(project, right ? null : k, right ? k : null, false, true);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of L.nodes) { if (n.kind === 'deco') continue; x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); }
    if (x0 === Infinity) { x0 = P; y0 = P; x1 = P + 320; y1 = P + 200; }
    return { k, L, x0, y0, w: x1 - x0, h: y1 - y0, band: (L.meta.bandTop ?? y0) - y0 };
  });
  const GX = G * 2.5, GY = G * 3;
  const rows = [];
  for (let i = 0; i < units.length; i += GROUP_PER_ROW) rows.push(units.slice(i, i + GROUP_PER_ROW));
  const rowW = (r) => r.reduce((t, u) => t + u.w, 0) + GX * (r.length - 1);
  const totalW = Math.max(...rows.map(rowW));
  const nodes = [];
  const origin = {};
  // 맨 위 제목 줄 (페어 기본 정보의 제목·소제목·키워드만)
  let y = 0;
  const hp = headerOnlyPair(project.regions.pair);
  const hm = hp.modules.find((m) => moduleHasContent(m));
  if (hm) {
    const view = { ...project, regions: { ...project.regions, pair: hp } };
    const hb = makeBlocks(view, 'pair', [hm], ctx)[0];
    const hw = Math.min(Math.max(totalW, 480), 1600);
    const hh = blockHeight(hb, hw);
    nodes.push({ kind: 'block', id: hm.id, moduleId: hm.id, region: 'pair', role: 'header', el: hb.el, x: (totalW - hw) / 2, y, w: hw, h: hh, z: 2 });
    y += hh + G * 1.5;
  }
  const decoYs = new Set();
  for (const r of rows) {
    const rw = rowW(r);
    let x = right ? totalW - rw : 0;
    const band = Math.max(...r.map((u) => u.band));
    let rowBottom = y;
    for (const u of r) {
      const dx = x - u.x0, dy = y + (band - u.band) - u.y0;
      for (const n of u.L.nodes) {
        if (n.kind === 'deco') {
          const ny = Math.round(n.y + dy);
          if (decoYs.has(ny)) continue;
          decoYs.add(ny); nodes.push({ ...n, y: n.y + dy }); continue;
        }
        nodes.push({ ...n, x: n.x + dx, y: n.y + dy });
      }
      const o = u.L.meta.origin[u.k];
      if (o) origin[u.k] = { x: o.x + dx, y: o.y + dy };
      rowBottom = Math.max(rowBottom, y + (band - u.band) + u.h);
      x += u.w + GX;
    }
    y = rowBottom + GY;
  }
  // 아래 섹션: 전체 폭으로 차례로
  const below = (project.regions.below?.modules || []).filter((m) => moduleHasContent(m) && !isFree(m) && MODULE_TYPES[m.type]?.role === 'section');
  if (below.length) {
    const w = Math.max(totalW, 1200);
    let sy = y - GY + G * 2.2;
    for (const m of below) {
      const el = renderBlock(project, 'below', m, { ...ctx, sectionW: w });
      const hh = Math.max(measureBlock(el, w), m.layout?.minH || 0);
      const gap = Math.max(0, m.layout?.gapAbove || 0);
      sy += gap;
      nodes.push({ kind: 'block', id: m.id, moduleId: m.id, region: 'below', role: 'section', el, x: (totalW - w) / 2, y: sy, w, h: hh, z: 2, ...(gap ? { manual: true } : {}) });
      sy += hh + G * 1.6;
    }
  }
  // 수동 조정(제목·아래 섹션; 캐릭터 칸은 한 명 단위 계산에서 이미 반영)
  const modMap = {};
  for (const k of ['pair', 'below']) for (const m of project.regions[k]?.modules || []) modMap[m.id] = m;
  for (const n of nodes) {
    if (n.region !== 'pair' && n.region !== 'below') continue;
    const m = modMap[n.moduleId]; if (!m) continue;
    const L = m.layout || {};
    const off = L.offsets?.[n.id];
    if (off && n.role !== 'section' && (off.x || off.y)) { n.x += off.x; n.y += off.y; n.manual = true; n.allowOverlap = true; }
    n.z = (n.z || 1) + (L.z || 0) * 10; n.locked = !!L.locked;
  }
  // 캔버스 = 요소 영역 + 사방 같은 여백
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    if (n.kind === 'deco') continue;
    let bx = n.x, by = n.y, bw = n.w, bh = n.h;
    if (n.rot) {
      const a = n.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s2 = Math.abs(Math.sin(a));
      bw = n.w * c + n.h * s2; bh = n.w * s2 + n.h * c; bx = n.x + n.w / 2 - bw / 2; by = n.y + n.h / 2 - bh / 2;
    }
    minX = Math.min(minX, bx); minY = Math.min(minY, by); maxX = Math.max(maxX, bx + bw); maxY = Math.max(maxY, by + bh);
  }
  if (minX === Infinity) { minX = 0; minY = 0; maxX = 320 - P * 2; maxY = 200 - P * 2; }
  const dx = P - minX, dy = P - minY;
  for (const n of nodes) { n.x += dx; n.y += dy; }
  const width = Math.max(Math.round(maxX - minX + P * 2), 320);
  const height = Math.max(Math.round(maxY - minY + P * 2 + Math.max(0, D.extraBottom || 0)), 200);
  for (const n of nodes) if (n.kind === 'deco') { n.x = P; n.w = width - P * 2; }
  const hero = Object.fromEntries(units.map((u) => [u.k, u.L.meta.hero?.[u.k] ?? null]));
  return { width, height, nodes, meta: { group: true, rows: rows.map((r) => r.map((u) => u.k)), hero, shift: { x: dx, y: dy },
    origin: Object.fromEntries(Object.entries(origin).map(([k, o]) => [k, { x: o.x + dx, y: o.y + dy }])), slots: {} } };
}

function layoutPairCore(project, ctx) {
  const D = project.design;
  const G = D.gap, P = D.padding, H = D.bandHeight;
  const S = { A: analyzeSide(project, 'A'), B: analyzeSide(project, 'B') };
  const C = analyzeCenter(project);
  const nodes = [];

  const sz = { A: sizeSide(project, S.A, H, G), B: sizeSide(project, S.B, H, G) };

  // 중앙 비주얼
  let ill = null;
  if (C.illust) {
    const a = imageAspect(project, C.illust.data.image);
    let ih = H, iw = ih * a;
    const maxW = H * (C.illust.data.maxWidthRatio || 1.25);
    if (iw > maxW) { iw = maxW; ih = iw / a; }
    const sc = scaleOf(C.illust);
    ill = { w: iw * sc, h: ih * sc, a };
  }
  const centerBlocks = makeBlocks(project, 'pair', C.info, ctx);
  // 페어 일러스트가 없으면 관계성·서사는 이미지 띠 아래로 내리고, 두 캐릭터 이미지는 나란히 붙임
  const centerInfoInBand = false;
  let centerBandW = ill ? ill.w : 0;
  let centerBandInfo = null;
  if (centerInfoInBand) centerBandInfo = layoutInfo(centerBlocks, centerBandW, G);

  // 좌우 폭 균형: 차이가 작으면 같은 폭(중앙 유지), 크면 자연스러운 비대칭
  const wA = sz.A.w, wB = sz.B.w;
  let padA = 0, padB = 0;
  if (wA > 0 && wB > 0 && Math.abs(wA - wB) / Math.max(wA, wB) <= 0.35) {
    const m = Math.max(wA, wB); padA = m - wA; padB = m - wB;
  }
  const ovA = ill && sz.A.hero?.vertical ? D.heroOverlap * sz.A.hero.w : 0;
  const ovB = ill && sz.B.hero?.vertical ? D.heroOverlap * sz.B.hero.w : 0;
  let gapA, gapB;
  if (centerBandW) { gapA = wA ? (ovA ? -ovA : G) : 0; gapB = wB ? (ovB ? -ovB : G) : 0; }
  else { gapA = wA && wB ? G * 0.75 : 0; gapB = wA && wB ? G * 0.75 : 0; }

  // 가로 배치 (밴드 로컬 좌표)
  let x = 0;
  const xA = x + padA; x += padA + wA + gapA;
  const xC = x; x += centerBandW + gapB;
  const xB = x; x += wB + padB;
  let bandW = x;
  const centerLine = centerBandW ? xC + centerBandW / 2 : (wA && wB ? xC : bandW / 2);

  // ---------- 정보 블록 공간 요구량 ----------
  const infoA = makeBlocks(project, 'A', S.A.info, ctx);
  const infoB = makeBlocks(project, 'B', S.B.info, ctx);
  const topA = makeBlocks(project, 'A', S.A.top, ctx);
  const topB = makeBlocks(project, 'B', S.B.top, ctx);
  const hasTopSides = topA.length > 0 || topB.length > 0;
  const centerUnder = centerBlocks.length > 0;
  const CENTER_FREE_W = 720; // 일러스트가 없을 때 아래 칸 폭
  const cUW = centerUnder ? (ill ? Math.max(ill.w, TEXT_MIN_W * 1.6) : CENTER_FREE_W) : 0;
  const halfBand = centerBandW ? centerBandW / 2 + G : (wA && wB ? 0 : G / 2);
  const textOnlyA = !wA && (infoA.length || topA.length) > 0;
  const textOnlyB = !wB && (infoB.length || topB.length) > 0;
  const soloA = textOnlyA && !S.B.hasAny && !centerBandW;
  const soloB = textOnlyB && !S.A.hasAny && !centerBandW;
  let leftNeed = textOnlyA ? halfBand + INFO_MIN_W : 0;
  let rightNeed = textOnlyB ? halfBand + INFO_MIN_W : 0;
  if (soloA || soloB) leftNeed = rightNeed = INFO_MIN_W / 2;
  if (centerUnder) { leftNeed = Math.max(leftNeed, cUW / 2); rightNeed = Math.max(rightNeed, cUW / 2); }
  // 캐릭터가 하나도 안 보이면 제목 줄이 너무 좁아지지 않게 기본 폭
  const headerW0 = C.header ? (hasTopSides ? Math.max(centerBandW, 480) : (bandW === 0 ? 1200 : 0)) : 0;
  if (headerW0) { leftNeed = Math.max(leftNeed, headerW0 / 2); rightNeed = Math.max(rightNeed, headerW0 / 2); }
  let shift = Math.max(0, leftNeed - centerLine);
  let extraRight = Math.max(0, rightNeed - (bandW - centerLine));
  if (bandW === 0) { shift = leftNeed; extraRight = rightNeed; }
  const W = Math.round(shift + bandW + extraRight + P * 2);
  const ox = P + shift;
  const cLine = ox + (bandW === 0 ? 0 : centerLine);

  // 캐릭터별 세로 열 (전역 좌표). 비주얼이 없으면 남은 폭을 1~2열로 사용
  const sideCols = (key) => {
    const s = sz[key];
    if (s.w > 0) {
      const x0 = ox + (key === 'A' ? xA : xB);
      return s.cols.map(([a0, a1]) => (key === 'A' ? [x0 + a0, x0 + a1] : [x0 + s.w - a1, x0 + s.w - a0])).sort((u, v) => u[0] - v[0]);
    }
    const solo = key === 'A' ? soloA : soloB;
    const span = solo ? [P, W - P] : key === 'A' ? [P, cLine - halfBand] : [cLine + halfBand, W - P];
    const w = span[1] - span[0];
    if (w <= 0) return [];
    if (w >= COL_MIN_W * 2 + G) { const cw2 = (w - G) / 2; return [[span[0], span[0] + cw2], [span[0] + cw2 + G, span[1]]]; }
    return [span];
  };
  // 인접한 열을 이어 붙인 후보 범위 (단일 열 ~ 전체)
  const ranges = (cols) => {
    const out = [];
    for (let i = 0; i < cols.length; i++) for (let j = i; j < cols.length; j++) {
      const r = [cols[i][0], cols[j][1]];
      if (r[1] - r[0] >= TEXT_MIN_W) out.push(r);
    }
    if (!out.length && cols.length) out.push([cols[0][0], cols[cols.length - 1][1]]);
    return out;
  };
  const colsA = sideCols('A'), colsB = sideCols('B');

  // ---------- 상단 줄: [A 프로필·성격·팔레트] [페어명] [B …] — 열에 나눠 담고 아래쪽(이미지 쪽)에 붙임 ----------
  let y = P;
  const hb = C.header ? makeBlocks(project, 'pair', [C.header], ctx)[0] : null;
  if (hb || hasTopSides) {
    const hw = hb ? (hasTopSides ? headerW0 : Math.min(W - P * 2, 1600)) : 0;
    const hh = hb ? blockHeight(hb, hw) : 0;
    const hL = cLine - hw / 2 - G, hR = cLine + hw / 2 + G;
    const clipCols = (cols, key) => cols.map(([a0, a1]) => (key === 'A' ? [a0, Math.min(a1, hb ? hL : a1)] : [Math.max(a0, hb ? hR : a0), a1])).filter(([a0, a1]) => a1 - a0 >= TEXT_MIN_W * 0.6);
    // 대표 이미지 열: 가운데·폭, 그리고 놓을 수 있는 가로 범위(페어명 앞까지)
    const heroCol = (key, cols) => {
      const s = sz[key];
      if (!s.hero || !cols.length) return null;
      const x0 = ox + (key === 'A' ? xA : xB);
      const r = key === 'A' ? [x0 + s.w - s.hero.w, x0 + s.w] : [x0, x0 + s.hero.w];
      let lo = cols[0][0], hi = cols[cols.length - 1][1];
      if (hb) { if (key === 'A') hi = Math.min(hi, hL); else lo = Math.max(lo, hR); }
      // 대표 이미지 열 중 페어명에 가리지 않는 부분 안에서만 (옆 열의 팔레트·두상 위로 넘어가지 않음)
      lo = Math.max(lo, r[0]); hi = Math.min(hi, r[1]);
      if (hi - lo < 100) return null;
      return { c: (r[0] + r[1]) / 2, w: hi - lo, lo, hi };
    };
    const tcA = clipCols(colsA, 'A').length ? clipCols(colsA, 'A') : [[P, hb ? hL : cLine]];
    const tcB = clipCols(colsB, 'B').length ? clipCols(colsB, 'B') : [[hb ? hR : cLine, W - P]];
    const packA = topA.length ? packTop(topA, tcA, G, 'A', sz.A, heroCol('A', tcA)) : null;
    const packB = topB.length ? packTop(topB, tcB, G, 'B', sz.B, heroCol('B', tcB)) : null;
    const rowH = Math.max(hh, packA?.h || 0, packB?.h || 0);
    const rowBottom = y + rowH;
    for (const [pk, key] of [[packA, 'A'], [packB, 'B']]) {
      if (!pk) continue;
      for (const pl of pk.placed) { if (key === 'B') pl.b.el.classList.add('align-end'); nodes.push({ kind: 'block', id: pl.b.module.id, moduleId: pl.b.module.id, region: key, role: 'top', el: pl.b.el, x: pl.x0, y: rowBottom - pl.base - pl.h, w: pl.x1 - pl.x0, h: pl.h, z: 2 }); }
    }
    if (hb) nodes.push({ kind: 'block', id: C.header.id, moduleId: C.header.id, region: 'pair', role: 'header', el: hb.el, x: cLine - hw / 2, y: rowBottom - hh, w: hw, h: hh, z: 2 });
    y = rowBottom + G * 1.5;
    if (D.divider) nodes.push({ kind: 'deco', role: 'divider', x: P, y: y - G * 0.65, w: W - P * 2, h: 0, z: 0 });
  }

  // ---------- 밴드 ----------
  const bandTop = y;
  const pushSide = (key, s, x0, mirror) => {
    for (const it of s.items) {
      const lx = mirror ? s.w - it.x - it.w : it.x;
      const n = { x: x0 + lx, y: bandTop + it.y, w: it.w, h: it.h, region: key, role: it.role };
      if (it.role === 'detail') {
        Object.assign(n, { kind: 'detail', id: it.module.id + ':' + it.sheet.id, moduleId: it.module.id, sheet: it.sheet, index: it.index, z: 2, showCaption: it.module.data.showCaption !== false });
      } else {
        Object.assign(n, {
          kind: 'image', id: it.cand.key, moduleId: it.cand.module.id, image: it.cand.image, aspect: it.cand.aspect, src: it.cand.src, idx: it.cand.idx, fit: it.cand.fit,
          z: it.role === 'hero' ? 4 : 2, allowOverlap: it.role === 'hero' && (key === 'A' ? ovA : ovB) > 0,
        });
      }
      nodes.push(n);
    }
  };
  pushSide('A', sz.A, ox + xA, false);
  pushSide('B', sz.B, ox + xB, true);
  let centerBandH = 0;
  if (ill) {
    nodes.push({ kind: 'image', id: C.illust.id, moduleId: C.illust.id, region: 'pair', role: 'illust', image: C.illust.data.image, aspect: ill.a, x: ox + xC, y: bandTop, w: ill.w, h: ill.h, z: 1, allowOverlap: ovA > 0 || ovB > 0 });
    centerBandH = ill.h;
  } else if (centerBandInfo) centerBandH = centerBandInfo.h;
  const bandH = Math.max(sz.A.h, sz.B.h, centerBandH);
  if (centerBandInfo) placeInfo(centerBandInfo, ox + xC, bandTop + (bandH - centerBandH) / 2, G, 0, nodes, 'pair');

  // ---------- 정보 블록: 각 열의 빈 아래 공간부터 채움 (가장 위에서 끝나는 자리 선택) ----------
  const bottomAt = (x0, x1, floor) => {
    let b = floor;
    for (const n of nodes) {
      if (n.kind === 'deco' || n.y + n.h <= bandTop - 1) continue;
      if (Math.min(n.x + n.w, x1) - Math.max(n.x, x0) > 1) b = Math.max(b, n.y + n.h + G);
    }
    return b;
  };
  const packBelow = (blocks, cand0, key) => {
    for (const b of blocks) {
      let best = null;
      // 사용자가 너비를 정했으면 그 너비가 들어가는 자리만 후보로 (없으면 가장 넓은 자리)
      const uw0 = !b.image && b.module.layout?.width;
      let cand = cand0;
      if (uw0) {
        const fit = cand0.filter(([a0, a1]) => a1 - a0 >= uw0 - 1);
        cand = fit.length ? fit : [cand0.reduce((m, r) => (r[1] - r[0] > m[1] - m[0] ? r : m), cand0[0])];
      }
      for (const [x0, x1] of cand) {
        const w = x1 - x0;
        const top = bottomAt(x0, x1, bandTop);
        const hh = blockHeight(b, uw0 ? Math.min(uw0, w) : w);
        const iw = b.image ? b._img.w : w;
        const bottom = top + hh;
        // 아래 끝이 가장 위인 자리 우선, 비슷하면 넓은 자리
        const score = bottom - w * 0.02;
        if (!best || score < best.score) best = { score, x0, x1, top, h: hh, iw };
      }
      if (!best) continue;
      if (b.image) {
        const ih = b._img.h; blockHeight(b, best.x1 - best.x0);
        nodes.push({ kind: 'image', id: b.module.id, moduleId: b.module.id, region: key, role: 'info-image', image: b.image, aspect: b.aspect, x: best.x0 + (best.x1 - best.x0 - b._img.w) / 2, y: best.top, w: b._img.w, h: b._img.h, z: 2 });
      } else {
        // 사용자가 지정한 너비 (범위 이내, 바깥쪽 정렬)
        let bx = best.x0, bw = best.x1 - best.x0, hh = best.h;
        const uw = b.module.layout?.width;
        if (uw && uw < bw) { const nw = Math.max(120, uw); if (key === 'B') bx += bw - nw; bw = nw; hh = blockHeight(b, bw); }
        nodes.push({ kind: 'block', id: b.module.id, moduleId: b.module.id, region: key, role: 'info', el: b.el, x: bx, y: best.top, w: bw, h: hh, z: 2 });
      }
    }
  };
  if (centerUnder) {
    packBelow(centerBlocks, [[cLine - cUW / 2, cLine + cUW / 2]], 'pair');
  }
  // 중앙 칸(일러스트 또는 그 아래 관계성 글) 범위는 캐릭터 글이 침범하지 않음
  const illL = ill ? ox + xC - G / 2 : centerUnder ? cLine - cUW / 2 - G / 2 : Infinity;
  const illR = ill ? ox + xC + ill.w + G / 2 : centerUnder ? cLine + cUW / 2 + G / 2 : -Infinity;
  const clipA = colsA.map(([a0, a1]) => [a0, Math.min(a1, illL)]).filter(([a0, a1]) => a1 - a0 > 40);
  const clipB = colsB.map(([a0, a1]) => [Math.max(a0, illR), a1]).filter(([a0, a1]) => a1 - a0 > 40);
  packBelow(infoA, ranges(clipA.length ? clipA : colsA), 'A');
  packBelow(infoB, ranges(clipB.length ? clipB : colsB), 'B');

  // 좌우 하단선 균형: 차이가 작으면 짧은 쪽 마지막 블록을 늘려 끝선을 맞춤
  const sideBottom = (key) => Math.max(0, ...nodes.filter((n) => n.region === key && n.kind !== 'deco').map((n) => n.y + n.h));
  const bA = sideBottom('A'), bB = sideBottom('B');
  if (bA && bB && infoA.length && infoB.length) {
    const hi = Math.max(bA, bB), lo = Math.min(bA, bB);
    if ((hi - lo) / Math.max(1, hi - bandTop) <= D.balanceThreshold) {
      const key = bA < bB ? 'A' : 'B';
      const last = nodes.filter((n) => n.region === key && n.role === 'info' && n.kind === 'block').sort((p, q) => (q.y + q.h) - (p.y + p.h))[0];
      if (last && Math.abs(last.y + last.h - lo) < 1) last.h += hi - lo;
    }
  }
  y = Math.max(bandTop + bandH, ...nodes.filter((n) => n.kind !== 'deco').map((n) => n.y + n.h), y);

  // 자유 배치 요소: 소속 영역 원점 기준 상대 좌표
  const origin = {
    A: { x: ox + xA, y: bandTop },
    B: { x: ox + xB, y: bandTop },
    pair: { x: ox + xC, y: bandTop },
  };
  for (const [key, list] of [['A', S.A.free], ['B', S.B.free], ['pair', C.free]]) {
    for (const m of list) {
      const r = m.layout.rect;
      const o = m.layout.anchor === 'canvas' ? { x: 0, y: 0 } : origin[key];
      const base = { moduleId: m.id, region: key, role: 'free', free: true, x: o.x + r.x, y: o.y + r.y, w: r.w, z: 10, rot: r.rot || 0 };
      const img = freeImage(project, m);
      if (img) nodes.push({ ...base, kind: 'image', id: m.id, image: img.image, aspect: img.aspect, h: r.w / img.aspect });
      else {
        const b = makeBlocks(project, key, [m], ctx)[0];
        if (b.image) nodes.push({ ...base, kind: 'image', id: m.id, image: b.image, aspect: b.aspect, h: r.w / b.aspect });
        else {
          // 자유 배치한 표정: 블록 너비를 칸이 꽉 채움 (크기 조절하면 칸도 커짐)
          if (m.type === 'expressions') { const { cols, g } = exprGrid(b, r.w); setupExprFill(b, cols, (r.w - (cols - 1) * g) / cols); }
          nodes.push({ ...base, kind: 'block', id: m.id, el: b.el, h: blockHeight(b, r.w) });
        }
      }
    }
  }

  // 아래 섹션 (의상 디테일 등): 외관표 전체 아래에, 외관표와 같은 폭으로 차례로 쌓음
  if (C.sections.length) {
    let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      if (n.kind === 'deco' || n.free) continue;
      x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h);
    }
    if (x0 === Infinity) { x0 = 0; x1 = 1600; y1 = -G * 2; }
    // 부분 내보내기: 캐릭터 없이 섹션만(+제목) 내보낼 때는 지금 전체 외관표의 섹션 폭을 그대로 (project._sectionW, 내보내기용 복사본에만 있음)
    const onlyHeader = nodes.every((n) => n.kind === 'deco' || n.free || n.role === 'header');
    if (project._sectionW > 0 && onlyHeader) {
      const hn = nodes.find((n) => n.role === 'header');
      const cx = hn ? hn.x + hn.w / 2 : project._sectionW / 2;
      x0 = cx - project._sectionW / 2; x1 = cx + project._sectionW / 2;
      y1 = hn ? hn.y + hn.h : -G * 2;
    }
    const w = Math.max(x1 - x0, 1200);
    let y = y1 + G * 2.2;
    for (const m of C.sections) {
      const sk = project.regions.below?.modules.includes(m) ? 'below' : 'pair';
      const el = renderBlock(project, sk, m, { ...ctx, sectionW: w });
      const hh = Math.max(measureBlock(el, w), m.layout?.minH || 0);
      // 섹션 위 여백(끌어서 조절, 0 이상) → 아래 섹션들도 함께 밀려 겹치지 않음
      const gap = Math.max(0, m.layout?.gapAbove || 0);
      y += gap;
      nodes.push({ kind: 'block', id: m.id, moduleId: m.id, region: sk, role: 'section', el, x: x0, y, w, h: hh, z: 2, ...(gap ? { manual: true } : {}) });
      y += hh + G * 1.6;
    }
  }

  // 상징물 블록은 내용(칸들) 폭에 딱 맞춤 → 선택 상자가 칸만 감싸고, 손잡이로 크기를 바꾸기 쉬움
  for (const n of nodes) {
    if (n.kind !== 'block' || !n.el?.classList) continue;
    if (!n.el.querySelector(':scope > .symbols')) continue;
    const sp = measureContentSpan(n.el, n.w, ':scope > .symbols > .sym, :scope > .sb-title > span');
    if (!sp) continue;
    const x0 = Math.max(0, sp.left - sp.padL), x1 = Math.min(n.w, sp.right + sp.padR);
    if (x1 - x0 < n.w - 1) { n.x += x0; n.w = Math.ceil(x1 - x0); }
  }

  // 수동 조정 반영: 노드별 위치 오프셋, 레이어 순서, 잠금 (자동 배치는 사용자 값을 덮어쓰지 않음)
  const modMap = {};
  for (const k of ['A', 'pair', 'B', 'below']) for (const m of project.regions[k]?.modules || []) modMap[m.id] = m;
  for (const n of nodes) {
    const m = n.moduleId && modMap[n.moduleId];
    if (!m) continue;
    const L = m.layout || {};
    const off = L.offsets?.[n.id];
    // 아래 섹션은 끌어서 순서만 바꿈(겹치지 않게) → 예전에 저장된 끌기 값은 무시
    if (off && !n.free && n.role !== 'section' && (off.x || off.y)) { n.x += off.x; n.y += off.y; n.manual = true; n.allowOverlap = true; }
    n.z = (n.z || 1) + (L.z || 0) * 10; // 레이어 순서: 한 단계 = 10 (흐름 요소와 자유 요소를 함께 정렬)
    n.locked = !!L.locked;
  }

  // 캔버스 = 실제 요소가 차지하는 영역 + 사방 같은 여백 (수동으로 옮긴 요소·회전 포함)
  // 좌우 폭이 달라도 바깥에 빈 공간을 남기지 않고, 요소를 안쪽으로 옮기면 캔버스도 줄어든다.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    if (n.kind === 'deco') continue;
    let bx = n.x, by = n.y, bw = n.w, bh = n.h;
    if (n.rot) {
      const a = n.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s2 = Math.abs(Math.sin(a));
      bw = n.w * c + n.h * s2; bh = n.w * s2 + n.h * c;
      bx = n.x + n.w / 2 - bw / 2; by = n.y + n.h / 2 - bh / 2;
    }
    minX = Math.min(minX, bx); minY = Math.min(minY, by);
    maxX = Math.max(maxX, bx + bw); maxY = Math.max(maxY, by + bh);
  }
  if (minX === Infinity) { minX = 0; minY = 0; maxX = 320 - P * 2; maxY = 200 - P * 2; } // 빈 외관표
  const dx = P - minX, dy = P - minY;
  for (const n of nodes) { n.x += dx; n.y += dy; }
  const width = Math.max(Math.round(maxX - minX + P * 2), 320);
  const height = Math.max(Math.round(maxY - minY + P * 2 + Math.max(0, D.extraBottom || 0)), 200);
  for (const n of nodes) if (n.kind === 'deco') { n.x = P; n.w = width - P * 2; }

  const heroInfo = (s) => (s.hero ? (s.hero.src + (s.hero.src === 'headshot' ? ':' + s.hero.idx : '')) : null);
  return {
    width, height, nodes,
    meta: {
      heroA: heroInfo(S.A), heroB: heroInfo(S.B), bandTop: bandTop + dy, bandH, shift: { x: dx, y: dy },
      origin: Object.fromEntries(Object.entries(origin).map(([k, o]) => [k, { x: o.x + dx, y: o.y + dy }])),
    },
  };
}

function freeImage(project, m) {
  if (['fullbody', 'token', 'pairIllust'].includes(m.type)) return { image: m.data.image, aspect: imageAspect(project, m.data.image) };
  if (m.type === 'headshots') {
    const im = m.data.images.find((x) => x.assetId);
    return im ? { image: im, aspect: imageAspect(project, im) } : null;
  }
  return null;
}
