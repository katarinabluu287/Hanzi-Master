import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { HSK3_LEVEL_OPTIONS } from '../../constants/hsk3';
import {
  WORD_STATUS_META,
  WORD_TYPES,
  type Deck,
  type ExampleSentence,
  type HskLevel,
  type VocabularyInput,
  type VocabularyWord,
  type WordStatus,
} from '../../types/vocabulary';
import type { NormalizedDictionaryEntry } from '../../types/dictionary';
import {
  autoFillFromChinese,
  filterDictionaryEntries,
  formatDictionaryHskLabel,
  getGoogleTranslateUrl,
  loadDictionary,
} from '../../services/dictionaryService';
import { hasChineseChars } from '../../services/chineseTextService';
import { speakChinese } from '../../services/speechService';

interface WordFormModalProps {
  isOpen: boolean;
  initialWord: VocabularyWord | null;
  initialDraft?: Partial<VocabularyInput> | null;
  decks: Deck[];
  onClose: () => void;
  onSubmit: (data: VocabularyInput) => Promise<void>;
}

interface AutoFillNotice {
  found: boolean;
  isAdvancedShared: boolean;
  message: string;
}

const EMPTY_EXAMPLE: ExampleSentence = {
  chinese: '',
  pinyin: '',
  vietnamese: '',
};

function cloneExamples(list?: ExampleSentence[]): ExampleSentence[] {
  if (!list || list.length === 0) {
    return [{ ...EMPTY_EXAMPLE }];
  }
  return list.map((ex) => ({
    chinese: ex.chinese,
    pinyin: ex.pinyin,
    vietnamese: ex.vietnamese,
  }));
}

export default function WordFormModal({
  isOpen,
  initialWord,
  initialDraft = null,
  decks,
  onClose,
  onSubmit,
}: WordFormModalProps) {
  const [simplified, setSimplified] = useState('');
  const [traditional, setTraditional] = useState('');
  const [pinyin, setPinyin] = useState('');
  const [meaning, setMeaning] = useState('');
  const [wordType, setWordType] = useState<string>('Danh từ');
  const [hskLevel, setHskLevel] = useState<HskLevel>(1);
  const [topic, setTopic] = useState('Giao tiếp');
  const [status, setStatus] = useState<WordStatus>('New');
  const [deckIds, setDeckIds] = useState<string[]>([]);
  const [examples, setExamples] = useState<ExampleSentence[]>([
    { ...EMPTY_EXAMPLE },
  ]);

  const [dictEntries, setDictEntries] = useState<NormalizedDictionaryEntry[]>(
    [],
  );
  const [pinyinOptions, setPinyinOptions] = useState<string[]>([]);
  const [autoFillNotice, setAutoFillNotice] = useState<AutoFillNotice | null>(
    null,
  );
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    void loadDictionary()
      .then((loaded) => {
        if (!cancelled) {
          setDictEntries(loaded.entries);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDictEntries([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAutoFillNotice(null);
    setPinyinOptions([]);

    if (initialWord) {
      setSimplified(initialWord.simplified);
      setTraditional(initialWord.traditional);
      setPinyin(initialWord.pinyin);
      setMeaning(initialWord.meaning);
      setWordType(initialWord.wordType);
      setHskLevel(initialWord.hskLevel);
      setTopic(initialWord.topic);
      setStatus(initialWord.status);
      setDeckIds(initialWord.deckIds);
      setExamples(cloneExamples(initialWord.examples));
    } else if (initialDraft) {
      setSimplified(initialDraft.simplified ?? '');
      setTraditional(initialDraft.traditional ?? '');
      setPinyin(initialDraft.pinyin ?? '');
      setMeaning(initialDraft.meaning ?? '');
      setWordType(initialDraft.wordType ?? 'Danh từ');
      setHskLevel(initialDraft.hskLevel ?? 0);
      setTopic(initialDraft.topic ?? 'Chung');
      setStatus(initialDraft.status ?? 'New');
      setDeckIds(initialDraft.deckIds ?? []);
      setExamples(cloneExamples(initialDraft.examples));
    } else {
      setSimplified('');
      setTraditional('');
      setPinyin('');
      setMeaning('');
      setWordType('Danh từ');
      setHskLevel(1);
      setTopic('Giao tiếp');
      setStatus('New');
      setDeckIds([]);
      setExamples([{ ...EMPTY_EXAMPLE }]);
    }
  }, [isOpen, initialWord, initialDraft]);

  const wordTypeOptions = useMemo(() => {
    const base: string[] = [...WORD_TYPES];
    if (wordType && !base.includes(wordType)) {
      base.push(wordType);
    }
    return base;
  }, [wordType]);

  const liveSuggestions = useMemo(() => {
    if (initialWord) return [];
    const query = simplified.trim();
    if (!query || dictEntries.length === 0) return [];
    const hasExactAlreadyApplied =
      autoFillNotice?.found &&
      dictEntries.some((entry) => entry.simplified === query);
    if (hasExactAlreadyApplied) return [];
    return filterDictionaryEntries(dictEntries, query, 'all').slice(0, 5);
  }, [initialWord, simplified, dictEntries, autoFillNotice]);

  const runAutoFill = async (targetText?: string) => {
    const raw = (targetText ?? simplified).trim();
    if (!raw) {
      setError('Hãy nhập chữ Hán vào ô Chữ giản thể trước khi tự động điền.');
      return;
    }

    setError(null);
    setIsAutoFilling(true);
    try {
      const result = await autoFillFromChinese(raw);
      setSimplified(result.simplified);
      setTraditional(result.traditional);
      if (result.pinyin) {
        setPinyin(result.pinyin);
      }
      setPinyinOptions(result.pinyinOptions);

      if (result.foundInDictionary) {
        setHskLevel(result.hskLevel);
        if (result.meaning) setMeaning(result.meaning);
        if (result.wordType) setWordType(result.wordType);
        if (result.topic) setTopic(result.topic);
        if (result.examples && result.examples.length > 0) {
          setExamples(cloneExamples(result.examples));
        }
        setAutoFillNotice({
          found: true,
          isAdvancedShared: result.isAdvancedShared,
          message: result.isAdvancedShared
            ? `${result.sourceLabel}. Kho Cao cấp dùng chung 7–9 — đã tạm đặt HSK 7, bạn có thể đổi sang 8 hoặc 9.`
            : `${result.sourceLabel} — đã điền Pinyin, Phồn thể, Nghĩa, Từ loại và Ví dụ.`,
        });
      } else {
        if (!initialWord) {
          setHskLevel(0);
        }
        setAutoFillNotice({
          found: false,
          isAdvancedShared: false,
          message: initialWord
            ? 'Chưa có trong từ điển mẫu — đã cập nhật Pinyin & Phồn thể, giữ nguyên cấp HSK hiện tại.'
            : result.sourceLabel,
        });
      }
    } catch {
      setError('Không thể chạy tự động điền lúc này. Vui lòng thử lại.');
    } finally {
      setIsAutoFilling(false);
    }
  };

  const toggleDeck = (deckId: string) => {
    setDeckIds((prev) =>
      prev.includes(deckId)
        ? prev.filter((id) => id !== deckId)
        : [...prev, deckId],
    );
  };

  const handleExampleChange = (
    index: number,
    field: keyof ExampleSentence,
    value: string,
  ) => {
    setExamples((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item,
      ),
    );
  };

  const handleAddExample = () => {
    setExamples((prev) => [...prev, { ...EMPTY_EXAMPLE }]);
  };

  const handleRemoveExample = (index: number) => {
    setExamples((prev) =>
      prev.length === 1
        ? [{ ...EMPTY_EXAMPLE }]
        : prev.filter((_, idx) => idx !== index),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      await onSubmit({
        simplified,
        traditional,
        pinyin,
        meaning,
        wordType,
        hskLevel,
        topic,
        status,
        deckIds,
        examples,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể lưu từ vựng lúc này.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const trimmedSimplified = simplified.trim();

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-navy-950/55 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-navy-900">
                  {initialWord ? 'Chỉnh sửa từ vựng' : 'Thêm từ vựng mới'}
                </h2>
                <p className="text-xs text-slate-500">
                  Hỗ trợ tự động điền Pinyin, Phồn thể & tra JSON HSK 3.0 (1–9)
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form */}
            <form
              onSubmit={handleSubmit}
              className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
            >
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              {/* Simplified + Auto-fill bar */}
              <div className="space-y-2.5 rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-navy-900">
                    Chữ giản thể <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Nhập chữ Hán rồi bấm Tự động điền
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    required
                    value={simplified}
                    onChange={(e) => {
                      setSimplified(e.target.value);
                      setAutoFillNotice(null);
                      setPinyinOptions([]);
                    }}
                    placeholder="Ví dụ: 学习, 经验, 阐述, 电脑..."
                    className="h-10 min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-navy-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                  />

                  <button
                    type="button"
                    onClick={() => void runAutoFill()}
                    disabled={isAutoFilling || !trimmedSimplified}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isAutoFilling ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Tự động điền
                  </button>

                  <button
                    type="button"
                    onClick={() => speakChinese(trimmedSimplified)}
                    disabled={!hasChineseChars(trimmedSimplified)}
                    aria-label="Nghe phát âm"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:text-blue-700 disabled:opacity-40"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Live dictionary suggestions */}
                {liveSuggestions.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Gợi ý trong từ điển HSK 3.0 (bấm để điền nhanh):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {liveSuggestions.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => void runAutoFill(entry.simplified)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs transition-colors hover:border-blue-500 hover:bg-blue-50"
                        >
                          <span className="font-bold text-navy-900">
                            {entry.simplified}
                          </span>
                          <span className="text-blue-600">{entry.pinyin}</span>
                          <span className="text-slate-500">
                            · {entry.meaning}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {formatDictionaryHskLabel(entry)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Auto-fill result notice */}
                {autoFillNotice && (
                  <div
                    className={[
                      'flex flex-wrap items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs',
                      autoFillNotice.found
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800',
                    ].join(' ')}
                  >
                    <div className="flex items-start gap-2">
                      {autoFillNotice.found ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{autoFillNotice.message}</span>
                    </div>
                    {!autoFillNotice.found &&
                      hasChineseChars(trimmedSimplified) && (
                        <a
                          href={getGoogleTranslateUrl(trimmedSimplified)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-semibold text-blue-700 underline hover:text-blue-800"
                        >
                          Tra Google Dịch
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Chữ phồn thể (tự động hoặc tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={traditional}
                    onChange={(e) => setTraditional(e.target.value)}
                    placeholder="Bỏ trống sẽ lấy chữ giản thể"
                    className="h-10 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Pinyin <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={pinyin}
                    onChange={(e) => setPinyin(e.target.value)}
                    placeholder="Ví dụ: xuéxí"
                    className="h-10 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                  />
                  {pinyinOptions.length > 1 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">
                        Chữ đa âm:
                      </span>
                      {pinyinOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setPinyin(opt)}
                          className={[
                            'rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                            pinyin === opt
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300',
                          ].join(' ')}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-navy-900">
                      Nghĩa tiếng Việt <span className="text-rose-500">*</span>
                    </label>
                    {hasChineseChars(trimmedSimplified) && (
                      <a
                        href={getGoogleTranslateUrl(trimmedSimplified)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                      >
                        Mở nhanh Google Dịch
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={meaning}
                    onChange={(e) => setMeaning(e.target.value)}
                    placeholder="Ví dụ: học tập"
                    className="h-10 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Từ loại
                  </label>
                  <select
                    value={wordType}
                    onChange={(e) => setWordType(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none"
                  >
                    {wordTypeOptions.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Cấp HSK 3.0
                  </label>
                  <select
                    value={hskLevel}
                    onChange={(e) =>
                      setHskLevel(Number(e.target.value) as HskLevel)
                    }
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none"
                  >
                    {HSK3_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} ({opt.stageLabel})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Chủ đề
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Giao tiếp, Du lịch..."
                    className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Trạng thái
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as WordStatus)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none"
                  >
                    {(Object.keys(WORD_STATUS_META) as WordStatus[]).map(
                      (key) => (
                        <option key={key} value={key}>
                          {WORD_STATUS_META[key].label}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </div>

              {/* Decks Selection */}
              {decks.length > 0 && (
                <div>
                  <label className="mb-2 block text-xs font-semibold text-navy-900">
                    Thuộc bộ từ vựng
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {decks.map((deck) => {
                      const active = deckIds.includes(deck.id);
                      return (
                        <button
                          key={deck.id}
                          type="button"
                          onClick={() => toggleDeck(deck.id)}
                          className={[
                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                            active
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300',
                          ].join(' ')}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: active ? '#ffffff' : deck.color,
                            }}
                          />
                          {deck.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Example Sentences */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-navy-900">
                    Câu ví dụ
                  </label>
                  <button
                    type="button"
                    onClick={handleAddExample}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm ví dụ
                  </button>
                </div>

                <div className="space-y-3">
                  {examples.map((ex, index) => (
                    <div
                      key={index}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Ví dụ #{index + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveExample(index)}
                          className="text-slate-400 transition-colors hover:text-rose-600"
                          aria-label="Xóa ví dụ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <input
                          type="text"
                          value={ex.chinese}
                          onChange={(e) =>
                            handleExampleChange(
                              index,
                              'chinese',
                              e.target.value,
                            )
                          }
                          placeholder="Câu tiếng Trung"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-blue-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={ex.pinyin}
                          onChange={(e) =>
                            handleExampleChange(index, 'pinyin', e.target.value)
                          }
                          placeholder="Pinyin"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-blue-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={ex.vietnamese}
                          onChange={(e) =>
                            handleExampleChange(
                              index,
                              'vietnamese',
                              e.target.value,
                            )
                          }
                          placeholder="Nghĩa tiếng Việt"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-navy-900 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                >
                  {isSaving
                    ? 'Đang lưu...'
                    : initialWord
                      ? 'Lưu thay đổi'
                      : 'Thêm vào kho từ'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}