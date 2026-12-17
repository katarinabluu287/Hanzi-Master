import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Keyboard,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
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
  buildGameQuestion,
  filterWordsByScope,
  getStudySettings,
  recordStudyAttempt,
  saveStudySettings,
  shuffleArray,
  type GameQuestion,
  type GameQuestionMode,
  type QuizChoice,
} from '../services/quizService';
import type { Deck, VocabularyWord } from '../types/vocabulary';

type GamePhase = 'setup' | 'playing' | 'summary';

const BEST_SCORE_STORAGE_KEY = 'hanzi-master-flying-knife-best';
const DURATION_OPTIONS = [30, 60, 90, 120] as const;

const GAME_MODE_OPTIONS: {
  id: GameQuestionMode;
  title: string;
  desc: string;
}[] = [
  {
    id: 'mixed',
    title: 'Trộn ngẫu nhiên',
    desc: 'Kết hợp cả 4 dạng câu hỏi',
  },
  {
    id: 'hanzi-meaning',
    title: 'Chữ Hán → Nghĩa',
    desc: 'Nhìn chữ Hán chọn nghĩa đúng',
  },
  {
    id: 'meaning-hanzi',
    title: 'Nghĩa → Chữ Hán',
    desc: 'Nhìn nghĩa chọn mặt chữ Hán',
  },
  {
    id: 'pinyin',
    title: 'Chọn Pinyin',
    desc: 'Phản xạ phiên âm thanh điệu',
  },
  {
    id: 'listening',
    title: 'Nghe chọn từ',
    desc: 'Nghe phát âm và chọn chữ Hán',
  },
];

function readBestScore(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeBestScore(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(score));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

export default function FlyingKnifeGamePage() {
  const navigate = useNavigate();

  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Setup state
  const [selectedHsk, setSelectedHsk] = useState<string>('all');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('all');
  const [gameMode, setGameMode] = useState<GameQuestionMode>('mixed');
  const [durationSec, setDurationSec] = useState<number>(60);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [bestScore, setBestScore] = useState<number>(() => readBestScore());

  // Playing state
  const [phase, setPhase] = useState<GamePhase>('setup');
  const [timeLeft, setTimeLeft] = useState<number>(60);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [wrongWords, setWrongWords] = useState<VocabularyWord[]>([]);
  const [isNewRecord, setIsNewRecord] = useState<boolean>(false);

  const [currentQuestion, setCurrentQuestion] = useState<GameQuestion | null>(
    null,
  );
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{
    isCorrect: boolean;
    points: number;
    seq: number;
  } | null>(null);

  const activePoolRef = useRef<VocabularyWord[]>([]);
  const deckQueueRef = useRef<VocabularyWord[]>([]);
  const deckCursorRef = useRef<number>(0);
  const questionStartRef = useRef<number>(Date.now());
  const nextTimeoutRef = useRef<number | null>(null);
  const feedbackSeqRef = useRef<number>(0);
  const finishedRef = useRef<boolean>(false);
  const scoreRef = useRef<number>(0);
  const comboRef = useRef<number>(0);
  const isResolvingRef = useRef<boolean>(false);

  const clearPendingTimeout = useCallback(() => {
    if (nextTimeoutRef.current !== null) {
      window.clearTimeout(nextTimeoutRef.current);
      nextTimeoutRef.current = null;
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
      setDurationSec(
        DURATION_OPTIONS.includes(
          settings.gameDurationSec as (typeof DURATION_OPTIONS)[number],
        )
          ? settings.gameDurationSec
          : 60,
      );
    } catch {
      setLoadError('Không thể tải kho từ vựng từ IndexedDB.');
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

  const drawNextWord = useCallback((): VocabularyWord | null => {
    const pool = activePoolRef.current;
    if (pool.length === 0) return null;

    if (
      deckQueueRef.current.length === 0 ||
      deckCursorRef.current >= deckQueueRef.current.length
    ) {
      deckQueueRef.current = shuffleArray(pool);
      deckCursorRef.current = 0;
    }

    const next = deckQueueRef.current[deckCursorRef.current] ?? pool[0] ?? null;
    deckCursorRef.current += 1;
    return next;
  }, []);

  const spawnQuestion = useCallback(
    (mode: GameQuestionMode, fallbackPool: VocabularyWord[]) => {
      const word = drawNextWord();
      if (!word) return;
      const question = buildGameQuestion(
        word,
        activePoolRef.current,
        fallbackPool,
        mode,
      );
      setSelectedChoiceId(null);
      setCurrentQuestion(question);
      isResolvingRef.current = false;
      questionStartRef.current = Date.now();
    },
    [drawNextWord],
  );

  const finishGame = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearPendingTimeout();
    setPhase('summary');

    const finalScore = scoreRef.current;
    const prevBest = readBestScore();
    if (finalScore > prevBest) {
      writeBestScore(finalScore);
      setBestScore(finalScore);
      setIsNewRecord(true);
    } else {
      setBestScore(prevBest);
      setIsNewRecord(false);
    }

    if (soundEnabled) {
      playCompleteSound();
    }
  }, [clearPendingTimeout, soundEnabled]);

  // Countdown timer
  useEffect(() => {
    if (phase !== 'playing') return;

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [phase]);

  // Trigger finish when timer hits 0
  useEffect(() => {
    if (phase === 'playing' && timeLeft === 0) {
      finishGame();
    }
  }, [phase, timeLeft, finishGame]);

  // Auto-speak audio for listening prompts (or all audioText if desired)
  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion?.audioText || !soundEnabled) {
      return;
    }
    if (currentQuestion.type === 'listening') {
      speakChinese(currentQuestion.audioText);
    }
  }, [phase, currentQuestion?.id, currentQuestion?.audioText, currentQuestion?.type, soundEnabled]);

  const startGame = (customPool?: VocabularyWord[]) => {
    const pool = customPool && customPool.length > 0 ? customPool : scopedWords;
    if (pool.length === 0) return;

    clearPendingTimeout();
    finishedRef.current = false;
    isResolvingRef.current = false;
    activePoolRef.current = pool;
    deckQueueRef.current = shuffleArray(pool);
    deckCursorRef.current = 0;

    scoreRef.current = 0;
    comboRef.current = 0;

    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setWrongCount(0);
    setWrongWords([]);
    setLastFeedback(null);
    setIsNewRecord(false);
    setTimeLeft(durationSec);
    setPhase('playing');

    spawnQuestion(gameMode, words);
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

  const handleChangeDuration = async (sec: number) => {
    setDurationSec(sec);
    try {
      await saveStudySettings({ gameDurationSec: sec });
    } catch {
      // Bỏ qua nếu không lưu được tùy chọn phụ
    }
  };

  const handleSelectChoice = useCallback(
    (choice: QuizChoice) => {
      if (
        phase !== 'playing' ||
        !currentQuestion ||
        isResolvingRef.current ||
        finishedRef.current
      ) {
        return;
      }

      isResolvingRef.current = true;
      setSelectedChoiceId(choice.id);

      const durationMs = Date.now() - questionStartRef.current;
      const isCorrect = choice.isCorrect;

      let pointsEarned = 0;
      if (isCorrect) {
        const nextCombo = comboRef.current + 1;
        comboRef.current = nextCombo;
        pointsEarned = 10 + Math.min(nextCombo - 1, 10) * 2;
        scoreRef.current += pointsEarned;

        setCombo(nextCombo);
        setMaxCombo((prev) => Math.max(prev, nextCombo));
        setScore(scoreRef.current);
        setCorrectCount((prev) => prev + 1);
        if (soundEnabled) {
          playCorrectSound(nextCombo);
        }
      } else {
        comboRef.current = 0;
        setCombo(0);
        setWrongCount((prev) => prev + 1);
        setWrongWords((prev) =>
          prev.some((w) => w.id === currentQuestion.word.id)
            ? prev
            : [...prev, currentQuestion.word],
        );
        if (soundEnabled) {
          playWrongSound();
        }
      }

      feedbackSeqRef.current += 1;
      setLastFeedback({
        isCorrect,
        points: pointsEarned,
        seq: feedbackSeqRef.current,
      });

      void recordStudyAttempt({
        wordId: currentQuestion.word.id,
        mode: 'game',
        exerciseType: currentQuestion.type,
        isCorrect,
        durationMs,
      }).then((updated) => {
        if (!updated) return;
        setWords((prev) =>
          prev.map((w) => (w.id === updated.id ? updated : w)),
        );
      });

      clearPendingTimeout();
      const delayMs = isCorrect ? 420 : 850;
      nextTimeoutRef.current = window.setTimeout(() => {
        if (!finishedRef.current) {
          spawnQuestion(gameMode, words);
        }
      }, delayMs);
    },
    [phase, currentQuestion, soundEnabled, clearPendingTimeout, spawnQuestion, gameMode, words],
  );

  // Keyboard shortcuts during gameplay
  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion) return;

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

      if ((e.key === 'a' || e.key === 'A') && currentQuestion.audioText) {
        e.preventDefault();
        speakChinese(currentQuestion.audioText);
        return;
      }

      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx !== -1) {
        const picked = currentQuestion.choices[idx];
        if (picked) {
          e.preventDefault();
          handleSelectChoice(picked);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [phase, currentQuestion, handleSelectChoice]);

  const exitToSetup = async () => {
    clearPendingTimeout();
    finishedRef.current = true;
    setPhase('setup');
    await loadData();
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang chuẩn bị dữ liệu trò chơi từ IndexedDB...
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
          <Target className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-navy-900">
          Chưa có từ vựng nào để chơi Flying Knife Game
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
          Hãy thêm hoặc lưu nhanh ít nhất vài từ HSK 3.0 từ Dictionary hoặc My
          Vocabulary để bắt đầu luyện phản xạ.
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

  // Phase 2: Playing Mode
  if (phase === 'playing' && currentQuestion) {
    const timePct = Math.max(0, Math.min(100, (timeLeft / durationSec) * 100));
    const lowTime = timeLeft <= 10;

    return (
      <div className="mx-auto max-w-3xl space-y-5 pb-10">
        {/* Top Game HUD */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs sm:px-5">
          <button
            type="button"
            onClick={() => void exitToSetup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dừng
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-bold text-white">
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              {score} điểm
            </div>

            <div
              className={[
                'inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors',
                combo >= 3
                  ? 'border-amber-300 bg-amber-50 text-amber-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600',
              ].join(' ')}
            >
              <Flame className="h-3.5 w-3.5" />
              x{combo}
            </div>

            <div
              className={[
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold tabular-nums',
                lowTime
                  ? 'animate-pulse border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-blue-200 bg-blue-50 text-blue-700',
              ].join(' ')}
            >
              <Clock className="h-3.5 w-3.5" />
              {timeLeft}s
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleToggleSound()}
            aria-label="Bật hoặc tắt âm thanh"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Countdown Bar */}
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            className={[
              'h-full rounded-full transition-all duration-700 ease-linear',
              lowTime
                ? 'bg-gradient-to-r from-rose-600 to-amber-500'
                : 'bg-gradient-to-r from-navy-900 to-blue-600',
            ].join(' ')}
            style={{ width: `${timePct}%` }}
          />
        </div>

        {/* Target Arena */}
        <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-gradient-to-br from-navy-900 via-navy-900 to-blue-950 p-6 text-center text-white shadow-lg shadow-slate-900/15 sm:p-8">
          {/* Decorative target rings */}
          <div className="pointer-events-none absolute -top-12 -right-12 h-44 w-44 rounded-full border-8 border-white/5" />
          <div className="pointer-events-none absolute -bottom-16 -left-16 h-52 w-52 rounded-full border-8 border-blue-400/10" />

          {/* Floating score/miss popup & flying dart effect */}
          <AnimatePresence>
            {lastFeedback && (
              <motion.div
                key={lastFeedback.seq}
                initial={{ opacity: 0, y: 40, scale: 0.7 }}
                animate={{ opacity: 1, y: -6, scale: 1 }}
                exit={{ opacity: 0, y: -28 }}
                transition={{ duration: 0.28 }}
                className="pointer-events-none absolute top-4 right-5 z-10"
              >
                <span
                  className={[
                    'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold shadow-md',
                    lastFeedback.isCorrect
                      ? 'bg-emerald-500 text-white'
                      : 'bg-rose-500 text-white',
                  ].join(' ')}
                >
                  {lastFeedback.isCorrect
                    ? `Trúng hồng tâm! +${lastFeedback.points}`
                    : 'Trượt mất rồi!'}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            <motion.div
              key={currentQuestion.id}
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 flex flex-col items-center justify-center py-4"
            >
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wide text-blue-100 uppercase">
                  {currentQuestion.promptBadge}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                  {formatHskLabel(currentQuestion.word.hskLevel)}
                </span>
              </div>

              {currentQuestion.type === 'listening' ? (
                <div className="mt-5 flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (currentQuestion.audioText) {
                        speakChinese(currentQuestion.audioText);
                      }
                    }}
                    className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white/25 bg-blue-600 text-white shadow-lg transition-transform hover:scale-105 hover:bg-blue-500 active:scale-95"
                  >
                    <Volume2 className="h-9 w-9" />
                  </button>
                  <p className="mt-3 text-sm font-medium text-blue-100">
                    {currentQuestion.promptMain}
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-2">
                  <p
                    className={[
                      'font-bold tracking-wide text-white',
                      currentQuestion.type === 'meaning-hanzi'
                        ? 'text-2xl sm:text-3xl'
                        : 'text-5xl sm:text-6xl',
                    ].join(' ')}
                  >
                    {currentQuestion.promptMain}
                  </p>

                  {currentQuestion.promptSub && (
                    <p className="text-xs font-medium text-blue-200/90">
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
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Nghe (A)
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* 4 Choice Targets */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {currentQuestion.choices.map((choice, idx) => {
            const hasAnswered = selectedChoiceId !== null;
            const isPicked = selectedChoiceId === choice.id;

            let cardStyle =
              'border-slate-200 bg-white text-navy-900 hover:border-blue-400 hover:bg-blue-50/70 hover:shadow-sm';
            if (hasAnswered) {
              if (choice.isCorrect) {
                cardStyle =
                  'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500';
              } else if (isPicked) {
                cardStyle =
                  'border-rose-500 bg-rose-50 text-rose-900 ring-1 ring-rose-500';
              } else {
                cardStyle = 'border-slate-200 bg-slate-50 text-slate-400 opacity-70';
              }
            }

            return (
              <motion.button
                key={choice.id}
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={hasAnswered}
                onClick={() => handleSelectChoice(choice)}
                className={`group flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${cardStyle}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 group-hover:bg-blue-600 group-hover:text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={[
                        'font-bold break-words',
                        currentQuestion.type === 'meaning-hanzi' ||
                        currentQuestion.type === 'listening'
                          ? 'text-2xl'
                          : 'text-sm sm:text-base',
                      ].join(' ')}
                    >
                      {choice.label}
                    </p>
                    {choice.subLabel && hasAnswered && (
                      <p className="mt-0.5 truncate text-xs opacity-80">
                        {choice.subLabel}
                      </p>
                    )}
                  </div>
                </div>

                {hasAnswered && choice.isCorrect && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                )}
                {hasAnswered && isPicked && !choice.isCorrect && (
                  <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Footer Info & Shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Đúng: <strong className="text-emerald-600">{correctCount}</strong> ·
            Sai: <strong className="text-rose-600">{wrongCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Keyboard className="h-3.5 w-3.5" />
            Phím 1–4 để phóng dao · Phím A để nghe lại
          </span>
        </div>
      </div>
    );
  }

  // Phase 3: Summary Mode
  if (phase === 'summary') {
    const totalAnswered = correctCount + wrongCount;
    const accuracy =
      totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-3xl space-y-6 pb-10"
      >
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-xs sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Trophy className="h-8 w-8" />
          </div>

          <h2 className="mt-4 text-2xl font-bold text-navy-900">
            Hết giờ! Kết quả ván chơi
          </h2>

          {isNewRecord && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
              <Sparkles className="h-3.5 w-3.5" />
              Kỷ lục cá nhân mới!
            </div>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
              <p className="text-2xl font-bold text-blue-700">{score}</p>
              <p className="mt-0.5 text-xs text-blue-700/80">Điểm số</p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4">
              <p className="text-2xl font-bold text-emerald-700">{accuracy}%</p>
              <p className="mt-0.5 text-xs text-emerald-700/80">
                Đúng {correctCount}/{totalAnswered}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4">
              <p className="text-2xl font-bold text-amber-700">x{maxCombo}</p>
              <p className="mt-0.5 text-xs text-amber-700/80">Combo cao nhất</p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-2xl font-bold text-navy-900">{bestScore}</p>
              <p className="mt-0.5 text-xs text-slate-500">Kỷ lục</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {wrongWords.length > 0 && (
              <button
                type="button"
                onClick={() => startGame(wrongWords)}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <RotateCcw className="h-4 w-4" />
                Chơi lại {wrongWords.length} từ sai
              </button>
            )}
            <button
              type="button"
              onClick={() => startGame()}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Play className="h-4 w-4" />
              Chơi ván mới
            </button>
            <button
              type="button"
              onClick={() => void exitToSetup()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              Đổi chế độ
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

        {wrongWords.length > 0 && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-navy-900">
              Từ bị trượt trong ván vừa rồi ({wrongWords.length} từ)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {wrongWords.map((word) => (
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
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-navy-900">
                Flying Knife Game
              </h2>
              <p className="text-xs text-slate-500">
                Phóng dao luyện phản xạ mặt chữ, Pinyin và nghe hiểu chuẩn HSK
                3.0 (1–9)
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700">
            <Trophy className="h-3.5 w-3.5" />
            Kỷ lục: {bestScore} điểm
          </div>
        </div>
      </section>

      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        {/* Filters */}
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

        {/* Mode selection */}
        <div>
          <p className="mb-2 text-xs font-semibold text-navy-900">
            Chế độ câu hỏi
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {GAME_MODE_OPTIONS.map((opt) => {
              const active = gameMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGameMode(opt.id)}
                  className={[
                    'rounded-2xl border p-3.5 text-left transition-all',
                    active
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-slate-50/40 hover:border-blue-200',
                  ].join(' ')}
                >
                  <p className="text-xs font-bold text-navy-900">{opt.title}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Duration & Sound */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">
              Thời gian mỗi ván
            </p>
            <div className="flex flex-wrap gap-2">
              {DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => void handleChangeDuration(sec)}
                  className={[
                    'rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                    durationSec === sec
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                  ].join(' ')}
                >
                  {sec} giây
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

        {words.length < 4 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
            Mẹo: Kho từ hiện có {words.length} từ. Thêm ít nhất 4 từ để mỗi câu
            có đủ 4 đáp án nhiễu thú vị hơn.
          </div>
        )}

        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <p className="text-xs text-slate-500">
            Nguồn từ khớp bộ lọc:{' '}
            <strong className="text-navy-900">{scopedWords.length} từ</strong> ·
            Dùng phím <strong className="text-navy-900">1–4</strong> để trả lời
            siêu nhanh.
          </p>

          <button
            type="button"
            disabled={scopedWords.length === 0}
            onClick={() => startGame()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-navy-900 px-6 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {scopedWords.length > 0
              ? 'Bắt đầu chơi'
              : 'Không có từ khớp bộ lọc'}
          </button>
        </div>
      </section>
    </div>
  );
}