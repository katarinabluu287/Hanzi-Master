import { DEFAULT_SETTINGS, getDB } from '../database/db';
import {
  HSK3_LEVEL_OPTIONS,
  formatHskLabel,
  getHskStageByLevel,
} from '../constants/hsk3';
import { getAllDecks, getAllWords } from './vocabularyService';
import type {
  AppSettings,
  Deck,
  ReviewLog,
  StudyMode,
  VocabularyWord,
  WordStatus,
} from '../types/vocabulary';

export type StatsRange = 'day' | 'week' | 'month';
export type RestoreMode = 'merge' | 'replace';

export interface TimeSeriesPoint {
  label: string;
  fullLabel: string;
  reviews: number;
  correct: number;
  wrong: number;
  accuracy: number;
  minutes: number;
}

export interface StatusBreakdownItem {
  status: WordStatus;
  name: string;
  value: number;
  fill: string;
}

export interface ModeBreakdownItem {
  mode: StudyMode;
  label: string;
  total: number;
  correct: number;
  wrong: number;
  accuracy: number;
  minutes: number;
}

export interface HskStageProgressItem {
  stageId: 'elementary' | 'intermediate' | 'advanced';
  label: string;
  levelsText: string;
  officialTotal: number;
  savedCount: number;
  rememberedCount: number;
  savedPct: number;
  rememberedPct: number;
}

export interface HskLevelStatItem {
  level: number;
  label: string;
  officialTarget: number | null;
  saved: number;
  remembered: number;
  learning: number;
  review: number;
  newCount: number;
}

export interface WeakWordItem {
  word: VocabularyWord;
  accuracy: number;
  attempts: number;
}

export interface LearningStatistics {
  totalWords: number;
  rememberedWords: number;
  learningWords: number;
  reviewWords: number;
  newWords: number;
  dueTodayWords: number;
  totalReviews: number;
  todayReviews: number;
  totalStudySeconds: number;
  totalStudyMinutes: number;
  overallAccuracy: number;
  currentStreak: number;
  longestStreak: number;
  series: TimeSeriesPoint[];
  statusBreakdown: StatusBreakdownItem[];
  modeBreakdown: ModeBreakdownItem[];
  stageProgress: HskStageProgressItem[];
  levelStats: HskLevelStatItem[];
  weakWords: WeakWordItem[];
}

export interface BackupPayload {
  app: 'HANZI MASTER';
  version: number;
  framework: 'HSK 3.0';
  exportedAt: string;
  vocabulary: VocabularyWord[];
  decks: Deck[];
  reviewLogs: ReviewLog[];
  settings: AppSettings;
}

export interface BackupParseResult {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
}

export interface StorageSummary {
  vocabularyCount: number;
  deckCount: number;
  reviewLogCount: number;
  estimatedBytes: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Chỉ tiêu từ vựng chính thức theo chuẩn HSK 3.0 (GF0025-2021, tổng 11.092 từ) */
export const HSK3_OFFICIAL_TOTAL = 11092;

const OFFICIAL_STAGE_META: {
  id: 'elementary' | 'intermediate' | 'advanced';
  label: string;
  levelsText: string;
  officialTotal: number;
}[] = [
  {
    id: 'elementary',
    label: 'Bậc Sơ cấp',
    levelsText: 'HSK 1–3',
    officialTotal: 2245,
  },
  {
    id: 'intermediate',
    label: 'Bậc Trung cấp',
    levelsText: 'HSK 4–6',
    officialTotal: 3211,
  },
  {
    id: 'advanced',
    label: 'Bậc Cao cấp',
    levelsText: 'HSK 7–9',
    officialTotal: 5636,
  },
];

const OFFICIAL_LEVEL_TARGET: Record<number, number | null> = {
  1: 500,
  2: 772,
  3: 973,
  4: 1000,
  5: 1071,
  6: 1140,
  7: null,
  8: null,
  9: null,
};

const MODE_LABELS: Record<StudyMode, string> = {
  flashcard: 'Flashcards (SRS)',
  game: 'Flying Knife Game',
  practice: 'Practice (6 dạng)',
};

const STATUS_META: { status: WordStatus; name: string; fill: string }[] = [
  { status: 'Remembered', name: 'Đã nhớ', fill: '#10b981' },
  { status: 'Learning', name: 'Đang học', fill: '#2563eb' },
  { status: 'Review', name: 'Cần ôn', fill: '#f59e0b' },
  { status: 'New', name: 'Từ mới', fill: '#94a3b8' },
];

interface DynamicStore {
  clear: () => Promise<void>;
  put: (value: unknown) => Promise<unknown>;
}

interface DynamicTx {
  objectStore: (name: string) => DynamicStore;
  done: Promise<void>;
}

interface DynamicDb {
  objectStoreNames: DOMStringList;
  transaction: (storeNames: string[], mode: IDBTransactionMode) => DynamicTx;
}

function getLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayMonth(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

function startOfLocalDay(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function startOfLocalWeek(timestamp: number): number {
  const d = new Date(timestamp);
  const mondayOffset = (d.getDay() + 6) % 7;
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() - mondayOffset,
  ).getTime();
}

function computeStreaks(
  logs: ReviewLog[],
  now: number,
): { currentStreak: number; longestStreak: number } {
  if (logs.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  const dayKeySet = new Set<string>();
  const dayStartSet = new Set<number>();

  for (const log of logs) {
    dayKeySet.add(getLocalDateKey(log.reviewedAt));
    dayStartSet.add(startOfLocalDay(log.reviewedAt));
  }

  // Current streak: counts back from today, or yesterday if not studied today yet
  const todayDate = new Date(now);
  const todayKey = getLocalDateKey(now);
  const yesterdayDate = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate() - 1,
  );
  const yesterdayKey = getLocalDateKey(yesterdayDate.getTime());

  let currentStreak = 0;
  let cursor: Date | null = null;
  if (dayKeySet.has(todayKey)) {
    cursor = new Date(
      todayDate.getFullYear(),
      todayDate.getMonth(),
      todayDate.getDate(),
    );
  } else if (dayKeySet.has(yesterdayKey)) {
    cursor = yesterdayDate;
  }

  while (cursor) {
    const key = getLocalDateKey(cursor.getTime());
    if (!dayKeySet.has(key)) break;
    currentStreak += 1;
    cursor = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() - 1,
    );
  }

  // Longest streak
  const sortedDays = Array.from(dayStartSet).sort((a, b) => a - b);
  let longestStreak = 0;
  let running = 0;
  let prevDay: number | null = null;

  for (const dayMs of sortedDays) {
    if (prevDay !== null && Math.round((dayMs - prevDay) / DAY_MS) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevDay = dayMs;
  }

  return { currentStreak, longestStreak };
}

function buildTimeSeries(
  logs: ReviewLog[],
  range: StatsRange,
  now: number,
): TimeSeriesPoint[] {
  const nowDate = new Date(now);

  if (range === 'day') {
    const points: TimeSeriesPoint[] = [];
    const indexByKey = new Map<string, number>();

    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(
        nowDate.getFullYear(),
        nowDate.getMonth(),
        nowDate.getDate() - i,
      );
      const key = getLocalDateKey(d.getTime());
      indexByKey.set(key, points.length);
      points.push({
        label: i === 0 ? 'Hôm nay' : formatDayMonth(d),
        fullLabel: `Ngày ${formatDayMonth(d)}/${d.getFullYear()}`,
        reviews: 0,
        correct: 0,
        wrong: 0,
        accuracy: 0,
        minutes: 0,
      });
    }

    for (const log of logs) {
      const idx = indexByKey.get(getLocalDateKey(log.reviewedAt));
      if (idx === undefined) continue;
      const point = points[idx];
      if (!point) continue;
      point.reviews += 1;
      if (log.isCorrect) point.correct += 1;
      else point.wrong += 1;
      point.minutes += log.durationMs / 60000;
    }

    return points.map((p) => ({
      ...p,
      accuracy: p.reviews > 0 ? Math.round((p.correct / p.reviews) * 100) : 0,
      minutes: Number(p.minutes.toFixed(1)),
    }));
  }

  if (range === 'week') {
    const currentWeekStart = new Date(startOfLocalWeek(now));
    const points: TimeSeriesPoint[] = [];
    const indexByStart = new Map<number, number>();

    for (let i = 7; i >= 0; i -= 1) {
      const ws = new Date(
        currentWeekStart.getFullYear(),
        currentWeekStart.getMonth(),
        currentWeekStart.getDate() - i * 7,
      );
      const we = new Date(
        ws.getFullYear(),
        ws.getMonth(),
        ws.getDate() + 6,
      );
      const wsKey = startOfLocalDay(ws.getTime());
      indexByStart.set(wsKey, points.length);
      points.push({
        label: i === 0 ? 'Tuần này' : formatDayMonth(ws),
        fullLabel: `${formatDayMonth(ws)} – ${formatDayMonth(we)}`,
        reviews: 0,
        correct: 0,
        wrong: 0,
        accuracy: 0,
        minutes: 0,
      });
    }

    for (const log of logs) {
      const wk = startOfLocalWeek(log.reviewedAt);
      const idx = indexByStart.get(wk);
      if (idx === undefined) continue;
      const point = points[idx];
      if (!point) continue;
      point.reviews += 1;
      if (log.isCorrect) point.correct += 1;
      else point.wrong += 1;
      point.minutes += log.durationMs / 60000;
    }

    return points.map((p) => ({
      ...p,
      accuracy: p.reviews > 0 ? Math.round((p.correct / p.reviews) * 100) : 0,
      minutes: Number(p.minutes.toFixed(1)),
    }));
  }

  // Month (last 6 months)
  const points: TimeSeriesPoint[] = [];
  const indexByKey = new Map<string, number>();

  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    indexByKey.set(key, points.length);
    points.push({
      label: `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`,
      fullLabel: `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`,
      reviews: 0,
      correct: 0,
      wrong: 0,
      accuracy: 0,
      minutes: 0,
    });
  }

  for (const log of logs) {
    const d = new Date(log.reviewedAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const idx = indexByKey.get(key);
    if (idx === undefined) continue;
    const point = points[idx];
    if (!point) continue;
    point.reviews += 1;
    if (log.isCorrect) point.correct += 1;
    else point.wrong += 1;
    point.minutes += log.durationMs / 60000;
  }

  return points.map((p) => ({
    ...p,
    accuracy: p.reviews > 0 ? Math.round((p.correct / p.reviews) * 100) : 0,
    minutes: Number(p.minutes.toFixed(1)),
  }));
}

export async function getAllReviewLogs(): Promise<ReviewLog[]> {
  const db = await getDB();
  return db.getAll('reviewLogs');
}

export function computeLearningStatistics(
  words: VocabularyWord[],
  logs: ReviewLog[],
  range: StatsRange,
  now = Date.now(),
): LearningStatistics {
  const statusCounts: Record<WordStatus, number> = {
    New: 0,
    Learning: 0,
    Review: 0,
    Remembered: 0,
  };

  let dueTodayWords = 0;
  for (const word of words) {
    statusCounts[word.status] += 1;
    if (
      word.status === 'New' ||
      word.status === 'Review' ||
      word.nextReview <= now
    ) {
      dueTodayWords += 1;
    }
  }

  const todayKey = getLocalDateKey(now);
  let todayReviews = 0;
  let totalDurationMs = 0;
  let logCorrect = 0;

  const modeBuckets: Record<
    StudyMode,
    { total: number; correct: number; wrong: number; durationMs: number }
  > = {
    flashcard: { total: 0, correct: 0, wrong: 0, durationMs: 0 },
    game: { total: 0, correct: 0, wrong: 0, durationMs: 0 },
    practice: { total: 0, correct: 0, wrong: 0, durationMs: 0 },
  };

  for (const log of logs) {
    if (getLocalDateKey(log.reviewedAt) === todayKey) {
      todayReviews += 1;
    }
    totalDurationMs += Math.max(0, log.durationMs || 0);
    if (log.isCorrect) {
      logCorrect += 1;
    }
    const bucket = modeBuckets[log.mode];
    if (bucket) {
      bucket.total += 1;
      if (log.isCorrect) bucket.correct += 1;
      else bucket.wrong += 1;
      bucket.durationMs += Math.max(0, log.durationMs || 0);
    }
  }

  const totalWordCorrect = words.reduce((acc, w) => acc + w.correctCount, 0);
  const totalWordWrong = words.reduce((acc, w) => acc + w.wrongCount, 0);
  const overallAccuracy =
    logs.length > 0
      ? Math.round((logCorrect / logs.length) * 100)
      : totalWordCorrect + totalWordWrong > 0
        ? Math.round(
            (totalWordCorrect / (totalWordCorrect + totalWordWrong)) * 100,
          )
        : 0;

  const { currentStreak, longestStreak } = computeStreaks(logs, now);

  const stageProgress: HskStageProgressItem[] = OFFICIAL_STAGE_META.map(
    (meta) => {
      const stageWords = words.filter(
        (w) => getHskStageByLevel(w.hskLevel) === meta.id,
      );
      const rememberedCount = stageWords.filter(
        (w) => w.status === 'Remembered',
      ).length;
      return {
        stageId: meta.id,
        label: meta.label,
        levelsText: meta.levelsText,
        officialTotal: meta.officialTotal,
        savedCount: stageWords.length,
        rememberedCount,
        savedPct: Math.min(
          100,
          Number(((stageWords.length / meta.officialTotal) * 100).toFixed(1)),
        ),
        rememberedPct: Math.min(
          100,
          Number(((rememberedCount / meta.officialTotal) * 100).toFixed(1)),
        ),
      };
    },
  );

  const levelStats: HskLevelStatItem[] = HSK3_LEVEL_OPTIONS.map((opt) => {
    const levelWords = words.filter((w) => w.hskLevel === opt.value);
    return {
      level: opt.value,
      label: formatHskLabel(opt.value),
      officialTarget: OFFICIAL_LEVEL_TARGET[opt.value] ?? null,
      saved: levelWords.length,
      remembered: levelWords.filter((w) => w.status === 'Remembered').length,
      learning: levelWords.filter((w) => w.status === 'Learning').length,
      review: levelWords.filter((w) => w.status === 'Review').length,
      newCount: levelWords.filter((w) => w.status === 'New').length,
    };
  });

  const weakWords: WeakWordItem[] = words
    .filter((w) => w.wrongCount > 0)
    .map((word) => {
      const attempts = word.correctCount + word.wrongCount;
      return {
        word,
        attempts,
        accuracy:
          attempts > 0 ? Math.round((word.correctCount / attempts) * 100) : 0,
      };
    })
    .sort((a, b) => {
      if (b.word.wrongCount !== a.word.wrongCount) {
        return b.word.wrongCount - a.word.wrongCount;
      }
      return a.accuracy - b.accuracy;
    })
    .slice(0, 6);

  const modeBreakdown: ModeBreakdownItem[] = (
    ['flashcard', 'game', 'practice'] as StudyMode[]
  ).map((mode) => {
    const b = modeBuckets[mode];
    return {
      mode,
      label: MODE_LABELS[mode],
      total: b.total,
      correct: b.correct,
      wrong: b.wrong,
      accuracy: b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0,
      minutes: Number((b.durationMs / 60000).toFixed(1)),
    };
  });

  const totalStudySeconds = Math.round(totalDurationMs / 1000);

  return {
    totalWords: words.length,
    rememberedWords: statusCounts.Remembered,
    learningWords: statusCounts.Learning,
    reviewWords: statusCounts.Review,
    newWords: statusCounts.New,
    dueTodayWords,
    totalReviews: logs.length,
    todayReviews,
    totalStudySeconds,
    totalStudyMinutes: Math.round(totalDurationMs / 60000),
    overallAccuracy,
    currentStreak,
    longestStreak,
    series: buildTimeSeries(logs, range, now),
    statusBreakdown: STATUS_META.map((item) => ({
      ...item,
      value: statusCounts[item.status],
    })),
    modeBreakdown,
    stageProgress,
    levelStats,
    weakWords,
  };
}

export async function getStorageSummary(): Promise<StorageSummary> {
  const [words, decks, logs] = await Promise.all([
    getAllWords(),
    getAllDecks(),
    getAllReviewLogs(),
  ]);

  let estimatedBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.usage === 'number') {
        estimatedBytes = estimate.usage;
      }
    } catch {
      estimatedBytes = null;
    }
  }

  return {
    vocabularyCount: words.length,
    deckCount: decks.length,
    reviewLogCount: logs.length,
    estimatedBytes,
  };
}

export async function buildBackupPayload(): Promise<BackupPayload> {
  const db = await getDB();
  const [words, decks, logs, settingsRecord] = await Promise.all([
    getAllWords(),
    getAllDecks(),
    getAllReviewLogs(),
    db.get('settings', 'app-settings'),
  ]);

  const settings: AppSettings = settingsRecord
    ? {
        theme: settingsRecord.theme,
        soundEnabled: settingsRecord.soundEnabled,
        showPinyin: settingsRecord.showPinyin,
        wordsPerSession: settingsRecord.wordsPerSession,
        gameDurationSec: settingsRecord.gameDurationSec,
      }
    : DEFAULT_SETTINGS;

  return {
    app: 'HANZI MASTER',
    version: 1,
    framework: 'HSK 3.0',
    exportedAt: new Date().toISOString(),
    vocabulary: words,
    decks,
    reviewLogs: logs,
    settings,
  };
}

export function formatBackupFilename(date = new Date()): string {
  const key = getLocalDateKey(date.getTime());
  return `hanzi-master-backup-${key}.json`;
}

export function parseBackupJson(rawText: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'File không đúng định dạng JSON hợp lệ.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      error: 'Cấu trúc file backup phải là một đối tượng JSON.',
    };
  }

  const record = parsed as Record<string, unknown>;
  if (!Array.isArray(record.vocabulary)) {
    return {
      valid: false,
      error: 'Thiếu danh sách từ vựng ("vocabulary") trong file sao lưu.',
    };
  }

  for (let i = 0; i < record.vocabulary.length; i += 1) {
    const item = record.vocabulary[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        valid: false,
        error: `Mục từ vựng số ${i + 1} không hợp lệ.`,
      };
    }
    const w = item as Record<string, unknown>;
    if (
      typeof w.id !== 'string' ||
      !w.id.trim() ||
      typeof w.simplified !== 'string' ||
      !w.simplified.trim() ||
      typeof w.meaning !== 'string' ||
      typeof w.hskLevel !== 'number' ||
      w.hskLevel < 1 ||
      w.hskLevel > 9
    ) {
      return {
        valid: false,
        error: `Từ vựng số ${i + 1} thiếu id / chữ Hán / nghĩa hoặc cấp HSK không nằm trong khoảng 1–9.`,
      };
    }
  }

  const rawDecks = record.decks;
  if (rawDecks !== undefined && !Array.isArray(rawDecks)) {
    return {
      valid: false,
      error: 'Trường "decks" trong file sao lưu không phải mảng hợp lệ.',
    };
  }

  const rawLogs = record.reviewLogs;
  if (rawLogs !== undefined && !Array.isArray(rawLogs)) {
    return {
      valid: false,
      error: 'Trường "reviewLogs" trong file sao lưu không phải mảng hợp lệ.',
    };
  }

  const rawSettings =
    record.settings && typeof record.settings === 'object'
      ? (record.settings as Partial<AppSettings>)
      : {};

  const safeSettings: AppSettings = {
    theme: rawSettings.theme ?? DEFAULT_SETTINGS.theme,
    soundEnabled:
      typeof rawSettings.soundEnabled === 'boolean'
        ? rawSettings.soundEnabled
        : DEFAULT_SETTINGS.soundEnabled,
    showPinyin:
      typeof rawSettings.showPinyin === 'boolean'
        ? rawSettings.showPinyin
        : DEFAULT_SETTINGS.showPinyin,
    wordsPerSession:
      typeof rawSettings.wordsPerSession === 'number' &&
      rawSettings.wordsPerSession > 0
        ? Math.floor(rawSettings.wordsPerSession)
        : DEFAULT_SETTINGS.wordsPerSession,
    gameDurationSec:
      typeof rawSettings.gameDurationSec === 'number' &&
      rawSettings.gameDurationSec > 0
        ? Math.floor(rawSettings.gameDurationSec)
        : DEFAULT_SETTINGS.gameDurationSec,
  };

  return {
    valid: true,
    payload: {
      app: 'HANZI MASTER',
      version: typeof record.version === 'number' ? record.version : 1,
      framework: 'HSK 3.0',
      exportedAt:
        typeof record.exportedAt === 'string'
          ? record.exportedAt
          : new Date().toISOString(),
      vocabulary: record.vocabulary as VocabularyWord[],
      decks: (rawDecks as Deck[] | undefined) ?? [],
      reviewLogs: (rawLogs as ReviewLog[] | undefined) ?? [],
      settings: safeSettings,
    },
  };
}

export async function restoreBackupPayload(
  payload: BackupPayload,
  mode: RestoreMode,
): Promise<void> {
  const db = await getDB();
  const dynDb = db as unknown as DynamicDb;
  const hasDecksStore = dynDb.objectStoreNames.contains('decks');

  const storeNames = ['vocabulary', 'reviewLogs', 'settings'];
  if (hasDecksStore) {
    storeNames.push('decks');
  }

  const tx = dynDb.transaction(storeNames, 'readwrite');
  const vocabStore = tx.objectStore('vocabulary');
  const logStore = tx.objectStore('reviewLogs');
  const settingsStore = tx.objectStore('settings');
  const decksStore = hasDecksStore ? tx.objectStore('decks') : null;

  if (mode === 'replace') {
    await vocabStore.clear();
    await logStore.clear();
    if (decksStore) {
      await decksStore.clear();
    }
  }

  for (const word of payload.vocabulary) {
    await vocabStore.put(word);
  }
  for (const log of payload.reviewLogs) {
    await logStore.put(log);
  }
  if (decksStore) {
    for (const deck of payload.decks) {
      await decksStore.put(deck);
    }
  }

  await settingsStore.put({
    key: 'app-settings',
    ...payload.settings,
  });

  await tx.done;
}

export async function clearReviewLogsOnly(): Promise<void> {
  const db = await getDB();
  await db.clear('reviewLogs');
}

export async function clearAllAppData(): Promise<void> {
  const db = await getDB();
  const dynDb = db as unknown as DynamicDb;
  const hasDecksStore = dynDb.objectStoreNames.contains('decks');

  const storeNames = ['vocabulary', 'reviewLogs', 'settings'];
  if (hasDecksStore) {
    storeNames.push('decks');
  }

  const tx = dynDb.transaction(storeNames, 'readwrite');
  await tx.objectStore('vocabulary').clear();
  await tx.objectStore('reviewLogs').clear();
  if (hasDecksStore) {
    await tx.objectStore('decks').clear();
  }
  await tx.objectStore('settings').put({
    key: 'app-settings',
    ...DEFAULT_SETTINGS,
  });
  await tx.done;
}