// ストブラリ — 抜き書きカード
// type の表示は SNIPPET_TYPES の label(日本語)を使う。

import { Link } from 'react-router-dom';
import { SNIPPET_TYPES } from '../db/defaults.js';

const TYPE_LABEL = Object.fromEntries(SNIPPET_TYPES.map((t) => [t.value, t.label]));

export default function SnippetCard({ snippet, book }) {
  return (
    <div className="card snippet-card">
      <div className="snippet-text">
        <Link to={`/snippets/${snippet.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          {truncate(snippet.text || snippet.content || '', 200)}
        </Link>
      </div>
      <div className="snippet-meta">
        {snippet.type && (
          <span className="tag-chip">#{TYPE_LABEL[snippet.type] || snippet.type}</span>
        )}
        {book?.title && <span> {book.title}</span>}
        {book?.author && <span> / {book.author}</span>}
        {snippet.location != null && <span> 位置 {snippet.location}</span>}
        {snippet.page != null && <span> p.{snippet.page}</span>}
      </div>
    </div>
  );
}

function truncate(s, n) {
  if (!s) return '';
  return s.length > n ? s.slice(0, n) + '…' : s;
}
