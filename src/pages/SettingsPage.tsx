import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson,
  HardDrive,
  Info,
  Settings,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getStudySettings, saveStudySettings } from '../services/quizService';
import {
  HSK3_OFFICIAL_TOTAL,
  buildBackupPayload,
  clearAllAppData,
  clearReviewLogsOnly,
  formatBackupFilename,
  getStorageSummary,
  parseBackupJson,
  restoreBackupPayload,
  type BackupPayload,
  type RestoreMode,
  type StorageSummary,
} from '../services/statsService';
import type { AppSettings } from '../types/vocabulary';

const SESSION_SIZE_OPTIONS = [10, 15, 20, 30, 50] as const;
const GAME_DURATION_OPTIONS = [30, 60, 90, 120] as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Restore backup state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(
    null,
  );
  const [pendingFileName, setPendingFileName] = useState<string>('');
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [isWorking, setIsWorking] = useState(false);

  // Reset confirmation state
  const [confirmAction, setConfirmAction] = useState<
    null | 'clear-logs' | 'clear-all'
  >(null);
  const [confirmInput, setConfirmInput] = useState('');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [loadedSettings, loadedStorage] = await Promise.all([
        getStudySettings(),
        getStorageSummary(),
      ]);
      setSettings(loadedSettings);
      setStorage(loadedStorage);
    } catch {
      setNotice({
        type: 'error',
        text: 'Không thể tải cấu hình và thông tin lưu trữ từ IndexedDB.',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showSuccess = (text: string) => {
    setNotice({ type: 'success', text });
  };

  const showError = (text: string) => {
    setNotice({ type: 'error', text });
  };

  const handleUpdateSetting = async (partial: Partial<AppSettings>) => {
    try {
      const updated = await saveStudySettings(partial);
      setSettings(updated);
      showSuccess('Đã lưu cài đặt vào IndexedDB.');
    } catch {
      showError('Không thể lưu cài đặt.');
    }
  };

  const handleExportBackup = async () => {
    setIsWorking(true);
    try {
      const payload = await buildBackupPayload();
      const jsonText = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = formatBackupFilename();
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showSuccess(
        `Đã xuất file sao lưu (${payload.vocabulary.length} từ, ${payload.decks.length} bộ từ, ${payload.reviewLogs.length} lượt ôn).`,
      );
    } catch {
      showError('Không thể xuất file JSON sao lưu.');
    } finally {
      setIsWorking(false);
    }
  };

  const handlePickBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      if (!parsed.valid || !parsed.payload) {
        setPendingBackup(null);
        showError(parsed.error ?? 'File sao lưu không hợp lệ.');
        return;
      }
      setPendingBackup(parsed.payload);
      setPendingFileName(file.name);
      setRestoreMode('merge');
    } catch {
      showError('Không thể đọc file được chọn.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setIsWorking(true);
    try {
      await restoreBackupPayload(pendingBackup, restoreMode);
      const modeLabel =
        restoreMode === 'merge' ? 'gộp dữ liệu' : 'ghi đè toàn bộ';
      setPendingBackup(null);
      setPendingFileName('');
      await loadData();
      showSuccess(
        `Đã khôi phục (${modeLabel}) thành công ${pendingBackup.vocabulary.length} từ vựng và ${pendingBackup.reviewLogs.length} lượt ôn tập.`,
      );
    } catch {
      showError('Khôi phục dữ liệu thất bại. Vui lòng kiểm tra lại file.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleExecuteReset = async () => {
    if (confirmAction === 'clear-all' && confirmInput.trim().toUpperCase() !== 'XOA') {
      return;
    }
    setIsWorking(true);
    try {
      if (confirmAction === 'clear-logs') {
        await clearReviewLogsOnly();
        showSuccess('Đã xóa toàn bộ nhật ký ôn tập (giữ nguyên kho từ vựng).');
      } else if (confirmAction === 'clear-all') {
        await clearAllAppData();
        showSuccess('Đã xóa sạch dữ liệu và đưa cài đặt về mặc định.');
      }
      setConfirmAction(null);
      setConfirmInput('');
      await loadData();
    } catch {
      showError('Không thể thực hiện thao tác xóa dữ liệu.');
    } finally {
      setIsWorking(false);
    }
  };

  if (isLoading || !settings) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang tải cài đặt từ IndexedDB...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
            <Settings className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-navy-900">
              Settings & Sao lưu dữ liệu
            </h2>
            <p className="text-xs text-slate-500">
              Tùy chỉnh trải nghiệm học tập, Backup / Restore JSON và quản lý
              IndexedDB cục bộ
            </p>
          </div>
        </div>
      </section>

      {notice && (
        <div
          className={[
            'flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-medium',
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800',
          ].join(' ')}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Study Preferences */}
      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div>
          <h3 className="text-sm font-bold text-navy-900">
            Tùy chỉnh học tập mặc định
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Thay đổi được tự động lưu và áp dụng ngay cho Flashcards, Game &
            Practice
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Sound toggle */}
          <button
            type="button"
            onClick={() =>
              void handleUpdateSetting({ soundEnabled: !settings.soundEnabled })
            }
            className={[
              'flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all',
              settings.soundEnabled
                ? 'border-blue-200 bg-blue-50/70'
                : 'border-slate-200 bg-slate-50/40',
            ].join(' ')}
          >
            <div className="flex items-center gap-3">
              <div
                className={[
                  'flex h-9 w-9 items-center justify-center rounded-xl',
                  settings.soundEnabled
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-500',
                ].join(' ')}
              >
                {settings.soundEnabled ? (
                  <Volume2 className="h-4.5 w-4.5" />
                ) : (
                  <VolumeX className="h-4.5 w-4.5" />
                )}
              </div>
              <div>
                <p className="text-xs font-bold text-navy-900">
                  Âm thanh & tự phát âm
                </p>
                <p className="text-[11px] text-slate-500">
                  {settings.soundEnabled ? 'Đang bật' : 'Đang tắt'}
                </p>
              </div>
            </div>
            <span
              className={[
                'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                settings.soundEnabled
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-200 text-slate-600',
              ].join(' ')}
            >
              {settings.soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Show Pinyin toggle */}
          <button
            type="button"
            onClick={() =>
              void handleUpdateSetting({ showPinyin: !settings.showPinyin })
            }
            className={[
              'flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all',
              settings.showPinyin
                ? 'border-blue-200 bg-blue-50/70'
                : 'border-slate-200 bg-slate-50/40',
            ].join(' ')}
          >
            <div className="flex items-center gap-3">
              <div
                className={[
                  'flex h-9 w-9 items-center justify-center rounded-xl',
                  settings.showPinyin
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-500',
                ].join(' ')}
              >
                {settings.showPinyin ? (
                  <Eye className="h-4.5 w-4.5" />
                ) : (
                  <EyeOff className="h-4.5 w-4.5" />
                )}
              </div>
              <div>
                <p className="text-xs font-bold text-navy-900">
                  Hiện Pinyin mặt trước thẻ
                </p>
                <p className="text-[11px] text-slate-500">
                  {settings.showPinyin
                    ? 'Hiển thị mặc định'
                    : 'Ẩn để luyện nhận diện chữ'}
                </p>
              </div>
            </div>
            <span
              className={[
                'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                settings.showPinyin
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-200 text-slate-600',
              ].join(' ')}
            >
              {settings.showPinyin ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">
              Số thẻ mặc định mỗi phiên Flashcards
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SESSION_SIZE_OPTIONS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() =>
                    void handleUpdateSetting({ wordsPerSession: count })
                  }
                  className={[
                    'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                    settings.wordsPerSession === count
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                  ].join(' ')}
                >
                  {count} thẻ
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-navy-900">
              Thời lượng mặc định Flying Knife Game
            </p>
            <div className="flex flex-wrap gap-1.5">
              {GAME_DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() =>
                    void handleUpdateSetting({ gameDurationSec: sec })
                  }
                  className={[
                    'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                    settings.gameDurationSec === sec
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                  ].join(' ')}
                >
                  {sec} giây
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Local Storage Summary & Backup / Restore */}
      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-navy-900">
              <Database className="h-4 w-4 text-blue-600" />
              Sao lưu & Phục hồi dữ liệu (JSON)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Dữ liệu chỉ nằm trên trình duyệt máy này — nên xuất file sao lưu
              định kỳ để không mất tiến độ
            </p>
          </div>
          {storage?.estimatedBytes !== null &&
            storage?.estimatedBytes !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                <HardDrive className="h-3.5 w-3.5" />
                Dung lượng: {formatBytes(storage.estimatedBytes)}
              </span>
            )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-center">
            <p className="text-xl font-bold text-navy-900">
              {storage?.vocabularyCount ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Từ vựng</p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-center">
            <p className="text-xl font-bold text-navy-900">
              {storage?.deckCount ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Bộ từ (Decks)</p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-center">
            <p className="text-xl font-bold text-navy-900">
              {storage?.reviewLogCount ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Lượt ôn tập</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Xuất file sao lưu (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handlePickBackupFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={isWorking}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            Nhập / Phục hồi từ file (.json)
          </button>
        </div>

        {/* Preview & Confirmation panel after picking JSON file */}
        {pendingBackup && (
          <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
            <div className="flex items-start gap-2.5">
              <FileJson className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
              <div className="text-xs text-slate-700">
                <p className="font-bold text-navy-900">
                  Sẵn sàng khôi phục: {pendingFileName}
                </p>
                <p className="mt-0.5">
                  Gồm <strong>{pendingBackup.vocabulary.length}</strong> từ
                  vựng, <strong>{pendingBackup.decks.length}</strong> bộ từ và{' '}
                  <strong>{pendingBackup.reviewLogs.length}</strong> lượt ôn tập
                  (xuất lúc{' '}
                  {new Date(pendingBackup.exportedAt).toLocaleString('vi-VN')}).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                />
                Gộp thêm (giữ từ hiện có, trùng ID sẽ cập nhật)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 font-medium text-rose-700">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === 'replace'}
                  onChange={() => setRestoreMode('replace')}
                />
                Ghi đè toàn bộ dữ liệu hiện tại
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isWorking}
                onClick={() => void handleConfirmRestore()}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Xác nhận khôi phục
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingBackup(null);
                  setPendingFileName('');
                }}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <section className="space-y-4 rounded-2xl border border-rose-200/80 bg-rose-50/30 p-5 sm:p-6">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-rose-800">
            <AlertTriangle className="h-4 w-4" />
            Vùng xóa dữ liệu an toàn
          </h3>
          <p className="mt-0.5 text-xs text-rose-700/80">
            Thao tác không thể hoàn tác nếu bạn chưa xuất file JSON sao lưu.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setConfirmAction('clear-logs');
              setConfirmInput('');
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Chỉ xóa nhật ký ôn tập
          </button>

          <button
            type="button"
            onClick={() => {
              setConfirmAction('clear-all');
              setConfirmInput('');
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Xóa toàn bộ dữ liệu app
          </button>
        </div>

        {confirmAction && (
          <div className="space-y-3 rounded-2xl border border-rose-300 bg-white p-4">
            <p className="text-xs font-semibold text-navy-900">
              {confirmAction === 'clear-logs'
                ? 'Xác nhận xóa toàn bộ lịch sử reviewLogs (Streak & biểu đồ sẽ về 0, kho từ vựng được giữ nguyên)?'
                : 'Cảnh báo: Thao tác này xóa sạch toàn bộ từ vựng, bộ từ và lịch sử học. Nhập chữ XOA vào ô bên dưới để xác nhận:'}
            </p>

            {confirmAction === 'clear-all' && (
              <input
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder="Nhập XOA để xác nhận"
                className="h-10 w-full max-w-xs rounded-xl border border-rose-300 px-3 text-xs font-semibold text-navy-900 focus:border-rose-500 focus:outline-none"
              />
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={
                  isWorking ||
                  (confirmAction === 'clear-all' &&
                    confirmInput.trim().toUpperCase() !== 'XOA')
                }
                onClick={() => void handleExecuteReset()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Xác nhận xóa
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmAction(null);
                  setConfirmInput('');
                }}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
            </div>
          </div>
        )}
      </section>

      {/* App Info Footer Card */}
      <section className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs text-slate-600 shadow-xs">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
        <div className="space-y-1">
          <p className="font-bold text-navy-900">
            HANZI MASTER · Kiến trúc 0đ Offline-first
          </p>
          <p>
            Chuẩn từ vựng: <strong>HSK 3.0</strong> (3 bậc / 9 cấp, tổng{' '}
            {HSK3_OFFICIAL_TOTAL.toLocaleString('vi-VN')} từ theo GF0025-2021).
            Lưu trữ bằng <strong>IndexedDB</strong> trên thiết bị cá nhân, phát
            âm bằng <strong>Web SpeechSynthesis API</strong>, không yêu cầu máy
            chủ.
          </p>
        </div>
      </section>
    </div>
  );
}