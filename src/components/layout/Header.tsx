import { useState, useRef, useEffect, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, Bell, Menu, User, Sparkles, Database, X } from 'lucide-react';
import { NAV_ITEMS } from '../../types/navigation';

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export default function Header({ onOpenMobileMenu }: HeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenu, setOpenMenu] = useState<'notifications' | 'profile' | null>(
    null,
  );
  const dropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const currentNav =
    NAV_ITEMS.find((item) => item.path === location.pathname) ?? NAV_ITEMS[0];

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (location.pathname === '/dictionary') {
      const q = new URLSearchParams(location.search).get('q') ?? '';
      setSearchQuery(q);
    }
  }, [location.pathname, location.search]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      navigate('/dictionary');
      return;
    }
    navigate(`/dictionary?q=${encodeURIComponent(trimmed)}`);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    if (location.pathname === '/dictionary') {
      navigate('/dictionary');
    }
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      {/* Left: Mobile Menu Trigger + Page Title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu điều hướng"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden min-w-0 sm:block">
          <h1 className="truncate text-base font-bold text-navy-900">
            {currentNav.label}
          </h1>
          <p className="truncate text-xs text-slate-500">
            {currentNav.description}
          </p>
        </div>
      </div>

      {/* Center / Right: Search + Notifications + Profile */}
      <div className="flex flex-1 items-center justify-end gap-2.5 sm:gap-3.5">
        <form
          onSubmit={handleSearchSubmit}
          className="relative w-full max-w-xs sm:max-w-sm"
        >
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm chữ Hán, Pinyin hoặc nghĩa... (Enter)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/80 pr-9 pl-10 text-sm text-slate-800 placeholder:text-slate-400 transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-navy-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        <div ref={dropdownRef} className="relative flex items-center gap-2">
          {/* Notifications Button */}
          <button
            type="button"
            onClick={() =>
              setOpenMenu(openMenu === 'notifications' ? null : 'notifications')
            }
            aria-label="Thông báo học tập"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700"
          >
            <Bell className="h-[18px] w-[18px]" />
            <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-blue-600 ring-2 ring-white" />
          </button>

          {/* Profile Button */}
          <button
            type="button"
            onClick={() =>
              setOpenMenu(openMenu === 'profile' ? null : 'profile')
            }
            aria-label="Hồ sơ học viên"
            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-1.5 transition-colors hover:border-blue-200 hover:bg-blue-50/50"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-900 text-xs font-bold text-white">
              HM
            </div>
            <div className="hidden text-left md:block">
              <p className="text-xs font-semibold leading-none text-navy-900">
                La Nhữ Quốc Khánh
              </p>
              <p className="mt-0.5 text-[11px] leading-none text-slate-500">
                Thành thạo tiếng Trung
              </p>
            </div>
          </button>

          {/* Notifications Dropdown */}
          {openMenu === 'notifications' && (
            <div className="absolute top-12 right-0 z-40 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/10">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-sm font-semibold text-navy-900">
                  Thông báo học tập
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  Mới
                </span>
              </div>
              <div className="mt-3 flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-navy-900">
                    Chào mừng đến với HANZI MASTER
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Giao diện đã sẵn sàng. Nhắc nhở lịch ôn tập hàng ngày sẽ
                    xuất hiện tại đây khi bạn kết nối kho từ IndexedDB.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Profile Dropdown */}
          {openMenu === 'profile' && (
            <div className="absolute top-12 right-0 z-40 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/10">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    La Nhữ Quốc Khánh
                  </p>
                  <p className="text-xs text-slate-500">
                     罗汝囯庆
                  </p>
                </div>
              </div>

              <div className="mt-3 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <Database className="h-4 w-4 text-blue-600" />
                  <span>Lưu trữ: IndexedDB (cục bộ)</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    navigate('/settings');
                  }}
                  className="w-full rounded-xl bg-navy-900 px-3 py-2 text-center font-semibold text-white transition-colors hover:bg-navy-800"
                >
                  Đi tới Cài đặt & Sao lưu
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}