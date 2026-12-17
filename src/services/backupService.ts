import { DEFAULT_SETTINGS, generateId, getDB } from '../database/db';
import type {
  BackupPayload,
  Deck,
  HskLevel,
  ReviewLog,
  VocabularyWord,
  WordStatus,
} from '../types/vocabulary';

const VALID_STATUSES: WordStatus[] = ['New', 'Learning', 'Remembered', 'Review'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeHsk(value: unknown): HskLevel {
  if (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 9
  ) {
    return value as HskLevel;
  }
  return 1;
}

function normalizeStatus(value: unknown): WordStatus {
  if (typeof value === 'string' && VALID_STATUSES.includes(value as WordStatus)) {
    return value as WordStatus;
  }
  return 'New';
}

export async function exportBackupJson(): Promise<void> {
  const db = await getDB();
  const [vocabulary, decks, reviewLogs, settingsRecord] = await Promise.all([
    db.getAll('vocabulary'),
    db.getAll('decks'),
    db.getAll('reviewLogs'),
    db.get('settings', 'app-settings'),
  ]);

  const payload: BackupPayload = {
    app: 'HANZI MASTER',
    standard: 'HSK 3.0',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      vocabulary,
      decks,
      reviewLogs,
      settings: settingsRecord
        ? {
            theme: settingsRecord.theme,
            soundEnabled: settingsRecord.soundEnabled,
            showPinyin: settingsRecord.showPinyin,
            wordsPerSession: settingsRecord.wordsPerSession,
            gameDurationSec: settingsRecord.gameDurationSec,
          }
        : DEFAULT_SETTINGS,
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);

  const link = document.createElement('a');
  link.href = url;
  link.download = `hanzi-master-hsk3-backup-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ImportResult {
  addedWords: number;
  skippedWords: number;
  addedDecks: number;
}

export async function importBackupJson(file: File): Promise<ImportResult> {
  const rawText = await file.text();

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File không đúng định dạng JSON hợp lệ.');
  }

  if (!isObject(parsed)) {
    throw new Error('Cấu trúc file sao lưu không hợp lệ.');
  }

  const dataSection = isObject(parsed.data) ? parsed.data : parsed;
  const rawVocab = dataSection.vocabulary;
  const rawDecks = Array.isArray(dataSection.decks) ? dataSection.decks : [];
  const rawLogs = Array.isArray(dataSection.reviewLogs)
    ? dataSection.reviewLogs
    : [];

  if (!Array.isArray(rawVocab)) {
    throw new Error('File JSON thiếu danh sách từ vựng (vocabulary).');
  }

  const now = Date.now();
  const validatedWords: VocabularyWord[] = [];

  for (const item of rawVocab) {
    if (!isObject(item)) {
      throw new Error('Phát hiện mục từ vựng bị hỏng trong file JSON.');
    }

    const simplified =
      typeof item.simplified === 'string' ? item.simplified.trim() : '';
    const pinyin = typeof item.pinyin === 'string' ? item.pinyin.trim() : '';
    const meaning = typeof item.meaning === 'string' ? item.meaning.trim() : '';

    if (!simplified || !pinyin || !meaning) {
      throw new Error(
        'Có từ vựng bị thiếu trường bắt buộc (simplified, pinyin hoặc meaning). Không nhập file để bảo vệ dữ liệu cũ.',
      );
    }

    const rawExamples = Array.isArray(item.examples) ? item.examples : [];
    const examples = rawExamples
      .filter(isObject)
      .map((ex) => ({
        chinese: typeof ex.chinese === 'string' ? ex.chinese.trim() : '',
        pinyin: typeof ex.pinyin === 'string' ? ex.pinyin.trim() : '',
        vietnamese:
          typeof ex.vietnamese === 'string' ? ex.vietnamese.trim() : '',
      }))
      .filter((ex) => ex.chinese || ex.vietnamese);

    validatedWords.push({
      id: typeof item.id === 'string' && item.id ? item.id : generateId(),
      simplified,
      traditional:
        typeof item.traditional === 'string' && item.traditional.trim()
          ? item.traditional.trim()
          : simplified,
      pinyin,
      meaning,
      wordType:
        typeof item.wordType === 'string' && item.wordType.trim()
          ? item.wordType.trim()
          : 'Danh từ',
      hskLevel: normalizeHsk(item.hskLevel),
      topic:
        typeof item.topic === 'string' && item.topic.trim()
          ? item.topic.trim()
          : 'Chung',
      examples,
      deckIds: Array.isArray(item.deckIds)
        ? item.deckIds.filter((id): id is string => typeof id === 'string')
        : [],
      status: normalizeStatus(item.status),
      correctCount:
        typeof item.correctCount === 'number' && item.correctCount >= 0
          ? item.correctCount
          : 0,
      wrongCount:
        typeof item.wrongCount === 'number' && item.wrongCount >= 0
          ? item.wrongCount
          : 0,
      interval:
        typeof item.interval === 'number' && item.interval >= 0
          ? item.interval
          : 0,
      easeFactor:
        typeof item.easeFactor === 'number' && item.easeFactor >= 1.3
          ? item.easeFactor
          : 2.5,
      repetitions:
        typeof item.repetitions === 'number' && item.repetitions >= 0
          ? item.repetitions
          : 0,
      lastReviewed:
        typeof item.lastReviewed === 'number' ? item.lastReviewed : null,
      nextReview: typeof item.nextReview === 'number' ? item.nextReview : now,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
    });
  }

  const validatedDecks: Deck[] = rawDecks
    .filter(isObject)
    .filter((d) => typeof d.name === 'string' && d.name.trim().length > 0)
    .map((d) => ({
      id: typeof d.id === 'string' && d.id ? d.id : generateId(),
      name: (d.name as string).trim(),
      description:
        typeof d.description === 'string' ? d.description.trim() : '',
      color: typeof d.color === 'string' ? d.color : '#2563eb',
      createdAt: typeof d.createdAt === 'number' ? d.createdAt : now,
      updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : now,
    }));

  const validatedLogs: ReviewLog[] = rawLogs
    .filter(isObject)
    .filter(
      (l) =>
        typeof l.wordId === 'string' &&
        typeof l.isCorrect === 'boolean' &&
        typeof l.reviewedAt === 'number',
    )
    .map((l) => ({
      id: typeof l.id === 'string' && l.id ? l.id : generateId(),
      wordId: l.wordId as string,
      mode:
        l.mode === 'flashcard' || l.mode === 'game' || l.mode === 'practice'
          ? l.mode
          : 'flashcard',
      exerciseType:
        typeof l.exerciseType === 'string' ? l.exerciseType : undefined,
      isCorrect: l.isCorrect as boolean,
      durationMs: typeof l.durationMs === 'number' ? l.durationMs : 0,
      reviewedAt: l.reviewedAt as number,
    }));

  const db = await getDB();
  const tx = db.transaction(['vocabulary', 'decks', 'reviewLogs'], 'readwrite');

  const deckStore = tx.objectStore('decks');
  const existingDecks = await deckStore.getAll();
  const existingDeckNames = new Set(
    existingDecks.map((d) => d.name.toLowerCase()),
  );
  const existingDeckIds = new Set(existingDecks.map((d) => d.id));
  let addedDecks = 0;

  for (const deck of validatedDecks) {
    if (
      !existingDeckIds.has(deck.id) &&
      !existingDeckNames.has(deck.name.toLowerCase())
    ) {
      await deckStore.put(deck);
      existingDeckIds.add(deck.id);
      existingDeckNames.add(deck.name.toLowerCase());
      addedDecks += 1;
    }
  }

  const vocabStore = tx.objectStore('vocabulary');
  const existingWords = await vocabStore.getAll();
  const existingSimplified = new Set(existingWords.map((w) => w.simplified));
  const existingIds = new Set(existingWords.map((w) => w.id));
  let addedWords = 0;
  let skippedWords = 0;

  for (const word of validatedWords) {
    if (existingSimplified.has(word.simplified)) {
      skippedWords += 1;
      continue;
    }
    const safeWord: VocabularyWord = {
      ...word,
      id: existingIds.has(word.id) ? generateId() : word.id,
      deckIds: word.deckIds.filter((id) => existingDeckIds.has(id)),
    };
    await vocabStore.put(safeWord);
    existingSimplified.add(safeWord.simplified);
    existingIds.add(safeWord.id);
    addedWords += 1;
  }

  const logStore = tx.objectStore('reviewLogs');
  for (const log of validatedLogs) {
    const exists = await logStore.get(log.id);
    if (!exists) {
      await logStore.put(log);
    }
  }

  await tx.done;
  return { addedWords, skippedWords, addedDecks };
}