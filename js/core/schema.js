// 모듈 타입 레지스트리: 기본 데이터, 내용 판정, 배치 역할
import { uid, richEmpty } from '../util.js';

export const SCHEMA_VERSION = 1;

export const emptyImage = () => ({ assetId: null, crop: null, frame: 'none', radius: null, border: null });
const hasImg = (im) => !!(im && im.assetId);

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
    create: () => ({ title: '외관', showTitle: false, html: '' }),
    hasContent: (d) => !richEmpty(d.html),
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
  callout: {
    label: '강조 박스', regions: ['A', 'B', 'pair'], multiple: true, role: 'info', order: 40,
    create: () => ({ title: '주의사항', html: '', icon: '!', showIcon: true, bg: null, border: null, color: null }),
    hasContent: (d) => !!(d.title || '').trim() || !richEmpty(d.html),
  },
  symbols: {
    label: '상징물', regions: ['A', 'B'], multiple: false, role: 'info', order: 60,
    create: () => ({ title: '상징', showTitle: false, items: [], size: 130, align: 'start' }),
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
    create: () => ({ title: '페어 상징', showTitle: false, items: [], size: 130, align: 'center' }),
    hasContent: (d) => d.items.length > 0,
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
    },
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
