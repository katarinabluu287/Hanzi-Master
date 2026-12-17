import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  BookOpen,
  Languages,
  BookmarkCheck,
  Layers,
  Target,
  PenTool,
  BarChart3,
  Settings,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    description: 'Tổng quan tiến độ học tiếng Trung mỗi ngày',
  },
  {
    id: 'dictionary',
    label: 'Dictionary',
    path: '/dictionary',
    icon: BookOpen,
    description: 'Tra cứu chữ Hán, Pinyin, nghĩa và phát âm',
  },
  {
    id: 'translator',
    label: 'Dịch',
    path: '/translator',
    icon: Languages,
    description: 'Dịch câu và tra Hán tự',
  },
  {
    id: 'vocabulary',
    label: 'My Vocabulary',
    path: '/vocabulary',
    icon: BookmarkCheck,
    description: 'Kho từ vựng cá nhân lưu trữ trên thiết bị',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    path: '/flashcards',
    icon: Layers,
    description: 'Ôn tập chủ động bằng thẻ lật thông minh',
  },
  {
    id: 'game',
    label: 'Flying Knife Game',
    path: '/game',
    icon: Target,
    description: 'Luyện phản xạ mặt chữ qua trò chơi tương tác',
  },
  {
    id: 'practice',
    label: 'Practice',
    path: '/practice',
    icon: PenTool,
    description: 'Bài tập tổng hợp nghe, dịch và điền từ',
  },
  {
    id: 'statistics',
    label: 'Statistics',
    path: '/statistics',
    icon: BarChart3,
    description: 'Phân tích hiệu suất và lịch sử ghi nhớ',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Tùy chỉnh giao diện và sao lưu dữ liệu JSON',
  },
];