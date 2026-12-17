import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  RefreshCw,
  Target,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import { formatHskLabel, getHskBadgeClass } from '../constants/hsk3';
import { getAllWords } from '../services/vocabularyService';
import { speakChinese } from '../services/speechService';
import {
  HSK3_OFFICIAL_TOTAL,
  computeLearningStatistics,
  getAllReviewLogs,
  type StatsRange,
} from '../services/statsService';
import type { ReviewLog, VocabularyWord } from '../types/vocabulary';

const RANGE_OPTIONS: { id: StatsRange; label: string }[] = [
  { id: 'day', label: '7 ngày' },
  { id: 'week', label: '8 tuần' },
  { id: 'month', label: '6 tháng' },
];

function formatStudyDuration(seconds: number): string {
  if (seconds <= 0) return '0 phút';
  if (seconds < 60) return `${seconds} giây`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins} phút`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}g ${remMins}p` : `${hours} giờ`;
}

export default function StatisticsPage() {
  const navigate = useNavigate();

  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [logs, setLogs] = useState<ReviewLog[]>([]);
  const [range, setRange] = useState<StatsRange>('day');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [loadedWords, loadedLogs] = await Promise.all([
        getAllWords(),
        getAllReviewLogs(),
      ]);
      setWords(loadedWords);
      setLogs(loadedLogs);
    } catch {
      setError('Không thể đọc dữ liệu thống kê từ IndexedDB.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const stats = useMemo(
    () => computeLearningStatistics(words, logs, range),
    [words, logs, range],
  );

  const nonZeroStatusData = useMemo(
    () => stats.statusBreakdown.filter((item) => item.value > 0),
    [stats.statusBreakdown],
  );

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang tổng hợp dữ liệu học tập từ IndexedDB...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700">
        {error}
      </div>
    );
  }

  const totalProgressPct = (
    (stats.rememberedWords / HSK3_OFFICIAL_TOTAL) *
    100
  ).toFixed(2);

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-navy-900">
              Statistics & Tiến độ HSK 3.0
            </h2>
            <p className="text-xs text-slate-500">
              Toàn bộ biểu đồ đọc trực tiếp từ IndexedDB · Chuẩn{' '}
              {HSK3_OFFICIAL_TOTAL.toLocaleString('vi-VN')} từ (9 cấp)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới dữ liệu
        </button>
      </section>

      {/* Top 4 KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Đã ghi nhớ / HSK 3.0
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-navy-900">
            {stats.rememberedWords}{' '}
            <span className="text-xs font-medium text-slate-400">
              / {stats.totalWords} từ đã lưu
            </span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-emerald-700">
            {totalProgressPct}% lộ trình 11.092 từ
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Chuỗi ngày học (Streak)
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Flame className="h-4.5 w-4.5" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-navy-900">
            {stats.currentStreak} ngày
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Kỷ lục dài nhất:{' '}
            <strong className="text-navy-900">
              {stats.longestStreak} ngày
            </strong>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Tỷ lệ trả lời đúng
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Target className="h-4.5 w-4.5" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-navy-900">
            {stats.overallAccuracy}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Tổng {stats.totalReviews} lượt (hôm nay: {stats.todayReviews})
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Tổng thời gian học
            </p>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-navy-900">
              <Clock className="h-4.5 w-4.5" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-navy-900">
            {formatStudyDuration(stats.totalStudySeconds)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Đang chờ ôn hôm nay:{' '}
            <strong className="text-blue-700">{stats.dueTodayWords} từ</strong>
          </p>
        </div>
      </section>

      {/* Activity Chart & Status Donut */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <TrendingUp className="h-4 w-4 text-blue-600" />
                Lịch sử ôn tập (Đúng / Sai)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Số lượt học qua Flashcards, Flying Knife Game và Practice
              </p>
            </div>

            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={[
                    'rounded-lg px-3 py-1 text-xs font-semibold transition-colors',
                    range === opt.id
                      ? 'bg-navy-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-navy-900',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {logs.length === 0 ? (
            <div className="flex h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center">
              <Layers className="h-8 w-8 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-navy-900">
                Chưa có nhật ký ôn tập nào
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Hãy hoàn thành 1 lượt Flashcards, Game hoặc Practice để xem biểu
                đồ hoạt động.
              </p>
              <button
                type="button"
                onClick={() => navigate('/flashcards')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                Học Flashcards ngay
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.series}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="correct"
                    name="Trả lời đúng"
                    stackId="a"
                    fill="#10b981"
                    radius={[0, 0, 4, 4]}
                  />
                  <Bar
                    dataKey="wrong"
                    name="Trả lời sai"
                    stackId="a"
                    fill="#f43f5e"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Status Breakdown Pie */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-navy-900">
            Phân bố trạng thái từ
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Tính trên tổng {stats.totalWords} từ đã lưu
          </p>

          {stats.totalWords === 0 ? (
            <div className="mt-4 flex h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center">
              <BookOpen className="h-7 w-7 text-slate-300" />
              <p className="mt-2 text-xs font-semibold text-navy-900">
                Kho từ đang trống
              </p>
              <button
                type="button"
                onClick={() => navigate('/dictionary')}
                className="mt-3 rounded-xl bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                Mở Dictionary
              </button>
            </div>
          ) : (
            <>
              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={nonZeroStatusData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={3}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                {stats.statusBreakdown.map((item) => (
                  <div
                    key={item.status}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.fill }}
                      />
                      {item.name}
                    </span>
                    <span className="font-bold text-navy-900">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* HSK 3.0 Stage Progress Cards */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-navy-900">
            Tiến độ 3 bậc HSK 3.0
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            So sánh số từ đã lưu và đã nhớ với chỉ tiêu chính thức (GF0025-2021)
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {stats.stageProgress.map((stage) => (
            <div
              key={stage.stageId}
              className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-navy-900">
                    {stage.label}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {stage.levelsText} ·{' '}
                    {stage.officialTotal.toLocaleString('vi-VN')} từ
                  </p>
                </div>
                <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-2xs">
                  {stage.rememberedPct}% nhớ
                </span>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                <div className="relative h-full w-full">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-blue-300/70 transition-all"
                    style={{ width: `${stage.savedPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${stage.rememberedPct}%` }}
                  />
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  Đã lưu:{' '}
                  <strong className="text-navy-900">{stage.savedCount}</strong>
                </span>
                <span>
                  Đã nhớ:{' '}
                  <strong className="text-emerald-700">
                    {stage.rememberedCount}
                  </strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* HSK 1-9 Bar Chart & Study Mode Breakdown */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-2">
          <h3 className="text-sm font-bold text-navy-900">
            Phân bố từ vựng theo từng cấp HSK 1–9
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            So sánh tổng số từ đã lưu và số từ đạt trạng thái Đã nhớ (chu kỳ ≥ 6
            ngày)
          </p>

          <div className="mt-4 h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.levelStats}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#e2e8f0"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="saved"
                  name="Đã lưu"
                  fill="#0f172a"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="remembered"
                  name="Đã nhớ"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-navy-900">
            Hiệu quả theo chế độ học
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Tổng hợp trực tiếp từ bảng reviewLogs
          </p>

          <div className="mt-4 space-y-3">
            {stats.modeBreakdown.map((item) => (
              <div
                key={item.mode}
                className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-navy-900">
                    {item.label}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-blue-700 shadow-2xs">
                    {item.accuracy}% đúng
                  </span>
                </div>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${item.accuracy}%` }}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{item.total} lượt ôn</span>
                  <span>
                    {item.correct} đúng · {item.wrong} sai
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Weak words section */}
      {stats.weakWords.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                Top từ hay sai nhất ({stats.weakWords.length} từ)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Ưu tiên ôn lại bằng Flashcards chế độ "Từ yếu / hay sai"
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/flashcards')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              Ôn ngay
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stats.weakWords.map(({ word, accuracy, attempts }) => (
              <div
                key={word.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-rose-100 bg-rose-50/40 p-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xl font-bold text-navy-900">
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
                  <p className="mt-0.5 truncate text-xs text-slate-600">
                    {word.meaning}
                  </p>
                  <p className="mt-1.5 text-[11px] font-medium text-rose-700">
                    Sai {word.wrongCount}/{attempts} lượt ({accuracy}% đúng)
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
    </div>
  );
}