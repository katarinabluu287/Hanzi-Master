export type WordStatus = 'New' | 'Learning' | 'Remembered' | 'Review';

/**
 * 0: Ngoài HSK
 * 1-3: Bậc Sơ cấp (HSK 3.0)
 * 4-6: Bậc Trung cấp (HSK 3.0)
 * 7-9: Bậc Cao cấp (HSK 3.0 - dùng chung kho từ Cao cấp)
 */
export type HskLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type HskStageId = 'elementary' | 'intermediate' | 'advanced';

export interface ExampleSentence {
  chinese: string;
  pinyin: string;
  vietnamese: string;
}

export interface VocabularyWord {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  meaning: string;
  wordType: string;
  hskLevel: HskLevel;
  topic: string;
  examples: ExampleSentence[];
  deckIds: string[];
  status: WordStatus;
  correctCount: number;
  wrongCount: number;
  interval: number;
  easeFactor: number;
  repetitions: number;
  lastReviewed: number | null;
  nextReview: number;
  createdAt: number;
  updatedAt: number;
}

export interface VocabularyInput {
  simplified: string;
  traditional?: string;
  pinyin: string;
  meaning: string;
  wordType: string;
  hskLevel: HskLevel;
  topic: string;
  examples: ExampleSentence[];
  deckIds: string[];
  status?: WordStatus;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export type StudyMode = 'flashcard' | 'game' | 'practice';

export interface ReviewLog {
  id: string;
  wordId: string;
  mode: StudyMode;
  exerciseType?: string;
  isCorrect: boolean;
  rating?: 'again' | 'hard' | 'good' | 'easy';
  durationMs: number;
  reviewedAt: number;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  soundEnabled: boolean;
  showPinyin: boolean;
  wordsPerSession: number;
  gameDurationSec: number;
}

export interface AppSettingsRecord extends AppSettings {
  key: 'app-settings';
}

export interface BackupPayload {
  app: 'HANZI MASTER';
  standard: 'HSK 3.0';
  version: number;
  exportedAt: string;
  data: {
    vocabulary: VocabularyWord[];
    decks: Deck[];
    reviewLogs: ReviewLog[];
    settings?: AppSettings;
  };
}

export interface HskBandProgress {
  id: string;
  level: string;
  subtitle: string;
  levels: HskLevel[];
  saved: number;
  remembered: number;
  target: number;
}

export interface HskSubLevelCount {
  level: HskLevel;
  label: string;
  desc: string;
  count: number;
}

export interface HskStageProgress {
  id: HskStageId;
  tabLabel: string;
  title: string;
  tip: string;
  bands: HskBandProgress[];
  subCounts: HskSubLevelCount[];
}

export interface WeeklyActivityPoint {
  day: string;
  dateKey: string;
  words: number;
}

export interface DashboardStats {
  totalWords: number;
  rememberedWords: number;
  dueTodayCount: number;
  streakDays: number;
  hskStages: HskStageProgress[];
  weeklyActivity: WeeklyActivityPoint[];
  dueWords: VocabularyWord[];
}

export const WORD_STATUS_META: Record<
  WordStatus,
  { label: string; badgeClass: string }
> = {
  New: {
    label: 'Từ mới',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  Learning: {
    label: 'Đang học',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  Review: {
    label: 'Cần ôn',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  Remembered: {
    label: 'Đã nhớ',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const WORD_TYPES = [
  'Danh từ',
  'Động từ',
  'Tính từ',
  'Phó từ',
  'Đại từ',
  'Lượng từ',
  'Giới từ',
  'Liên từ',
  'Cụm từ',
  'Khác',
] as const;

export const DECK_COLORS = [
  '#2563eb',
  '#0f172a',
  '#0284c7',
  '#059669',
  '#d97706',
  '#7c3aed',
] as const;