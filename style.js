// 디자인 설정 상속: 기본값 → 전체 → 영역 → 모듈
import { hexToRgba } from '../util.js';

export const FONT_STACKS = {
  'system-sans': '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", system-ui, sans-serif',
  'serif': '"Noto Serif KR", "Noto Serif CJK KR", "AppleMyungjo", "Batang", serif',
  'rounded': '"NanumSquareRound", "Nanum Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif',
  'mono': '"D2Coding", "Nanum Gothic Coding", ui-monospace, monospace',
};
export const FONT_LABELS = { 'system-sans': '고딕 (기본)', 'serif': '명조', 'rounded': '둥근 고딕', 'mono': '고정폭' };

export function fontStack(key, project) {
  if (FONT_STACKS[key]) return FONT_STACKS[key];
  const f = (project?.fonts || []).find((x) => x.id === key);
  if (f) return `"${f.family}", ${FONT_STACKS['system-sans']}`;
  return FONT_STACKS['system-sans'];
}

// 영역/모듈 스타일을 병합한 실제 디자인 값
export function resolveStyle(project, regionKey, module) {
  const g = project.design;
  const r = project.regions[regionKey]?.design || {};
  const m = module?.style || {};
  const pick = (k) => (m[k] ?? r[k] ?? g[k]);
  const accent = m.accent ?? r.accent ?? g.theme;
  return {
    font: pick('font'),
    fontSize: pick('fontSize'),
    textColor: pick('textColor'),
    labelColor: m.labelColor ?? r.labelColor ?? g.labelColor ?? accent,
    cardBg: pick('cardBg'),
    cardOpacity: pick('cardOpacity'),
    borderWidth: pick('borderWidth'),
    borderColor: pick('borderColor'),
    radius: pick('radius'),
    shadow: pick('shadow'),
    accent,
    padding: m.padding ?? r.padding ?? 1,
    // 기본: 글 칸은 배경·테두리 없이 글자만 (강조 박스·디테일 카드는 각자 모양 유지)
    cardless: m.cardless ?? r.cardless ?? g.cardless ?? true,
  };
}

export function styleVars(project, regionKey, module) {
  const s = resolveStyle(project, regionKey, module);
  const bg = s.cardless ? 'transparent' : (s.cardBg?.startsWith('#') ? hexToRgba(s.cardBg, s.cardOpacity ?? 1) : s.cardBg);
  return {
    '--font': fontStack(s.font, project),
    '--fs': s.fontSize + 'px',
    '--text': s.textColor,
    '--label': s.labelColor,
    '--accent': s.accent,
    '--accent-soft': hexToRgba(s.accent, 0.16),
    '--accent-mid': hexToRgba(s.accent, 0.4),
    '--card-bg': bg,
    '--bw': (s.cardless ? 0 : s.borderWidth) + 'px',
    '--border': s.borderColor,
    '--radius': s.radius + 'px',
    '--pad': s.cardless ? 0 : s.padding, // 카드 없는 블록은 안쪽 여백 없이 이미지 가장자리에 맞춤
    '--shadow': s.cardless || s.shadow === 'none' ? 'none' : s.shadow === 'strong' ? '0 10px 30px rgba(60,40,30,.16)' : '0 4px 16px rgba(60,40,30,.07)',
  };
}

export function applyVars(el, vars) {
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
}
