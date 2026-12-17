import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Database,
  ExternalLink,
  Loader2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import type { AutoFillResult } from '../types/dictionary';
import type {
  Deck,
  VocabularyInput,
  VocabularyWord,
} from '../types/vocabulary';
import {
  autoFillFromChinese,
  getGoogleTranslateUrl,
} from '../services/dictionaryService';
import {
  convertToTraditional,
  generatePinyin,
  hasChineseChars,
} from '../services/chineseTextService';
import {
  getExtendedDictMeta,
  importCvdictIntoIndexedDb,
  searchExtendedDictionary,
  type DictImportProgress,
  type ExtendedDictEntry,
  type ExtendedDictMeta,
} from '../services/extendedDictService';
import {
  addWord,
  getAllDecks,
  getAllWords,
} from '../services/vocabularyService';
import { speakChinese } from '../services/speechService';
import WordFormModal from '../components/vocabulary/WordFormModal';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

const SEARCH_LIMIT = 60;
const QUICK_EXAMPLES = ['爱', 'yêu', 'yeu', 'ài', '你好', '学习'];

// Tránh tự nạp trùng lặp trong React StrictMode khi chạy dev
let hasAttemptedDictAutoImport = false;

export default function DictionaryPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  const [savedWords, setSavedWords] = useState<VocabularyWord[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);

  // Kho CVDICT offline (IndexedDB)
  const [dictMeta, setDictMeta] = useState<ExtendedDictMeta | null>(null);
  const [showDictPanel, setShowDictPanel] = useState(false);
  const [isImportingDict, setIsImportingDict] = useState(false);
  const [importProgress, setImportProgress] =
    useState<DictImportProgress | null>(null);

  const [searchTerm, setSearchTerm] = useState(urlQuery);
  const [quickDeckId, setQuickDeckId] = useState<string>('');
  const [results, setResults] = useState<ExtendedDictEntry[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');

  const [offlineAnalysis, setOfflineAnalysis] = useState<AutoFillResult | null>(
    null,
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [savingId, setSavingId] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalDraft, setModalDraft] = useState<Partial<VocabularyInput> | null>(
    null,
  );
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    setSearchTerm(urlQuery);
  }, [urlQuery]);

  const loadSavedData = useCallback(async () => {
    try {
      const [loadedWords, loadedDecks] = await Promise.all([
        getAllWords(),
        getAllDecks(),
      ]);
      setSavedWords(loadedWords);
      setDecks(loadedDecks);
    } catch {
      // Giữ trạng thái hiện tại nếu đọc kho từ thất bại
    }
  }, []);

  useEffect(() => {
    void loadSavedData();
  }, [loadSavedData]);

  // Kiểm tra kho CVDICT offline và tự nạp ngầm nếu trình duyệt chưa có
  useEffect(() => {
    let cancelled = false;

    const ensureExtendedDict = async () => {
      try {
        const meta = await getExtendedDictMeta();
        if (cancelled) return;
        setDictMeta(meta);

        if (!meta && !hasAttemptedDictAutoImport) {
          hasAttemptedDictAutoImport = true;
          setIsImportingDict(true);
          setImportProgress({ stage: 'downloading', loaded: 0, total: 0 });
          try {
            const imported = await importCvdictIntoIndexedDb((progress) => {
              if (!cancelled) setImportProgress(progress);
            });
            if (!cancelled) setDictMeta(imported);
          } catch {
            // Bỏ qua lỗi tự nạp ngầm; người dùng có thể nạp tay qua icon Database
          } finally {
            if (!cancelled) {
              setIsImportingDict(false);
              setImportProgress(null);
            }
          }
        }
      } catch {
        if (!cancelled) setDictMeta(null);
      }
    };

    void ensureExtendedDict();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleManualImportDict = async () => {
    setIsImportingDict(true);
    setImportProgress({ stage: 'downloading', loaded: 0, total: 0 });
    try {
      const imported = await importCvdictIntoIndexedDb((progress) => {
        setImportProgress(progress);
      });
      setDictMeta(imported);
      setLastSearchedQuery('');
      showToast(
        'success',
        `Đã nạp ${imported.totalEntries.toLocaleString('vi-VN')} từ CVDICT.`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Không thể nạp gói từ điển CVDICT offline.',
      );
    } finally {
      setIsImportingDict(false);
      setImportProgress(null);
    }
  };

  const savedSimplifiedSet = useMemo(
    () => new Set(savedWords.map((word) => word.simplified)),
    [savedWords],
  );

  const recentSavedWords = useMemo(
    () =>
      [...savedWords]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 6),
    [savedWords],
  );

  const trimmedQuery = searchTerm.trim();

  // Tra cứu trong kho CVDICT khi người dùng gõ từ khóa
  useEffect(() => {
    if (!trimmedQuery || !dictMeta) {
      setResults([]);
      setSearchError(null);
      setIsSearching(false);
      setLastSearchedQuery('');
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(() => {
      void searchExtendedDictionary(trimmedQuery, SEARCH_LIMIT)
        .then((hits) => {
          if (!cancelled) {
            setResults(hits);
            setLastSearchedQuery(trimmedQuery);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
            setSearchError('Không thể truy vấn kho CVDICT trong IndexedDB.');
            setLastSearchedQuery(trimmedQuery);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsSearching(false);
          }
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery, dictMeta]);

  const querySettled =
    trimmedQuery.length > 0 && lastSearchedQuery === trimmedQuery && !isSearching;

  const hasExactMatch = useMemo(
    () =>
      querySettled &&
      results.some(
        (item) => item.s === trimmedQuery || item.t === trimmedQuery,
      ),
    [querySettled, results, trimmedQuery],
  );

  // Phân tích offline tức thì khi gõ chữ Hán chưa có khớp chính xác trong CVDICT
  useEffect(() => {
    const canAnalyze =
      trimmedQuery.length > 0 &&
      hasChineseChars(trimmedQuery) &&
      ((!dictMeta && !isImportingDict) || (querySettled && !hasExactMatch));

    if (!canAnalyze) {
      setOfflineAnalysis(null);
      setIsAnalyzing(false);
      return;
    }

    let cancelled = false;
    setIsAnalyzing(true);
    const timer = window.setTimeout(() => {
      void autoFillFromChinese(trimmedQuery)
        .then((result) => {
          if (!cancelled) {
            setOfflineAnalysis(result);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setOfflineAnalysis(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsAnalyzing(false);
          }
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery, dictMeta, isImportingDict, querySettled, hasExactMatch]);

  const getValidQuickDeckIds = (): string[] => {
    if (!quickDeckId) return [];
    return decks.some((deck) => deck.id === quickDeckId) ? [quickDeckId] : [];
  };

  const buildDraftFromEntry = async (
    item: ExtendedDictEntry,
  ): Promise<Partial<VocabularyInput>> => {
    const resolvedTraditional =
      item.t ||
      (hasChineseChars(item.s) ? await convertToTraditional(item.s) : item.s);
    const resolvedPinyin =
      item.p || (hasChineseChars(item.s) ? generatePinyin(item.s) : '');

    return {
      simplified: item.s,
      traditional: resolvedTraditional || item.s,
      pinyin: resolvedPinyin,
      meaning: item.m,
      wordType: 'Khác',
      hskLevel: 0,
      topic: 'Chung',
      examples: [],
      deckIds: getValidQuickDeckIds(),
      status: 'New',
    };
  };

  const handleQuickSave = async (item: ExtendedDictEntry) => {
    if (savedSimplifiedSet.has(item.s)) {
      showToast('error', `Từ "${item.s}" đã có trong My Vocabulary.`);
      return;
    }

    setSavingId(item.id);
    try {
      const draft = await buildDraftFromEntry(item);
      await addWord({
        simplified: draft.simplified ?? item.s,
        traditional: draft.traditional ?? item.s,
        pinyin: draft.pinyin ?? '',
        meaning: draft.meaning ?? item.m,
        wordType: draft.wordType ?? 'Khác',
        hskLevel: draft.hskLevel ?? 0,
        topic: draft.topic ?? 'Chung',
        examples: [],
        deckIds: draft.deckIds ?? [],
        status: 'New',
      });

      await loadSavedData();
      showToast('success', `Đã lưu "${item.s}".`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Không thể lưu từ vựng.',
      );
    } finally {
      setSavingId(null);
    }
  };

  const openCustomizeModal = async (item: ExtendedDictEntry) => {
    try {
      const draft = await buildDraftFromEntry(item);
      setModalDraft(draft);
      setIsModalOpen(true);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Không thể mở biểu mẫu chỉnh sửa từ.',
      );
    }
  };

  const openOfflineDraftModal = (analysis: AutoFillResult) => {
    setModalDraft({
      simplified: analysis.simplified,
      traditional: analysis.traditional,
      pinyin: analysis.pinyin,
      meaning: analysis.meaning ?? '',
      wordType: analysis.wordType ?? 'Khác',
      hskLevel: analysis.hskLevel,
      topic: analysis.topic ?? 'Chung',
      examples: analysis.examples
        ? analysis.examples.map((ex) => ({ ...ex }))
        : [],
      deckIds: getValidQuickDeckIds(),
      status: 'New',
    });
    setIsModalOpen(true);
  };

  const handleModalSubmit = async (input: VocabularyInput) => {
    await addWord(input);
    await loadSavedData();
    showToast('success', `Đã thêm "${input.simplified.trim()}".`);
  };

  const handlePronounce = (text: string) => {
    const supported = speakChinese(text);
    if (!supported) {
      showToast('error', 'Trình duyệt của bạn chưa hỗ trợ đọc giọng nói.');
    }
  };

  const progressPct =
    importProgress && importProgress.total > 0
      ? Math.round((importProgress.loaded / importProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-3 pb-8">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={[
              'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-sm',
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800',
            ].join(' ')}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Đóng thông báo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single-Row Search Bar & Tiny Action Icon */}
      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xs sm:flex-nowrap sm:p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm chữ Hán, Pinyin hoặc nghĩa tiếng Việt..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-8 pl-9 text-sm text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Xóa từ khóa"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-navy-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {decks.length > 0 && (
          <select
            value={quickDeckId}
            onChange={(e) => setQuickDeckId(e.target.value)}
            aria-label="Chọn bộ từ lưu nhanh"
            className="h-9 max-w-[160px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Không gắn bộ từ</option>
            {decks.map((deck) => (
              <option key={deck.id} value={deck.id}>
                Lưu: {deck.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setShowDictPanel((prev) => !prev)}
          aria-label="Quản lý kho từ điển CVDICT"
          title={
            dictMeta
              ? `CVDICT: ${dictMeta.totalEntries.toLocaleString('vi-VN')} từ`
              : isImportingDict
                ? 'Đang nạp CVDICT...'
                : 'Chưa nạp CVDICT (bấm để nạp)'
          }
          className={[
            'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors',
            showDictPanel
              ? 'border-navy-900 bg-navy-900 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700',
          ].join(' ')}
        >
          {isImportingDict ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Database className="h-4 w-4" />
          )}
          <span
            className={[
              'absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white',
              dictMeta
                ? 'bg-emerald-500'
                : isImportingDict
                  ? 'animate-pulse bg-blue-500'
                  : 'bg-amber-400',
            ].join(' ')}
          />
        </button>
      </section>

      {/* Collapsible CVDICT Mini Bar */}
      {showDictPanel && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xs">
          <div className="flex items-center gap-2 text-slate-700">
            <Database
              className={
                dictMeta
                  ? 'h-3.5 w-3.5 text-emerald-600'
                  : 'h-3.5 w-3.5 text-amber-600'
              }
            />
            {dictMeta ? (
              <span>
                CVDICT:{' '}
                <strong className="text-emerald-700">
                  {dictMeta.totalEntries.toLocaleString('vi-VN')} từ
                </strong>{' '}
                (offline)
              </span>
            ) : (
              <span>Chưa nạp kho CVDICT offline.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isImportingDict}
              onClick={() => void handleManualImportDict()}
              className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {isImportingDict && <Loader2 className="h-3 w-3 animate-spin" />}
              {dictMeta ? 'Nạp lại' : 'Nạp ngay'}
            </button>
            <button
              type="button"
              onClick={() => setShowDictPanel(false)}
              aria-label="Đóng"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Auto-import Progress Bar */}
      {isImportingDict && importProgress && (
        <div className="space-y-1 rounded-xl border border-blue-100 bg-blue-50/50 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span>
              {importProgress.stage === 'downloading' && 'Đang nạp CVDICT...'}
              {importProgress.stage === 'parsing' &&
                `Đang xử lý... (${importProgress.loaded.toLocaleString('vi-VN')} / ${importProgress.total.toLocaleString('vi-VN')})`}
              {importProgress.stage === 'saving' &&
                `Đang lưu... (${importProgress.loaded.toLocaleString('vi-VN')} / ${importProgress.total.toLocaleString('vi-VN')})`}
            </span>
            {importProgress.total > 0 && <span>{progressPct}%</span>}
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-200"
              style={{
                width: `${importProgress.stage === 'downloading' ? 15 : progressPct}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Borderless Micro Status Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
        <span>
          {trimmedQuery ? (
            isSearching ? (
              'Đang tra cứu...'
            ) : dictMeta ? (
              <>
                <strong className="text-navy-900">
                  {results.length}
                  {results.length >= SEARCH_LIMIT ? '+' : ''}
                </strong>{' '}
                kết quả
              </>
            ) : (
              'Chưa nạp CVDICT'
            )
          ) : dictMeta ? (
            `${dictMeta.totalEntries.toLocaleString('vi-VN')} từ offline`
          ) : isImportingDict ? (
            'Đang khởi tạo dữ liệu...'
          ) : (
            'Chưa có dữ liệu CVDICT'
          )}
        </span>

        <button
          type="button"
          onClick={() => navigate('/vocabulary')}
          className="font-medium text-slate-500 transition-colors hover:text-navy-900"
        >
          Kho từ: <strong className="text-navy-900">{savedWords.length}</strong>
        </button>
      </div>

      {/* Instant Offline Analyzer for Hanzi without exact CVDICT match */}
      {trimmedQuery &&
        hasChineseChars(trimmedQuery) &&
        ((!dictMeta && !isImportingDict) || (querySettled && !hasExactMatch)) && (
          <section className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
            {isAnalyzing || !offlineAnalysis ? (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                Đang phân tích offline...
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xl font-bold text-navy-900">
                        {offlineAnalysis.simplified}
                      </span>
                      {offlineAnalysis.traditional !==
                        offlineAnalysis.simplified && (
                        <span className="text-xs text-slate-400">
                          ({offlineAnalysis.traditional})
                        </span>
                      )}
                      <span className="text-xs font-semibold text-blue-600">
                        {offlineAnalysis.pinyin || 'Chưa xác định Pinyin'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <Sparkles className="h-2.5 w-2.5" />
                        Tự sinh offline
                      </span>
                    </div>
                    {offlineAnalysis.pinyinOptions.length > 1 && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Đa âm: {offlineAnalysis.pinyinOptions.join(' · ')}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePronounce(offlineAnalysis.simplified)}
                    aria-label={`Phát âm ${offlineAnalysis.simplified}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-white hover:text-blue-600"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <a
                    href={getGoogleTranslateUrl(trimmedQuery)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"
                  >
                    Google Dịch
                    <ExternalLink className="h-3 w-3" />
                  </a>

                  {savedSimplifiedSet.has(offlineAnalysis.simplified) ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      Đã lưu
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openOfflineDraftModal(offlineAnalysis)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Lưu
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

      {/* Main Content */}
      {!trimmedQuery ? (
        <div className="space-y-4">
          {!dictMeta && !isImportingDict ? (
            <section className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-10 text-center">
              <Database className="h-6 w-6 text-amber-500" />
              <p className="mt-2 text-sm font-semibold text-navy-900">
                Chưa nạp kho từ điển CVDICT
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Nạp 1 lần để tra offline hơn 122.000 mục từ Trung–Việt.
              </p>
              <button
                type="button"
                onClick={() => void handleManualImportDict()}
                className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Database className="h-3.5 w-3.5" />
                Nạp CVDICT
              </button>
            </section>
          ) : (
            <section className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-9 text-center">
              <Search className="h-5 w-5 text-slate-300" />
              <p className="mt-2 text-xs text-slate-500">
                Gõ chữ Hán, Pinyin (có/không thanh) hoặc nghĩa tiếng Việt
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {QUICK_EXAMPLES.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setSearchTerm(sample)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </section>
          )}

          {recentSavedWords.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1 text-[11px] font-medium text-slate-500">
                <span>Đã lưu gần đây</span>
                <button
                  type="button"
                  onClick={() => navigate('/vocabulary')}
                  className="text-blue-600 hover:underline"
                >
                  Xem tất cả
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {recentSavedWords.map((word) => (
                  <div
                    key={word.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-base font-bold text-navy-900">
                          {word.simplified}
                        </span>
                        <span className="truncate text-[11px] font-medium text-blue-600">
                          {word.pinyin}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">
                        {word.meaning}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePronounce(word.simplified)}
                      aria-label={`Phát âm ${word.simplified}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : searchError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-6 text-center text-xs text-rose-700">
          {searchError}
        </div>
      ) : isSearching ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Đang tra từ điển...
        </div>
      ) : results.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-10 text-center">
          <Search className="h-5 w-5 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-navy-900">
            Không tìm thấy kết quả
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {dictMeta
              ? 'Thử đổi từ khóa ngắn hơn hoặc kiểm tra lại chính tả.'
              : 'Hãy nạp kho CVDICT để tra cứu.'}
          </p>
          {!dictMeta && !isImportingDict && (
            <button
              type="button"
              onClick={() => void handleManualImportDict()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Database className="h-3.5 w-3.5" />
              Nạp CVDICT
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {results.map((item) => {
            const isSaved = savedSimplifiedSet.has(item.s);
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="text-xl font-bold text-navy-900">
                      {item.s}
                    </span>
                    {item.t && item.t !== item.s && (
                      <span className="text-xs text-slate-400">({item.t})</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePronounce(item.s)}
                      aria-label={`Phát âm ${item.s}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-xs font-semibold text-blue-600">
                    {item.p || generatePinyin(item.s)}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed font-medium text-slate-800">
                    {item.m}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <a
                    href={getGoogleTranslateUrl(item.s)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-blue-600"
                  >
                    Google Dịch
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>

                  {isSaved ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      Đã lưu
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void openCustomizeModal(item)}
                        title="Tùy chỉnh trước khi lưu"
                        aria-label="Tùy chỉnh trước khi lưu"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-navy-900"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={savingId === item.id}
                        onClick={() => void handleQuickSave(item)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-navy-900 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                      >
                        <BookmarkPlus className="h-3 w-3" />
                        {savingId === item.id ? 'Lưu...' : 'Lưu'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Customize & Save Modal */}
      <WordFormModal
        isOpen={isModalOpen}
        initialWord={null}
        initialDraft={modalDraft}
        decks={decks}
        onClose={() => {
          setIsModalOpen(false);
          setModalDraft(null);
        }}
        onSubmit={handleModalSubmit}
      />
    </div>
  );
}