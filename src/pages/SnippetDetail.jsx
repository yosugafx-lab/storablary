// ストブラリ — 抜き書き詳細(refined-1 から昇格 + TagChip 統一化)
//
// 1件の抜き書きの本文表示 + タグの付け外し画面。

import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { db } from '../db/schema.js';
import { getTagLabelJa, KIND_LABELS_JA } from '../db/defaults.js';

export default function SnippetDetail() {
  const { id } = useParams();
  const [snippet, setSnippet] = useState(null);
  const [book, setBook] = useState(null);
  const [allTags, setAllTags] = useState([]);

  useEffect(() => {
    (async () => {
      const s = await db.snippets.get(id);
      setSnippet(s || null);
      if (s) setBook(await db.books.get(s.bookId));
      setAllTags(await db.tags.orderBy('name').toArray());
    })();
  }, [id]);

  if (!snippet) return <div className="empty">読み込み中...</div>;

  // v2 schema では snippet.tags、v1 残骸との互換のため tagIds も拾う
  const ownTags = snippet.tags || snippet.tagIds || [];
  const tagSet = new Set(ownTags);

  async function toggleTag(tagName) {
    const next = tagSet.has(tagName)
      ? ownTags.filter((t) => t !== tagName)
      : [...ownTags, tagName];
    const updated = { ...snippet, tags: next, updatedAt: new Date().toISOString() };
    delete updated.tagIds; // 旧フィールドは捨てる
    await db.snippets.put(updated);
    setSnippet(updated);
  }

  return (
    <div>
      <Link to="/library" className="nav-link">← 書架へ戻る</Link>
      <h1 style={{ marginTop: 8 }}>抜き書き</h1>
      <div className="card">
        <div className="snippet-text">{snippet.text || snippet.content || ''}</div>
        <div className="snippet-meta">
          {book?.title}
          {book?.author && ` / ${book.author}`}
          {snippet.location != null && ` 位置 ${snippet.location}`}
          {snippet.page != null && ` p.${snippet.page}`}
        </div>
      </div>

      <h2>タグ付け</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {allTags.map((t) => (
          <button
            key={t.id}
            onClick={() => toggleTag(t.name)}
            className="tag-chip"
            style={{
              border: 'none',
              cursor: 'pointer',
              opacity: tagSet.has(t.name) ? 1 : 0.45,
              fontWeight: tagSet.has(t.name) ? 600 : 400,
            }}
            title={KIND_LABELS_JA[t.kind] || t.kind}
          >
            #{getTagLabelJa(t)}
          </button>
        ))}
      </div>
    </div>
  );
}
