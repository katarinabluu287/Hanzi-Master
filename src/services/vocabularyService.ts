import { generateId, getDB } from '../database/db';
import { HSK3_STAGES } from '../constants/hsk3';
import type {
  DashboardStats,
  Deck,
  HskStageProgress,
  ReviewLog,
  VocabularyInput,
  VocabularyWord,
  WeeklyActivityPoint,
  WordStatus,
} from '../types/vocabulary';

const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function toLocalDateKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function calculateStreak(logs: ReviewLog[]): number {
  if (logs.length === 0) return 0;

  const activeDays = new Set(logs.map((log) => toLocalDateKey(log.reviewedAt)));
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  if (!activeDays.has(toLocalDateKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDays.has(toLocalDateKey(cursor.getTime()))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDays.has(toLocalDateKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function getAllWords(): Promise<VocabularyWord[]> {
  const db = await getDB();
  const words = await db.getAll('vocabulary');
  return words.sort((a, b) => b.createdAt - a.createdAt);
}

export async function findWordBySimplified(
  simplified: string,
): Promise<VocabularyWord | undefined> {
  const db = await getDB();
  return db.getFromIndex('vocabulary', 'by-simplified', simplified.trim());
}

export async function addWord(input: VocabularyInput): Promise<VocabularyWord> {
  const simplified = input.simplified.trim();
  const pinyin = input.pinyin.trim();
  const meaning = input.meaning.trim();

  if (!simplified || !pinyin || !meaning) {
    throw new Error('Vui lòng nhập đầy đủ Chữ Hán, Pinyin và Nghĩa tiếng Việt.');
  }

  const existing = await findWordBySimplified(simplified);
  if (existing) {
    throw new Error(`Từ "${simplified}" đã có trong My Vocabulary.`);
  }

  const now = Date.now();
  const status: WordStatus = input.status ?? 'New';

  const newWord: VocabularyWord = {
    id: generateId(),
    simplified,
    traditional: input.traditional?.trim() || simplified,
    pinyin,
    meaning,
    wordType: input.wordType.trim() || 'Danh từ',
    hskLevel: input.hskLevel,
    topic: input.topic.trim() || 'Chung',
    examples: input.examples
      .map((ex) => ({
        chinese: ex.chinese.trim(),
        pinyin: ex.pinyin.trim(),
        vietnamese: ex.vietnamese.trim(),
      }))
      .filter((ex) => ex.chinese || ex.vietnamese),
    deckIds: Array.from(new Set(input.deckIds)),
    status,
    correctCount: 0,
    wrongCount: 0,
    interval: status === 'Remembered' ? 7 : 0,
    easeFactor: 2.5,
    repetitions: status === 'Remembered' ? 2 : 0,
    lastReviewed: null,
    nextReview:
      status === 'Remembered' ? now + 7 * 24 * 60 * 60 * 1000 : now,
    createdAt: now,
    updatedAt: now,
  };

  const db = await getDB();
  await db.add('vocabulary', newWord);
  return newWord;
}

export async function updateWord(
  id: string,
  input: VocabularyInput,
): Promise<VocabularyWord> {
  const db = await getDB();
  const current = await db.get('vocabulary', id);
  if (!current) {
    throw new Error('Không tìm thấy từ vựng cần cập nhật.');
  }

  const simplified = input.simplified.trim();
  const pinyin = input.pinyin.trim();
  const meaning = input.meaning.trim();

  if (!simplified || !pinyin || !meaning) {
    throw new Error('Vui lòng nhập đầy đủ Chữ Hán, Pinyin và Nghĩa tiếng Việt.');
  }

  if (simplified !== current.simplified) {
    const duplicate = await findWordBySimplified(simplified);
    if (duplicate && duplicate.id !== id) {
      throw new Error(`Từ "${simplified}" đã tồn tại trong kho từ.`);
    }
  }

  const nextStatus = input.status ?? current.status;
  const now = Date.now();

  const updated: VocabularyWord = {
    ...current,
    simplified,
    traditional: input.traditional?.trim() || simplified,
    pinyin,
    meaning,
    wordType: input.wordType.trim() || 'Danh từ',
    hskLevel: input.hskLevel,
    topic: input.topic.trim() || 'Chung',
    examples: input.examples
      .map((ex) => ({
        chinese: ex.chinese.trim(),
        pinyin: ex.pinyin.trim(),
        vietnamese: ex.vietnamese.trim(),
      }))
      .filter((ex) => ex.chinese || ex.vietnamese),
    deckIds: Array.from(new Set(input.deckIds)),
    status: nextStatus,
    nextReview:
      nextStatus === 'Review' && current.nextReview > now
        ? now
        : current.nextReview,
    updatedAt: now,
  };

  await db.put('vocabulary', updated);
  return updated;
}

export async function deleteWord(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('vocabulary', id);
}

export async function getAllDecks(): Promise<Deck[]> {
  const db = await getDB();
  const decks = await db.getAll('decks');
  return decks.sort((a, b) => a.createdAt - b.createdAt);
}

export async function createDeck(
  name: string,
  description: string,
  color: string,
): Promise<Deck> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Tên bộ từ vựng không được để trống.');
  }

  const existingDecks = await getAllDecks();
  const isDuplicate = existingDecks.some(
    (deck) => deck.name.toLowerCase() === trimmedName.toLowerCase(),
  );
  if (isDuplicate) {
    throw new Error(`Bộ từ "${trimmedName}" đã tồn tại.`);
  }

  const now = Date.now();
  const newDeck: Deck = {
    id: generateId(),
    name: trimmedName,
    description: description.trim(),
    color,
    createdAt: now,
    updatedAt: now,
  };

  const db = await getDB();
  await db.add('decks', newDeck);
  return newDeck;
}

export async function deleteDeck(deckId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['decks', 'vocabulary'], 'readwrite');
  await tx.objectStore('decks').delete(deckId);

  const words = await tx.objectStore('vocabulary').getAll();
  const now = Date.now();
  for (const word of words) {
    if (word.deckIds.includes(deckId)) {
      await tx.objectStore('vocabulary').put({
        ...word,
        deckIds: word.deckIds.filter((id) => id !== deckId),
        updatedAt: now,
      });
    }
  }

  await tx.done;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const db = await getDB();
  const [words, logs] = await Promise.all([
    db.getAll('vocabulary'),
    db.getAll('reviewLogs'),
  ]);

  const now = Date.now();
  const rememberedWords = words.filter((w) => w.status === 'Remembered').length;

  const dueAll = words
    .filter(
      (w) =>
        w.status === 'Review' ||
        w.status === 'New' ||
        (w.status !== 'Remembered' && w.nextReview <= now),
    )
    .sort((a, b) => a.nextReview - b.nextReview);

  const hskStages: HskStageProgress[] = HSK3_STAGES.map((stage) => {
    const bands = stage.bands.map((band) => {
      const bandWords = words.filter((w) => band.levels.includes(w.hskLevel));
      return {
        id: band.id,
        level: band.level,
        subtitle: band.subtitle,
        levels: band.levels,
        saved: bandWords.length,
        remembered: bandWords.filter((w) => w.status === 'Remembered').length,
        target: band.target,
      };
    });

    const subCounts = stage.subLevels.map((sub) => ({
      level: sub.level,
      label: sub.label,
      desc: sub.desc,
      count: words.filter((w) => w.hskLevel === sub.level).length,
    }));

    return {
      id: stage.id,
      tabLabel: stage.tabLabel,
      title: stage.title,
      tip: stage.tip,
      bands,
      subCounts,
    };
  });

  const logsByDay = new Map<string, number>();
  for (const log of logs) {
    const key = toLocalDateKey(log.reviewedAt);
    logsByDay.set(key, (logsByDay.get(key) ?? 0) + 1);
  }

  const weeklyActivity: WeeklyActivityPoint[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    const key = toLocalDateKey(date.getTime());
    weeklyActivity.push({
      day: WEEKDAY_LABELS[date.getDay()],
      dateKey: key,
      words: logsByDay.get(key) ?? 0,
    });
  }

  return {
    totalWords: words.length,
    rememberedWords,
    dueTodayCount: dueAll.length,
    streakDays: calculateStreak(logs),
    hskStages,
    weeklyActivity,
    dueWords: dueAll.slice(0, 6),
  };
}