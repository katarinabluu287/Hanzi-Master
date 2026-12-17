import type { HskLevel, HskStageId } from '../types/vocabulary';

export interface HskBandConfig {
  id: string;
  level: string;
  subtitle: string;
  levels: HskLevel[];
  target: number;
}

export interface HskSubLevelConfig {
  level: HskLevel;
  label: string;
  desc: string;
}

export interface HskStageConfig {
  id: HskStageId;
  tabLabel: string;
  title: string;
  tip: string;
  bands: HskBandConfig[];
  subLevels: HskSubLevelConfig[];
}

export const HSK3_TOTAL_WORDS = 11092;

export const HSK3_STAGES: HskStageConfig[] = [
  {
    id: 'elementary',
    tabLabel: 'Sơ cấp (1–3)',
    title: 'Bậc Sơ cấp · HSK 1–3',
    tip: 'Bắt đầu với 10–15 từ HSK 1 mỗi ngày và ôn đều bằng Flashcards để nắm chắc 2.245 từ nền tảng.',
    bands: [
      {
        id: 'hsk-1',
        level: 'HSK 1',
        subtitle: 'Cấp 1 · Nền tảng',
        levels: [1],
        target: 500,
      },
      {
        id: 'hsk-2',
        level: 'HSK 2',
        subtitle: 'Cấp 2 · Giao tiếp cơ bản',
        levels: [2],
        target: 772,
      },
      {
        id: 'hsk-3',
        level: 'HSK 3',
        subtitle: 'Cấp 3 · Giao tiếp hàng ngày',
        levels: [3],
        target: 973,
      },
    ],
    subLevels: [],
  },
  {
    id: 'intermediate',
    tabLabel: 'Trung cấp (4–6)',
    title: 'Bậc Trung cấp · HSK 4–6',
    tip: 'Kết hợp đọc câu ví dụ và luyện bài tập điền từ để mở rộng vốn từ học thuật và công việc (3.211 từ).',
    bands: [
      {
        id: 'hsk-4',
        level: 'HSK 4',
        subtitle: 'Cấp 4 · Thảo luận trôi chảy',
        levels: [4],
        target: 1000,
      },
      {
        id: 'hsk-5',
        level: 'HSK 5',
        subtitle: 'Cấp 5 · Đọc báo & phim ảnh',
        levels: [5],
        target: 1071,
      },
      {
        id: 'hsk-6',
        level: 'HSK 6',
        subtitle: 'Cấp 6 · Biểu đạt chuyên sâu',
        levels: [6],
        target: 1140,
      },
    ],
    subLevels: [],
  },
  {
    id: 'advanced',
    tabLabel: 'Cao cấp (7–9)',
    title: 'Bậc Cao cấp · HSK 7–9',
    tip: 'Theo chuẩn HSK 3.0, cấp 7, 8 và 9 dùng chung kho từ vựng Cao cấp (5.636 từ mới) để đạt tổng 11.092 từ.',
    bands: [
      {
        id: 'hsk-7-9',
        level: 'HSK 7–9',
        subtitle: 'Kho từ Cao cấp dùng chung (Cấp 7 · 8 · 9)',
        levels: [7, 8, 9],
        target: 5636,
      },
    ],
    subLevels: [
      { level: 7, label: 'HSK 7', desc: 'Bậc Cao cấp I' },
      { level: 8, label: 'HSK 8', desc: 'Bậc Cao cấp II' },
      { level: 9, label: 'HSK 9', desc: 'Bậc Cao cấp III' },
    ],
  },
];

export const HSK3_LEVEL_OPTIONS: {
  value: HskLevel;
  label: string;
  stageLabel: string;
}[] = [
  { value: 1, label: 'HSK 1', stageLabel: 'Sơ cấp' },
  { value: 2, label: 'HSK 2', stageLabel: 'Sơ cấp' },
  { value: 3, label: 'HSK 3', stageLabel: 'Sơ cấp' },
  { value: 4, label: 'HSK 4', stageLabel: 'Trung cấp' },
  { value: 5, label: 'HSK 5', stageLabel: 'Trung cấp' },
  { value: 6, label: 'HSK 6', stageLabel: 'Trung cấp' },
  { value: 7, label: 'HSK 7', stageLabel: 'Cao cấp I' },
  { value: 8, label: 'HSK 8', stageLabel: 'Cao cấp II' },
  { value: 9, label: 'HSK 9', stageLabel: 'Cao cấp III' },
  { value: 0, label: 'Ngoài HSK', stageLabel: 'Mở rộng' },
];

export function formatHskLabel(level: HskLevel): string {
  return level === 0 ? 'Ngoài HSK' : `HSK ${level}`;
}

export function getHskStageByLevel(level: HskLevel): HskStageId | null {
  if (level >= 1 && level <= 3) return 'elementary';
  if (level >= 4 && level <= 6) return 'intermediate';
  if (level >= 7 && level <= 9) return 'advanced';
  return null;
}

export function getHskBadgeClass(level: HskLevel): string {
  if (level >= 1 && level <= 3) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  if (level >= 4 && level <= 6) {
    return 'bg-blue-50 text-blue-700 border-blue-200';
  }
  if (level >= 7 && level <= 9) {
    return 'bg-navy-900 text-white border-navy-900';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200';
}