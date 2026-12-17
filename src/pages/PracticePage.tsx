import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Headphones,
  Keyboard,
  Languages,
  Lightbulb,
  Link2,
  ListChecks,
  PenTool,
  Play,
  RotateCcw,
  Type,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  HSK3_LEVEL_OPTIONS,
  formatHskLabel,
  getHskBadgeClass,
} from '../constants/hsk3';
import { getAllDecks, getAllWords } from '../services/vocabularyService';
import { speakChinese } from '../services/speechService';
import {
  playCompleteSound,
  playCorrectSound,
  playWrongSound,
} from '../services/soundEffectsService';
import {
  buildMatchingSession,
  buildPracticeQuestions,
  checkTranslationAnswer,
  filterWordsByScope,
  getStudySettings,
  recordStudyAttempt,
  saveStudySettings,
  type MatchingItem,
  type MatchingSessionData,
  type PracticeExerciseType,
  type PracticeQuestion,
  type QuizChoice,
} from '../services/quizService';
import type { Deck, VocabularyWord } from '../types/vocabulary';

type PracticePhase = 'setup' | 'active' | 'summary';

const STANDARD_COUNT_OPTIONS = [5, 10, 15, 20] as const;
const MATCHING_PAIR_OPTIONS = [4, 6, 8] as const;

const EXERCISE_OPTIONS: {
  id: PracticeExerciseType;
  title: string;
  desc: string;
  icon: ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'matching',
    title: 'Matching',
    desc: 'Nối cặp Chữ Hán ↔ Nghĩa tiếng Việt',
    icon: Link2,
  },
  {
    id: 'multiple-choice',
    title: 'Multiple Choice',
    desc: 'Trắc nghiệm chọn nghĩa tiếng Việt đúng',
    icon: ListChecks,
  },
  {
    id: 'fill-blank',
    title: 'Fill in the Blank',
    desc: 'Điền từ còn thiếu vào câu ví dụ',
    icon: Type,
  },
  {
    id: 'listening',
    title: 'Listening',
    desc: 'Nghe phát âm và chọn từ vựng tương ứng',
    icon: Headphones,
  },
  {
    id: 'pinyin-quiz',
    title: 'Pinyin Quiz',
    desc: 'Chọn phiên âm Pinyin & thanh điệu đúng',
    icon: PenTool,
  },
  {
    id: 'translation',
    title: 'Translation',
    desc: 'Tự nhập nghĩa tiếng Việt của từ vựng',
    icon: Languages,
  },
];

export default function PracticePage() {
  const navigate = useNavigate();

  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Setup state
  const [selectedHsk, setSelectedHsk] = useState<string>('all');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('all');
  const [exerciseType, setExerciseType] =
    useState<PracticeExerciseType>('multiple-choice');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [pairCount, setPairCount] = useState<number>(6);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  // Session state
  const [phase, setPhase] = useState<PracticePhase>('setup');
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [missedWords, setMissedWords] = useState<VocabularyWord[]>([]);

  // Standard quiz state
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [translationInput, setTranslationInput] = useState<string>('');
  const [isAnswered, setIsAnswered] = useState<boolean>(false);
  const [lastAnswerCorrect, setLastAnswerCorrect] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);

  // Matching game state
  const [matchingData, setMatchingData] = useState<MatchingSessionData | null>(
    null,
  );
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [selectedRightId, setSelectedRightId] = useState<string | null>(null);
  const [matchedWordIds, setMatchedWordIds] = useState<string[]>([]);
  const [wrongFlash, setWrongFlash] = useState<{
    leftId: string;
    rightId: string;
  } | null>(null);

  const itemStartRef = useRef<number>(Date.now());
  const timeoutRef = useRef<number | null>(null);

  const clearPendingTimeout = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loadedWords, loadedDecks, settings] = await Promise.all([
        getAllWords(),
        getAllDecks(),
        getStudySettings(),
      ]);
      setWords(loadedWords);
      setDecks(loadedDecks);
      setSoundEnabled(settings.soundEnabled);
    } catch {
      setLoadError('Không thể tải dữ liệu từ IndexedDB.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    return () => clearPendingTimeout();
  }, [loadData, clearPendingTimeout]);

  const scopedWords = useMemo(
    () => filterWordsByScope(words, selectedHsk, selectedDeckId),
    [words, selectedHsk, selectedDeckId],
  );

  const currentQuestion =
    phase === 'active' && exerciseType !== 'matching'
      ? questions[currentIndex]
      : undefined;

  // Auto-play audio for listening exercise when entering a question
  useEffect(() => {
    if (
      phase !== 'active' ||
      !currentQuestion?.audioText ||
      !soundEnabled ||
      currentQuestion.exerciseType !== 'listening'
    ) {
      return;
    }
    speakChinese(currentQuestion.audioText);
  }, [
    phase,
    currentQuestion?.id,
    currentQuestion?.audioText,
    currentQuestion?.exerciseType,
    soundEnabled,
  ]);

  const recordMissedWord = useCallback((word: VocabularyWord) => {
    setMissedWords((prev) =>
      prev.some((w) => w.id === word.id) ? prev : [...prev, word],
    );
  }, []);

  const persistAttempt = useCallback(
    (wordId: string, exType: string, isCorrect: boolean, durationMs: number) => {
      void recordStudyAttempt({
        wordId,
        mode: 'practice',
        exerciseType: exType,
        isCorrect,
        durationMs,
      }).then((updated) => {
        if (!updated) return;
        setWords((prev) =>
          prev.map((w) => (w.id === updated.id ? updated : w)),
        );
      });
    },
    [],
  );

  const startSession = (customPool?: VocabularyWord[]) => {
    const source = customPool && customPool.length > 0 ? customPool : scopedWords;
    if (source.length === 0) return;

    clearPendingTimeout();
    setCorrectCount(0);
    setWrongCount(0);
    setMissedWords([]);
    setShowHint(false);
    setSelectedChoiceId(null);
    setTranslationInput('');
    setIsAnswered(false);
    setLastAnswerCorrect(false);
    setSelectedLeftId(null);
    setSelectedRightId(null);
    setMatchedWordIds([]);
    setWrongFlash(null);
    itemStartRef.current = Date.now();

    if (exerciseType === 'matching') {
      const data = buildMatchingSession(
        source,
        Math.min(pairCount, source.length),
      );
      setMatchingData(data);
      setQuestions([]);
    } else {
      const built = buildPracticeQuestions(
        source,
        words,
        exerciseType,
        Math.min(questionCount, source.length),
      );
      setQuestions(built);
      setMatchingData(null);
      setCurrentIndex(0);
    }

    setPhase('active');
  };

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      await saveStudySettings({ soundEnabled: next });
    } catch {
      // Bỏ qua nếu không lưu được tùy chọn phụ
    }
  };

  const handleChoiceSelect = useCallback(
    (choice: QuizChoice) => {
      if (!currentQuestion || isAnswered) return;

      const durationMs = Date.now() - itemStartRef.current;
      const isCorrect = choice.isCorrect;

      setSelectedChoiceId(choice.id);
      setIsAnswered(true);
      setLastAnswerCorrect(isCorrect);

      if (isCorrect) {
        setCorrectCount((prev) => prev + 1);
        if (soundEnabled) playCorrectSound(1);
      } else {
        setWrongCount((prev) => prev + 1);
        recordMissedWord(currentQuestion.word);
        if (soundEnabled) playWrongSound();
      }

      persistAttempt(
        currentQuestion.word.id,
        currentQuestion.exerciseType,
        isCorrect,
        durationMs,
      );
    },
    [currentQuestion, isAnswered, soundEnabled, recordMissedWord, persistAttempt],
  );

  const handleTranslationSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!currentQuestion || isAnswered) return;
    if (!translationInput.trim()) return;

    const durationMs = Date.now() - itemStartRef.current;
    const isCorrect = checkTranslationAnswer(
      translationInput,
      currentQuestion.word.meaning,
    );

    setIsAnswered(true);
    setLastAnswerCorrect(isCorrect);

    if (isCorrect) {
      setCorrectCount((prev) => prev + 1);
      if (soundEnabled) playCorrectSound(1);
    } else {
      setWrongCount((prev) => prev + 1);
      recordMissedWord(currentQuestion.word);
      if (soundEnabled) playWrongSound();
    }

    persistAttempt(
      currentQuestion.word.id,
      currentQuestion.exerciseType,
      isCorrect,
      durationMs,
    );
  };

  const handleRevealTranslation = () => {
    if (!currentQuestion || isAnswered) return;

    const durationMs = Date.now() - itemStartRef.current;
    setIsAnswered(true);
    setLastAnswerCorrect(false);
    setWrongCount((prev) => prev + 1);
    recordMissedWord(currentQuestion.word);
    if (soundEnabled) playWrongSound();

    persistAttempt(
      currentQuestion.word.id,
      currentQuestion.exerciseType,
      false,
      durationMs,
    );
  };

  const handleNextQuestion = useCallback(() => {
    if (currentIndex + 1 >= questions.length) {
      if (soundEnabled) playCompleteSound();
      setPhase('summary');
      return;
    }

    setCurrentIndex((prev) => prev + 1);
    setSelectedChoiceId(null);
    setTranslationInput('');
    setIsAnswered(false);
    setLastAnswerCorrect(false);
    setShowHint(false);
    itemStartRef.current = Date.now();
  }, [currentIndex, questions.length, soundEnabled]);

  const evaluateMatchingPair = useCallback(
    (leftItem: MatchingItem, rightItem: MatchingItem) => {
      if (!matchingData) return;

      const durationMs = Date.now() - itemStartRef.current;
      const wordObj = matchingData.words.find((w) => w.id === leftItem.wordId);

      if (leftItem.wordId === rightItem.wordId) {
        const nextMatched = [...matchedWordIds, leftItem.wordId];
        setMatchedWordIds(nextMatched);
        setSelectedLeftId(null);
        setSelectedRightId(null);
        setCorrectCount((prev) => prev + 1);
        itemStartRef.current = Date.now();

        if (soundEnabled) playCorrectSound(nextMatched.length);
        persistAttempt(leftItem.wordId, 'matching', true, durationMs);

        if (nextMatched.length >= matchingData.words.length) {
          clearPendingTimeout();
          timeoutRef.current = window.setTimeout(() => {
            if (soundEnabled) playCompleteSound();
            setPhase('summary');
          }, 500);
        }
      } else {
        setWrongCount((prev) => prev + 1);
        if (wordObj) recordMissedWord(wordObj);
        if (soundEnabled) playWrongSound();
        persistAttempt(leftItem.wordId, 'matching', false, durationMs);

        setWrongFlash({ leftId: leftItem.id, rightId: rightItem.id });
        clearPendingTimeout();
        timeoutRef.current = window.setTimeout(() => {
          setWrongFlash(null);
          setSelectedLeftId(null);
          setSelectedRightId(null);
        }, 480);
      }
    },
    [
      matchingData,
      matchedWordIds,
      soundEnabled,
      persistAttempt,
      recordMissedWord,
      clearPendingTimeout,
    ],
  );

  const handleClickLeftItem = (item: MatchingItem) => {
    if (wrongFlash || matchedWordIds.includes(item.wordId)) return;
    if (soundEnabled) speakChinese(item.text);

    if (selectedLeftId === item.id) {
      setSelectedLeftId(null);
      return;
    }
    setSelectedLeftId(item.id);

    if (selectedRightId && matchingData) {
      const rightItem = matchingData.rightItems.find(
        (r) => r.id === selectedRightId,
      );
      if (rightItem) {
        evaluateMatchingPair(item, rightItem);
      }
    }
  };

  const handleClickRightItem = (item: MatchingItem) => {
    if (wrongFlash || matchedWordIds.includes(item.wordId)) return;

    if (selectedRightId === item.id) {
      setSelectedRightId(null);
      return;
    }
    setSelectedRightId(item.id);

    if (selectedLeftId && matchingData) {
      const leftItem = matchingData.leftItems.find(
        (l) => l.id === selectedLeftId,
      );
      if (leftItem) {
        evaluateMatchingPair(leftItem, item);
      }
    }
  };

  // Keyboard shortcuts for non-matching exercises
  useEffect(() => {
    if (phase !== 'active' || exerciseType === 'matching' || !currentQuestion) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Enter' && isAnswered) {
        e.preventDefault();
        handleNextQuestion();
        return;
      }

      if (isTyping) return;

      if ((e.key === 'a' || e.key === 'A') && currentQuestion.audioText) {
        e.preventDefault();
        speakChinese(currentQuestion.audioText);
        return;
      }

      if (!isAnswered && currentQuestion.choices) {
        const idx = ['1', '2', '3', '4'].indexOf(e.key);
        if (idx !== -1) {
          const picked = currentQuestion.choices[idx];
          if (picked) {
            e.preventDefault();
            handleChoiceSelect(picked);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    phase,
    exerciseType,
    currentQuestion,
    isAnswered,
    handleChoiceSelect,
    handleNextQuestion,
  ]);

  const exitToSetup = async () => {
    clearPendingTimeout();
    setPhase('setup');
    await loadData();
  };

  const activeExerciseMeta =
    EXERCISE_OPTIONS.find((opt) => opt.id === exerciseType) ??
    EXERCISE_OPTIONS[0]!;

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang tải kho từ vựng từ IndexedDB...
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

  if (words.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center shadow-xs">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <PenTool className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-navy-900">
          Chưa có từ vựng nào để luyện tập
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
          Hãy thêm hoặc lưu nhanh từ HSK 3.0 từ Dictionary hoặc My Vocabulary để
          mở khóa cả 6 dạng bài tập tương tác.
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

  // Phase 2A: Active Matching Exercise
  if (phase === 'active' && exerciseType === 'matching' && matchingData) {
    const totalPairs = matchingData.words.length;
    const matchedCount = matchedWordIds.length;
    const progressPct =
      totalPairs > 0 ? Math.round((matchedCount / totalPairs) * 100) : 0;

    return (
      <div className="mx-auto max-w-4xl space-y-5 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs sm:px-5">
          <button
            type="button"
            onClick={() => void exitToSetup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dừng
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-navy-900">
              Matching · Đã nối {matchedCount} / {totalPairs} cặp
            </span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {progressPct}%
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleToggleSound()}
            aria-label="Bật hoặc tắt âm thanh"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            className="h-full rounded-full bg-gradient-to-r from-navy-900 to-blue-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <p className="mb-4 text-center text-xs font-medium text-slate-500">
            Chọn 1 thẻ <strong className="text-navy-900">Chữ Hán</strong> bên
            trái rồi chọn <strong className="text-navy-900">Nghĩa</strong> tương
            ứng bên phải.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Left Column: Hanzi */}
            <div className="space-y-2.5">
              {matchingData.leftItems.map((item) => {
                const isMatched = matchedWordIds.includes(item.wordId);
                const isSelected = selectedLeftId === item.id;
                const isWrong = wrongFlash?.leftId === item.id;

                let style =
                  'border-slate-200 bg-slate-50/50 text-navy-900 hover:border-blue-300 hover:bg-blue-50/50';
                if (isMatched) {
                  style =
                    'border-emerald-200 bg-emerald-50 text-emerald-700 opacity-70';
                } else if (isWrong) {
                  style =
                    'border-rose-400 bg-rose-50 text-rose-700 ring-1 ring-rose-400';
                } else if (isSelected) {
                  style =
                    'border-blue-600 bg-blue-50 text-blue-800 ring-1 ring-blue-600';
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleClickLeftItem(item)}
                    className={`flex min-h-[68px] w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${style}`}
                  >
                    <div>
                      <p className="text-xl font-bold">{item.text}</p>
                      {item.subText && (
                        <p className="text-xs opacity-75">{item.subText}</p>
                      )}
                    </div>
                    {isMatched && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right Column: Meaning */}
            <div className="space-y-2.5">
              {matchingData.rightItems.map((item) => {
                const isMatched = matchedWordIds.includes(item.wordId);
                const isSelected = selectedRightId === item.id;
                const isWrong = wrongFlash?.rightId === item.id;

                let style =
                  'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/50';
                if (isMatched) {
                  style =
                    'border-emerald-200 bg-emerald-50 text-emerald-700 opacity-70';
                } else if (isWrong) {
                  style =
                    'border-rose-400 bg-rose-50 text-rose-700 ring-1 ring-rose-400';
                } else if (isSelected) {
                  style =
                    'border-blue-600 bg-blue-50 text-blue-800 ring-1 ring-blue-600';
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleClickRightItem(item)}
                    className={`flex min-h-[68px] w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${style}`}
                  >
                    <p className="text-sm font-semibold">{item.text}</p>
                    {isMatched && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-slate-400">
            <span>
              Đúng: <strong className="text-emerald-600">{correctCount}</strong>
            </span>
            <span>
              Nối sai: <strong className="text-rose-600">{wrongCount}</strong>
            </span>
          </div>
        </section>
      </div>
    );
  }

  // Phase 2B: Active Standard Practice Question
  if (phase === 'active' && currentQuestion) {
    const total = questions.length;
    const progressPct = Math.round(((currentIndex + 1) / total) * 100);
    const isLastQuestion = currentIndex + 1 >= total;

    return (
      <div className="mx-auto max-w-3xl space-y-5 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs sm:px-5">
          <button
            type="button"
            onClick={() => void exitToSetup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dừng
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-navy-900">
              {activeExerciseMeta.title} · Câu {currentIndex + 1} / {total}
            </span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {progressPct}%
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleToggleSound()}
            aria-label="Bật hoặc tắt âm thanh"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            className="h-full rounded-full bg-gradient-to-r from-navy-900 to-blue-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Question Card */}
        <motion.section
          key={currentQuestion.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {currentQuestion.promptTitle}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getHskBadgeClass(currentQuestion.word.hskLevel)}`}
            >
              {formatHskLabel(currentQuestion.word.hskLevel)}
            </span>
          </div>

          <div className="my-6 flex flex-col items-center text-center">
            {currentQuestion.exerciseType === 'listening' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (currentQuestion.audioText) {
                      speakChinese(currentQuestion.audioText);
                    }
                  }}
                  className="flex h-20 w-20 items-center justify-center rounded-full bg-navy-900 text-white shadow-md transition-transform hover:scale-105 hover:bg-blue-700"
                >
                  <Volume2 className="h-9 w-9" />
                </button>
                <p className="mt-3 text-xs font-medium text-slate-500">
                  {currentQuestion.promptMain} (phím A)
                </p>
              </>
            ) : (
              <>
                <p
                  className={[
                    'font-bold text-navy-900',
                    currentQuestion.exerciseType === 'fill-blank'
                      ? 'text-2xl leading-relaxed sm:text-3xl'
                      : 'text-5xl sm:text-6xl',
                  ].join(' ')}
                >
                  {currentQuestion.promptMain}
                </p>
                {currentQuestion.promptSub && (
                  <p className="mt-3 text-sm font-medium text-blue-600">
                    {currentQuestion.promptSub}
                  </p>
                )}
                {currentQuestion.audioText && (
                  <button
                    type="button"
                    onClick={() => {
                      if (currentQuestion.audioText) {
                        speakChinese(currentQuestion.audioText);
                      }
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Nghe phát âm (A)
                  </button>
                )}
              </>
            )}

            {currentQuestion.answerHint && (
              <div className="mt-4">
                {showHint ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
                    Gợi ý: {currentQuestion.answerHint}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowHint(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    Xem gợi ý
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Choice answers or Translation text input */}
          {currentQuestion.exerciseType === 'translation' ? (
            <form onSubmit={handleTranslationSubmit} className="space-y-3">
              <input
                type="text"
                autoFocus
                disabled={isAnswered}
                value={translationInput}
                onChange={(e) => setTranslationInput(e.target.value)}
                placeholder="Nhập nghĩa tiếng Việt rồi nhấn Enter..."
                className="h-12 w-full rounded-2xl border border-slate-300 bg-slate-50/70 px-4 text-sm font-medium text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none disabled:opacity-70"
              />

              {!isAnswered && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleRevealTranslation}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Bỏ qua / Xem đáp án
                  </button>
                  <button
                    type="submit"
                    disabled={!translationInput.trim()}
                    className="rounded-xl bg-navy-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-navy-800 disabled:opacity-50"
                  >
                    Kiểm tra đáp án
                  </button>
                </div>
              )}
            </form>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(currentQuestion.choices ?? []).map((choice, idx) => {
                const isPicked = selectedChoiceId === choice.id;
                let style =
                  'border-slate-200 bg-slate-50/40 text-navy-900 hover:border-blue-300 hover:bg-blue-50/60';
                if (isAnswered) {
                  if (choice.isCorrect) {
                    style =
                      'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500';
                  } else if (isPicked) {
                    style =
                      'border-rose-500 bg-rose-50 text-rose-900 ring-1 ring-rose-500';
                  } else {
                    style =
                      'border-slate-200 bg-slate-50 text-slate-400 opacity-70';
                  }
                }

                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => handleChoiceSelect(choice)}
                    className={`flex min-h-[68px] items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${style}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-bold text-slate-600 shadow-2xs">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={[
                            'font-bold break-words',
                            currentQuestion.exerciseType === 'fill-blank' ||
                            currentQuestion.exerciseType === 'listening'
                              ? 'text-xl'
                              : 'text-sm',
                          ].join(' ')}
                        >
                          {choice.label}
                        </p>
                        {choice.subLabel && isAnswered && (
                          <p className="mt-0.5 text-xs opacity-80">
                            {choice.subLabel}
                          </p>
                        )}
                      </div>
                    </div>

                    {isAnswered && choice.isCorrect && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    )}
                    {isAnswered && isPicked && !choice.isCorrect && (
                      <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Feedback banner & Next button */}
          {isAnswered && (
            <div
              className={[
                'mt-5 flex flex-col items-stretch justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center',
                lastAnswerCorrect
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                  : 'border-rose-200 bg-rose-50/80 text-rose-900',
              ].join(' ')}
            >
              <div className="space-y-0.5 text-xs">
                <p className="flex items-center gap-1.5 text-sm font-bold">
                  {lastAnswerCorrect ? (
                    <>
                      <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
                      Chính xác!
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4.5 w-4.5 text-rose-600" />
                      Chưa đúng
                    </>
                  )}
                </p>
                <p>
                  <strong>{currentQuestion.word.simplified}</strong> (
                  {currentQuestion.word.pinyin}) —{' '}
                  {currentQuestion.word.meaning}
                </p>
              </div>

              <button
                type="button"
                onClick={handleNextQuestion}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-navy-800"
              >
                {isLastQuestion ? 'Xem kết quả' : 'Câu tiếp theo'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </motion.section>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Đúng: <strong className="text-emerald-600">{correctCount}</strong> ·
            Sai: <strong className="text-rose-600">{wrongCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Keyboard className="h-3.5 w-3.5" />
            {currentQuestion.exerciseType === 'translation'
              ? 'Enter để kiểm tra / chuyển câu'
              : 'Phím 1–4 chọn đáp án · A nghe lại · Enter sang câu tiếp'}
          </span>
        </div>
      </div>
    );
  }

  // Phase 3: Summary Mode
  if (phase === 'summary') {
    const totalAttempts = correctCount + wrongCount;
    const accuracy =
      totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : 0;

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
            Hoàn thành bài tập {activeExerciseMeta.title}!
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Kết quả đã được ghi vào nhật ký luyện tập IndexedDB & đồng bộ lên
            Dashboard.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-2xl font-bold text-navy-900">
                {totalAttempts}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Tổng lượt làm</p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4">
              <p className="text-2xl font-bold text-emerald-700">
                {correctCount}
              </p>
              <p className="mt-0.5 text-xs text-emerald-700/80">Đúng</p>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/70 p-4">
              <p className="text-2xl font-bold text-rose-700">{wrongCount}</p>
              <p className="mt-0.5 text-xs text-rose-700/80">Sai</p>
            </div>
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
              <p className="text-2xl font-bold text-blue-700">{accuracy}%</p>
              <p className="mt-0.5 text-xs text-blue-700/80">Tỷ lệ đúng</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {missedWords.length > 0 && (
              <button
                type="button"
                onClick={() => startSession(missedWords)}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <RotateCcw className="h-4 w-4" />
                Làm lại {missedWords.length} từ sai
              </button>
            )}
            <button
              type="button"
              onClick={() => startSession()}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Play className="h-4 w-4" />
              Luyện lại dạng này
            </button>
            <button
              type="button"
              onClick={() => void exitToSetup()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              Chọn dạng bài khác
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

        {missedWords.length > 0 && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-navy-900">
              Từ cần ôn lại ({missedWords.length} từ)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {missedWords.map((word) => (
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
  const actualCount =
    exerciseType === 'matching'
      ? Math.min(pairCount, scopedWords.length)
      : Math.min(questionCount, scopedWords.length);

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
            <PenTool className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-navy-900">Practice</h2>
            <p className="text-xs text-slate-500">
              6 dạng bài tập tương tác theo chuẩn HSK 3.0 (1–9) · Chấm điểm tức
              thì & đồng bộ lịch sử
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        {/* 6 Exercise cards */}
        <div>
          <p className="mb-2.5 text-xs font-semibold text-navy-900">
            Chọn dạng bài tập
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EXERCISE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = exerciseType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExerciseType(opt.id)}
                  className={[
                    'flex items-start gap-3 rounded-2xl border p-4 text-left transition-all',
                    active
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-slate-50/40 hover:border-blue-200',
                  ].join(' ')}
                >
                  <div
                    className={[
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-slate-600 shadow-2xs',
                    ].join(' ')}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-navy-900">
                      {opt.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {opt.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* HSK & Deck filters */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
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

        {/* Count & Sound */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">
              {exerciseType === 'matching'
                ? 'Số cặp từ mỗi lượt'
                : 'Số câu hỏi mỗi lượt'}
            </p>
            <div className="flex flex-wrap gap-2">
              {exerciseType === 'matching'
                ? MATCHING_PAIR_OPTIONS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setPairCount(count)}
                      className={[
                        'rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                        pairCount === count
                          ? 'border-navy-900 bg-navy-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                      ].join(' ')}
                    >
                      {count} cặp
                    </button>
                  ))
                : STANDARD_COUNT_OPTIONS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setQuestionCount(count)}
                      className={[
                        'rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                        questionCount === count
                          ? 'border-navy-900 bg-navy-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                      ].join(' ')}
                    >
                      {count} câu
                    </button>
                  ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">Âm thanh</p>
            <button
              type="button"
              onClick={() => void handleToggleSound()}
              className={[
                'inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                soundEnabled
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600',
              ].join(' ')}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
              {soundEnabled ? 'Đang bật hiệu ứng & phát âm' : 'Đang tắt âm'}
            </button>
          </div>
        </div>

        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <p className="text-xs text-slate-500">
            Có <strong className="text-navy-900">{scopedWords.length} từ</strong>{' '}
            khớp bộ lọc hiện tại.
          </p>

          <button
            type="button"
            disabled={actualCount === 0}
            onClick={() => startSession()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-navy-900 px-6 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {actualCount > 0
              ? `Bắt đầu ${actualCount} ${exerciseType === 'matching' ? 'cặp' : 'câu'}`
              : 'Không có từ khớp bộ lọc'}
          </button>
        </div>
      </section>
    </div>
  );
}