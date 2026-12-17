import { motion } from 'framer-motion';
import { RotateCw, Sparkles, Volume2 } from 'lucide-react';
import { formatHskLabel, getHskBadgeClass } from '../../constants/hsk3';
import { WORD_STATUS_META, type VocabularyWord } from '../../types/vocabulary';
import { speakChinese } from '../../services/speechService';

interface FlashcardViewProps {
  word: VocabularyWord;
  isFlipped: boolean;
  showPinyinFront: boolean;
  showTraditional: boolean;
  isRetry?: boolean;
  onFlip: () => void;
}

export default function FlashcardView({
  word,
  isFlipped,
  showPinyinFront,
  showTraditional,
  isRetry = false,
  onFlip,
}: FlashcardViewProps) {
  const statusMeta = WORD_STATUS_META[word.status];
  const hasDiffTraditional =
    showTraditional && word.traditional && word.traditional !== word.simplified;

  return (
    <div
      className="mx-auto w-full max-w-2xl select-none"
      style={{ perspective: '1200px' }}
    >
      <motion.div
        initial={{ rotateY: 0 }}
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        onClick={onFlip}
        style={{ transformStyle: 'preserve-3d' }}
        className="relative min-h-[370px] w-full cursor-pointer sm:min-h-[400px]"
      >
        {/* Front Face */}
        <div
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
          className="absolute inset-0 flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 shadow-lg shadow-slate-900/5 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getHskBadgeClass(word.hskLevel)}`}
              >
                {formatHskLabel(word.hskLevel)}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
              {isRetry && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                  <Sparkles className="h-3 w-3" />
                  Ôn lại lần 2
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakChinese(word.simplified);
              }}
              aria-label={`Phát âm ${word.simplified}`}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              <Volume2 className="h-4.5 w-4.5" />
            </button>
          </div>

          <div className="flex flex-col items-center justify-center py-8 text-center">
            <span className="text-6xl font-bold tracking-wide text-navy-900 sm:text-7xl">
              {word.simplified}
            </span>

            {hasDiffTraditional && (
              <span className="mt-2.5 text-lg font-medium text-slate-400">
                Phồn thể: {word.traditional}
              </span>
            )}

            {showPinyinFront ? (
              <p className="mt-4 rounded-full bg-blue-50 px-4 py-1 text-lg font-semibold text-blue-700">
                {word.pinyin}
              </p>
            ) : (
              <p className="mt-4 text-xs font-medium text-slate-400">
                Pinyin đang ẩn — lật thẻ để xem đáp án
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-1.5 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-400">
            <RotateCw className="h-3.5 w-3.5" />
            <span>Nhấn vào thẻ hoặc phím Space để xem nghĩa</span>
          </div>
        </div>

        {/* Back Face */}
        <div
          style={{
            transform: 'rotateY(180deg)',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
          className="absolute inset-0 flex flex-col justify-between overflow-y-auto rounded-3xl border border-blue-200 bg-gradient-to-br from-white via-white to-blue-50/60 p-6 shadow-lg shadow-blue-900/5 sm:p-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-3xl font-bold text-navy-900 sm:text-4xl">
                  {word.simplified}
                </span>
                {word.traditional && word.traditional !== word.simplified && (
                  <span className="text-base font-medium text-slate-400">
                    ({word.traditional})
                  </span>
                )}
              </div>
              <p className="mt-1 text-base font-semibold text-blue-600">
                {word.pinyin}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getHskBadgeClass(word.hskLevel)}`}
              >
                {formatHskLabel(word.hskLevel)}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakChinese(word.simplified);
                }}
                aria-label={`Phát âm ${word.simplified}`}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 py-5">
            <div>
              <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                Nghĩa tiếng Việt
              </p>
              <p className="mt-1 text-2xl font-bold text-navy-900">
                {word.meaning}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                  {word.wordType}
                </span>
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                  {word.topic}
                </span>
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-medium text-slate-500">
                  Chu kỳ: {word.interval > 0 ? `${word.interval} ngày` : 'Mới'}
                </span>
              </div>
            </div>

            {word.examples.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                  Câu ví dụ
                </p>
                {word.examples.slice(0, 2).map((ex, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white/90 p-3.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      {ex.chinese && (
                        <p className="text-sm font-semibold text-navy-900">
                          {ex.chinese}
                        </p>
                      )}
                      {ex.pinyin && (
                        <p className="text-slate-500">{ex.pinyin}</p>
                      )}
                      {ex.vietnamese && (
                        <p className="text-slate-700">{ex.vietnamese}</p>
                      )}
                    </div>
                    {ex.chinese && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakChinese(ex.chinese);
                        }}
                        aria-label="Nghe câu ví dụ"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
            <span>
              Đúng: {word.correctCount} · Sai: {word.wrongCount}
            </span>
            <span>Nhấn thẻ hoặc Space để quay lại mặt trước</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}