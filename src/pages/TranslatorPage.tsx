import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  Languages,
  Loader2,
  Search,
  Settings2,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { speakChinese } from '../services/speechService';
import {
  clearExtendedDict,
  getExtendedDictMeta,
  importCvdictIntoIndexedDb,
  searchExtendedDictionary,
  segmentChineseSentence,
  type DictImportProgress,
  type ExtendedDictEntry,
  type ExtendedDictMeta,
  type SegmentedToken,
} from '../services/extendedDictService';
import {
  getTranslateConfig,
  saveTranslateConfig,
  translateSentence,
  type TranslateConfig,
  type TranslateDirection,
  type TranslationResult,
} from '../services/sentenceTranslateService';

type ActiveTab = 'dictionary' | 'translate';
type OpenPanel = 'config' | 'dict' | null;

// Tránh tự nạp trùng lặp trong React StrictMode khi chạy dev
let hasAttemptedAutoImport = false;

export default function TranslatorPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ActiveTab>('translate');
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);

  // Extended dictionary DB status
  const [dictMeta, setDictMeta] = useState<ExtendedDictMeta | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] =
    useState<DictImportProgress | null>(null);
  const [dictError, setDictError] = useState<string | null>(null);

  // Dictionary search state
  const [dictQuery, setDictQuery] = useState('');
  const [dictResults, setDictResults] = useState<ExtendedDictEntry[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Sentence translation state
  const [direction, setDirection] = useState<TranslateDirection>('zh-vi');
  const [sentenceInput, setSentenceInput] = useState('');
  const [translation, setTranslation] = useState<TranslationResult | null>(null);
  const [segments, setSegments] = useState<SegmentedToken[]>([]);
  const [selectedTokenIdx, setSelectedTokenIdx] = useState<number | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Translation settings state (MyMemory email)
  const [config, setConfig] = useState<TranslateConfig>(() =>
    getTranslateConfig(),
  );
  const [configSavedNotice, setConfigSavedNotice] = useState(false);

  const selectedToken =
    selectedTokenIdx !== null ? (segments[selectedTokenIdx] ?? null) : null;

  useEffect(() => {
    let cancelled = false;

    const initDict = async () => {
      try {
        const meta = await getExtendedDictMeta();
        if (cancelled) return;
        setDictMeta(meta);

        // Nếu trình duyệt mới chưa có dữ liệu CVDICT thì tự nạp ngầm
        if (!meta && !hasAttemptedAutoImport) {
          hasAttemptedAutoImport = true;
          setIsImporting(true);
          setImportProgress({ stage: 'downloading', loaded: 0, total: 0 });
          try {
            const loadedMeta = await importCvdictIntoIndexedDb((progress) => {
              if (!cancelled) setImportProgress(progress);
            });
            if (!cancelled) setDictMeta(loadedMeta);
          } catch {
            // Không chặn giao diện khi tự nạp ngầm thất bại; người dùng vẫn dịch câu được
          } finally {
            if (!cancelled) {
              setIsImporting(false);
              setImportProgress(null);
            }
          }
        }
      } catch {
        if (!cancelled) setDictMeta(null);
      }
    };

    void initDict();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleImportDict = async () => {
    setIsImporting(true);
    setDictError(null);
    setImportProgress({ stage: 'downloading', loaded: 0, total: 0 });
    try {
      const meta = await importCvdictIntoIndexedDb((progress) => {
        setImportProgress(progress);
      });
      setDictMeta(meta);
    } catch (err) {
      setDictError(
        err instanceof Error ? err.message : 'Không thể nạp file từ điển.',
      );
    } finally {
      setIsImporting(false);
      setImportProgress(null);
    }
  };

  const handleClearDict = async () => {
    try {
      await clearExtendedDict();
      setDictMeta(null);
      setDictResults([]);
      setHasSearched(false);
    } catch {
      setDictError('Không thể xóa bộ nhớ từ điển mở rộng.');
    }
  };

  const handleDictSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = dictQuery.trim();
    if (!q) return;

    setIsSearching(true);
    setHasSearched(true);
    setDictError(null);
    try {
      const hits = await searchExtendedDictionary(q, 50);
      setDictResults(hits);
    } catch {
      setDictError('Lỗi khi truy vấn IndexedDB từ điển mở rộng.');
    } finally {
      setIsSearching(false);
    }
  };

  const runTranslate = async () => {
    const clean = sentenceInput.trim();
    if (!clean) return;

    setIsTranslating(true);
    setTranslateError(null);
    setSelectedTokenIdx(null);

    try {
      const result = await translateSentence(clean, direction);
      setTranslation(result);

      const chineseForSegment =
        direction === 'zh-vi' ? clean : result.translatedText;
      const tokens = await segmentChineseSentence(chineseForSegment);
      setSegments(tokens);
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : 'Không thể dịch câu lúc này.',
      );
      if (direction === 'zh-vi') {
        try {
          const tokens = await segmentChineseSentence(clean);
          setSegments(tokens);
        } catch {
          // Bỏ qua lỗi tách từ phụ
        }
      }
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSegmentOnlyOffline = async () => {
    const clean = sentenceInput.trim();
    if (!clean) return;
    setTranslateError(null);
    setSelectedTokenIdx(null);
    try {
      const tokens = await segmentChineseSentence(clean);
      setSegments(tokens);
    } catch {
      setTranslateError('Không thể tách từ offline lúc này.');
    }
  };

  const handleSwapDirection = () => {
    setDirection((prev) => (prev === 'zh-vi' ? 'vi-zh' : 'zh-vi'));
    setTranslation(null);
    setSegments([]);
    setSelectedTokenIdx(null);
    setTranslateError(null);
  };

  const handleCopyOutput = async () => {
    if (!translation?.translatedText) return;
    try {
      await navigator.clipboard.writeText(translation.translatedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

  const handleSaveConfig = (e: FormEvent) => {
    e.preventDefault();
    saveTranslateConfig(config);
    setConfigSavedNotice(true);
    window.setTimeout(() => setConfigSavedNotice(false), 2000);
  };

  const togglePanel = (panel: Exclude<OpenPanel, null>) => {
    setOpenPanel((prev) => (prev === panel ? null : panel));
  };

  const progressPct =
    importProgress && importProgress.total > 0
      ? Math.round((importProgress.loaded / importProgress.total) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-10">
      {/* Compact Top Row: Tabs + 2 Small Round Action Icons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab('translate')}
            className={[
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors',
              activeTab === 'translate'
                ? 'bg-navy-900 text-white'
                : 'text-slate-600 hover:text-navy-900',
            ].join(' ')}
          >
            <Languages className="h-3.5 w-3.5" />
            Dịch câu
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dictionary')}
            className={[
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors',
              activeTab === 'dictionary'
                ? 'bg-navy-900 text-white'
                : 'text-slate-600 hover:text-navy-900',
            ].join(' ')}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Tra Hán tự
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => togglePanel('dict')}
            aria-label="Quản lý kho từ điển offline"
            title={
              dictMeta
                ? `Kho từ điển: ${dictMeta.totalEntries.toLocaleString('vi-VN')} từ (bấm để quản lý)`
                : isImporting
                  ? 'Đang tự nạp từ điển offline...'
                  : 'Chưa nạp từ điển offline (bấm để nạp)'
            }
            className={[
              'relative flex h-9 w-9 items-center justify-center rounded-full border shadow-xs transition-colors',
              openPanel === 'dict'
                ? 'border-navy-900 bg-navy-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700',
            ].join(' ')}
          >
            {isImporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            <span
              className={[
                'absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white',
                dictMeta
                  ? 'bg-emerald-500'
                  : isImporting
                    ? 'animate-pulse bg-blue-500'
                    : 'bg-amber-400',
              ].join(' ')}
            />
          </button>

          <button
            type="button"
            onClick={() => togglePanel('config')}
            aria-label="Cấu hình dịch"
            title="Cấu hình dịch (MyMemory)"
            className={[
              'flex h-9 w-9 items-center justify-center rounded-full border shadow-xs transition-colors',
              openPanel === 'config'
                ? 'border-navy-900 bg-navy-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700',
            ].join(' ')}
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Auto-import / Manual-import Progress Bar (only shown while loading) */}
      {isImporting && importProgress && (
        <div className="space-y-1.5 rounded-2xl border border-blue-100 bg-blue-50/50 px-4 py-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
            <span>
              {importProgress.stage === 'downloading' &&
                'Đang nạp dữ liệu từ điển offline...'}
              {importProgress.stage === 'parsing' &&
                `Đang xử lý... (${importProgress.loaded.toLocaleString('vi-VN')} / ${importProgress.total.toLocaleString('vi-VN')} dòng)`}
              {importProgress.stage === 'saving' &&
                `Đang lưu vào trình duyệt... (${importProgress.loaded.toLocaleString('vi-VN')} / ${importProgress.total.toLocaleString('vi-VN')} từ)`}
            </span>
            {importProgress.total > 0 && <span>{progressPct}%</span>}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-200"
              style={{
                width: `${importProgress.stage === 'downloading' ? 15 : progressPct}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Collapsible Dictionary Cache Popover */}
      {openPanel === 'dict' && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Database
              className={[
                'h-4 w-4 shrink-0',
                dictMeta ? 'text-emerald-600' : 'text-amber-600',
              ].join(' ')}
            />
            {dictMeta ? (
              <span>
                Kho offline:{' '}
                <strong className="text-emerald-700">
                  {dictMeta.totalEntries.toLocaleString('vi-VN')} mục từ
                </strong>{' '}
                · {dictMeta.source}
              </span>
            ) : (
              <span>
                Chưa có dữ liệu CVDICT (đặt file{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                  public/data/cvdict.txt
                </code>{' '}
                rồi bấm nạp).
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isImporting}
              onClick={() => void handleImportDict()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {isImporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Database className="h-3.5 w-3.5" />
              )}
              {dictMeta ? 'Nạp lại' : 'Nạp ngay'}
            </button>

            {dictMeta && !isImporting && (
              <button
                type="button"
                onClick={() => void handleClearDict()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa cache
              </button>
            )}

            <button
              type="button"
              onClick={() => setOpenPanel(null)}
              aria-label="Đóng"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Collapsible Config Popover */}
      {openPanel === 'config' && (
        <form
          onSubmit={handleSaveConfig}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/40 px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <label className="text-xs font-semibold whitespace-nowrap text-navy-900">
              Email MyMemory:
            </label>
            <input
              type="email"
              value={config.myMemoryEmail}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  myMemoryEmail: e.target.value,
                }))
              }
              placeholder="Không bắt buộc (giúp tăng quota ngày)"
              className="h-9 min-w-[210px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-navy-900 focus:border-blue-500 focus:outline-none sm:max-w-xs"
            />
            <button
              type="submit"
              className="h-9 rounded-xl bg-navy-900 px-3.5 text-xs font-bold text-white hover:bg-navy-800"
            >
              Lưu
            </button>
            {configSavedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đã lưu
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setOpenPanel(null)}
            aria-label="Đóng"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/70 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      )}

      {/* Dictionary Error Banner (only when an error happens) */}
      {dictError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{dictError}</span>
          </div>
          <button
            type="button"
            onClick={() => setDictError(null)}
            aria-label="Ẩn thông báo lỗi"
            className="rounded p-0.5 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: Sentence Translation & Word Segmentation */}
      {activeTab === 'translate' && (
        <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-navy-900">
              {direction === 'zh-vi'
                ? 'Tiếng Trung → Tiếng Việt'
                : 'Tiếng Việt → Tiếng Trung'}
            </span>
            <button
              type="button"
              onClick={handleSwapDirection}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Đổi chiều dịch
            </button>
          </div>

          <textarea
            rows={4}
            value={sentenceInput}
            onChange={(e) => setSentenceInput(e.target.value)}
            placeholder={
              direction === 'zh-vi'
                ? 'Dán câu hoặc đoạn tiếng Trung (VD: 我每天坐地铁去公司上班。)...'
                : 'Nhập câu tiếng Việt cần dịch sang tiếng Trung...'
            }
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-sm text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isTranslating || !sentenceInput.trim()}
              onClick={() => void runTranslate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              {isTranslating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Languages className="h-3.5 w-3.5" />
              )}
              Dịch câu
            </button>

            {direction === 'zh-vi' && (
              <button
                type="button"
                disabled={!sentenceInput.trim()}
                onClick={() => void handleSegmentOnlyOffline()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-300 disabled:opacity-50"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Chỉ tách từ offline
              </button>
            )}
          </div>

          {translateError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{translateError}</span>
            </div>
          )}

          {translation && (
            <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-blue-700">
                  Nguồn: {translation.provider}
                  {translation.fromCache ? ' · Từ cache offline' : ''}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      speakChinese(
                        direction === 'vi-zh'
                          ? translation.translatedText
                          : sentenceInput.trim(),
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-300"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Nghe tiếng Trung
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyOutput()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-300"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? 'Đã copy' : 'Copy'}
                  </button>
                </div>
              </div>

              <p className="text-base leading-relaxed font-semibold text-navy-900">
                {translation.translatedText}
              </p>
            </div>
          )}

          {/* Offline Word-by-Word Breakdown */}
          {segments.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-navy-900">
                  Tách từ từng cụm (bấm từng từ để nghe & xem nghĩa)
                </p>
                {!dictMeta && !isImporting && (
                  <button
                    type="button"
                    onClick={() => setOpenPanel('dict')}
                    className="text-[11px] font-semibold text-amber-700 underline hover:text-amber-800"
                  >
                    Nạp CVDICT để hiện nghĩa từng từ
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {segments.map((tok, idx) =>
                  tok.isHan ? (
                    <button
                      key={`${idx}-${tok.text}`}
                      type="button"
                      onClick={() => {
                        setSelectedTokenIdx(idx);
                        speakChinese(tok.text);
                      }}
                      className={[
                        'rounded-xl border px-3 py-2 text-center transition-colors',
                        selectedTokenIdx === idx
                          ? 'border-blue-600 bg-blue-50'
                          : 'border-slate-200 bg-slate-50/70 hover:border-blue-300',
                      ].join(' ')}
                    >
                      <p className="text-[10px] font-medium text-blue-600">
                        {tok.pinyin || '—'}
                      </p>
                      <p className="text-lg font-bold text-navy-900">
                        {tok.text}
                      </p>
                    </button>
                  ) : (
                    <span
                      key={`${idx}-${tok.text}`}
                      className="flex items-center px-1 text-base text-slate-400"
                    >
                      {tok.text}
                    </span>
                  ),
                )}
              </div>

              {selectedToken && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xl font-bold text-navy-900">
                        {selectedToken.text}
                      </span>
                      {selectedToken.entry?.t &&
                        selectedToken.entry.t !== selectedToken.text && (
                          <span className="text-slate-400">
                            ({selectedToken.entry.t})
                          </span>
                        )}
                      <span className="font-semibold text-blue-600">
                        {selectedToken.pinyin}
                      </span>
                    </div>
                    <p className="text-slate-700">
                      {selectedToken.entry?.m ||
                        'Chưa có trong cache CVDICT (bạn có thể tra thêm ở mục Dictionary).'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/dictionary?q=${encodeURIComponent(selectedToken.text)}`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Mở & Lưu vào kho
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Extended Offline Dictionary Lookup */}
      {activeTab === 'dictionary' && (
        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <form
            onSubmit={(e) => void handleDictSearch(e)}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={dictQuery}
                onChange={(e) => setDictQuery(e.target.value)}
                placeholder="Gõ chữ Hán (Giản/Phồn), Pinyin (vd: lvyou, nihao) hoặc nghĩa tiếng Việt..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pr-4 pl-10 text-sm text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching || !dictMeta}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-5 text-xs font-bold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              {isSearching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Tra cứu
            </button>
          </form>

          {!dictMeta ? (
            <div className="space-y-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center text-xs text-slate-600">
              <p>
                {isImporting
                  ? 'Đang tự động nạp dữ liệu từ điển offline, bạn đợi chút nhé...'
                  : 'Chưa có dữ liệu CVDICT offline trong trình duyệt.'}
              </p>
              {!isImporting && (
                <button
                  type="button"
                  onClick={() => void handleImportDict()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800"
                >
                  <Database className="h-3.5 w-3.5" />
                  Nạp từ điển offline
                </button>
              )}
            </div>
          ) : hasSearched && dictResults.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center text-xs text-slate-500">
              Không tìm thấy mục nào khớp "{dictQuery}". Bạn có thể chuyển sang
              tab <strong>Dịch câu</strong> nếu đây là cả câu hoặc từ lóng mới.
            </div>
          ) : (
            <div className="space-y-2.5">
              {dictResults.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xl font-bold text-navy-900">
                        {item.s}
                      </span>
                      {item.t !== item.s && (
                        <span className="text-sm text-slate-400">
                          ({item.t})
                        </span>
                      )}
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                        {item.p}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700">
                      {item.m}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => speakChinese(item.s)}
                      aria-label={`Phát âm ${item.s}`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/dictionary?q=${encodeURIComponent(item.s)}`)
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Mở & Lưu
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}