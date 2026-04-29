// ストブラリ — App ルーティング (refined-3 のルート定義を統合)
//
// ルート:
//   /              ダッシュボード
//   /library       書架 (タグフィルタ + 形式 + 状態 + 書籍/抜き書き 切替)
//   /capture       取り込み
//   /snippets/:id  抜き書き詳細
//   /books/:id     書籍ページ (6タブ)
//   /tags          タグ一覧
//   /tags/:tagId   タグ詳細
//   *              → /

import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard.jsx';
import Library from './pages/Library.jsx';
import Capture from './pages/Capture.jsx';
import SnippetDetail from './pages/SnippetDetail.jsx';
import Tags from './pages/Tags.jsx';
import TagDetail from './pages/TagDetail.jsx';
import BookPage from './pages/BookPage.jsx';
import Settings from './pages/Settings.jsx';

// ナビ表示は日本語、URL パスは英語のまま維持(ブックマーク互換)
const NAV = [
  { to: '/',         label: 'ダッシュボード' },
  { to: '/library',  label: '書架' },
  { to: '/capture',  label: '取り込み' },
  { to: '/tags',     label: 'タグ' },
  { to: '/settings', label: '設定' },
];

export default function App() {
  return (
    <div className="storablary-app">
      <header className="storablary-header">
        <div className="brand">
          ストブラリ
          <span className="brand-tagline"> — あなたの本棚を、創作の素材庫に</span>
        </div>
        <nav>
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="storablary-main">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/library" element={<Library />} />
          <Route path="/capture" element={<Capture />} />
          <Route path="/snippets/:id" element={<SnippetDetail />} />
          <Route path="/books/:id" element={<BookPage />} />
          <Route path="/tags" element={<Tags />} />
          <Route path="/tags/:tagId" element={<TagDetail />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
