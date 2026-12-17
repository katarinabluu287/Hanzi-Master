import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  FolderPlus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  HSK3_LEVEL_OPTIONS,
  formatHskLabel,
  getHskBadgeClass,
  getHskStageByLevel,
} from '../constants/hsk3';
import {
  DECK_COLORS,
  WORD_STATUS_META,
  type Deck,
  type VocabularyInput,
  type VocabularyWord,
  type WordStatus,
} from '../types/vocabulary';
import {
  addWord,
  createDeck,
  deleteDeck,
  deleteWord,
  getAllDecks,
  getAllWords,
  updateWord,
} from '../services/vocabularyService';
import { exportBackupJson, importBackupJson } from '../services/backupService';
import { normalizePinyinSearch } from '../services/chineseTextService';
import { speakChinese } from '../services/speechService';
import WordFormModal from '../components/vocabulary/WordFormModal';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export default function MyVocabularyPage() {
  const navigate = useNavigate();
  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedHsk, setSelectedHsk] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('all');

  // Modals & Deck Creator
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);
  const [editingWord, setEditingWord] = useState<VocabularyWord | null>(null);
  const [showDeckForm, setShowDeckForm] = useState(false);
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckColor, setNewDeckColor] = useState<string>(DECK_COLORS[0]);
  const [confirmDeleteWord, setConfirmDeleteWord] =
    useState<VocabularyWord | null>(null);
  const [confirmDeleteDeck, setConfirmDeleteDeck] = useState<Deck | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [loadedWords, loadedDecks] = await Promise.all([
        getAllWords(),
        getAllDecks(),
      ]);
      setWords(loadedWords);
      setDecks(loadedDecks);
    } catch {
      showToast('error', 'Không thể đọc dữ liệu từ IndexedDB.');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const availableTopics = useMemo(() => {
    const topicSet = new Set(words.map((w) => w.topic).filter(Boolean));
    return Array.from(topicSet).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [words]);

  const deckMap = useMemo(() => {
    const map = new Map<string, Deck>();
    for (const deck of decks) {
      map.set(deck.id, deck);
    }
    return map;
  }, [decks]);

  const hasActiveFilter =
    searchTerm.trim() !== '' ||
    selectedHsk !== 'all' ||
    selectedStatus !== 'all' ||
    selectedTopic !== 'all' ||
    selectedDeckId !== 'all';

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedHsk('all');
    setSelectedStatus('all');
    setSelectedTopic('all');
    setSelectedDeckId('all');
  };

  const filteredWords = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const pinyinQuery = normalizePinyinSearch(searchTerm);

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
      if (selectedStatus !== 'all' && word.status !== selectedStatus) {
        return false;
      }
      if (selectedTopic !== 'all' && word.topic !== selectedTopic) {
        return false;
      }
      if (
        selectedDeckId !== 'all' &&
        !word.deckIds.includes(selectedDeckId)
      ) {
        return false;
      }
      if (!query) return true;

      const wordPinyinNorm = normalizePinyinSearch(word.pinyin);

      return (
        word.simplified.toLowerCase().includes(query) ||
        word.traditional.toLowerCase().includes(query) ||
        word.pinyin.toLowerCase().includes(query) ||
        (pinyinQuery.length > 0 && wordPinyinNorm.includes(pinyinQuery)) ||
        word.meaning.toLowerCase().includes(query) ||
        word.topic.toLowerCase().includes(query)
      );
    });
  }, [
    words,
    searchTerm,
    selectedHsk,
    selectedStatus,
    selectedTopic,
    selectedDeckId,
  ]);

  const handleSaveWord = async (input: VocabularyInput) => {
    if (editingWord) {
      await updateWord(editingWord.id, input);
      showToast('success', `Đã cập nhật từ "${input.simplified.trim()}".`);
    } else {
      await addWord(input);
      showToast(
        'success',
        `Đã thêm "${input.simplified.trim()}" vào IndexedDB.`,
      );
    }
    await loadData();
  };

  const handleDeleteWordConfirmed = async () => {
    if (!confirmDeleteWord) return;
    try {
      await deleteWord(confirmDeleteWord.id);
      showToast('success', `Đã xóa từ "${confirmDeleteWord.simplified}".`);
      setConfirmDeleteWord(null);
      await loadData();
    } catch {
      showToast('error', 'Không thể xóa từ vựng.');
    }
  };

  const handleCreateDeck = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createDeck(newDeckName, '', newDeckColor);
      setNewDeckName('');
      setShowDeckForm(false);
      showToast('success', 'Đã tạo bộ từ vựng mới.');
      await loadData();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Không thể tạo bộ từ.',
      );
    }
  };

  const handleDeleteDeckConfirmed = async () => {
    if (!confirmDeleteDeck) return;
    try {
      await deleteDeck(confirmDeleteDeck.id);
      if (selectedDeckId === confirmDeleteDeck.id) {
        setSelectedDeckId('all');
      }
      showToast('success', `Đã xóa bộ từ "${confirmDeleteDeck.name}".`);
      setConfirmDeleteDeck(null);
      await loadData();
    } catch {
      showToast('error', 'Không thể xóa bộ từ.');
    }
  };

  const handleExport = async () => {
    try {
      await exportBackupJson();
      showToast('success', 'Đã xuất file sao lưu JSON chuẩn HSK 3.0.');
    } catch {
      showToast('error', 'Xuất dữ liệu thất bại.');
    }
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const result = await importBackupJson(file);
      showToast(
        'success',
        `Nhập thành công: +${result.addedWords} từ mới, +${result.addedDecks} bộ từ (bỏ qua ${result.skippedWords} từ trùng).`,
      );
      await loadData();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Nhập file JSON thất bại.',
      );
    }
  };

  const handlePronounce = (text: string) => {
    const supported = speakChinese(text);
    if (!supported) {
      showToast('error', 'Trình duyệt của bạn chưa hỗ trợ đọc giọng nói.');
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={[
              'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold shadow-sm',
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
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Action Bar */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-navy-900">
            Kho từ vựng cá nhân ({words.length} từ)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Chuẩn HSK 3.0 (1–9) · Hỗ trợ Tự động điền Pinyin, Phồn thể & tìm
            không dấu
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => navigate('/dictionary')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Tra từ điển
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Nhập JSON
          </button>

          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất JSON
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingWord(null);
              setIsWordModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" />
            Thêm từ mới
          </button>
        </div>
      </section>

      {/* Decks Section */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold tracking-wide text-navy-900 uppercase">
            Bộ từ vựng (Decks)
          </span>
          <button
            type="button"
            onClick={() => setShowDeckForm((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            {showDeckForm ? 'Đóng' : 'Tạo bộ từ mới'}
          </button>
        </div>

        {showDeckForm && (
          <form
            onSubmit={handleCreateDeck}
            className="mt-3 flex flex-wrap items-center gap-2.5 rounded-xl border border-blue-100 bg-blue-50/50 p-3"
          >
            <input
              type="text"
              required
              value={newDeckName}
              onChange={(e) => setNewDeckName(e.target.value)}
              placeholder="Tên bộ từ (VD: HSK 1 Tuần 1, Giao tiếp nhà hàng...)"
              className="h-9 min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              {DECK_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewDeckColor(color)}
                  aria-label={`Chọn màu ${color}`}
                  className={[
                    'h-6 w-6 rounded-full transition-transform',
                    newDeckColor === color
                      ? 'scale-110 ring-2 ring-navy-900 ring-offset-2'
                      : '',
                  ].join(' ')}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Tạo bộ từ
            </button>
          </form>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDeckId('all')}
            className={[
              'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              selectedDeckId === 'all'
                ? 'border-navy-900 bg-navy-900 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300',
            ].join(' ')}
          >
            Tất cả ({words.length})
          </button>

          {decks.map((deck) => {
            const count = words.filter((w) => w.deckIds.includes(deck.id)).length;
            const active = selectedDeckId === deck.id;
            return (
              <div
                key={deck.id}
                className={[
                  'inline-flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-semibold transition-colors',
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300',
                ].join(' ')}
              >
                <button
                  type="button"
                  onClick={() => setSelectedDeckId(deck.id)}
                  className="inline-flex items-center gap-1.5"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: active ? '#ffffff' : deck.color }}
                  />
                  <span>
                    {deck.name} ({count})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDeck(deck)}
                  aria-label={`Xóa bộ từ ${deck.name}`}
                  className={[
                    'rounded-full p-0.5 transition-colors',
                    active
                      ? 'hover:bg-white/20'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-rose-600',
                  ].join(' ')}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Search & Filters */}
      <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm chữ Hán, Pinyin không dấu (xuexi), nghĩa..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-3 pl-10 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={selectedHsk}
            onChange={(e) => setSelectedHsk(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none md:col-span-3"
          >
            <option value="all">Mọi cấp HSK 3.0</option>
            <optgroup label="Lọc theo bậc">
              <option value="stage:elementary">Bậc Sơ cấp (HSK 1–3)</option>
              <option value="stage:intermediate">Bậc Trung cấp (HSK 4–6)</option>
              <option value="stage:advanced">Bậc Cao cấp (HSK 7–9)</option>
            </optgroup>
            <optgroup label="Lọc theo từng cấp">
              {HSK3_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none md:col-span-2"
          >
            <option value="all">Mọi trạng thái</option>
            {(Object.keys(WORD_STATUS_META) as WordStatus[]).map((status) => (
              <option key={status} value={status}>
                {WORD_STATUS_META[status].label}
              </option>
            ))}
          </select>

          <select
            value={selectedTopic}
            onChange={(e) => setSelectedTopic(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none md:col-span-2"
          >
            <option value="all">Mọi chủ đề</option>
            {availableTopics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
            <span className="text-slate-500">
              Đang hiển thị{' '}
              <strong className="text-navy-900">{filteredWords.length}</strong>{' '}
              / {words.length} từ
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại bộ lọc
            </button>
          </div>
        )}
      </section>

      {/* Word List */}
      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Đang tải kho từ vựng từ IndexedDB...
        </div>
      ) : filteredWords.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-14 text-center shadow-xs">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <BookmarkPlus className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-navy-900">
            {words.length === 0
              ? 'Kho từ vựng của bạn đang trống'
              : 'Không tìm thấy từ nào khớp bộ lọc'}
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
            {words.length === 0
              ? 'Hãy thêm từ tiếng Trung đầu tiên (có sẵn Tự động điền Pinyin, Phồn thể & HSK 3.0) hoặc lưu nhanh từ trang Dictionary.'
              : 'Hãy thử đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc HSK 3.0 / chủ đề.'}
          </p>
          {words.length === 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEditingWord(null);
                  setIsWordModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Plus className="h-4 w-4" />
                Thêm từ đầu tiên
              </button>
              <button
                type="button"
                onClick={() => navigate('/dictionary')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                <BookOpen className="h-4 w-4" />
                Mở Dictionary
              </button>
            </div>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredWords.map((word) => {
            const statusMeta = WORD_STATUS_META[word.status];
            const firstExample = word.examples[0];
            return (
              <article
                key={word.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div>
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-2xl font-bold text-navy-900">
                            {word.simplified}
                          </span>
                          {word.traditional !== word.simplified && (
                            <span className="text-sm font-medium text-slate-400">
                              ({word.traditional})
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm font-semibold text-blue-600">
                          {word.pinyin}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePronounce(word.simplified)}
                        aria-label={`Phát âm ${word.simplified}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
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
                    </div>
                  </div>

                  <div className="mt-3">
                    <p className="text-sm font-semibold text-slate-800">
                      {word.meaning}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                        {word.wordType}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                        {word.topic}
                      </span>
                      {word.deckIds.map((deckId) => {
                        const deck = deckMap.get(deckId);
                        if (!deck) return null;
                        return (
                          <span
                            key={deckId}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: deck.color }}
                            />
                            {deck.name}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {firstExample && (
                    <div className="mt-3.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs">
                      {firstExample.chinese && (
                        <p className="font-semibold text-navy-900">
                          {firstExample.chinese}
                        </p>
                      )}
                      {firstExample.pinyin && (
                        <p className="mt-0.5 text-slate-500">
                          {firstExample.pinyin}
                        </p>
                      )}
                      {firstExample.vietnamese && (
                        <p className="mt-0.5 text-slate-700">
                          {firstExample.vietnamese}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-400">
                    Đúng: {word.correctCount} · Sai: {word.wrongCount}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWord(word);
                        setIsWordModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteWord(word)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Add / Edit Word Modal */}
      <WordFormModal
        isOpen={isWordModalOpen}
        initialWord={editingWord}
        decks={decks}
        onClose={() => setIsWordModalOpen(false)}
        onSubmit={handleSaveWord}
      />

      {/* Delete Word Confirm Modal */}
      <AnimatePresence>
        {confirmDeleteWord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmDeleteWord(null)}
              className="fixed inset-0 bg-navy-950/55 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            >
              <h3 className="text-base font-bold text-navy-900">
                Xác nhận xóa từ vựng
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Bạn có chắc muốn xóa từ{' '}
                <strong className="text-navy-900">
                  {confirmDeleteWord.simplified} ({confirmDeleteWord.meaning})
                </strong>{' '}
                khỏi IndexedDB? Thao tác này không thể hoàn tác.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteWord(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteWordConfirmed()}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Xóa từ
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Deck Confirm Modal */}
      <AnimatePresence>
        {confirmDeleteDeck && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmDeleteDeck(null)}
              className="fixed inset-0 bg-navy-950/55 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            >
              <h3 className="text-base font-bold text-navy-900">
                Xác nhận xóa bộ từ
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Bộ từ{' '}
                <strong className="text-navy-900">
                  {confirmDeleteDeck.name}
                </strong>{' '}
                sẽ bị xóa. Các từ vựng bên trong vẫn được giữ an toàn trong kho
                từ chung.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDeck(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteDeckConfirmed()}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Xóa bộ từ
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}