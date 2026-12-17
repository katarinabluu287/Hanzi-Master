import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Keyboard,
  Layers,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  HSK3_LEVEL_OPTIONS,
  formatHskLabel,
  getHskBadgeClass,
  getHskStageByLevel,
} from '../constants/hsk3';
import { getAllDecks, getAllWords } from '../services/vocabularyService';
import {
  calculateNextSrs,
  getFlashcardSettings,
  recordFlashcardReview,
  updateFlashcardPreferences,
  type ReviewRating,
} from '../services/srsService';
import { speakChinese } from '../services/speechService';
import type { Deck, VocabularyWord } from '../types/vocabulary';
import FlashcardView from '../components/flashcards/FlashcardView';

type StudyScope = 'due' | 'all' | 'review';
type Phase = 'setup' | 'study' | 'summary';

interface QueueItem {
  word: VocabularyWord;
  isRetry: boolean;
}

interface SessionReviewRecord {
  word: VocabularyWord;
  rating: ReviewRating;
  isCorrect: boolean;
  previewLabel: string;
}

const SESSION_LIMIT_OPTIONS = [10, 15, 20, 30, 50] as const;

const RATING_BUTTONS: {
  rating: ReviewRating;
  label: string;
  keyHint: string;
  className: string;
}[] = [
  {
    rating: 'again',
    label: 'Chưa nhớ',
    keyHint: '1',
    className:
      'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400 hover:bg-rose-100',
  },
  {
    rating: 'hard',
    label: 'Khó',
    keyHint: '2',
    className:
      'border-amber-200 bg-amber-50 text-amber-700 hover:border-amber-400 hover:bg-amber-100',
  },
  {
    rating: 'good',
    label: 'Đã nhớ',
    keyHint: '3',
    className:
      'border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-400 hover:bg-blue-100',
  },
  {
    rating: 'easy',
    label: 'Rất dễ',
    keyHint: '4',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100',
  },
];

function isWordDue(word: VocabularyWord, now: number): boolean {
  return (
    word.status === 'New' ||
    word.status === 'Review' ||
    word.nextReview <= now
  );
}

export default function FlashcardsPage() {
  const navigate = useNavigate();

  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Setup filters & preferences
  const [selectedHsk, setSelectedHsk] = useState<string>('all');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('all');
  const [studyScope, setStudyScope] = useState<StudyScope>('due');
  const [sessionLimit, setSessionLimit] = useState<number>(15);
  const [showPinyinFront, setShowPinyinFront] = useState<boolean>(true);
  const [showTraditional, setShowTraditional] = useState<boolean>(false);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);

  // Session state
  const [phase, setPhase] = useState<Phase>('setup');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [records, setRecords] = useState<SessionReviewRecord[]>([]);

  const cardShownAtRef = useRef<number>(Date.now());
  const requeuedIdsRef = useRef<Set<string>>(new Set());

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loadedWords, loadedDecks, loadedSettings] = await Promise.all([
        getAllWords(),
        getAllDecks(),
        getFlashcardSettings(),
      ]);
      setWords(loadedWords);
      setDecks(loadedDecks);
      setShowPinyinFront(loadedSettings.showPinyin);
      setAutoSpeak(loadedSettings.soundEnabled);
      setSessionLimit(loadedSettings.wordsPerSession || 15);
    } catch {
      setLoadError('Không thể tải dữ liệu từ IndexedDB.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Filter base words by HSK 3.0 and Deck
  const scopedBaseWords = useMemo(() => {
    return words.filter((word) => {
      if (selectedHsk !== 'all') {
        if (selectedHsk.startsWith('stage:')) {
          const stageId = selectedHsk.replace('stage:', '');
          if (getHskStageByLevel(word.hskLevel) !== stageId) {
            return false;
          }
        } else if (word.hskLevel !== Number(selectedHsk)) {
          return false;
        }
      }
      if (
        selectedDeckId !== 'all' &&
        !word.deckIds.includes(selectedDeckId)
      ) {
        return false;
      }
      return true;
    });
  }, [words, selectedHsk, selectedDeckId]);

  const scopeCounts = useMemo(() => {
    const now = Date.now();
    const due = scopedBaseWords.filter((w) => isWordDue(w, now)).length;
    const review = scopedBaseWords.filter(
      (w) => w.status === 'Review' || w.wrongCount > w.correctCount,
    ).length;
    return {
      due,
      all: scopedBaseWords.length,
      review,
    };
  }, [scopedBaseWords]);

  const eligibleWords = useMemo(() => {
    const now = Date.now();
    let list: VocabularyWord[];
    if (studyScope === 'due') {
      list = scopedBaseWords.filter((w) => isWordDue(w, now));
    } else if (studyScope === 'review') {
      list = scopedBaseWords.filter(
        (w) => w.status === 'Review' || w.wrongCount > w.correctCount,
      );
    } else {
      list = [...scopedBaseWords];
    }

    return list.sort((a, b) => a.nextReview - b.nextReview);
  }, [scopedBaseWords, studyScope]);

  const currentItem = phase === 'study' ? queue[currentIndex] : undefined;
  const currentWordId = currentItem?.word.id;
  const currentWordSimplified = currentItem?.word.simplified;

  // Auto-pronounce when advancing to a new card
  useEffect(() => {
    if (phase !== 'study' || !currentWordSimplified || !autoSpeak) return;
    speakChinese(currentWordSimplified);
  }, [phase, currentIndex, currentWordId, currentWordSimplified, autoSpeak]);

  // Reset card timer whenever a new card appears
  useEffect(() => {
    if (phase === 'study' && currentWordId) {
      cardShownAtRef.current = Date.now();
    }
  }, [phase, currentIndex, currentWordId]);

  const startSession = (customWords?: VocabularyWord[]) => {
    const source = customWords ?? eligibleWords.slice(0, sessionLimit);
    if (source.length === 0) return;

    requeuedIdsRef.current = new Set();
    setQueue(source.map((word) => ({ word, isRetry: false })));
    setCurrentIndex(0);
    setIsFlipped(false);
    setRecords([]);
    setSessionNotice(null);
    setPhase('study');
  };

  const handleTogglePinyin = async () => {
    const next = !showPinyinFront;
    setShowPinyinFront(next);
    try {
      await updateFlashcardPreferences({ showPinyin: next });
    } catch {
      // Bỏ qua nếu không lưu được tùy chọn phụ
    }
  };

  const handleToggleAutoSpeak = async () => {
    const next = !autoSpeak;
    setAutoSpeak(next);
    try {
      await updateFlashcardPreferences({ soundEnabled: next });
    } catch {
      // Bỏ qua nếu không lưu được tùy chọn phụ
    }
  };

  const handleChangeSessionLimit = async (limit: number) => {
    setSessionLimit(limit);
    try {
      await updateFlashcardPreferences({ wordsPerSession: limit });
    } catch {
      // Bỏ qua nếu không lưu được tùy chọn phụ
    }
  };

  const handleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (phase !== 'study' || !currentItem || !isFlipped || isSavingReview) {
        return;
      }

      setIsSavingReview(true);
      const durationMs = Date.now() - cardShownAtRef.current;

      try {
        const { updatedWord, result } = await recordFlashcardReview(
          currentItem.word.id,
          rating,
          durationMs,
        );

        setWords((prev) =>
          prev.map((w) => (w.id === updatedWord.id ? updatedWord : w)),
        );

        setRecords((prev) => [
          ...prev,
          {
            word: updatedWord,
            rating,
            isCorrect: result.isCorrect,
            previewLabel: result.previewLabel,
          },
        ]);

        let nextQueueLength = queue.length;
        if (
          rating === 'again' &&
          !requeuedIdsRef.current.has(currentItem.word.id)
        ) {
          requeuedIdsRef.current.add(currentItem.word.id);
          nextQueueLength = queue.length + 1;
          setQueue((prev) => [...prev, { word: updatedWord, isRetry: true }]);
          setSessionNotice(
            `Đã xếp lại "${updatedWord.simplified}" xuống cuối phiên để bạn ôn thêm 1 lần.`,
          );
        } else {
          setSessionNotice(null);
        }

        setIsFlipped(false);
        if (currentIndex + 1 >= nextQueueLength) {
          setPhase('summary');
        } else {
          setCurrentIndex((prev) => prev + 1);
        }
      } catch {
        setSessionNotice('Không thể lưu kết quả ôn tập vào IndexedDB.');
      } finally {
        setIsSavingReview(false);
      }
    },
    [phase, currentItem, isFlipped, isSavingReview, queue.length, currentIndex],
  );

  // Keyboard shortcuts during study
  useEffect(() => {
    if (phase !== 'study' || !currentWordSimplified) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        handleFlip();
        return;
      }

      if (e.key === 'a' || e.key === 'A' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        speakChinese(currentWordSimplified);
        return;
      }

      if (!isFlipped) return;

      if (e.key === '1') void handleRate('again');
      if (e.key === '2') void handleRate('hard');
      if (e.key === '3') void handleRate('good');
      if (e.key === '4') void handleRate('easy');
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [phase, currentWordSimplified, isFlipped, handleFlip, handleRate]);

  const intervalPreviews = useMemo(() => {
    if (!currentItem) return null;
    const now = Date.now();
    return {
      again: calculateNextSrs(currentItem.word, 'again', now).previewLabel,
      hard: calculateNextSrs(currentItem.word, 'hard', now).previewLabel,
      good: calculateNextSrs(currentItem.word, 'good', now).previewLabel,
      easy: calculateNextSrs(currentItem.word, 'easy', now).previewLabel,
    };
  }, [currentItem]);

  const summaryStats = useMemo(() => {
    const total = records.length;
    const correct = records.filter((r) => r.isCorrect).length;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

    const missedMap = new Map<string, VocabularyWord>();
    for (const r of records) {
      if (r.rating === 'again') {
        missedMap.set(r.word.id, r.word);
      }
    }

    const counts: Record<ReviewRating, number> = {
      again: 0,
      hard: 0,
      good: 0,
      easy: 0,
    };
    for (const r of records) {
      counts[r.rating] += 1;
    }

    return {
      total,
      correct,
      accuracy,
      counts,
      missedWords: Array.from(missedMap.values()),
    };
  }, [records]);

  const returnToSetup = async () => {
    setPhase('setup');
    setSessionNotice(null);
    await loadData();
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang tải kho từ vựng & lịch ôn tập từ IndexedDB...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700">
        {loadError}
      </div>
    );
  }

  // Empty vault state
  if (words.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center shadow-xs">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <Layers className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-navy-900">
          Chưa có từ vựng nào để ôn tập Flashcards
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
          Hãy thêm từ trong My Vocabulary hoặc lưu nhanh từ trang Dictionary
          chuẩn HSK 3.0 trước khi bắt đầu phiên lật thẻ 3D.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/dictionary')}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <BookOpen className="h-4 w-4" />
            Mở Dictionary
          </button>
          <button
            type="button"
            onClick={() => navigate('/vocabulary')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <BookmarkPlus className="h-4 w-4" />
            Mở My Vocabulary
          </button>
        </div>
      </div>
    );
  }

  // Phase 2: Study Mode
  if (phase === 'study' && currentItem && intervalPreviews) {
    const progressPct = Math.round(((currentIndex + 1) / queue.length) * 100);

    return (
      <div className="space-y-5 pb-10">
        {/* Top Study Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs sm:px-5">
          <button
            type="button"
            onClick={() => void returnToSetup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kết thúc phiên
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-navy-900">
              Thẻ {currentIndex + 1} / {queue.length}
            </span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {progressPct}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleTogglePinyin()}
              title="Ẩn/hiện Pinyin mặt trước"
              className={[
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                showPinyinFront
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
              ].join(' ')}
            >
              {showPinyinFront ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              Pinyin
            </button>

            <button
              type="button"
              onClick={() => void handleToggleAutoSpeak()}
              title="Bật/tắt tự phát âm khi sang thẻ mới"
              className={[
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                autoSpeak
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
              ].join(' ')}
            >
              {autoSpeak ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              Âm
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            className="h-full rounded-full bg-gradient-to-r from-navy-900 to-blue-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {sessionNotice && (
          <div className="mx-auto max-w-2xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-800">
            {sessionNotice}
          </div>
        )}

        {/* 3D Flip Card — key mới giúp chuyển thẻ không lóe mặt sau đáp án */}
        <FlashcardView
          key={`${currentIndex}-${currentItem.word.id}`}
          word={currentItem.word}
          isFlipped={isFlipped}
          showPinyinFront={showPinyinFront}
          showTraditional={showTraditional}
          isRetry={currentItem.isRetry}
          onFlip={handleFlip}
        />

        {/* Controls */}
        <div className="mx-auto w-full max-w-2xl">
          {!isFlipped ? (
            <button
              type="button"
              onClick={handleFlip}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-navy-900 text-sm font-bold text-white shadow-sm transition-colors hover:bg-navy-800"
            >
              Lật thẻ xem nghĩa
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium">
                Space
              </span>
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RATING_BUTTONS.map((btn) => (
                <button
                  key={btn.rating}
                  type="button"
                  disabled={isSavingReview}
                  onClick={() => void handleRate(btn.rating)}
                  className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-3 text-center transition-all disabled:opacity-60 ${btn.className}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold">{btn.label}</span>
                    <span className="rounded bg-white/70 px-1.5 py-0.5 text-[10px] font-bold">
                      {btn.keyHint}
                    </span>
                  </div>
                  <span className="mt-1 text-[11px] font-medium opacity-80">
                    {intervalPreviews[btn.rating]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Keyboard Hints */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Keyboard className="h-3.5 w-3.5" />
              Phím tắt:
            </span>
            <span>Space / Enter: Lật thẻ</span>
            <span>A: Nghe phát âm</span>
            <span>1–4: Chấm mức độ nhớ</span>
          </div>
        </div>
      </div>
    );
  }

  // Phase 3: Summary Mode
  if (phase === 'summary') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-3xl space-y-6 pb-10"
      >
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-xs sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-navy-900">
            Hoàn thành phiên ôn tập!
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Lịch ôn Spaced Repetition và nhật ký học tập đã được đồng bộ vào
            IndexedDB & Dashboard.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-2xl font-bold text-navy-900">
                {summaryStats.total}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Lượt đánh giá</p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4">
              <p className="text-2xl font-bold text-emerald-700">
                {summaryStats.accuracy}%
              </p>
              <p className="mt-0.5 text-xs text-emerald-700/80">Độ chính xác</p>
            </div>
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
              <p className="text-2xl font-bold text-blue-700">
                {summaryStats.counts.good + summaryStats.counts.easy}
              </p>
              <p className="mt-0.5 text-xs text-blue-700/80">Đã nhớ / Rất dễ</p>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/70 p-4">
              <p className="text-2xl font-bold text-rose-700">
                {summaryStats.counts.again}
              </p>
              <p className="mt-0.5 text-xs text-rose-700/80">Chưa nhớ</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {summaryStats.missedWords.length > 0 && (
              <button
                type="button"
                onClick={() => startSession(summaryStats.missedWords)}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <RotateCcw className="h-4 w-4" />
                Ôn lại {summaryStats.missedWords.length} từ chưa nhớ
              </button>
            )}
            <button
              type="button"
              onClick={() => void returnToSetup()}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Play className="h-4 w-4" />
              Chọn phiên mới
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              Về Dashboard
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        {summaryStats.missedWords.length > 0 && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-navy-900">
              Từ cần chú ý thêm ({summaryStats.missedWords.length} từ)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {summaryStats.missedWords.map((word) => (
                <div
                  key={word.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-bold text-navy-900">
                        {word.simplified}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getHskBadgeClass(word.hskLevel)}`}
                      >
                        {formatHskLabel(word.hskLevel)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-blue-600">
                      {word.pinyin}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {word.meaning}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakChinese(word.simplified)}
                    aria-label={`Phát âm ${word.simplified}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </motion.div>
    );
  }

  // Phase 1: Setup Screen
  const actualSessionCount = Math.min(sessionLimit, eligibleWords.length);

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-navy-900">
                  Flashcards & Spaced Repetition
                </h2>
                <p className="text-xs text-slate-500">
                  Chuẩn HSK 3.0 (1–9) · Lật thẻ 3D & thuật toán lặp lại ngắt
                  quãng SM-2
                </p>
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
            <Clock className="h-3.5 w-3.5" />
            <span>{scopeCounts.due} từ đến hạn trong bộ lọc</span>
          </div>
        </div>
      </section>

      {/* Filters Grid */}
      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-900">
              Chọn bậc / cấp HSK 3.0
            </label>
            <select
              value={selectedHsk}
              onChange={(e) => setSelectedHsk(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Mọi cấp HSK 3.0 ({words.length} từ)</option>
              <optgroup label="Lọc theo bậc">
                <option value="stage:elementary">Bậc Sơ cấp (HSK 1–3)</option>
                <option value="stage:intermediate">
                  Bậc Trung cấp (HSK 4–6)
                </option>
                <option value="stage:advanced">Bậc Cao cấp (HSK 7–9)</option>
              </optgroup>
              <optgroup label="Lọc theo từng cấp">
                {HSK3_LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={String(opt.value)}>
                    {opt.label} ({opt.stageLabel})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-900">
              Bộ từ vựng (Deck)
            </label>
            <select
              value={selectedDeckId}
              onChange={(e) => setSelectedDeckId(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Tất cả bộ từ</option>
              {decks.map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Study Scope Cards */}
        <div>
          <p className="mb-2 text-xs font-semibold text-navy-900">
            Chế độ chọn thẻ
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                id: 'due' as StudyScope,
                title: 'Đến hạn hôm nay',
                desc: 'Từ mới, Cần ôn & quá hạn SM-2',
                count: scopeCounts.due,
              },
              {
                id: 'all' as StudyScope,
                title: 'Tất cả trong bộ lọc',
                desc: 'Ôn tự do mọi từ khớp bộ lọc',
                count: scopeCounts.all,
              },
              {
                id: 'review' as StudyScope,
                title: 'Từ yếu / hay sai',
                desc: 'Trạng thái Cần ôn hoặc sai nhiều',
                count: scopeCounts.review,
              },
            ].map((item) => {
              const active = studyScope === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStudyScope(item.id)}
                  className={[
                    'rounded-2xl border p-4 text-left transition-all',
                    active
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-slate-50/40 hover:border-blue-200',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-navy-900">
                      {item.title}
                    </span>
                    <span
                      className={[
                        'rounded-full px-2 py-0.5 text-[11px] font-bold',
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200/80 text-slate-600',
                      ].join(' ')}
                    >
                      {item.count}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Session size & Display toggles */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">
              Số thẻ tối đa mỗi phiên
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SESSION_LIMIT_OPTIONS.map((limit) => (
                <button
                  key={limit}
                  type="button"
                  onClick={() => void handleChangeSessionLimit(limit)}
                  className={[
                    'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                    sessionLimit === limit
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                  ].join(' ')}
                >
                  {limit} thẻ
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">
              Tùy chọn hiển thị
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleTogglePinyin()}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                  showPinyinFront
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600',
                ].join(' ')}
              >
                {showPinyinFront ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                Hiện Pinyin mặt trước
              </button>

              <button
                type="button"
                onClick={() => setShowTraditional((prev) => !prev)}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                  showTraditional
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600',
                ].join(' ')}
              >
                Phồn thể
              </button>

              <button
                type="button"
                onClick={() => void handleToggleAutoSpeak()}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                  autoSpeak
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600',
                ].join(' ')}
              >
                {autoSpeak ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                Tự phát âm
              </button>
            </div>
          </div>
        </div>

        {/* Start Button */}
        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2 text-xs text-slate-500">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <span>
              Từ đạt chu kỳ từ <strong className="text-navy-900">6 ngày</strong>{' '}
              trở lên sẽ tự chuyển sang trạng thái{' '}
              <strong className="text-emerald-700">Đã nhớ</strong> trên
              Dashboard.
            </span>
          </div>

          <button
            type="button"
            disabled={actualSessionCount === 0}
            onClick={() => startSession()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-navy-900 px-6 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {actualSessionCount > 0
              ? `Bắt đầu ôn ${actualSessionCount} thẻ`
              : 'Không có thẻ khớp bộ lọc'}
          </button>
        </div>
      </section>
    </div>
  );
}