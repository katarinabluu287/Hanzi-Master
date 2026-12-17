import { DEFAULT_SETTINGS, generateId, getDB } from '../database/db';
import { getHskStageByLevel } from '../constants/hsk3';
import { normalizePinyinSearch } from './chineseTextService';
import type {
  AppSettings,
  ReviewLog,
  StudyMode,
  VocabularyWord,
} from '../types/vocabulary';

export type GameQuestionMode =
  | 'mixed'
  | 'hanzi-meaning'
  | 'meaning-hanzi'
  | 'pinyin'
  | 'listening';

export type SingleGameQuestionType = Exclude<GameQuestionMode, 'mixed'>;

export type PracticeExerciseType =
  | 'matching'
  | 'multiple-choice'
  | 'fill-blank'
  | 'listening'
  | 'pinyin-quiz'
  | 'translation';

export interface QuizChoice {
  id: string;
  label: string;
  subLabel?: string;
  isCorrect: boolean;
}

export interface GameQuestion {
  id: string;
  word: VocabularyWord;
  type: SingleGameQuestionType;
  promptBadge: string;
  promptMain: string;
  promptSub?: string;
  audioText?: string;
  choices: QuizChoice[];
}

export interface PracticeQuestion {
  id: string;
  word: VocabularyWord;
  exerciseType: Exclude<PracticeExerciseType, 'matching'>;
  promptTitle: string;
  promptMain: string;
  promptSub?: string;
  audioText?: string;
  answerHint?: string;
  choices?: QuizChoice[];
  acceptedAnswers?: string[];
}

export interface MatchingItem {
  id: string;
  text: string;
  subText?: string;
  wordId: string;
}

export interface MatchingSessionData {
  words: VocabularyWord[];
  leftItems: MatchingItem[];
  rightItems: MatchingItem[];
}

const SINGLE_GAME_TYPES: SingleGameQuestionType[] = [
  'hanzi-meaning',
  'meaning-hanzi',
  'pinyin',
  'listening',
];

export function shuffleArray<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    const swap = result[j];
    if (temp !== undefined && swap !== undefined) {
      result[i] = swap;
      result[j] = temp;
    }
  }
  return result;
}

export function filterWordsByScope(
  words: VocabularyWord[],
  hskFilter: string,
  deckId: string,
): VocabularyWord[] {
  return words.filter((word) => {
    if (hskFilter !== 'all') {
      if (hskFilter.startsWith('stage:')) {
        const stageId = hskFilter.replace('stage:', '');
        if (getHskStageByLevel(word.hskLevel) !== stageId) {
          return false;
        }
      } else if (word.hskLevel !== Number(hskFilter)) {
        return false;
      }
    }

    if (deckId !== 'all' && !word.deckIds.includes(deckId)) {
      return false;
    }

    return true;
  });
}

function pickDistractors(
  target: VocabularyWord,
  primaryPool: VocabularyWord[],
  fallbackPool: VocabularyWord[],
  count: number,
  getUniqueKey: (word: VocabularyWord) => string,
): VocabularyWord[] {
  const usedKeys = new Set<string>([getUniqueKey(target).trim().toLowerCase()]);
  const usedIds = new Set<string>([target.id]);
  const picked: VocabularyWord[] = [];

  const targetStage = getHskStageByLevel(target.hskLevel);
  const sameStage = shuffleArray(
    primaryPool.filter((w) => getHskStageByLevel(w.hskLevel) === targetStage),
  );
  const otherPrimary = shuffleArray(
    primaryPool.filter((w) => getHskStageByLevel(w.hskLevel) !== targetStage),
  );
  const fallbackShuffled = shuffleArray(fallbackPool);

  for (const candidate of [...sameStage, ...otherPrimary, ...fallbackShuffled]) {
    if (picked.length >= count) break;
    if (usedIds.has(candidate.id)) continue;

    const key = getUniqueKey(candidate).trim().toLowerCase();
    if (!key || usedKeys.has(key)) continue;

    usedIds.add(candidate.id);
    usedKeys.add(key);
    picked.push(candidate);
  }

  return picked;
}

function makeChoices(
  target: VocabularyWord,
  distractors: VocabularyWord[],
  getLabel: (word: VocabularyWord) => string,
  getSubLabel?: (word: VocabularyWord) => string | undefined,
): QuizChoice[] {
  const raw: QuizChoice[] = [
    {
      id: `correct-${target.id}`,
      label: getLabel(target),
      subLabel: getSubLabel?.(target),
      isCorrect: true,
    },
    ...distractors.map((item) => ({
      id: `wrong-${item.id}`,
      label: getLabel(item),
      subLabel: getSubLabel?.(item),
      isCorrect: false,
    })),
  ];
  return shuffleArray(raw);
}

function maskSentence(sentence: string, target: string): string {
  if (!target.trim()) return sentence;
  return sentence.split(target).join(' ____ ');
}

function normalizeVietnameseText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:()[\]"'“”‘’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitAcceptedMeanings(meaning: string): string[] {
  const full = meaning.trim();
  const parts = full
    .split(/[;,/|\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return Array.from(new Set([full, ...parts]));
}

export function checkTranslationAnswer(
  userInput: string,
  meaning: string,
): boolean {
  const normalizedInput = normalizeVietnameseText(userInput);
  if (!normalizedInput) return false;

  const candidates = splitAcceptedMeanings(meaning).map((item) =>
    normalizeVietnameseText(item),
  );
  return candidates.includes(normalizedInput);
}

export function checkPinyinAnswer(
  userInput: string,
  targetPinyin: string,
): boolean {
  const normInput = normalizePinyinSearch(userInput);
  const normTarget = normalizePinyinSearch(targetPinyin);
  return normInput.length > 0 && normInput === normTarget;
}

export function buildGameQuestion(
  word: VocabularyWord,
  primaryPool: VocabularyWord[],
  fallbackPool: VocabularyWord[],
  mode: GameQuestionMode,
): GameQuestion {
  const resolvedType: SingleGameQuestionType =
    mode === 'mixed'
      ? (SINGLE_GAME_TYPES[
          Math.floor(Math.random() * SINGLE_GAME_TYPES.length)
        ] ?? 'hanzi-meaning')
      : mode;

  if (resolvedType === 'meaning-hanzi') {
    const distractors = pickDistractors(
      word,
      primaryPool,
      fallbackPool,
      3,
      (w) => w.simplified,
    );
    return {
      id: generateId(),
      word,
      type: resolvedType,
      promptBadge: 'Nghĩa → Chữ Hán',
      promptMain: word.meaning,
      promptSub: word.wordType,
      choices: makeChoices(word, distractors, (w) => w.simplified),
    };
  }

  if (resolvedType === 'pinyin') {
    const distractors = pickDistractors(
      word,
      primaryPool,
      fallbackPool,
      3,
      (w) => normalizePinyinSearch(w.pinyin),
    );
    return {
      id: generateId(),
      word,
      type: resolvedType,
      promptBadge: 'Chọn Pinyin',
      promptMain: word.simplified,
      promptSub: 'Chọn phiên âm Pinyin đúng',
      audioText: word.simplified,
      choices: makeChoices(word, distractors, (w) => w.pinyin),
    };
  }

  if (resolvedType === 'listening') {
    const distractors = pickDistractors(
      word,
      primaryPool,
      fallbackPool,
      3,
      (w) => w.simplified,
    );
    return {
      id: generateId(),
      word,
      type: resolvedType,
      promptBadge: 'Nghe chọn từ',
      promptMain: 'Nghe phát âm & chọn chữ Hán đúng',
      audioText: word.simplified,
      choices: makeChoices(
        word,
        distractors,
        (w) => w.simplified,
        (w) => w.meaning,
      ),
    };
  }

  const distractors = pickDistractors(
    word,
    primaryPool,
    fallbackPool,
    3,
    (w) => w.meaning,
  );
  return {
    id: generateId(),
    word,
    type: 'hanzi-meaning',
    promptBadge: 'Chữ Hán → Nghĩa',
    promptMain: word.simplified,
    promptSub: word.wordType,
    audioText: word.simplified,
    choices: makeChoices(word, distractors, (w) => w.meaning),
  };
}

export function buildMatchingSession(
  selectedWords: VocabularyWord[],
  maxPairs = 6,
): MatchingSessionData {
  const chosen = shuffleArray(selectedWords).slice(0, maxPairs);
  const leftItems: MatchingItem[] = chosen.map((word) => ({
    id: `left-${word.id}`,
    text: word.simplified,
    subText: word.pinyin,
    wordId: word.id,
  }));
  const rightItems: MatchingItem[] = shuffleArray(
    chosen.map((word) => ({
      id: `right-${word.id}`,
      text: word.meaning,
      wordId: word.id,
    })),
  );

  return {
    words: chosen,
    leftItems,
    rightItems,
  };
}

export function buildPracticeQuestions(
  selectedWords: VocabularyWord[],
  fallbackPool: VocabularyWord[],
  exerciseType: Exclude<PracticeExerciseType, 'matching'>,
  questionCount: number,
): PracticeQuestion[] {
  const targetWords = shuffleArray(selectedWords).slice(0, questionCount);

  return targetWords.map((word) => {
    if (exerciseType === 'listening') {
      const distractors = pickDistractors(
        word,
        selectedWords,
        fallbackPool,
        3,
        (w) => w.simplified,
      );
      return {
        id: generateId(),
        word,
        exerciseType,
        promptTitle: 'Nghe phát âm và chọn từ vựng tương ứng',
        promptMain: 'Nhấn biểu tượng loa để nghe lại',
        audioText: word.simplified,
        choices: makeChoices(
          word,
          distractors,
          (w) => w.simplified,
          (w) => w.meaning,
        ),
      };
    }

    if (exerciseType === 'pinyin-quiz') {
      const distractors = pickDistractors(
        word,
        selectedWords,
        fallbackPool,
        3,
        (w) => normalizePinyinSearch(w.pinyin),
      );
      return {
        id: generateId(),
        word,
        exerciseType,
        promptTitle: 'Chọn Pinyin đúng cho chữ Hán sau',
        promptMain: word.simplified,
        promptSub: word.meaning,
        audioText: word.simplified,
        choices: makeChoices(word, distractors, (w) => w.pinyin),
      };
    }

    if (exerciseType === 'fill-blank') {
      const matchingExample = word.examples.find(
        (ex) => ex.chinese && ex.chinese.includes(word.simplified),
      );
      const distractors = pickDistractors(
        word,
        selectedWords,
        fallbackPool,
        3,
        (w) => w.simplified,
      );

      if (matchingExample) {
        return {
          id: generateId(),
          word,
          exerciseType,
          promptTitle: 'Điền từ đúng vào chỗ trống',
          promptMain: maskSentence(matchingExample.chinese, word.simplified),
          promptSub: matchingExample.vietnamese || undefined,
          answerHint: matchingExample.pinyin
            ? maskSentence(matchingExample.pinyin, word.pinyin)
            : undefined,
          choices: makeChoices(
            word,
            distractors,
            (w) => w.simplified,
            (w) => w.pinyin,
          ),
        };
      }

      return {
        id: generateId(),
        word,
        exerciseType,
        promptTitle: 'Chọn chữ Hán đúng theo nghĩa gợi ý',
        promptMain: word.meaning,
        promptSub: `${word.wordType} · ${word.topic}`,
        answerHint: 'Từ này chưa có câu ví dụ chứa chữ gốc trong kho từ.',
        choices: makeChoices(
          word,
          distractors,
          (w) => w.simplified,
          (w) => w.pinyin,
        ),
      };
    }

    if (exerciseType === 'translation') {
      return {
        id: generateId(),
        word,
        exerciseType,
        promptTitle: 'Nhập nghĩa tiếng Việt của từ sau',
        promptMain: word.simplified,
        promptSub: word.pinyin,
        audioText: word.simplified,
        answerHint: `Từ loại: ${word.wordType} · Chủ đề: ${word.topic}`,
        acceptedAnswers: splitAcceptedMeanings(word.meaning),
      };
    }

    const distractors = pickDistractors(
      word,
      selectedWords,
      fallbackPool,
      3,
      (w) => w.meaning,
    );
    return {
      id: generateId(),
      word,
      exerciseType: 'multiple-choice',
      promptTitle: 'Chọn nghĩa tiếng Việt đúng',
      promptMain: word.simplified,
      promptSub: word.pinyin,
      audioText: word.simplified,
      choices: makeChoices(word, distractors, (w) => w.meaning),
    };
  });
}

export async function recordStudyAttempt(params: {
  wordId: string;
  mode: Extract<StudyMode, 'game' | 'practice'>;
  exerciseType: string;
  isCorrect: boolean;
  durationMs: number;
}): Promise<VocabularyWord | null> {
  const db = await getDB();
  const tx = db.transaction(['vocabulary', 'reviewLogs'], 'readwrite');
  const vocabStore = tx.objectStore('vocabulary');
  const logStore = tx.objectStore('reviewLogs');

  const current = await vocabStore.get(params.wordId);
  const now = Date.now();
  let updated: VocabularyWord | null = null;

  if (current) {
    updated = {
      ...current,
      correctCount: params.isCorrect
        ? current.correctCount + 1
        : current.correctCount,
      wrongCount: params.isCorrect
        ? current.wrongCount
        : current.wrongCount + 1,
      lastReviewed: now,
      updatedAt: now,
    };
    await vocabStore.put(updated);
  }

  const log: ReviewLog = {
    id: generateId(),
    wordId: params.wordId,
    mode: params.mode,
    exerciseType: params.exerciseType,
    isCorrect: params.isCorrect,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    reviewedAt: now,
  };
  await logStore.put(log);
  await tx.done;

  return updated;
}

export async function getStudySettings(): Promise<AppSettings> {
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

export async function saveStudySettings(
  partial: Partial<AppSettings>,
): Promise<AppSettings> {
  const db = await getDB();
  const current = await getStudySettings();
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