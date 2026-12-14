// 모듈 타입 레지스트리: 기본 데이터, 내용 판정, 배치 역할
import { uid, richEmpty } from '../util.js';

export const SCHEMA_VERSION = 1;

export const emptyImage = () => ({ assetId: null, crop: null, frame: 'none', radius: null, border: null });
const hasImg = (im) => !!(im && im.assetId);

// 글 자료 섹션의 칸 하나가 외관표에 나올 내용이 있는지 (칸 종류: text 글 칸 / rel 관계 요약 / mood 무드보드)
const tagsHave = (tags) => (tags || []).some((t) => String(t.text || '').trim());
export function txBlockHasContent(b) {
  if (!b || b.hidden) return false;
  const title = !!String(b.title || '').trim();
  if (b.kind === 'rel') return title || !!String(b.relName || '').trim() || !!String(b.lineAB || '').trim() || !!String(b.lineBA || '').trim() || !!String(b.descA || '').trim() || !!String(b.descB || '').trim() || tagsHave(b.tags);
  if (b.kind === 'heights') return true; // 키는 프로필에서 자동 (키가 하나도 없으면 그리는 쪽에서 뺌)
  if (b.kind === 'relmap') return true; // 동그라미는 외관표 캐릭터에서 자동 (캐릭터가 없으면 그리는 쪽에서 뺌)
  if (b.kind === 'cards') return title || (b.cards || []).some((c) => !c.hidden && (!!String(c.title || '').trim() || !richEmpty(c.html) || (c.src === 'own' || !c.src ? !!c.own?.assetId : c.src !== 'none')));
  if (b.kind === 'card') return title || !richEmpty(b.html) || (b.src === 'own' || !b.src ? !!b.own?.assetId : b.src !== 'none');
  if (b.kind === 'mood') return title || (b.images || []).some((im) => im.assetId) || tagsHave(b.keywords) || !richEmpty(b.html);
  return title || !richEmpty(b.html) || (b.images || []).some((im) => im.assetId);
}

// role: 'hero-candidate' | 'support-stack' | 'details' | 'info' | 'center-*'
export const MODULE_TYPES = {
  profile: {
    label: '기본 프로필', regions: ['A', 'B'], multiple: false, role: 'info', order: 10, placement: 'top',
    defaultStyle: { cardless: true },
    create: () => ({ title: '프로필', showTitle: false, display: 'inline', fields: [
      { id: uid('f'), label: '이름', value: '' },
      { id: uid('f'), label: '원어 이름', value: '' },
      { id: uid('f'), label: '영어 이름', value: '' },
      { id: uid('f'), label: '성별', value: '' },
      { id: uid('f'), label: '나이', value: '' },
      { id: uid('f'), label: '키', value: '' },
    ] }),
    hasContent: (d) => d.fields.some((f) => String(f.value || '').trim()),
  },
  personality: {
    label: '성격 및 키워드', regions: ['A', 'B'], multiple: false, role: 'info', order: 20, placement: 'top',
    defaultStyle: { cardless: true },
    create: () => ({ title: '성격', showTitle: false, html: '', tags: [], tagShape: 'pill', tagColor: null, tagFill: 'soft' }),
    hasContent: (d) => !richEmpty(d.html) || d.tags.some((t) => t.text.trim()),
  },
  fullbody: {
    label: '전신 이미지', regions: ['A', 'B'], multiple: false, role: 'image', order: 1,
    create: () => ({ image: emptyImage() }),
    hasContent: (d) => hasImg(d.image),
  },
  token: {
    label: '토큰 (SD 전신)', regions: ['A', 'B'], multiple: false, role: 'image', order: 2,
    create: () => ({ image: emptyImage() }),
    hasContent: (d) => hasImg(d.image),
  },
  headshots: {
    label: '두상 이미지', regions: ['A', 'B'], multiple: false, role: 'image', order: 3,
    create: () => ({ images: [emptyImage(), emptyImage()], max: 2 }),
    hasContent: (d) => d.images.some(hasImg),
  },
  appearance: {
    label: '외관 설명', regions: ['A', 'B'], multiple: false, role: 'info', order: 30,
    defaultStyle: { cardless: true },
    // mode 'rows': 라벨(HAIR·FACE 같은 작은 칸) + 설명 글을 줄마다 씀. 'single'(기본): 한 칸에 씀. 두 방식의 글은 따로 보관(바꿔도 안 지워짐)
    create: () => ({ title: '외관', showTitle: false, html: '', mode: 'single', rows: [], labelPos: 'left', labelStyle: 'fill', labelColor: null, labelTextColor: null, rowGap: 0.8 }),
    hasContent: (d) => (d.mode === 'rows'
      ? (d.rows || []).some((r) => String(r.label || '').trim() || !richEmpty(r.html))
      : !richEmpty(d.html)),
  },
  details: {
    label: '외관 디테일 도안', regions: ['A', 'B'], multiple: false, role: 'details', order: 4,
    create: () => ({ sheets: [], cardSize: null, showCaption: true }),
    hasContent: (d) => d.sheets.length > 0,
  },
  palette: {
    label: '컬러팔레트', regions: ['A', 'B'], multiple: false, role: 'info', order: 50, placement: 'top',
    defaultStyle: { cardless: true },
    create: () => ({ title: '컬러', showTitle: false, colors: [], shape: 'round', showHex: false, showName: false, swatch: 56 }),
    hasContent: (d) => d.colors.length > 0,
  },
  // 표정: 둥근 네모 칸에 사진을 올리거나 직접 그림. 상단 줄에서 대표 이미지(전신) 바로 위에 놓임
  expressions: {
    label: '표정', regions: ['A', 'B'], multiple: false, role: 'info', order: 45, placement: 'top',
    defaultStyle: { cardless: true },
    create: () => ({ title: '표정', showTitle: false, items: [], size: 120, shape: 'round', fit: 'cover', showName: false, cellBg: null }),
    hasContent: (d) => d.items.some((it) => it.assetId),
  },
  callout: {
    label: '강조 박스', regions: ['A', 'B', 'pair'], multiple: true, role: 'info', order: 40,
    create: () => ({ title: '주의사항', html: '', icon: '!', showIcon: true, bg: null, border: null, color: null }),
    hasContent: (d) => !!(d.title || '').trim() || !richEmpty(d.html),
  },
  symbols: {
    label: '상징물', regions: ['A', 'B'], multiple: false, role: 'info', order: 60,
    create: () => ({ title: '상징', showTitle: false, items: [], size: 130, align: 'start', shape: 'round', fit: 'cover', cellBg: null }),
    hasContent: (d) => d.items.length > 0,
  },
  pairInfo: {
    label: '페어 기본 정보', regions: ['pair'], multiple: false, role: 'center-header', order: 0,
    create: () => ({ title: '', subtitle: '', keywords: [], fields: [] }),
    hasContent: (d) => !!(d.title.trim() || d.subtitle.trim() || d.keywords.length || d.fields.some((f) => f.value.trim())),
  },
  pairIllust: {
    label: '페어 일러스트', regions: ['pair'], multiple: false, role: 'center-illust', order: 1,
    create: () => ({ image: emptyImage(), maxWidthRatio: 1.25 }),
    hasContent: (d) => hasImg(d.image),
  },
  relation: {
    label: '관계성 및 서사', regions: ['pair'], multiple: false, role: 'center-info', order: 2,
    create: () => ({ title: '관계', showTitle: false, html: '', storyTitle: '서사', story: '', callAtoB: '', callBtoA: '', tags: [] }),
    hasContent: (d) => !richEmpty(d.html) || !richEmpty(d.story) || !!d.callAtoB.trim() || !!d.callBtoA.trim() || d.tags.length > 0,
  },
  pairSymbols: {
    label: '페어 상징물', regions: ['pair'], multiple: false, role: 'center-info', order: 3,
    create: () => ({ title: '페어 상징', showTitle: false, items: [], size: 130, align: 'center', shape: 'round', fit: 'cover', cellBg: null }),
    hasContent: (d) => d.items.length > 0,
  },
  // 아래 섹션: 외관표 전체 아래에 전체 폭으로 붙는 칸 (필요할 때만 켜서 씀)
  // 의상 디테일·문신: 보드(의상 한 벌·문신 한 부위)마다 앞·옆·뒤 사진 + 번호 표시(네모/핀) + 확대 카드 + 메모
  outfitDetail: {
    label: '의상 자료 · 디테일 (아래 섹션)', regions: ['below'], multiple: true, role: 'section', order: 90,
    defaultStyle: { cardless: true },
    create: () => ({ title: '의상 자료', showTitle: true, markColor: '#e24b4a', boardLayout: 'row', boards: [] }),
    hasContent: (d) => d.boards.some((b) => !b.hidden && (b.views.some((v) => v.assetId) || b.marks.length || (b.title || '').trim())),
  },
  // 아래 섹션: 글 자료 (관계성·서사·요청 등 자유롭게 쓰는 칸들을 1~3단으로)
  textSection: {
    label: '글 자료 · 관계성 (아래 섹션)', regions: ['below'], multiple: true, role: 'section', order: 91,
    defaultStyle: { cardless: true },
    create: () => ({ title: '관계성 · 서사', showTitle: true, cols: 2, colMode: 'auto', divider: true, fontScale: 1, blocks: [] }),
    hasContent: (d) => d.blocks.some(txBlockHasContent),
  },
  custom: {
    label: '커스텀 요소', regions: ['A', 'B', 'pair'], multiple: true, role: 'info', order: 70,
    create: () => ({ kind: 'text', html: '', image: emptyImage(), shape: 'rect', fill: null }),
    hasContent: (d) => {
      if (d.kind === 'image') return hasImg(d.image);
      if (d.kind === 'divider' || d.kind === 'shape' || d.kind === 'deco') return true;
      return !richEmpty(d.html);
    },
  },
};

// 정보 모듈의 배치 위치: 'top' = 페어명과 같은 상단 줄, 'bottom' = 이미지 아래 정보 띠
export const placementOf = (m) => m.placement || MODULE_TYPES[m.type]?.placement || 'bottom';

export const defaultLayout = () => ({ mode: 'auto', locked: false, scale: 1, rect: null, z: 0 });

export function createModule(type, extra = {}) {
  const def = MODULE_TYPES[type];
  return { id: uid('m'), type, enabled: true, data: def.create(), style: { ...(def.defaultStyle || {}) }, layout: defaultLayout(), ...extra };
}

export function moduleHasContent(m) {
  if (!m || !m.enabled) return false;
  const def = MODULE_TYPES[m.type];
  return !!def && def.hasContent(m.data);
}

export const defaultDesign = () => ({
  canvasBg: '#ffffff',
  bgImage: null,
  bgFit: 'cover',
  bgOpacity: 1,
  transparentExport: false,
  theme: '#8c8c8c',
  font: 'system-sans',
  fontSize: 27,
  textColor: '#333333',
  labelColor: '#555555',
  cardBg: '#ffffff',
  cardOpacity: 1,
  borderWidth: 1,
  borderColor: '#e3e3e3',
  radius: 14,
  gap: 28,
  headshotGap: 7,
  autoTrim: true,
  cardless: true,
  extraBottom: 0,
  padding: 64,
  shadow: 'none',
  divider: false,
  dividerColor: '#ececec',
  bandHeight: 900,
  heroOverlap: 0.12,
  balanceThreshold: 0.2,
  imageRadius: 12,
  imageFrame: 'none',
  headshotFrame: 'card',
});

// ---------- 캐릭터 목록 (n인) ----------
// project.chars = 캐릭터 영역 키 순서 (기본 ['A','B'], 추가하면 새 키). 'pair' = 페어 정보(1·2번 사이), 'below' = 아래 섹션(독립)
export const MAX_CHARS = 6;
export const charKeys = (p) => ((p.chars && p.chars.length ? p.chars : ['A', 'B']).filter((k) => p.regions?.[k]));
export const isCharKey = (p, k) => charKeys(p).includes(k);
export const regionKeys = (p) => [...charKeys(p), 'pair', ...(p.regions?.below ? ['below'] : [])];
export const visibleChars = (p) => charKeys(p).filter((k) => !p.regions[k].hidden);
export const CHAR_COLORS = ['#7f9cc4', '#d08c9c', '#8fb59a', '#c9a66b', '#a58cc4', '#7fb5bd'];
// 캐릭터 이름: 프로필 '이름' → 영역 이름
export function charName(p, k) {
  const r = p.regions?.[k];
  if (!r) return k;
  const m = r.modules.find((x) => x.type === 'profile');
  const f = m?.data.fields.find((x) => x.label.trim() === '이름' && x.value.trim());
  return f ? f.value.trim() : (r.name || k);
}
// 배치 방식: 2명이면 기본 마주보기(face). 한 방향(one)이면 align 'left'(모두 A 방향)/'right'(모두 B 방향). pairOn = 페어 정보 사용
export const defaultArrange = () => ({ facing: 'face', align: 'left', pairOn: true });
// 지금 실제로 쓰이는 배치: 'face'(마주보기, 2명 이하) | 'one'(한 방향). 페어 정보는 보이는 캐릭터가 정확히 2명 + 마주보기 + 켜짐일 때만 활성
export function arrangeOf(p) {
  const ar = { ...defaultArrange(), ...(p.arrange || {}) };
  const n = visibleChars(p).length;
  const mode = n >= 3 ? 'one' : n === 2 ? (ar.pairOn || ar.facing !== 'one' ? 'face' : 'one') : 'face';
  return { ...ar, mode, n, pairActive: n === 2 && mode === 'face' && ar.pairOn !== false };
}

export function defaultRegionDesign(key) {
  if (key === 'A') return { accent: '#7f9cc4' };
  if (key === 'B') return { accent: '#d08c9c' };
  return {};
}

export function newProject(name = '새 외관표') {
  return {
    id: uid('p'),
    schemaVersion: SCHEMA_VERSION,
    name,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    design: defaultDesign(),
    assets: {},
    fonts: [],
    regions: {
      A: { key: 'A', name: '캐릭터 A', design: defaultRegionDesign('A'), heroOverride: 'auto', modules: [] },
      pair: { key: 'pair', name: '페어', design: {}, modules: [] },
      B: { key: 'B', name: '캐릭터 B', design: defaultRegionDesign('B'), heroOverride: 'auto', modules: [] },
      below: { key: 'below', name: '아래 섹션', design: {}, modules: [] },
    },
    chars: ['A', 'B'],
    arrange: defaultArrange(),
  };
}

const STARTER_TYPES = ['headshots', 'fullbody', 'token', 'details', 'profile', 'personality', 'appearance', 'palette'];
// 아직 편집기가 없는 모듈 (단계별 구현 중) — 해당 단계에서 제거
// (모든 모듈 편집기 구현 완료)

// 기본 대형: 스케치 구성(두상·전신·페어 일러스트·디테일)과 주요 텍스트 모듈을 미리 배치
export function starterProject() {
  const p = newProject('새 외관표');
  for (const k of ['A', 'B']) {
    const r = p.regions[k];
    r.modules = STARTER_TYPES.filter((t) => MODULE_TYPES[t].ready !== false).map((t) => createModule(t));
    r.modules.find((m) => m.type === 'profile').data.fields[0].label = '이름';
  }
  p.regions.pair.modules = ['pairInfo', 'pairIllust', 'relation'].map((t) => createModule(t));
  return p;
}
