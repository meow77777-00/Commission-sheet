// 외관 디테일 도안: 선화 도안 + 디테일 요소 SVG 렌더러 (외관표·편집기·썸네일 공용)
// 좌표계: 1000×1000 정사각 viewBox. 요소 좌표는 이 좌표계 기준이라 카드 크기가 바뀌어도 위치가 유지된다.
import { h, esc } from '../util.js';
import { styleVars, applyVars } from './style.js';
import { assetUrl } from '../core/assets.js';

const LINE = 'stroke="#8a8a8a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"';
const THIN = 'stroke="#8a8a8a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"';
const FILL = 'fill="#ffffff"';
const INK = '#8a8a8a';
const sideMark = (x, y, t) => `<g><circle cx="${x}" cy="${y}" r="30" fill="#efefef"/><text x="${x}" y="${y + 11}" font-size="32" font-weight="700" text-anchor="middle" fill="#888888" font-family="sans-serif">${t}</text></g>`;

// 손가락 사이 옅은 선 (손끝 쪽에서 아래로 사라짐)
const FADE = `<defs><linearGradient id="dtFade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${INK}" stop-opacity=".75"/><stop offset="1" stop-color="${INK}" stop-opacity="0"/></linearGradient></defs>`;
// 손 (캐릭터 왼손 등쪽: 엄지가 그림 오른쪽). 손가락을 붙인 단순한 실루엣
const HAND_OUTLINE = `<path d="M398 945 L 398 735 C 382 680 364 620 362 545 L 362 342 Q 362 304 386 304 Q 410 304 411 340 L 412 318
  L 412 252 Q 413 214 442 214 Q 470 214 471 250 L 472 236 Q 474 194 503 194 Q 532 194 534 236 L 535 254
  Q 537 222 563 222 Q 590 223 591 258 L 593 478 C 612 446 640 414 664 424 C 690 436 676 476 660 512
  C 640 556 622 590 612 632 C 604 668 600 700 600 735 L 600 945" ${FILL} ${LINE}/>
  <path d="M398 945 L 600 945" fill="none" ${LINE}/>`;
const FINGER_GAPS = `<path d="M411.5 330 L 413 470 M471.5 246 L 472 470 M534.5 250 L 534 470" fill="none" stroke="url(#dtFade)" stroke-width="4.5" stroke-linecap="round"/>`;
const NAILS = `<g fill="none" stroke="#c4c4c4" stroke-width="3.5" stroke-linecap="round">
  <path d="M374 330 Q 386 318 398 330"/><path d="M429 240 Q 442 228 455 240"/><path d="M490 222 Q 503 210 516 222"/><path d="M550 248 Q 563 236 576 248"/></g>`;
const PALM_LINES = `<g fill="none" stroke="#cccccc" stroke-width="4" stroke-linecap="round">
  <path d="M400 560 Q 480 535 560 555"/><path d="M415 600 Q 480 600 540 640"/></g>`;
const HAND = FADE + HAND_OUTLINE + FINGER_GAPS;

export const DETAIL_BASES = {
  faceFront: {
    label: '얼굴 정면', front: true,
    svg: `<path d="M244 425 C 192 402 168 470 198 520 C 214 546 240 554 262 548 M756 425 C 808 402 832 470 802 520 C 786 546 760 554 738 548" fill="none" ${LINE}/>
      <path d="M500 196 C 682 196 760 278 760 448 C 760 650 662 752 500 752 C 338 752 240 650 240 448 C 240 278 318 196 500 196 Z" ${FILL} ${LINE}/>
      <path d="M330 378 Q 382 356 436 372 M564 372 Q 618 356 670 378" fill="none" ${THIN}/>
      <circle cx="384" cy="448" r="17" fill="${INK}"/><circle cx="616" cy="448" r="17" fill="${INK}"/>
      <path d="M500 488 L 500 535" fill="none" ${THIN}/>
      <path d="M472 600 L 528 600" fill="none" ${THIN}/>`,
    marks: () => sideMark(120, 470, 'R') + sideMark(880, 470, 'L'),
  },
  faceSide: {
    label: '얼굴 측면', sided: 'mirrorR', // 기본: 캐릭터의 왼쪽 옆얼굴 (코가 그림 왼쪽)
    svg: `<path d="M540 196 C 410 196 326 262 316 382 L 306 452 Q 270 492 306 516 L 309 560 Q 304 600 322 644 C 346 712 426 752 540 752 C 694 752 772 648 772 466 C 772 296 686 196 540 196 Z" ${FILL} ${LINE}/>
      <path d="M574 424 C 624 398 656 452 640 504 C 630 540 598 552 576 538" fill="none" ${LINE}/>
      <circle cx="378" cy="440" r="16" fill="${INK}"/>
      <path d="M340 386 Q 372 372 408 382" fill="none" ${THIN}/>
      <path d="M312 606 L 338 606" fill="none" ${THIN}/>`,
  },
  earL: {
    label: '귀', side: 'L', // 캐릭터의 왼쪽 귀: 얼굴 쪽(앞)이 그림 왼쪽
    svg: `<path d="M330 410 C 320 286 404 196 524 196 C 652 196 744 290 744 440 C 744 610 664 700 604 790 C 568 846 492 858 466 806" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>
      <path d="M418 440 C 404 330 464 276 532 276 C 616 276 668 348 664 446 C 660 548 600 610 562 690" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>
      <path d="M468 474 C 462 404 528 376 566 414 C 590 440 584 474 566 490" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>
      <path d="M510 540 C 486 556 484 600 500 636 C 514 668 548 668 552 638 C 556 610 538 594 548 566 C 556 544 532 528 510 540 Z" fill="${INK}"/>`,
  },
  earR: { label: '귀', side: 'R', mirrorOf: 'earL' },
  handBack: { label: '손등', sided: 'mirrorR', svg: HAND + NAILS }, // 기본: 왼손 등
  handPalm: { label: '손바닥', sided: 'mirrorR', svg: `<g transform="translate(1000 0) scale(-1 1)">${HAND}</g>` + PALM_LINES }, // 기본: 왼손 바닥 (엄지가 그림 왼쪽)
  eye: {
    label: '눈', sided: 'mirrorL', // 기본: 캐릭터의 오른쪽 눈 (눈머리가 그림 오른쪽)
    svg: `<path d="M170 520 Q 470 300 830 500 Q 480 660 170 520 Z" ${FILL} ${LINE}/>
      <circle cx="500" cy="495" r="112" fill="none" ${LINE}/><circle cx="500" cy="495" r="48" fill="${INK}"/>
      <circle cx="532" cy="462" r="15" fill="#fff"/>
      <path d="M160 522 Q 470 290 842 498" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>
      <path d="M800 506 Q 826 518 816 536" fill="none" ${THIN}/>
      <path d="M220 300 Q 480 210 790 290" fill="none" ${THIN}/>`,
  },
  neck: {
    label: '목', front: true,
    // 턱 아래 둥근 얼굴선, 곧게 내려오는 목, 완만한 어깨선, 짧은 쇄골
    svg: `<g transform="translate(0 200)">
      <path d="M262 -200 C 262 -30 360 62 500 64 C 640 62 738 -30 738 -200" ${FILL} ${LINE}/>
      <path d="M400 52 L 401 300 C 402 360 372 382 300 408 C 210 440 120 462 92 512" fill="none" ${LINE}/>
      <path d="M600 52 L 599 300 C 598 360 628 382 700 408 C 790 440 880 462 908 512" fill="none" ${LINE}/>
      <path d="M300 488 C 370 494 420 500 452 516 M548 516 C 580 500 630 494 700 488" fill="none" ${THIN}/>
    </g>`,
    marks: () => sideMark(150, 610, 'R') + sideMark(850, 610, 'L'),
  },
  neckBack: {
    label: '목 뒤', back: true,
    // 뒤통수 아래선에서 이어지는 목, 어깨선 (쇄골 없음)
    svg: `<g transform="translate(0 200)">
      <path d="M232 -200 C 250 -40 318 34 396 80 L 400 300 C 401 360 372 382 300 408 C 210 440 120 462 92 512" fill="none" ${LINE}/>
      <path d="M768 -200 C 750 -40 682 34 604 80 L 600 300 C 599 360 628 382 700 408 C 790 440 880 462 908 512" fill="none" ${LINE}/>
    </g>`,
    marks: () => sideMark(150, 610, 'L') + sideMark(850, 610, 'R'),
  },
  upload: { label: '사용자 이미지' },
};
export const BASE_ORDER = ['faceFront', 'faceSide', 'earL', 'earR', 'handBack', 'handPalm', 'eye', 'neck', 'neckBack', 'upload'];

// 도안이 캐릭터의 어느 쪽인지 (좌우 구분)
export function sheetSide(sheet) {
  const b = DETAIL_BASES[sheet.base];
  if (!b) return null;
  if (b.side) return b.side;
  if (b.sided === 'mirrorR') return sheet.mirror ? 'R' : 'L';
  if (b.sided === 'mirrorL') return sheet.mirror ? 'L' : 'R';
  return sheet.side || null; // 업로드 도안은 사용자가 지정
}
const SIDE_KO = { L: '왼쪽', R: '오른쪽' };
export function sheetTitle(sheet) {
  if (sheet.caption && sheet.caption.trim()) return sheet.caption.trim();
  const b = DETAIL_BASES[sheet.base];
  const s = sheetSide(sheet);
  if (sheet.base === 'faceSide') return `${SIDE_KO[s]} 옆얼굴`;
  if (b?.front || b?.back) return b.label;
  return (s ? SIDE_KO[s] + ' ' : '') + (b?.label || '');
}

// ---------- 디테일 요소 ----------
export const ITEM_TYPES = {
  mole: { label: '점', w: 22, h: 22, color: '#5b4038' },
  scar: { label: '흉터', w: 180, h: 40, color: '#c98b86' },
  ringPiercing: { label: '링 피어싱', w: 60, h: 60, color: '#b8a16a' },
  studPiercing: { label: '스터드 피어싱', w: 34, h: 34, color: '#a9b4c2' },
  earring: { label: '귀걸이', w: 70, h: 160, color: '#b8a16a' },
  ring: { label: '반지', w: 90, h: 46, color: '#b8a16a' },
  necklace: { label: '목걸이', w: 420, h: 160, color: '#b8a16a' },
  tattoo: { label: '문신', w: 140, h: 140, color: '#3f4a6b', shape: 'star' },
  draw: { label: '자유 그리기', w: 1, h: 1, color: '#d0505a' },
  arrow: { label: '화살표', w: 220, h: 40, color: '#d0505a' },
  label: { label: '설명 텍스트', w: 260, h: 56, color: '#3b3532', text: '설명' },
};
export const ITEM_ORDER = Object.keys(ITEM_TYPES);
export const TATTOO_SHAPES = { star: '별', heart: '하트', flower: '꽃', moon: '달', cross: '십자', wave: '물결' };

function tattooPath(shape, w, h) {
  const sx = w / 200, sy = h / 200;
  const P = {
    star: 'M0 -95 L 24 -30 L 92 -30 L 37 10 L 58 78 L 0 38 L -58 78 L -37 10 L -92 -30 L -24 -30 Z',
    heart: 'M0 85 C -110 10 -95 -85 -30 -80 C 0 -78 0 -50 0 -40 C 0 -50 0 -78 30 -80 C 95 -85 110 10 0 85 Z',
    flower: 'M0 -20 C -30 -100 30 -100 0 -20 C 70 -70 100 -10 20 0 C 100 20 60 90 0 25 C -60 90 -100 20 -20 0 C -100 -10 -70 -70 0 -20 Z M -14 0 A 14 14 0 1 0 14 0 A 14 14 0 1 0 -14 0',
    moon: 'M30 -90 A 92 92 0 1 0 30 90 A 72 72 0 1 1 30 -90 Z',
    cross: 'M-15 -95 L 15 -95 L 15 -15 L 95 -15 L 95 15 L 15 15 L 15 95 L -15 95 L -15 15 L -95 15 L -95 -15 L -15 -15 Z',
    wave: 'M-95 0 C -70 -50 -40 -50 -20 0 C 0 50 30 50 50 0 C 65 -35 85 -35 95 -10',
  };
  return `<path d="${P[shape] || P.star}" transform="scale(${sx} ${sy})" vector-effect="non-scaling-stroke"`;
}

export function itemSVG(it) {
  const { w, h: hh } = it;
  const c = it.color || ITEM_TYPES[it.kind]?.color || '#333';
  const sw = it.sw || 6;
  let body = '';
  switch (it.kind) {
    case 'mole': body = `<ellipse rx="${w / 2}" ry="${hh / 2}" fill="${c}"/>`; break;
    case 'scar': {
      const n = Math.max(2, Math.round(w / 40));
      let st = '';
      for (let i = 1; i < n; i++) { const x = -w / 2 + (w * i) / n; st += `M${x - 6} ${-hh / 2 + 4} L ${x + 6} ${hh / 2 - 4} `; }
      body = `<path d="M${-w / 2} 0 Q 0 ${-hh / 3} ${w / 2} 0" fill="none" stroke="${c}" stroke-width="${sw + 2}" stroke-linecap="round"/><path d="${st}" stroke="${c}" stroke-width="${Math.max(2, sw - 2)}" stroke-linecap="round"/>`;
      break;
    }
    case 'ringPiercing': body = `<ellipse rx="${w / 2 - sw / 2}" ry="${hh / 2 - sw / 2}" fill="none" stroke="${c}" stroke-width="${sw}"/><circle cy="${hh / 2 - sw / 2}" r="${sw * 1.1}" fill="${c}"/>`; break;
    case 'studPiercing': body = `<ellipse rx="${w / 2}" ry="${hh / 2}" fill="${c}" stroke="#00000033" stroke-width="2"/><circle cx="${-w / 7}" cy="${-hh / 7}" r="${Math.min(w, hh) / 7}" fill="#ffffffcc"/>`; break;
    case 'earring': {
      const r = Math.min(w / 2, hh * 0.22);
      body = `<path d="M0 ${-hh / 2} Q ${w / 3} ${-hh / 2} ${w / 4} ${-hh / 2 + hh * 0.18} L 0 ${hh / 2 - r * 2.2}" fill="none" stroke="${c}" stroke-width="${sw * 0.7}" stroke-linecap="round"/>
        <path d="M0 ${hh / 2 - r * 2.2} C ${r * 1.3} ${hh / 2 - r} ${r} ${hh / 2} 0 ${hh / 2} C ${-r} ${hh / 2} ${-r * 1.3} ${hh / 2 - r} 0 ${hh / 2 - r * 2.2} Z" fill="${c}"/>`;
      break;
    }
    case 'ring': body = `<rect x="${-w / 2}" y="${-hh / 2}" width="${w}" height="${hh}" rx="${hh / 2}" fill="none" stroke="${c}" stroke-width="${sw}"/><rect x="${-w / 2 + sw * 1.5}" y="${-hh / 2 + sw}" width="${w - sw * 3}" height="${Math.max(2, hh / 5)}" rx="2" fill="#ffffff88"/>`; break;
    case 'necklace': {
      const pr = Math.min(w, hh) * 0.13;
      body = `<path d="M${-w / 2} ${-hh / 2} Q 0 ${hh / 2 + hh * 0.2} ${w / 2} ${-hh / 2}" fill="none" stroke="${c}" stroke-width="${sw * 0.7}" stroke-dasharray="${sw * 1.6} ${sw * 0.9}" stroke-linecap="round"/>
        <path d="M0 ${hh * 0.32} l ${pr} ${pr * 1.3} l ${-pr} ${pr * 1.3} l ${-pr} ${-pr * 1.3} Z" fill="${c}"/>`;
      break;
    }
    case 'tattoo': {
      const filled = it.shape !== 'wave' && it.fill !== false;
      body = `${tattooPath(it.shape || 'star', w, hh)} fill="${filled ? c : 'none'}" fill-opacity="${filled ? 0.85 : 1}" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
      break;
    }
    case 'draw': {
      const pts = it.points || [];
      if (pts.length) {
        const d = pts.map((p, i) => `${i ? 'L' : 'M'}${(p[0] - 0.5) * w} ${(p[1] - 0.5) * hh}`).join(' ');
        body = `<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
      }
      break;
    }
    case 'arrow': {
      const head = Math.min(hh * 0.9, 34);
      body = `<path d="M${-w / 2} 0 L ${w / 2 - 4} 0" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/><path d="M${w / 2 - head} ${-head * 0.6} L ${w / 2} 0 L ${w / 2 - head} ${head * 0.6}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    }
    case 'label': {
      const fs = hh * 0.78;
      body = `<text y="${fs * 0.34}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${c}" font-family="'Pretendard','Noto Sans KR','Noto Sans CJK KR',sans-serif" ${it.bg ? `paint-order="stroke" stroke="#fff" stroke-width="${fs * 0.18}"` : ''}>${esc(it.text || '')}</text>`;
      break;
    }
  }
  return `<g data-item="${esc(it.id)}" transform="translate(${it.x} ${it.y}) rotate(${it.rot || 0})">${body}</g>`;
}

export function detailSVG(sheet, { withMarks = true } = {}) {
  const b = DETAIL_BASES[sheet.base] || {};
  let base = '';
  if (sheet.base === 'upload') {
    const url = sheet.uploadAssetId ? assetUrl(sheet.uploadAssetId) : '';
    base = url ? `<image href="${url}" x="0" y="0" width="1000" height="1000" preserveAspectRatio="xMidYMid meet"/>` : '<rect x="40" y="40" width="920" height="920" rx="30" fill="none" stroke="#d4d4d4" stroke-width="6" stroke-dasharray="20 14"/>';
  } else {
    const src = b.mirrorOf ? DETAIL_BASES[b.mirrorOf].svg : b.svg;
    const mirror = !!b.mirrorOf || ((b.sided) && sheet.mirror);
    base = mirror ? `<g transform="translate(1000 0) scale(-1 1)">${src}</g>` : src;
  }
  const marks = withMarks && b.marks ? b.marks() : '';
  const items = (sheet.items || []).map(itemSVG).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid meet">${base}${marks}${items}</svg>`;
}

export const DETAIL_BASE_LABELS = Object.fromEntries(Object.entries(DETAIL_BASES).map(([k, v]) => [k, v.label]));

export function renderDetailCard(project, regionKey, sheet, size, opts = {}) {
  const card = h('div', { class: 'detail-card' });
  applyVars(card, styleVars(project, regionKey, { style: { cardless: false } }));
  const art = h('div', { class: 'detail-art', html: detailSVG(sheet) });
  card.append(art);
  const side = sheetSide(sheet);
  if (side) card.append(h('div', { class: 'detail-side' }, side));
  if (opts.showCaption !== false) card.append(h('div', { class: 'detail-cap' }, sheetTitle(sheet)));
  return card;
}
