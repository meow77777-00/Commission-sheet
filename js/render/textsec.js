// 아래 섹션: 글 자료 (관계성 · 서사 · 요청 등 자유롭게 쓰는 칸)
// 섹션 = 칸들을 1~3단으로 배치. 칸 종류: 'text'(글 칸) · 'rel'(관계 요약) · 'mood'(무드보드)
// 단 나누기: 'auto' = 칸마다 실제 높이를 재서 높이가 고르게, 'manual' = 칸마다 단을 직접 고름
// 칸.span = 단을 나누지 않고 섹션 폭 전체 (그 칸 앞뒤로 단 묶음이 끊김)
import { h, richEmpty } from '../util.js';
import { assetUrl, effectiveCrop } from '../core/assets.js';
import { txBlockHasContent, charKeys, charName } from '../core/schema.js';
import { sanitizeHtml } from '../editors/sanitize.js';
import { croppedImg } from './outfit.js';
import { measureBlock, measureInWrap } from '../layout/measure.js';

export const newTextBlock = (uid) => ({ id: uid('tb'), kind: 'text', hidden: false, col: 0, span: false, title: '', html: '', images: [], imgPos: 'top', imgH: 520 });
// 관계 요약: 두상(외관표 A·B 두상에서 자동, 직접 올리기도 가능) + 관계 이름 + 서로를 향한 한 줄 + 태그
export const newRelBlock = (uid) => ({ id: uid('tb'), kind: 'rel', hidden: false, col: 0, span: false, title: '', relName: '', lineAB: '', lineBA: '', tags: [],
  headA: 0, headB: 0, ownA: null, ownB: null, headSize: 220, shape: 'round', showNames: true, descA: '', descB: '', showDir: false });
// 무드보드: 사진 여러 장을 줄 맞춤(같은 줄 같은 높이, 줄마다 폭 꽉) + 키워드 + 짧은 설명
export const newMoodBlock = (uid) => ({ id: uid('tb'), kind: 'mood', hidden: false, col: 0, span: false, title: '', images: [], rowH: 300, keywords: [], kwPos: 'bottom', html: '' });

// 프로필 카드: 사진 + 자유 글 (가로형 = 사진 왼쪽·글 오른쪽, 세로형 = 사진 위·글 아래)
// src: 'own'(이 칸에 올린 사진) | 'A0','B1'…(외관표 A/B 두상 i번째) | 'none'(사진 없이 글만)
export const newCardBlock = (uid, src = 'own') => ({ id: uid('tb'), kind: 'card', hidden: false, col: 0, span: false, title: '', html: '',
  layout: 'h', src, own: null, ratio: 'sq', picWH: 34, picWV: 80 });

// 프로필 카드 묶음: 카드 여러 장을 한곳에 모아 격자로 (모양·한 줄 장수·사진 비율/폭은 묶음 공통, 사진·제목·글은 카드마다)
export const newCardItem = (uid, src = 'own') => ({ id: uid('pc'), hidden: false, title: '', html: '', src, own: null });
// v: 2 = 단 안에 놓이는 기본값(span false)으로 만든 묶음 (v 없는 예전 묶음은 불러올 때 단 안으로 되돌림)
export const newCardGroup = (uid, src = 'own') => ({ id: uid('tb'), kind: 'cards', v: 2, hidden: false, col: 0, span: false, title: '',
  layout: 'v', perRow: 0, ratio: 'sq', picWH: 34, picWV: 80, cards: [newCardItem(uid, src)] });

// 관계도: 외관표 캐릭터 수만큼 동그라미(두상·이름·간단한 소개)를 도형 모양으로 놓고, 두 사람 사이마다 방향별 화살표 + 관계 글
// nodes[키] = { head: 두상 번호 | 'none', desc }, links['키1>키2'] = 키1이 키2에게 (글이 있는 방향만 화살표), exclude = 이 관계도에서 뺀 캐릭터
export const newRelMap = (uid) => ({ id: uid('tb'), kind: 'relmap', hidden: false, col: 0, span: true, title: '', nodes: {}, links: {}, exclude: [],
  headSize: 200, shape: 'circle', showNames: true, spread: 100 });

// 키 비교: 캐릭터마다 실루엣을 같은 바닥선에 키 비례로 세움 (키 = 프로필 '키' 칸 숫자, 패널에서 직접 넣으면 그 값)
export const newHeights = (uid) => ({ id: uid('tb'), kind: 'heights', hidden: false, col: 0, span: false, title: '', exclude: [], manual: {},
  maxH: 420, lineMode: 'tallest', sort: 'order', showNames: true });

export const blockHasContent = txBlockHasContent;

const aspectOf = (project, im) => {
  const mt = project?.assets?.[im.assetId];
  if (!mt?.w || !mt?.h) return 1;
  const c = im.crop;
  return c && c.w > 0 ? (c.w * mt.w) / (c.h * mt.h) : mt.w / mt.h;
};
const picOf = (im) => (im.crop && im.crop.w > 0 ? croppedImg(im.assetId, im.crop) : h('img', { src: assetUrl(im.assetId), alt: '' }));

function tagRow(tags, cls) {
  const list = (tags || []).filter((t) => String(t.text || '').trim());
  if (!list.length) return null;
  return h('div', { class: 'tags shape-pill fill-soft ' + cls },
    list.map((t) => { const el = h('span', { class: 'tag' }, t.text); if (t.color) el.style.setProperty('--tag', t.color); return el; }));
}

// 사진 줄: 같은 높이로 나란히, 칸 폭을 넘지 않고 최대 높이(imgH)를 넘지 않게
function imageRow(project, b) {
  const ims = (b.images || []).filter((im) => im.assetId);
  if (!ims.length) return null;
  const as = ims.map((im) => aspectOf(project, im));
  const asum = as.reduce((t, a) => t + a, 0) || 1;
  const maxH = b.imgH || 520;
  return h('div', { class: 'tx-imgs ' + (b.imgPos === 'bottom' ? 'bottom' : 'top'), style: { maxWidth: `calc(${maxH}px * ${asum} + ${(ims.length - 1) * 0.5}em)` } },
    ims.map((im, i) => h('figure', { class: 'tx-fig', style: { flex: `${as[i] / asum} 1 0` } },
      h('div', { class: 'tx-pic', style: { aspectRatio: String(as[i]) } }, picOf(im)))));
}

function renderTextBlock(project, b) {
  const title = String(b.title || '').trim();
  const html = sanitizeHtml(b.html || '');
  const imgs = imageRow(project, b);
  return h('div', { class: 'tx-blk' },
    b.imgPos !== 'bottom' ? imgs : null,
    title ? h('div', { class: 'tx-title' }, title) : null,
    !richEmpty(html) ? h('div', { class: 'rt tx-body', html }) : null,
    b.imgPos === 'bottom' ? imgs : null);
}

// ── 관계 요약 ──
// 쪽(A/B)별 두상: 'own' = 이 칸에 직접 올린 사진, 'none' = 표시 안 함, 숫자 = 외관표 두상 i번째 (없으면 첫 두상)
export function relHead(project, b, side) {
  const src = b['head' + side] ?? 0;
  if (src === 'none') return null;
  if (src === 'own') { const o = b['own' + side]; return o?.assetId ? { assetId: o.assetId, crop: o.crop || null } : null; }
  const hm = project?.regions?.[side]?.modules.find((m) => m.type === 'headshots' && m.enabled);
  const ims = hm?.data.images || [];
  const im = ims[+src]?.assetId ? ims[+src] : ims.find((x) => x?.assetId);
  return im ? { assetId: im.assetId, crop: effectiveCrop(project, im) } : null;
}
// 1:1 칸에 맞게: 자르기 영역 안에서 가운데 정사각형 (세로로 긴 사진은 얼굴 쪽인 위를 조금 더)
// 자르기 영역 안에서 가운데로 원하는 비율(R = 가로/세로)만큼 (세로로 남는 사진은 얼굴 쪽인 위를 조금 더)
export function ratioPic(project, ref, R) {
  const mt = project?.assets?.[ref.assetId];
  const W = mt?.w || 1, H = mt?.h || 1;
  const c = ref.crop && ref.crop.w > 0 && ref.crop.h > 0 ? ref.crop : { x: 0, y: 0, w: 1, h: 1 };
  const pw = c.w * W, ph = c.h * H;
  let w = pw, hh = pw / R;
  if (hh > ph) { hh = ph; w = ph * R; }
  const left = c.x * W + (pw - w) / 2;
  const top = c.y * H + (ph - hh) * (ph - hh > 0.5 ? 0.3 : 0.5);
  return croppedImg(ref.assetId, { x: left / W, y: top / H, w: w / W, h: hh / H });
}
export const squarePic = (project, ref) => ratioPic(project, ref, 1);

// 프로필 카드형: 1줄 = [A 두상] [가운데: 한 줄 · ←관계 이름→ · 한 줄] [B 두상], 2줄 = 두상 바로 아래 이름 + 간단한 프로필
// 가운데 칸은 내용 폭만큼(최대 20em) → 두상 사이가 너무 벌어지지 않음. 화살표는 사진 높이의 가운데.
function renderRelBlock(project, b, ctx) {
  const title = String(b.title || '').trim();
  const nameA = ctx.nameA || 'A', nameB = ctx.nameB || 'B';
  const acc = (k) => project?.regions?.[k]?.design?.accent || (k === 'A' ? '#7f9cc4' : '#d08c9c');
  const cells = [];
  let anyPic = false;
  for (const k of ['A', 'B']) {
    const ref = relHead(project, b, k);
    const col = k === 'A' ? 1 : 3;
    if (ref) { anyPic = true; cells.push(h('div', { class: 'rl-side rl-pic ' + k, style: { '--acc': acc(k), gridColumn: col, gridRow: 1 } }, squarePic(project, ref))); }
    const desc = String(b['desc' + k] || '').trim();
    const showName = b.showNames !== false;
    if (showName || desc) {
      cells.push(h('div', { class: 'rl-info ' + k + (ref ? '' : ' solo'), style: { '--acc': acc(k), gridColumn: col, gridRow: ref ? 2 : 1 } },
        showName ? h('div', { class: 'rl-name' }, k === 'A' ? nameA : nameB) : null,
        desc ? h('div', { class: 'rl-desc' }, desc) : null));
    }
  }
  const line = (txt, from, to, k) => (String(txt || '').trim()
    ? h('div', { class: 'rl-line ' + (k === 'A' ? 'ab' : 'ba'), style: { '--acc': acc(k) } },
      b.showDir ? h('div', { class: 'rl-dir' }, `${from} → ${to}`) : null,
      h('div', { class: 'rl-say' }, String(txt).trim()))
    : null);
  const rel = String(b.relName || '').trim();
  cells.push(h('div', { class: 'rl-mid', style: { gridColumn: 2, gridRow: 1 } },
    line(b.lineAB, nameA, nameB, 'A'),
    h('div', { class: 'rl-axis' + (rel ? '' : ' bare') },
      h('span', { class: 'rl-ar l', style: { '--acc': acc('A') } }),
      rel ? h('span', { class: 'rl-rel' }, rel) : null,
      h('span', { class: 'rl-ar r', style: { '--acc': acc('B') } })),
    line(b.lineBA, nameB, nameA, 'B')));
  return h('div', { class: `tx-blk tx-rel shape-${b.shape || 'round'}` + (anyPic ? '' : ' no-pic'), style: { '--rh': (b.headSize || 220) + 'px' } },
    title ? h('div', { class: 'tx-title' }, title) : null,
    h('div', { class: 'rl-row' }, cells),
    tagRow(b.tags, 'rl-tags'));
}

// ── 프로필 카드 ──
// 카드 사진 출처: 'own' | 'none' | '<캐릭터 키>:<두상 번호>' (예전 저장본 'A0'·'B1'도 그대로 읽음) → 실제 캐릭터를 가리킴(순서를 바꿔도 같은 사람)
export function cardSrcKey(src) {
  const m = /^(.+):(\d+)$/.exec(src || '') || /^([AB])(\d+)$/.exec(src || '');
  return m ? { key: m[1], idx: +m[2] } : null;
}
export function cardPic(project, b) {
  const src = b.src || 'own';
  if (src === 'none') return null;
  if (src === 'own') return b.own?.assetId ? { assetId: b.own.assetId, crop: b.own.crop || null } : null;
  const r = cardSrcKey(src);
  if (!r) return null;
  return relHead(project, { ['head' + r.key]: r.idx }, r.key);
}
const CARD_RATIO = { sq: 1, '34': 3 / 4, '43': 4 / 3 };
function renderCardBlock(project, b, inner = false) {
  const ref = cardPic(project, b);
  const title = String(b.title || '').trim();
  const html = sanitizeHtml(b.html || '');
  const hasText = !richEmpty(html);
  if (!ref && !title && !hasText) return null;
  const vert = b.layout === 'v';
  const side = cardSrcKey(b.src)?.key || null;
  const acc = side ? (project?.regions?.[side]?.design?.accent || null) : null;
  let pic = null;
  if (ref) {
    const R = b.ratio === 'orig' ? aspectOf(project, ref) : (CARD_RATIO[b.ratio] || 1);
    const pw = Math.max(10, Math.min(100, vert ? (b.picWV || 80) : (b.picWH || 34)));
    pic = h('div', { class: 'pc-pic', style: { aspectRatio: String(R), [vert ? 'width' : 'flexBasis']: pw + '%' } },
      b.ratio === 'orig' ? picOf(ref) : ratioPic(project, ref, R));
  }
  return h('div', { class: `${inner ? '' : 'tx-blk '}tx-card ${vert ? 'v' : 'h'}` + (ref ? '' : ' nopic'), style: acc ? { '--acc': acc } : null },
    pic,
    title || hasText ? h('div', { class: 'pc-text' },
      title ? h('div', { class: 'pc-name' }, title) : null,
      hasText ? h('div', { class: 'rt tx-body', html }) : null) : null);
}

// 묶음: 한 줄 장수 = perRow(1~4) 또는 자동(가로형 1장씩 쌓기 / 세로형은 칸 폭에서 카드 최소 폭으로 계산, 카드 수보다 많지 않게). 덜 찬 마지막 줄은 가운데
const CARD_MIN_W = { h: 560, v: 300 };
// 자동: 가로형은 한 줄에 1장씩 세로로 쌓기, 세로형은 칸 폭에 맞게
export function cardsPerRow(g, n, colW, gapPx) {
  if (g.perRow > 0) return Math.max(1, Math.min(4, g.perRow, n));
  if (g.layout === 'h') return 1;
  const mw = CARD_MIN_W[g.layout === 'h' ? 'h' : 'v'];
  return Math.max(1, Math.min(4, n, Math.floor((colW + gapPx) / (mw + gapPx))));
}
function renderCardGroup(project, g, colW, em) {
  const shared = { layout: g.layout, ratio: g.ratio, picWH: g.picWH, picWV: g.picWV };
  const els = (g.cards || []).filter((c) => !c.hidden).map((c) => renderCardBlock(project, { ...c, ...shared }, true)).filter(Boolean);
  const title = String(g.title || '').trim();
  if (!els.length && !title) return null;
  const GAP = 1; // em
  const n = cardsPerRow(g, els.length, colW, GAP * em);
  return h('div', { class: 'tx-blk tx-cards', style: { '--pcn': n } },
    title ? h('div', { class: 'tx-title' }, title) : null,
    els.length ? h('div', { class: 'pc-group pc-' + (g.layout === 'h' ? 'h' : 'v') }, els) : null);
}

// ── 관계도 ──
export const relMapKeys = (project, b) => charKeys(project).filter((k) => !(b.exclude || []).includes(k));
// 도형 위 자리(가운데 기준 단위 원): 2명 = 양옆, 3·5명 = 꼭짓점이 위(1번), 4·6명 = 윗변이 평평(1번 = 왼쪽 위)
function polyAngles(n) {
  if (n === 1) return [Math.PI / 2];
  if (n === 2) return [Math.PI, 0];
  // 짝수 명은 1번이 왼쪽 위에서 시작해 시계 방향 (읽는 순서대로)
  const off = -Math.PI / 2 - (n % 2 === 0 ? Math.PI / n : 0);
  return Array.from({ length: n }, (_, i) => off + (i * 2 * Math.PI) / n);
}
function renderRelMap(project, b, ctx, colW, em) {
  const keys = relMapKeys(project, b);
  const title = String(b.title || '').trim();
  if (!keys.length) return title ? h('div', { class: 'tx-blk tx-relmap' }, h('div', { class: 'tx-title' }, title)) : null;
  const scale = parseFloat(ctx.scale) || 1;
  const measure = (el, w) => {
    el.style.position = 'static'; el.style.width = w + 'px';
    const wrap = ctx.el ? ctx.el.cloneNode(false) : h('div', { class: 'sb' });
    const inner = h('div', { class: 'tx-relmap', style: { fontSize: `calc(1em * ${scale})`, display: 'flow-root' } }, el);
    wrap.append(inner);
    const hh = measureBlock(wrap, w);
    inner.remove(); el.remove();
    return hh;
  };
  // 너무 퍼지지 않게: 2명 56em, 3명 44em, 4명 이상 52em까지
  const W = Math.min(colW, (keys.length <= 2 ? 56 : keys.length === 3 ? 44 : 52) * em);
  const D = Math.max(60, Math.min(b.headSize || 200, W * (keys.length <= 2 ? 0.3 : 0.22)));
  const nodeW = Math.max(D, 9 * em);
  const acc = (k) => project?.regions?.[k]?.design?.accent || '#999';
  const n = keys.length;
  const ang = polyAngles(n);
  // 각 사람: 사진 + 이름 + 소개 (위쪽 자리는 글이 사진 위, 아래쪽 자리는 아래)
  const nodes = keys.map((k, i) => {
    const nd = (b.nodes || {})[k] || {};
    const head = nd.head ?? 0;
    const ref = head === 'none' ? null : relHead(project, { ['head' + k]: head }, k);
    const desc = String(nd.desc || '').trim();
    const up = n >= 3 && Math.sin(ang[i]) < -0.3;
    const info = (b.showNames !== false || desc) ? h('div', { class: 'rm-info' },
      b.showNames !== false ? h('div', { class: 'rm-name' }, charName(project, k)) : null,
      desc ? h('div', { class: 'rm-desc' }, desc) : null) : null;
    const infoH = info ? measure(info.cloneNode(true), nodeW) : 0;
    const picH = ref ? D : 0;
    return { k, i, ref, up, info, infoH, picH, h: picH + (info ? infoH + 0.3 * em : 0) };
  });
  const nodeH = Math.max(...nodes.map((x) => x.h));
  // 가로로 꽉 차게, 세로는 겹치지 않을 만큼. 바깥쪽 글이 칸 밖으로 나가면 도형을 안쪽으로 줄여 다시 (최대 8번)
  const cosMax = Math.max(...ang.map((a) => Math.abs(Math.cos(a)))) || 1;
  const lw = Math.min(14 * em, Math.max(8 * em, W * 0.26));
  const off = 0.45 * em; // 두 화살표 사이 반 간격
  const labelCache = new Map();
  const labelSize = (txt, from, align) => {
    const key = txt + '|' + align;
    if (labelCache.has(key)) return labelCache.get(key);
    const probe = h('div', { class: 'rm-lab', style: { '--acc': acc(from), textAlign: align, position: 'static', display: 'inline-block', width: 'max-content', maxWidth: lw + 'px' } }, txt);
    const wrap = ctx.el ? ctx.el.cloneNode(false) : h('div', { class: 'sb' });
    wrap.append(h('div', { class: 'tx-relmap', style: { fontSize: `calc(1em * ${scale})` } }, probe));
    const sz = measureInWrap(wrap, probe);
    labelCache.set(key, sz); return sz;
  };
  // 같은 높이에 놓이는 두 사람(삼각형 아래 두 명 등)은 세로로 떼어 놓을 수 없으므로, 가로로 겹치지 않을 만큼은 늘 벌려 둠
  // (예전: 칸이 좁거나 '간격'을 줄이면 이 둘이 겹친 채 세로 반지름만 계속 커져 관계도가 아래로 매우 길게 늘어났음)
  let RxMin = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dS = Math.abs(Math.sin(ang[i]) - Math.sin(ang[j])), dC = Math.abs(Math.cos(ang[i]) - Math.cos(ang[j]));
    if (n >= 3 && dS < 0.05 && dC > 0.05) RxMin = Math.max(RxMin, (nodeW + 2 * em) / dC);
  }
  const build = (Rx) => {
    Rx = Math.max(Rx, RxMin);
    let Ry = n <= 2 ? 0 : Rx * ({ 3: 0.62, 4: 0.6, 5: 0.7, 6: 0.72 }[n] || 0.7);
    const pos = (R2) => ang.map((a) => ({ x: W / 2 + Rx * Math.cos(a), y: R2 * Math.sin(a) }));
    // 가로로 겹치는 두 사람은 위아래로 필요한 만큼만 떼어 놓음(한 번에 계산)
    if (n >= 3) {
      const Q = pos(1);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dS = Math.abs(Q[i].y - Q[j].y);
        if (dS > 0.05 && Math.abs(Q[i].x - Q[j].x) < nodeW + 2 * em) Ry = Math.max(Ry, (nodeH + 5 * em) / dS);
      }
    }
    const P = pos(Ry);
    // 화살표·글: 글이 있는 방향만
    const lines = [], labels = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const A = keys[i], B = keys[j];
      const tAB = String((b.links || {})[A + '>' + B] || '').trim();
      const tBA = String((b.links || {})[B + '>' + A] || '').trim();
      if (!tAB && !tBA) continue;
      const pi = P[i], pj = P[j];
      const dx = pj.x - pi.x, dy = pj.y - pi.y, L = Math.hypot(dx, dy) || 1;
      let nx = -dy / L, ny = dx / L;
      // 바깥쪽(도형 가운데에서 먼 쪽)을 +n 으로
      const mx = (pi.x + pj.x) / 2 - W / 2, my = (pi.y + pj.y) / 2;
      if (nx * mx + ny * my < 0 || (n === 2 && ny > 0)) { nx = -nx; ny = -ny; }
      const cut = D / 2 + 0.5 * em;
      for (const [from, txt, sgn, src, dst] of [[A, tAB, 1, pi, pj], [B, tBA, -1, pj, pi]]) {
        if (!txt) continue;
        const sx = src.x + (dst.x - src.x) / L * cut + nx * off * sgn, sy = src.y + (dst.y - src.y) / L * cut + ny * off * sgn;
        const ex = dst.x - (dst.x - src.x) / L * cut + nx * off * sgn, ey = dst.y - (dst.y - src.y) / L * cut + ny * off * sgn;
        lines.push({ sx, sy, ex, ey, color: acc(from) });
        // 글은 자기 화살표 쪽으로 붙여 정렬(옆으로 놓이면 화살표 쪽 끝에 맞춤), 글 길이만큼만 상자
        const sx2 = nx * sgn, sy2 = ny * sgn;
        const align = Math.abs(sx2) > 0.5 ? (sx2 > 0 ? 'left' : 'right') : 'center';
        const sz = labelSize(txt, from, align);
        const gap = off + 0.5 * em;
        const cx = (sx + ex) / 2 + sx2 * (gap + Math.abs(nx) * sz.w / 2), cy = (sy + ey) / 2 + sy2 * (gap + Math.abs(ny) * sz.h / 2);
        // 글이 화살표 길이 방향으로 차지하는 길이 → 화살표가 이보다 짧으면 글이 사진에 닿음
        const ux2 = (ex - sx), uy2 = (ey - sy), aL = Math.hypot(ux2, uy2) || 1;
        const along = Math.abs(ux2 / aL) * sz.w + Math.abs(uy2 / aL) * sz.h;
        labels.push({ txt, from, align, x: cx - sz.w / 2, y: cy - sz.h / 2, w: sz.w, h: sz.h, short: along + 0.8 * em - aL });
      }
    }
    const minX = Math.min(0, ...labels.map((l) => l.x)), maxX = Math.max(W, ...labels.map((l) => l.x + l.w));
    return { P, lines, labels, over: Math.max(-minX, maxX - W), short: Math.max(0, ...labels.map((l) => l.short)) };
  };
  // 간격(spread %): 동그라미 사이를 좁힘. 단, 이웃한 두 사람 사이 화살표가 최소 3em은 남게
  const spread = Math.max(30, Math.min(100, b.spread || 100)) / 100;
  const minGap = (G0) => { let m = Infinity; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (j !== i) m = Math.min(m, Math.hypot(G0.P[i].x - G0.P[j].x, G0.P[i].y - G0.P[j].y)); } return m; };
  const need = D + 1 * em + 3 * em;
  let Rx = n === 1 ? 0 : (W - nodeW) / 2 / cosMax * spread;
  let G = build(Rx);
  // 관계 글끼리 겹치면(간격을 많이 줄였을 때) 겹치지 않을 만큼 다시 벌림 — 단, 간격 100%일 때 크기까지만(그 이상은 예전 그대로)
  const Rfull = n === 1 ? 0 : (W - nodeW) / 2 / cosMax;
  const labOv = (G0) => G0.labels.some((a2, i) => G0.labels.some((b2, j) => j > i && Math.min(a2.x + a2.w, b2.x + b2.w) - Math.max(a2.x, b2.x) > 1 && Math.min(a2.y + a2.h, b2.y + b2.h) - Math.max(a2.y, b2.y) > 1));
  for (let t = 0; t < 40 && n >= 2 && (minGap(G) < need || G.short > 0 || (labOv(G) && Rx * 1.05 <= Rfull)); t++) { Rx *= 1.05; G = build(Rx); }
  for (let t = 0; t < 8 && G.over > 1 && Rx > Math.max(nodeW, RxMin); t++) { Rx = Math.max(nodeW, RxMin, Rx - G.over / cosMax - 2); G = build(Rx); }
  const { P, lines } = G;
  const labels = G.labels.map((l) => ({ ...l, el: h('div', { class: 'rm-lab', style: { '--acc': acc(l.from), textAlign: l.align } }, l.txt) }));
  // 전체 범위 → 위쪽을 0으로
  const boxes = [];
  const nodeBox = nodes.map((nd, i) => {
    const top = nd.ref ? (nd.up ? P[i].y - D / 2 - (nd.info ? nd.infoH + 0.3 * em : 0) : P[i].y - D / 2) : P[i].y - nd.h / 2;
    const bx = { x: P[i].x - nodeW / 2, y: top, w: nodeW, h: nd.h };
    boxes.push(bx); return bx;
  });
  for (const l of labels) { l.x = Math.max(0, Math.min(W - l.w, l.x)); boxes.push(l); }
  for (const l of lines) boxes.push({ x: Math.min(l.sx, l.ex), y: Math.min(l.sy, l.ey) - 0.5 * em, w: Math.abs(l.ex - l.sx), h: Math.abs(l.ey - l.sy) + em });
  const y0 = Math.min(...boxes.map((x) => x.y)), y1 = Math.max(...boxes.map((x) => x.y + x.h));
  const H = Math.ceil(y1 - y0 + 4);
  const sh = -y0 + 2;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'rm-svg'); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const sw = Math.max(2, 0.11 * em), ah = Math.max(8, 0.55 * em);
  for (const l of lines) {
    const ln = document.createElementNS(svgNS, 'line');
    const ux = (l.ex - l.sx), uy = (l.ey - l.sy), L = Math.hypot(ux, uy) || 1;
    const bx = l.ex - ux / L * ah * 0.9, by = l.ey - uy / L * ah * 0.9;
    ln.setAttribute('x1', l.sx); ln.setAttribute('y1', l.sy + sh); ln.setAttribute('x2', bx); ln.setAttribute('y2', by + sh);
    ln.setAttribute('stroke', l.color); ln.setAttribute('stroke-width', sw); ln.setAttribute('stroke-linecap', 'round');
    const tri = document.createElementNS(svgNS, 'polygon');
    const px = -uy / L, py = ux / L;
    tri.setAttribute('points', [[l.ex, l.ey], [l.ex - ux / L * ah + px * ah * 0.5, l.ey - uy / L * ah + py * ah * 0.5], [l.ex - ux / L * ah - px * ah * 0.5, l.ey - uy / L * ah - py * ah * 0.5]].map(([x, y]) => `${x.toFixed(1)},${(y + sh).toFixed(1)}`).join(' '));
    tri.setAttribute('fill', l.color);
    svg.append(ln, tri);
  }
  const shape = b.shape || 'circle';
  const nodeEls = nodes.map((nd, i) => {
    const bx = nodeBox[i];
    const pic = nd.ref ? h('div', { class: 'rm-pic', style: { width: D + 'px', height: D + 'px' } }, squarePic(project, nd.ref)) : null;
    return h('div', { class: 'rm-node' + (nd.up ? ' up' : ''), style: { left: bx.x + 'px', top: (bx.y + sh) + 'px', width: nodeW + 'px', '--acc': acc(nd.k) } },
      nd.up ? nd.info : pic, nd.up ? pic : nd.info);
  });
  for (const l of labels) Object.assign(l.el.style, { left: l.x + 'px', top: (l.y + sh) + 'px', width: l.w + 'px' });
  return h('div', { class: `tx-blk tx-relmap shape-${shape}` },
    title ? h('div', { class: 'tx-title' }, title) : null,
    h('div', { class: 'rm-canvas', style: { width: W + 'px', height: H + 'px' } }, svg, ...nodeEls, ...labels.map((l) => l.el)));
}

// ── 키 비교 ──
export function profileHeight(project, k) {
  const pm = project?.regions?.[k]?.modules.find((m) => m.type === 'profile');
  const f = pm?.data.fields.find((x) => /^(키|신장)$/.test(String(x.label || '').trim()) && String(x.value || '').trim());
  const m = f && /(\d+(?:\.\d+)?)/.exec(String(f.value));
  const v = m ? parseFloat(m[1]) : NaN;
  return v > 0 && v < 1000 ? v : null;
}
export function heightOf(project, b, k) {
  const mv = parseFloat((b.manual || {})[k]);
  return mv > 0 && mv < 1000 ? mv : profileHeight(project, k);
}
const fmtCm = (v) => (Math.round(v * 10) / 10) + 'cm';
// 실루엣 (설계 단위 100 × 440): 둥근 머리 · 둥근 어깨(팔과 이어짐) · 팔과 몸 사이 가는 틈 · 다리 사이 틈 · 둥근 손발 끝
// 머리·어깨·폭은 모든 사람이 같은 크기(s = 폭/100), 키 차이는 어깨 아래(몸통·팔·다리)만 세로로 늘려 나타냄 → 둥근 끝이 찌그러지지 않게 px로 그림
const SIL_W = 100, SIL_H = 440, SIL_TOP = 9;
function silhouette(color, w, h) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'ht-fig'); svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const g = document.createElementNS(ns, 'g'); g.setAttribute('fill', color);
  const add = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === 'number' ? +v.toFixed(2) : v); g.append(e); };
  const sc = w / SIL_W;
  // 세로 위치: 116(어깨 곡선 끝)까지는 같은 비율, 그 아래 116~440은 남은 높이에 맞게 늘림
  const yFix = 116 * sc, k = Math.max(0.2, (h - yFix) / (SIL_H - 116) / sc);
  const Y = (u) => (u <= 116 ? u * sc : yFix + (u - 116) * sc * k);
  const X = (u) => u * sc;
  const rect = (x, y1, ww, y2, rx) => add('rect', { x: X(x), y: Y(y1), width: ww * sc, height: Math.max(rx * 2 * sc, Y(y2) - Y(y1)), rx: rx * sc });
  add('circle', { cx: X(50), cy: Y(40), r: 31 * sc });
  add('path', { d: `M${X(8)} ${Y(160)} L${X(8)} ${Y(116)} C${X(8)} ${Y(94)} ${X(20)} ${Y(83)} ${X(42)} ${Y(82)} L${X(58)} ${Y(82)} C${X(80)} ${Y(83)} ${X(92)} ${Y(94)} ${X(92)} ${Y(116)} L${X(92)} ${Y(160)} Z` });
  rect(8, 112, 13, 248, 6.5);   // 팔 (어깨 아래부터 몸통과 틈)
  rect(79, 112, 13, 248, 6.5);
  rect(24, 104, 52, 270, 9);    // 몸통
  rect(25, 246, 23, 440, 11.5); // 다리 (사이 4)
  rect(52, 246, 23, 440, 11.5);
  svg.append(g);
  return svg;
}
function renderHeights(project, b, colW, em) {
  const title = String(b.title || '').trim();
  const people = charKeys(project).filter((k) => !(b.exclude || []).includes(k)).map((k) => ({ k, v: heightOf(project, b, k) })).filter((x) => x.v);
  // 정렬: 'desc' 큰 사람부터, 'asc' 작은 사람부터, 그 밖엔 캐릭터 순서 (키가 같으면 캐릭터 순서)
  if (b.sort === 'desc' || b.sort === 'asc') { const d = b.sort === 'desc' ? -1 : 1; people.sort((x, y) => d * (x.v - y.v)); }
  if (!people.length) return title ? h('div', { class: 'tx-blk tx-heights' }, h('div', { class: 'tx-title' }, title)) : null;
  const vmax = Math.max(...people.map((x) => x.v));
  const gap = 1.2 * em;
  // 가장 큰 사람 그림 높이: 설정값, 단 모두 칸 폭에 들어가게 (각 사람 칸 = 그림 폭과 글 폭 중 넓은 쪽)
  const colMin = 5.2 * em;
  // 사이 표시(정렬했을 때만): '>' 큰 사람부터, '<' 작은 사람부터, 키가 같으면 '='
  const sorted = b.sort === 'desc' || b.sort === 'asc';
  const cmp = sorted && b.showCmp && people.length > 1;
  const sepW = 1.6 * em;
  let Hmax = Math.max(120, b.maxH || 420);
  // 모든 사람 같은 폭(가장 큰 사람 기준) → 머리 크기 같음
  const widthAt = (Hm) => people.length * Math.max(colMin, Hm * SIL_W / SIL_H) + gap * (people.length - 1) + (cmp ? (people.length - 1) * (sepW + gap) : 0);
  for (let t = 0; t < 30 && widthAt(Hmax) > colW * 0.98 && Hmax > 120; t++) Hmax *= 0.92;
  const acc = (k) => project?.regions?.[k]?.design?.accent || '#888';
  const ww = Hmax * SIL_W / SIL_H, scl = ww / SIL_W;
  const cols = people.map((p) => ({ ...p, hh: Hmax * p.v / vmax, ww, cw: Math.max(colMin, ww) }));
  const sepEl = (i) => {
    const a2 = cols[i - 1].v, b2 = cols[i].v;
    const sym = Math.abs(a2 - b2) < 0.05 ? '=' : a2 > b2 ? '>' : '<';
    return h('div', { class: 'ht-sep', style: { width: sepW + 'px', paddingBottom: (Hmax * 0.42) + 'px' } }, sym);
  };
  const figs = h('div', { class: 'ht-row' }, cols.flatMap((c, i) => [
    cmp && i > 0 ? sepEl(i) : null,
    h('div', { class: 'ht-col', style: { width: c.cw + 'px', '--acc': acc(c.k) } },
      h('div', { class: 'ht-cm' }, fmtCm(c.v)),
      silhouette(acc(c.k), c.ww, c.hh))]).filter(Boolean));
  // 점선(바닥선 기준 머리 꼭대기 높이): 'tallest' 가장 큰 사람 / 'each' 사람마다(같은 키는 한 줄) / 'none' — 예전 showLine:false = 없음
  const mode = b.lineMode || (b.showLine === false ? 'none' : 'tallest');
  const tops = mode === 'each' ? [...new Set(cols.map((c) => Math.round(c.hh * 10) / 10))] : mode === 'tallest' ? [Hmax] : [];
  // 머리 꼭대기 = 그림 위에서 SIL_TOP 단위(머리 크기가 같으니 모두 같은 거리)
  const line = tops.map((hh) => h('div', { class: 'ht-line' + (hh < Hmax - 0.5 ? ' sub' : ''), style: { bottom: (hh - SIL_TOP * scl) + 'px' } }));
  const names = b.showNames !== false ? h('div', { class: 'ht-names' }, cols.flatMap((c, i) => [
    cmp && i > 0 ? h('div', { style: { width: sepW + 'px', flex: 'none' } }) : null,
    h('div', { class: 'ht-name', style: { width: c.cw + 'px', '--acc': acc(c.k) } }, charName(project, c.k))]).filter(Boolean)) : null;
  return h('div', { class: 'tx-blk tx-heights', style: { '--htgap': gap + 'px' } },
    title ? h('div', { class: 'tx-title' }, title) : null,
    h('div', { class: 'ht-stage' }, ...line, figs),
    names);
}

// ── 무드보드 ──
// 줄 나누기: 목표 줄 높이(rowH)에 가장 가깝게 사진을 줄에 채움 → 꽉 찬 줄은 폭에 맞춰 늘리고, 마지막 덜 찬 줄은 목표 높이로 가운데
export function moodRows(as, colW, gap, H) {
  const hOf = (r) => (colW - gap * (r.length - 1)) / r.reduce((t, i) => t + as[i], 0);
  const err = (r) => Math.abs(Math.log(hOf(r) / H));
  const rows = [];
  let cur = [];
  as.forEach((_, i) => {
    const next = [...cur, i];
    if (hOf(next) > H) { cur = next; return; }
    if (cur.length && err(cur) < err(next)) {
      rows.push({ items: cur, full: true });
      cur = [i];
      if (hOf(cur) <= H) { rows.push({ items: cur, full: true }); cur = []; }
    } else { rows.push({ items: next, full: true }); cur = []; }
  });
  if (cur.length) rows.push({ items: cur, full: false });
  return rows;
}

function renderMoodBlock(project, b, colW, em) {
  const title = String(b.title || '').trim();
  const ims = (b.images || []).filter((im) => im.assetId);
  const H = b.rowH || 300;
  let grid = null;
  if (ims.length) {
    const as = ims.map((im) => aspectOf(project, im));
    const GAP = 0.35; // em
    const rows = moodRows(as, colW, GAP * em, H);
    grid = h('div', { class: 'mb-grid' }, rows.map((r) => {
      const sa = r.items.reduce((t, i) => t + as[i], 0);
      return h('div', { class: 'mb-row' + (r.full ? ' full' : ''), style: r.full ? null : { maxWidth: `calc(${H}px * ${sa} + ${(r.items.length - 1) * GAP}em)` } },
        r.items.map((i) => h('figure', { class: 'mb-fig', style: { flex: `${as[i] / sa} 1 0` } },
          h('div', { class: 'tx-pic', style: { aspectRatio: String(as[i]) } }, picOf(ims[i])))));
    }));
  }
  const kw = tagRow(b.keywords, 'mb-kw');
  const html = sanitizeHtml(b.html || '');
  return h('div', { class: 'tx-blk tx-mood' },
    title ? h('div', { class: 'tx-title' }, title) : null,
    b.kwPos === 'top' ? kw : null,
    grid,
    b.kwPos !== 'top' ? kw : null,
    !richEmpty(html) ? h('div', { class: 'rt tx-body mb-note', html }) : null);
}

function renderOne(project, b, ctx, colW, em) {
  if (b.kind === 'rel') return renderRelBlock(project, b, ctx);
  if (b.kind === 'mood') return renderMoodBlock(project, b, colW, em);
  if (b.kind === 'card') return renderCardBlock(ctx.real || project, b);
  if (b.kind === 'cards') return renderCardGroup(ctx.real || project, b, colW, em);
  if (b.kind === 'relmap') return renderRelMap(ctx.real || project, b, ctx, colW, em);
  if (b.kind === 'heights') return renderHeights(ctx.real || project, b, colW, em);
  return renderTextBlock(project, b);
}

// 순서를 지키며 k개 단으로 나눔: 가장 긴 단의 높이가 최소가 되도록 (왼쪽 단 위→아래, 다음 단 …)
function partition(hs, k) {
  const n = hs.length;
  if (k <= 1 || n <= 1) return [hs.map((_, i) => i)];
  const pre = [0]; for (const x of hs) pre.push(pre[pre.length - 1] + x);
  const sum = (i, j) => pre[j] - pre[i];
  // dp[c][j] = 앞의 j개를 c개 단에 나눴을 때 가장 긴 단 높이의 최소값
  const dp = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => Array(n + 1).fill(0));
  dp[0][0] = 0;
  for (let c = 1; c <= k; c++) for (let j = 0; j <= n; j++) for (let i = 0; i <= j; i++) {
    const v = Math.max(dp[c - 1][i], sum(i, j));
    if (v < dp[c][j]) { dp[c][j] = v; cut[c][j] = i; }
  }
  const groups = []; let j = n;
  for (let c = k; c >= 1; c--) { const i = cut[c][j]; groups.unshift(Array.from({ length: j - i }, (_, t) => i + t)); j = i; }
  return groups;
}

export function renderTextSection(d, ctx = {}) {
  const project = ctx.project;
  const real = ctx.real || project;
  const blocks = d.blocks.filter((b) => blockHasContent(b) && (b.kind !== 'card' || renderCardBlock(real, b)) && (b.kind !== 'cards' || renderCardGroup(real, b, 1000, 27)) && (b.kind !== 'relmap' || relMapKeys(real, b).length || String(b.title || '').trim()) && (b.kind !== 'heights' || renderHeights(real, b, 1000, 27)));
  const cols = Math.max(1, Math.min(3, d.cols || 2));
  const out = [];
  if (d.showTitle && String(d.title || '').trim()) out.push(h('div', { class: 'tx-stitle' }, d.title));
  const fs = parseFloat(ctx.el?.style.getPropertyValue('--fs')) || 27;
  const scale = d.fontScale || 1;
  const em = fs * scale;
  const W = ctx.sectionW || 1600;
  const gap = 2.6 * em;
  const colW = cols > 1 ? (W - gap * (cols - 1)) / cols : W;
  // 한 줄 전체(span) 칸에서 끊어 묶음으로 나눔
  const segs = [];
  for (const b of blocks) {
    if (cols > 1 && b.span) segs.push({ span: true, blocks: [b] });
    else if (segs.length && !segs[segs.length - 1].span) segs[segs.length - 1].blocks.push(b);
    else segs.push({ span: false, blocks: [b] });
  }
  for (const seg of segs) {
    if (seg.span) {
      out.push(h('div', { class: 'tx-span', style: { '--txs': scale } }, renderOne(project, seg.blocks[0], { ...ctx, scale }, W, em)));
      continue;
    }
    const ctxS = { ...ctx, scale };
    const els = seg.blocks.map((b) => renderOne(project, b, ctxS, colW, em));
    let lists;
    if (cols === 1) lists = [els];
    else if (d.colMode === 'manual') {
      lists = Array.from({ length: cols }, () => []);
      seg.blocks.forEach((b, i) => lists[Math.max(0, Math.min(cols - 1, b.col || 0))].push(els[i]));
    } else {
      // 자동: 단 폭에서 칸마다 실제 높이를 재서, 순서대로 높이가 고르게 나눔
      const hs = els.map((el) => {
        const wrap = ctx.el ? ctx.el.cloneNode(false) : h('div', { class: 'sb' });
        const inner = h('div', { class: 'tx-col', style: { '--txs': scale, fontSize: `calc(1em * ${scale})`, display: 'flow-root' } }, el);
        wrap.append(inner);
        const hh = measureBlock(wrap, colW);
        inner.remove(); // el은 아래에서 다시 씀
        el.remove();
        return hh;
      });
      lists = partition(hs, cols).map((g) => g.map((i) => els[i]));
    }
    out.push(h('div', { class: 'tx-grid' + (cols > 1 && d.divider !== false ? ' rule' : ''), style: { '--txs': scale } },
      lists.map((list) => h('div', { class: 'tx-col' }, list))));
  }
  return out;
}
