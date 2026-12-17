import { DEFAULT_SETTINGS, generateId, getDB } from '../database/db';
import type {
  AppSettings,
  ReviewLog,
  VocabularyWord,
  WordStatus,
} from '../types/vocabulary';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface SrsCalculationResult {
  status: WordStatus;
  interval: number;
  easeFactor: number;
  repetitions: number;
  nextReview: number;
  isCorrect: boolean;
  previewLabel: string;
}

export interface RecordReviewOutput {
  updatedWord: VocabularyWord;
  log: ReviewLog;
  result: SrsCalculationResult;
}

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export function formatIntervalLabel(
  intervalDays: number,
  nextReview: number,
  now: number,
): string {
  const diffMinutes = Math.max(1, Math.round((nextReview - now) / MINUTE_MS));
  if (diffMinutes < 60) {
    return `${diffMinutes} phút`;
  }
  if (diffMinutes < 24 * 60) {
    return `${Math.round(diffMinutes / 60)} giờ`;
  }
  if (intervalDays < 30) {
    return `${intervalDays} ngày`;
  }
  if (intervalDays < 365) {
    return `${(intervalDays / 30).toFixed(1).replace(/\.0$/, '')} tháng`;
  }
  return `${(intervalDays / 365).toFixed(1).replace(/\.0$/, '')} năm`;
}

/**
 * Thuật toán SM-2 tinh gọn cho 4 mức đánh giá:
 * - again (Chưa nhớ): đặt lại chu kỳ, hẹn 10 phút sau, trạng thái Review
 * - hard (Khó): giảm nhẹ easeFactor, tăng chậm khoảng cách
 * - good (Đã nhớ): 1 ngày → 6 ngày → interval * easeFactor
 * - easy (Rất dễ): tăng easeFactor, lên thẳng trạng thái Remembered
 *
 * Quy ước đồng bộ Dashboard: interval >= 6 ngày → 'Remembered'
 */
export function calculateNextSrs(
  word: Pick<VocabularyWord, 'interval' | 'easeFactor' | 'repetitions'>,
  rating: ReviewRating,
  now = Date.now(),
): SrsCalculationResult {
  const currentEase = Math.max(1.3, word.easeFactor || 2.5);
  const currentReps = Math.max(0, word.repetitions || 0);
  const currentInterval = Math.max(0, word.interval || 0);

  let repetitions = currentReps;
  let interval = currentInterval;
  let easeFactor = currentEase;
  let nextReview = now;
  let status: WordStatus = 'Learning';
  let isCorrect = true;

  if (rating === 'again') {
    repetitions = 0;
    interval = 0;
    easeFactor = Math.max(1.3, Number((currentEase - 0.2).toFixed(2)));
    nextReview = now + 10 * MINUTE_MS;
    status = 'Review';
    isCorrect = false;
  } else if (rating === 'hard') {
    easeFactor = Math.max(1.3, Number((currentEase - 0.15).toFixed(2)));
    if (currentReps === 0) {
      repetitions = 1;
      interval = 1;
    } else {
      repetitions = currentReps + 1;
      interval = Math.max(1, Math.round(currentInterval * 1.2));
    }
    nextReview = now + interval * DAY_MS;
    status = interval >= 6 ? 'Remembered' : 'Learning';
  } else if (rating === 'good') {
    if (currentReps === 0) {
      repetitions = 1;
      interval = 1;
    } else if (currentReps === 1) {
      repetitions = 2;
      interval = 6;
    } else {
      repetitions = currentReps + 1;
      interval = Math.max(
        currentInterval + 1,
        Math.round(currentInterval * currentEase),
      );
    }
    easeFactor = Number(currentEase.toFixed(2));
    nextReview = now + interval * DAY_MS;
    status = interval >= 6 ? 'Remembered' : 'Learning';
  } else {
    easeFactor = Number((currentEase + 0.15).toFixed(2));
    if (currentReps === 0) {
      repetitions = 2;
      interval = 7;
    } else {
      repetitions = currentReps + 1;
      interval = Math.max(
        currentInterval + 2,
        Math.round(currentInterval * currentEase * 1.3),
      );
    }
    nextReview = now + interval * DAY_MS;
    status = 'Remembered';
  }

  return {
    status,
    interval,
    easeFactor,
    repetitions,
    nextReview,
    isCorrect,
    previewLabel: formatIntervalLabel(interval, nextReview, now),
  };
}

export async function recordFlashcardReview(
  wordId: string,
  rating: ReviewRating,
  durationMs: number,
): Promise<RecordReviewOutput> {
  const db = await getDB();
  const tx = db.transaction(['vocabulary', 'reviewLogs'], 'readwrite');
  const vocabStore = tx.objectStore('vocabulary');
  const logStore = tx.objectStore('reviewLogs');

  const current = await vocabStore.get(wordId);
  if (!current) {
    await tx.done;
    throw new Error('Không tìm thấy từ vựng trong IndexedDB.');
  }

  const now = Date.now();
  const result = calculateNextSrs(current, rating, now);

  const updatedWord: VocabularyWord = {
    ...current,
    status: result.status,
    interval: result.interval,
    easeFactor: result.easeFactor,
    repetitions: result.repetitions,
    correctCount: result.isCorrect
      ? current.correctCount + 1
      : current.correctCount,
    wrongCount: result.isCorrect ? current.wrongCount : current.wrongCount + 1,
    lastReviewed: now,
    nextReview: result.nextReview,
    updatedAt: now,
  };

  const log: ReviewLog = {
    id: generateId(),
    wordId,
    mode: 'flashcard',
    isCorrect: result.isCorrect,
    rating,
    durationMs: Math.max(0, Math.round(durationMs)),
    reviewedAt: now,
  };

  await vocabStore.put(updatedWord);
  await logStore.put(log);
  await tx.done;

  return { updatedWord, log, result };
}

export async function getFlashcardSettings(): Promise<AppSettings> {
  const db = await getDB();
  const record = await db.get('settings', 'app-settings');
  if (!record) {
    return DEFAULT_SETTINGS;
  }
  return {
    theme: record.theme,
    soundEnabled: record.soundEnabled,
    showPinyin: record.showPinyin,
    wordsPerSession: record.wordsPerSession,
    gameDurationSec: record.gameDurationSec,
  };
}

export async function updateFlashcardPreferences(
  partial: Partial<
    Pick<AppSettings, 'showPinyin' | 'soundEnabled' | 'wordsPerSession'>
  >,
): Promise<AppSettings> {
  const db = await getDB();
  const current = await getFlashcardSettings();
  const next: AppSettings = {
    ...current,
    ...partial,
  };
  await db.put('settings', {
    key: 'app-settings',
    ...next,
  });
  return next;
}