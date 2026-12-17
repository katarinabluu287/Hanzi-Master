import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import DashboardPage from './pages/DashboardPage';
import DictionaryPage from './pages/DictionaryPage';
import MyVocabularyPage from './pages/MyVocabularyPage';
import FlashcardsPage from './pages/FlashcardsPage';
import FlyingKnifeGamePage from './pages/FlyingKnifeGamePage';
import PracticePage from './pages/PracticePage';
import StatisticsPage from './pages/StatisticsPage';
import SettingsPage from './pages/SettingsPage';
import TranslatorPage from './pages/TranslatorPage';

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="dictionary" element={<DictionaryPage />} />
          <Route path="translator" element={<TranslatorPage />} />
          <Route path="vocabulary" element={<MyVocabularyPage />} />
          <Route path="flashcards" element={<FlashcardsPage />} />
          <Route path="game" element={<FlyingKnifeGamePage />} />
          <Route path="practice" element={<PracticePage />} />
          <Route path="statistics" element={<StatisticsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}