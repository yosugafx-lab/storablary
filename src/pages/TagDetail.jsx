// ストブラリ — タグ詳細画面 /tags/:tagId(refined-3 から昇格)
//
// 役割:
//   - 1つのタグに紐づく書籍(BookSummary)と抜き書き(Snippet)を一覧表示
//   - 並び替え: 追加日新しい順 / 評価高い順 / タイトル昇順
//   - 各行から /books/:id / /snippets/:id へ遷移
//
// URL パラメータ:
//   - :tagId は tags.id または tags.name(両対応)

import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { db } from '../db/schema.js';
import { findItemsForTag } from '../lib/tagAggregation.js';
import { getTagLabelJa, KIND_LABELS_JA } from '../db/defaults.js';
import { READ_STATUS_LABEL_JA, FORMAT_LABEL_JA } from '../lib/bookSummary.js';
import { buildAmazonCoverUrl } from '../lib/amazonUrl.js';
import SnippetCard from '../components/SnippetCard.jsx';

/**
 * refined-6: 表紙画像 段階的フォールバック表示。
 * 1次失敗 → Amazon URL に差し替え / 2次失敗 → プレースホルダ。
 */
function CoverImage({ book, summary, alt, placeholder = '表紙', placeholderClass = 'cover-placeholder-mini' }) {
  const [src, setSrc] = useState(summary?.cover_url || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(summary?.cover_url || null);
    setFailed(false);
  }, [summary?.cover_url, book?.id]);

  if (!src || failed) {
    return <div className={placeholderClass}>{failed ? '読込失敗' : placeholder}</div>;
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

const SORT_OPTIONS = [
  { value: 'recent', label: '追加日 新しい順' },
  { value: 'rating', label: '評価 高い順' },
  { value: 'title',  label: 'タイトル 昇順' },
];

export default function TagDetail() {
  const { tagId } = useParams();
  const [tag, setTag] = useState(null);
  const [parentTag, setParentTag] = useState(null);
  const [books, setBooks] = useState([]);
  const [snippets, setSnippets] = useState([]);
  const [bookMap, setBookMap] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState('recent');
  const [view, setView] = useState('books');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let target = await db.tags.get(tagId);
      if (!target) {
        target = await db.tags.where('name').equals(tagId).first();
      }
      if (!target) {
        if (!cancelled) {
          setTag(null);
          setLoading(false);
        }
        return;
      }

      const allSummaries = await db.bookSummaries.toArray();
      const allSnippets = await db.snippets.toArray();
      const allBooks = await db.books.toArray();

      const matched = findItemsForTag({
        tagName: target.name,
        bookSummaries: allSummaries,
        snippets: allSnippets,
      });

      const bm = new Map();
      for (const b of allBooks) bm.set(b.id, b);

      let parent = null;
      if (target.parentId) {
        parent = await db.tags.get(target.parentId);
      }

      if (cancelled) return;
      setTag(target);
      setParentTag(parent);
      setBooks(matched.books);
      setSnippets(matched.snippets);
      setBookMap(bm);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [tagId]);

  const enrichedBooks = useMemo(() => {
    return books
      .map((s) => {
        const book = bookMap.get(s.bookId);
        if (!book) return null;
        return { summary: s, book };
      })
      .filter(Boolean);
  }, [books, bookMap]);

  const sortedBooks = useMemo(() => {
    const arr = [...enrichedBooks];
    if (sort === 'rating') {
      arr.sort((a, b) => (b.summary.rating || 0) - (a.summary.rating || 0));
    } else if (sort === 'title') {
      arr.sort((a, b) => (a.book.title || '').localeCompare(b.book.title || '', 'ja'));
    } else {
      arr.sort((a, b) => {
        const aT = a.book.addedAt || a.summary.created_at || '';
        const bT = b.book.addedAt || b.summary.created_at || '';
        return bT.localeCompare(aT);
      });
    }
    return arr;
  }, [enrichedBooks, sort]);

  const sortedSnippets = useMemo(() => {
    const arr = [...snippets];
    if (sort === 'title') {
      arr.sort((a, b) => {
        const at = bookMap.get(a.bookId)?.title || '';
        const bt = bookMap.get(b.bookId)?.title || '';
        return at.localeCompare(bt, 'ja');
      });
    } else {
      arr.sort((a, b) => {
        const aT = a.capturedAt || a.createdAt || '';
        const bT = b.capturedAt || b.createdAt || '';
        return bT.localeCompare(aT);
      });
    }
    return arr;
  }, [snippets, sort, bookMap]);

  if (loading) return <div className="empty">読み込み中...</div>;
  if (!tag) {
    return (
      <div>
        <h1>タグが見つかりません</h1>
        <p>
          指定されたタグ「{tagId}」は存在しません。
          <Link to="/tags">タグ一覧</Link> へ戻る
        </p>
      </div>
    );
  }

  const totalCount = enrichedBooks.length + snippets.length;
  const kindLabel = KIND_LABELS_JA[tag.kind] || tag.kind;

  return (
    <div className="tag-detail">
      <header className="tag-detail-header">
        <div className="tag-detail-title-row">
          <h1 className="tag-detail-title">#{getTagLabelJa(tag)}</h1>
          <span className={`tag-kind-badge tag-kind-${tag.kind}`}>{kindLabel}</span>
          {parentTag && (
            <span className="tag-parent">
              親タグ: <Link to={`/tags/${parentTag.id || parentTag.name}`}>
                #{getTagLabelJa(parentTag)}
              </Link>
            </span>
          )}
        </div>
        <p className="tag-detail-meta">
          このタグが付いた書籍 <strong>{enrichedBooks.length}</strong> 件 ・
          抜き書き <strong>{snippets.length}</strong> 件 (合計 {totalCount} 件)
          ・ 内部 name: <code>{tag.name}</code>
        </p>
      </header>

      <div className="tag-detail-controls">
        <div className="tag-detail-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'books'}
            className={view === 'books' ? 'tab active' : 'tab'}
            onClick={() => setView('books')}
          >
            書籍 {enrichedBooks.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'snippets'}
            className={view === 'snippets' ? 'tab active' : 'tab'}
            onClick={() => setView('snippets')}
          >
            抜き書き {snippets.length}
          </button>
        </div>

        <div className="tag-detail-sort">
          <label>
            並び替え:
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {view === 'books' ? (
        <BooksList items={sortedBooks} />
      ) : (
        <SnippetsList items={sortedSnippets} bookMap={bookMap} />
      )}

      <footer className="tag-detail-footer">
        <Link to="/tags" className="back-link">← タグ一覧に戻る</Link>
      </footer>
    </div>
  );
}

function BooksList({ items }) {
  if (items.length === 0) {
    return <div className="empty">このタグが付いた書籍はまだありません。</div>;
  }
  return (
    <ul className="tag-detail-book-list">
      {items.map(({ book, summary }) => (
        <li key={book.id} className="tag-detail-book-row">
          <Link to={`/books/${book.id}`} className="book-row-link">
            <div className="book-row-cover">
              <CoverImage book={book} summary={summary} alt={`${book.title} 表紙`} />
            </div>
            <div className="book-row-meta">
              <h3 className="book-row-title">{book.title || '(無題)'}</h3>
              <p className="book-row-author">{book.author || '著者不明'}</p>
              <div className="book-row-tags">
                <span className={`format-badge format-${book.format || 'paper'}`}>
                  {FORMAT_LABEL_JA[book.format || 'paper']}
                </span>
                <span className="status-badge">
                  {READ_STATUS_LABEL_JA[summary.read_status] || '未読'}
                </span>
                {summary.rating && (
                  <span className="rating-badge">
                    {'★'.repeat(summary.rating)}{'☆'.repeat(5 - summary.rating)}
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
    return <div className="empty">このタグが付いた抜き書きはまだありません。</div>;
  }
  return (
    <div className="tag-detail-snippet-list">
      {items.map((s) => (
        <SnippetCard key={s.id} snippet={s} book={bookMap.get(s.bookId)} />
      ))}
    </div>
  );
}
