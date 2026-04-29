// ストブラリ — 書架 (Library) v2
//
// 機能:
//   - 主軸を「書籍カード一覧」に
//   - <TagFilterBar> でタグ複数選択 (AND/OR) + 形式 + 読書ステータス + フリーテキスト
//   - 書籍タブ / 抜き書きタブ 切替
//   - 各書籍カードクリックで /books/:id へ
//   - URL クエリと同期(/library?tags=love,door&op=and&format=kindle)

import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema.js';
import {
  evaluateLibraryFilter,
  parseLibraryFilterQuery,
  buildLibraryFilterQuery,
} from '../lib/tagAggregation.js';
import { READ_STATUS_LABEL_JA, FORMAT_LABEL_JA } from '../lib/bookSummary.js';
import { buildAmazonCoverUrl } from '../lib/amazonUrl.js';
import TagFilterBar from '../components/TagFilterBar.jsx';
import SnippetCard from '../components/SnippetCard.jsx';

/**
 * refined-6 追加: 表紙画像表示の段階的フォールバック付きサブコンポーネント。
 * - 1次失敗: book.isbn / book.asin から Amazon URL を組み立てて差し替え
 * - 2次失敗: プレースホルダ表示
 *
 * placeholder と placeholderClass は呼び出し側で指定(Library / TagDetail で大小違うため)
 */
function CoverImage({ book, summary, alt, placeholder = '表紙未設定', placeholderClass = 'cover-placeholder-mini' }) {
  const initialUrl = summary?.cover_url || null;
  const [src, setSrc] = useState(initialUrl);
  const [failed, setFailed] = useState(false);

  // book / summary が変わったら再評価(リスト切替時)
  useEffect(() => {
    setSrc(summary?.cover_url || null);
    setFailed(false);
  }, [summary?.cover_url, book?.id]);

  if (!src || failed) {
    return <div className={placeholderClass}>{failed ? '表紙画像読込失敗' : placeholder}</div>;
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => {
        const fallback = buildAmazonCoverUrl({ isbn10: book?.isbn, asin: book?.asin });
        if (fallback && fallback !== src) {
          setSrc(fallback);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}

const VIEW_BOOKS = 'books';
const VIEW_SNIPPETS = 'snippets';

export default function Library() {
  const location = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState(VIEW_BOOKS);

  const initialFilters = useMemo(
    () => parseLibraryFilterQuery(location.search),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [filters, setFilters] = useState(initialFilters);

  useEffect(() => {
    const qs = buildLibraryFilterQuery(filters);
    const next = qs ? `?${qs}` : '';
    if (next !== location.search) {
      navigate({ pathname: location.pathname, search: next }, { replace: true });
    }
  }, [filters, location.pathname, location.search, navigate]);

  const books = useLiveQuery(
    () => db.books.orderBy('addedAt').reverse().toArray(),
    []
  );
  const summaries = useLiveQuery(() => db.bookSummaries.toArray(), []);
  const snippets = useLiveQuery(
    () => db.snippets.orderBy('capturedAt').reverse().toArray(),
    []
  );
  const allTags = useLiveQuery(() => db.tags.orderBy('name').toArray(), []);

  const bookMap = useMemo(() => {
    const m = new Map();
    (books || []).forEach((b) => m.set(b.id, b));
    return m;
  }, [books]);

  const filteredBooks = useMemo(() => {
    if (!books || !summaries) return [];
    return evaluateLibraryFilter({
      books,
      bookSummaries: summaries,
      filters,
    });
  }, [books, summaries, filters]);

  const filteredSnippets = useMemo(() => {
    if (!snippets) return [];
    const tags = filters.tags || [];
    const op = filters.tagOp || 'or';
    const q = (filters.query || '').trim().toLowerCase();
    return snippets.filter((s) => {
      if (tags.length > 0) {
        const own = s.tags || [];
        if (op === 'and') {
          if (!tags.every((t) => own.includes(t))) return false;
        } else if (!tags.some((t) => own.includes(t))) {
          return false;
        }
      }
      if (q) {
        const book = bookMap.get(s.bookId);
        const hay = [s.text, s.content, book?.title, book?.author]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snippets, filters, bookMap]);

  const totalBooks = books?.length || 0;
  const totalSnippets = snippets?.length || 0;
  const resultCount = view === VIEW_BOOKS ? filteredBooks.length : filteredSnippets.length;
  const totalCount = view === VIEW_BOOKS ? totalBooks : totalSnippets;

  return (
    <div className="library-page">
      <header className="library-header">
        <h1>書架</h1>
        <div className="library-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={view === VIEW_BOOKS}
            className={view === VIEW_BOOKS ? 'tab active' : 'tab'}
            onClick={() => setView(VIEW_BOOKS)}
          >
            書籍 {totalBooks}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === VIEW_SNIPPETS}
            className={view === VIEW_SNIPPETS ? 'tab active' : 'tab'}
            onClick={() => setView(VIEW_SNIPPETS)}
          >
            抜き書き {totalSnippets}
          </button>
        </div>
      </header>

      <TagFilterBar
        filters={filters}
        onChange={setFilters}
        allTags={allTags || []}
        resultCount={resultCount}
        totalCount={totalCount}
      />

      {view === VIEW_BOOKS ? (
        <BooksGrid items={filteredBooks} />
      ) : (
        <SnippetsList items={filteredSnippets} bookMap={bookMap} />
      )}
    </div>
  );
}

function BooksGrid({ items }) {
  if (items.length === 0) {
    return (
      <div className="empty">
        該当する書籍がありません。フィルタを外すか、
        <Link to="/capture">取り込み</Link>から書籍を追加してください。
      </div>
    );
  }
  return (
    <ul className="library-book-grid">
      {items.map(({ book, summary }) => (
        <li key={book.id} className="library-book-card">
          <Link to={`/books/${book.id}`} className="book-card-link">
            <div className="book-card-cover">
              <CoverImage book={book} summary={summary} alt={`${book.title} 表紙`} />
            </div>
            <div className="book-card-meta">
              <h3 className="book-card-title">{book.title || '(無題)'}</h3>
              <p className="book-card-author">{book.author || '著者不明'}</p>
              <div className="book-card-badges">
                <span className={`format-badge format-${book.format || 'paper'}`}>
                  {FORMAT_LABEL_JA[book.format || 'paper']}
                </span>
                <span className="status-badge">
                  {READ_STATUS_LABEL_JA[summary?.read_status || 'unread']}
                </span>
                {summary?.rating != null && (
                  <span className="rating-badge">
                    {'★'.repeat(summary.rating)}
                  </span>
                )}
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SnippetsList({ items, bookMap }) {
  if (items.length === 0) {
    return <div className="empty">該当する抜き書きがありません。</div>;
  }
  return (
    <div className="library-snippet-list">
      {items.map((s) => (
        <SnippetCard key={s.id} snippet={s} book={bookMap.get(s.bookId)} />
      ))}
    </div>
  );
}
