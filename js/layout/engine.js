// 동적 레이아웃 엔진
// 프로젝트 상태(활성 모듈, 이미지 비율, 텍스트 분량, 우선순위, 사용자 지정)를 받아
// 절대 좌표 노드 목록(Scene)을 계산한다. 조합별 고정 템플릿은 없다.
import { MODULE_TYPES, moduleHasContent, placementOf } from '../core/schema.js';
import { renderBlock } from '../render/blocks.js';
import { measureBlock } from './measure.js';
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
  const info = flow.filter((m) => m.type !== 'pairInfo' && m.type !== 'pairIllust');
  return { header, illust, info, free };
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
  let cw = shots.length ? H * 0.34 * scaleOf(shots[0].module) : 0;
  let stackH = 0, cols = 0, rows = 0, detH = 0, detW = 0;
  if (shots.length) {
    stackH = cw * invSum + (shots.length - 1) * SG;
    if (stackH > topTarget + 0.5) {
      cw = Math.max((topTarget - (shots.length - 1) * SG) / invSum, H * 0.18);
      stackH = cw * invSum + (shots.length - 1) * SG;
    }
  }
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
  return b._mw[w];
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

// 상단 줄 채우기: 캐릭터 영역 전체 폭을 쓰고 바깥쪽 끝에 정렬 (A는 왼쪽 끝, B는 오른쪽 끝)
// 글 블록(이름·성격 등)이 위, 팔레트 같은 칩 블록이 아래(이미지 쪽)에 쌓인다.
const COMPACT = new Set(['palette', 'symbols']);
function packTop(blocks, cols, G) {
  if (!cols.length) return null;
  const range = [cols[0][0], cols[cols.length - 1][1]];
  const w = range[1] - range[0];
  const ordered = [...blocks.filter((b) => !COMPACT.has(b.module.type)), ...blocks.filter((b) => COMPACT.has(b.module.type))];
  const placed = [];
  let base = 0;
  for (const b of ordered.reverse()) {
    const hh = blockHeight(b, w);
    placed.push({ b, x0: range[0], x1: range[1], base, h: hh });
    base += hh + G;
  }
  return { h: Math.max(0, base - G), placed };
}

// ---------- 메인 ----------
export function computeLayout(project) {
  const D = project.design;
  const G = D.gap, P = D.padding, H = D.bandHeight;
  const ctx = { nameA: profileName(project, 'A'), nameB: profileName(project, 'B') };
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
  const headerW0 = C.header ? (hasTopSides ? Math.max(centerBandW, 480) : 0) : 0;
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
    const packA = topA.length ? packTop(topA, clipCols(colsA, 'A').length ? clipCols(colsA, 'A') : [[P, hb ? hL : cLine]], G) : null;
    const packB = topB.length ? packTop(topB, clipCols(colsB, 'B').length ? clipCols(colsB, 'B') : [[hb ? hR : cLine, W - P]], G) : null;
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
  const packBelow = (blocks, cand, key) => {
    for (const b of blocks) {
      let best = null;
      for (const [x0, x1] of cand) {
        const w = x1 - x0;
        const top = bottomAt(x0, x1, bandTop);
        const hh = blockHeight(b, b.image ? w : w);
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
        if (uw && uw < bw) { const nw = Math.max(200, uw); if (key === 'B') bx += bw - nw; bw = nw; hh = blockHeight(b, bw); }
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
        else nodes.push({ ...base, kind: 'block', id: m.id, el: b.el, h: measureBlock(b.el, r.w) });
      }
    }
  }

  // 수동 조정 반영: 노드별 위치 오프셋, 레이어 순서, 잠금 (자동 배치는 사용자 값을 덮어쓰지 않음)
  const modMap = {};
  for (const k of ['A', 'pair', 'B']) for (const m of project.regions[k].modules) modMap[m.id] = m;
  for (const n of nodes) {
    const m = n.moduleId && modMap[n.moduleId];
    if (!m) continue;
    const L = m.layout || {};
    const off = L.offsets?.[n.id];
    if (off && !n.free && (off.x || off.y)) { n.x += off.x; n.y += off.y; n.manual = true; n.allowOverlap = true; }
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
