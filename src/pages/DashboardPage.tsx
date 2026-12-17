import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookMarked,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  BookOpen,
  Target,
  ArrowRight,
  Sparkles,
  TrendingUp,
  CalendarDays,
  GraduationCap,
  Volume2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  HSK3_STAGES,
  HSK3_TOTAL_WORDS,
  formatHskLabel,
  getHskBadgeClass,
} from '../constants/hsk3';
import { getDashboardStats } from '../services/vocabularyService';
import { speakChinese } from '../services/speechService';
import {
  WORD_STATUS_META,
  type DashboardStats,
  type HskStageId,
  type HskStageProgress,
  type WeeklyActivityPoint,
} from '../types/vocabulary';

const EMPTY_HSK_STAGES: HskStageProgress[] = HSK3_STAGES.map((stage) => ({
  id: stage.id,
  tabLabel: stage.tabLabel,
  title: stage.title,
  tip: stage.tip,
  bands: stage.bands.map((band) => ({
    id: band.id,
    level: band.level,
    subtitle: band.subtitle,
    levels: band.levels,
    saved: 0,
    remembered: 0,
    target: band.target,
  })),
  subCounts: stage.subLevels.map((sub) => ({
    level: sub.level,
    label: sub.label,
    desc: sub.desc,
    count: 0,
  })),
}));

const DEFAULT_WEEKLY_ACTIVITY: WeeklyActivityPoint[] = [
  { day: 'T2', dateKey: 'mon', words: 0 },
  { day: 'T3', dateKey: 'tue', words: 0 },
  { day: 'T4', dateKey: 'wed', words: 0 },
  { day: 'T5', dateKey: 'thu', words: 0 },
  { day: 'T6', dateKey: 'fri', words: 0 },
  { day: 'T7', dateKey: 'sat', words: 0 },
  { day: 'CN', dateKey: 'sun', words: 0 },
];

const EMPTY_STATS: DashboardStats = {
  totalWords: 0,
  rememberedWords: 0,
  dueTodayCount: 0,
  streakDays: 0,
  hskStages: EMPTY_HSK_STAGES,
  weeklyActivity: DEFAULT_WEEKLY_ACTIVITY,
  dueWords: [],
};

const QUICK_ACTIONS = [
  {
    id: 'flashcards',
    title: 'Flashcards',
    subtitle: 'Lật thẻ 3D & đánh giá mức độ nhớ theo lịch ôn tập',
    path: '/flashcards',
    icon: Layers,
    accent: 'from-navy-900 to-navy-800 text-white',
    badge: 'Ôn tập chính',
  },
  {
    id: 'dictionary',
    title: 'Dictionary',
    subtitle: 'Tra chữ Hán, Pinyin, nghĩa tiếng Việt và nghe phát âm',
    path: '/dictionary',
    icon: BookOpen,
    accent: 'from-blue-600 to-blue-700 text-white',
    badge: 'Tra cứu nhanh',
  },
  {
    id: 'game',
    title: 'Flying Knife Game',
    subtitle: 'Luyện phản xạ chọn mặt chữ nhanh theo phong cách arcade',
    path: '/game',
    icon: Target,
    accent: 'from-sky-600 to-blue-700 text-white',
    badge: 'Tương tác',
  },
];

export default function DashboardPage() {
  const navigate = useNavigate();
  const [activeStage, setActiveStage] = useState<HskStageId>('elementary');
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadStats() {
      try {
        const result = await getDashboardStats();
        if (isMounted) {
          setStats(result);
          setLoadError(null);
        }
      } catch {
        if (isMounted) {
          setLoadError('Không thể đọc dữ liệu thống kê từ IndexedDB.');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadStats();
    return () => {
      isMounted = false;
    };
  }, []);

  const statCards = [
    {
      id: 'saved',
      label: 'Tổng từ đã lưu',
      value: stats.totalWords.toLocaleString('vi-VN'),
      unit: 'từ',
      hint: 'Lưu trữ trong IndexedDB',
      icon: BookMarked,
      iconBg: 'bg-blue-50 text-blue-700',
    },
    {
      id: 'mastered',
      label: 'Từ đã ghi nhớ',
      value: stats.rememberedWords.toLocaleString('vi-VN'),
      unit: 'từ',
      hint: 'Đạt trạng thái Remembered',
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'review',
      label: 'Cần ôn tập hôm nay',
      value: stats.dueTodayCount.toLocaleString('vi-VN'),
      unit: 'từ',
      hint: 'Theo lịch Spaced Repetition',
      icon: Clock,
      iconBg: 'bg-amber-50 text-amber-700',
    },
    {
      id: 'streak',
      label: 'Chuỗi ngày học',
      value: stats.streakDays.toLocaleString('vi-VN'),
      unit: 'ngày',
      hint: 'Duy trì mỗi ngày để giữ nhịp',
      icon: Flame,
      iconBg: 'bg-sky-50 text-sky-700',
    },
  ];

  const currentStage =
    stats.hskStages.find((stage) => stage.id === activeStage) ??
    stats.hskStages[0];

  const totalSavedInHsk3 = stats.hskStages
    .flatMap((s) => s.bands)
    .reduce((sum, item) => sum + item.saved, 0);

  const totalRememberedInHsk3 = stats.hskStages
    .flatMap((s) => s.bands)
    .reduce((sum, item) => sum + item.remembered, 0);

  const totalPercent = Math.min(
    100,
    Math.round((totalRememberedInHsk3 / HSK3_TOTAL_WORDS) * 100),
  );

  const maxWeeklyWords = Math.max(
    10,
    ...stats.weeklyActivity.map((item) => item.words),
  );

  return (
    <div className="space-y-6 pb-8">
      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {loadError}
        </div>
      )}

      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-navy-800 to-blue-900 p-6 text-white shadow-lg shadow-navy-950/15 sm:p-7">
        <div className="pointer-events-none absolute -top-16 -right-12 h-52 w-52 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-44 w-44 rounded-full bg-sky-400/15 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <Sparkles className="h-3.5 w-3.5 text-sky-300" />
              <span>Không gian học tiếng Trung cá nhân · Chuẩn HSK 3.0</span>
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              Chào mừng Quốc Khánh trở lại, bắt đầu phiên học hôm nay nhé!
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-blue-100/85">
              Theo dõi tiến độ HSK 1–9, ôn tập từ vựng đến hạn và rèn phản xạ
              mặt chữ.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/flashcards')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-900 shadow-sm transition-colors hover:bg-blue-50"
            >
              <Layers className="h-4 w-4 text-blue-600" />
              Học Flashcards
            </button>
            <button
              type="button"
              onClick={() => navigate('/vocabulary')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20"
            >
              <BookMarked className="h-4 w-4" />
              Quản lý kho từ
            </button>
          </div>
        </div>
      </section>

      {/* Stat Cards */}
      <section
        aria-label="Thống kê tổng quan"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {statCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: index * 0.04 }}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-shadow hover:shadow-md hover:shadow-slate-900/5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    {card.label}
                  </p>
                  <div className="mt-2.5 flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold tracking-tight text-navy-900">
                      {isLoading ? '—' : card.value}
                    </span>
                    <span className="text-sm font-medium text-slate-500">
                      {card.unit}
                    </span>
                  </div>
                </div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.iconBg}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">{card.hint}</p>
            </motion.div>
          );
        })}
      </section>

      {/* Quick Access Actions */}
      <section aria-label="Truy cập nhanh">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-navy-900">Truy cập nhanh</h3>
          <span className="text-xs font-medium text-slate-500">
            3 chế độ luyện tập cốt lõi
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => navigate(action.path)}
                className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br ${action.accent} p-5 text-left shadow-sm transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-lg`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs">
                    <Icon className="h-5 w-5 text-white" />
                  </div>
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/95">
                    {action.badge}
                  </span>
                </div>

                <h4 className="mt-4 text-lg font-bold text-white">
                  {action.title}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-blue-100/90">
                  {action.subtitle}
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <span>Mở ngay</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Analytics Grid: Activity Chart + HSK 3.0 Progress */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Learning Activity Chart */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <TrendingUp className="h-[18px] w-[18px]" />
              </div>
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  Biểu đồ hoạt động học tập
                </h3>
                <p className="text-xs text-slate-500">
                  Số lượt ôn tập từ vựng trong 7 ngày gần nhất
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
              <CalendarDays className="h-3.5 w-3.5 text-blue-600" />
              Tuần này
            </span>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.weeklyActivity}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#e2e8f0"
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                />
                <YAxis
                  domain={[0, maxWeeklyWords]}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: '#eff6ff' }}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.1)',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="words"
                  name="Lượt ôn tập"
                  fill="#2563eb"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <p className="mt-3 text-center text-xs text-slate-500">
            Dữ liệu được đồng bộ trực tiếp từ nhật ký học tập (reviewLogs) trong
            IndexedDB.
          </p>
        </div>

        {/* Chinese Learning Progress (HSK 3.0: Levels 1-9) */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-white">
                  <GraduationCap className="h-[18px] w-[18px]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-navy-900">
                    Tiến độ học tiếng Trung
                  </h3>
                  <p className="text-xs text-slate-500">
                    Lộ trình HSK 1–9 (chuẩn HSK 3.0)
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                HSK 3.0
              </span>
            </div>

            {/* 3-Stage Tabs */}
            <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {stats.hskStages.map((stage) => {
                const isActive = stage.id === activeStage;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setActiveStage(stage.id)}
                    className={[
                      'rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all',
                      isActive
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-500 hover:text-navy-900',
                    ].join(' ')}
                  >
                    {stage.tabLabel}
                  </button>
                );
              })}
            </div>

            {/* Stage Progress Bars */}
            <div className="mt-5 space-y-4">
              {currentStage.bands.map((item) => {
                const rememberedPct = Math.min(
                  100,
                  Math.round((item.remembered / item.target) * 100),
                );
                const savedPct = Math.min(
                  100,
                  Math.round((item.saved / item.target) * 100),
                );
                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <div>
                        <span className="font-bold text-navy-900">
                          {item.level}
                        </span>
                        <span className="ml-1.5 text-[11px] text-slate-400">
                          {item.subtitle}
                        </span>
                      </div>
                      <span className="shrink-0 font-medium text-slate-500">
                        {item.remembered.toLocaleString('vi-VN')} /{' '}
                        {item.target.toLocaleString('vi-VN')} ({rememberedPct}%)
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-blue-200 transition-all duration-300"
                        style={{ width: `${savedPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-navy-900 to-blue-600 transition-all duration-300"
                        style={{ width: `${rememberedPct}%` }}
                      />
                    </div>
                    {item.saved > item.remembered && (
                      <p className="text-[11px] text-slate-400">
                        Đã lưu {item.saved.toLocaleString('vi-VN')} từ (thanh
                        xanh nhạt) · Đã nhớ{' '}
                        {item.remembered.toLocaleString('vi-VN')} từ
                      </p>
                    )}
                  </div>
                );
              })}

              {currentStage.subCounts.length > 0 && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {currentStage.subCounts.map((sub) => (
                    <div
                      key={sub.level}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-center"
                    >
                      <p className="text-xs font-bold text-navy-900">
                        {sub.label}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {sub.count > 0 ? `${sub.count} từ đã lưu` : sub.desc}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2 text-xs">
              <span className="font-semibold text-slate-600">
                Tổng HSK 1–9
              </span>
              <span className="font-bold text-navy-900">
                {totalRememberedInHsk3.toLocaleString('vi-VN')} /{' '}
                {HSK3_TOTAL_WORDS.toLocaleString('vi-VN')} ({totalPercent}%)
                {totalSavedInHsk3 > 0
                  ? ` · ${totalSavedInHsk3} đã lưu`
                  : ''}
              </span>
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5">
              <p className="text-xs font-semibold text-navy-900">
                {currentStage.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {currentStage.tip}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Vocabulary Due for Review */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              Từ vựng cần ôn tập hôm nay
              {stats.dueTodayCount > 0 && (
                <span className="ml-2 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                  {stats.dueTodayCount} từ
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500">
              Lấy trực tiếp các từ mới hoặc đến hạn ôn tập từ My Vocabulary
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/vocabulary')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-900 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          >
            Xem kho từ
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Đang tải danh sách từ cần ôn tập...
          </div>
        ) : stats.dueWords.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
              <Clock className="h-7 w-7" />
            </div>
            <h4 className="mt-4 text-sm font-bold text-navy-900">
              {stats.totalWords === 0
                ? 'Chưa có từ vựng nào cần ôn tập'
                : 'Tuyệt vời! Bạn đã hoàn thành các từ đến hạn hôm nay'}
            </h4>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
              {stats.totalWords === 0
                ? 'Hãy thêm từ tiếng Trung đầu tiên trong My Vocabulary (chuẩn HSK 3.0) để bắt đầu theo dõi lịch ôn tập tại đây.'
                : 'Bạn có thể thêm từ mới hoặc luyện phản xạ thêm trong Flying Knife Game.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/vocabulary')}
                className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
              >
                <BookMarked className="h-4 w-4" />
                Mở My Vocabulary
              </button>
              <button
                type="button"
                onClick={() => navigate('/dictionary')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                <BookOpen className="h-4 w-4" />
                Mở Dictionary
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stats.dueWords.map((word) => {
              const statusMeta = WORD_STATUS_META[word.status];
              return (
                <div
                  key={word.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 transition-colors hover:border-blue-200 hover:bg-blue-50/30"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xl font-bold text-navy-900">
                          {word.simplified}
                        </p>
                        <p className="text-xs font-semibold text-blue-600">
                          {word.pinyin}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakChinese(word.simplified)}
                        aria-label={`Phát âm ${word.simplified}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-2 text-xs font-medium text-slate-700">
                      {word.meaning}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getHskBadgeClass(word.hskLevel)}`}
                    >
                      {formatHskLabel(word.hskLevel)}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}