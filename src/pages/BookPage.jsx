// ストブラリ — 書籍ページ /books/:id (refined-2 BookPage.ja.jsx から昇格)
//
// 役割: 1書籍につき1ページ。読書記録 + ストーリー構成 + キャラ + フェイバリット + 自分まとめ + AI要約 + タグ。
// データ源: books + bookSummaries (1:1)
//
// 6 タブ:
//   構成 / キャラ / フェイバリット / まとめ / AI要約 / タグ

import { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { db } from '../db/schema.js';
import {
  getOrCreateBookSummary,
  updateBookSummary,
  addCharacter,
  removeCharacter,
  reorderCharacters,
  addFavorite,
  removeFavorite,
  reorderFavorites,
  READ_STATUS,
  READ_STATUS_LABEL_JA,
  FORMAT_LABEL_JA,
  AI_SUMMARY_TARGET_CHARS,
  AI_SUMMARY_MAX_CHARS,
} from '../lib/bookSummary.js';
import { fetchCoverFromAmazonUrl, readCoverFile } from '../lib/coverFetcher.js';
import { buildAmazonCoverUrl } from '../lib/amazonUrl.js';
import { generateAiSummary } from '../lib/aiSummary.js';
import {
  getGeminiApiKey,
  recordAiSummaryGenerated,
  getAiSummaryLastGeneratedAt,
} from '../lib/settings.js';

const TABS = [
  { key: 'structure', label: '構成' },
  { key: 'characters', label: 'キャラ' },
  { key: 'favorites', label: 'フェイバリット' },
  { key: 'personal', label: 'まとめ' },
  { key: 'ai', label: 'AI要約' },
  { key: 'tags', label: 'タグ' },
];

export default function BookPage() {
  const { id: bookId } = useParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(null);
  const [summary, setSummary] = useState(null);
  const [activeTab, setActiveTab] = useState('structure');
  const [allTags, setAllTags] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const b = await db.books.get(bookId);
      if (!b) {
        if (!cancelled) navigate('/library');
        return;
      }
      const s = await getOrCreateBookSummary(db.bookSummaries, db.books, bookId);
      const tags = await db.tags.toArray();
      if (cancelled) return;
      setBook(b);
      setSummary(s);
      setAllTags(tags);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [bookId, navigate]);

  const patchSummary = useCallback(async (patch) => {
    if (!summary) return;
    await updateBookSummary(db.bookSummaries, summary.id, patch);
    const next = await db.bookSummaries.get(summary.id);
    setSummary(next);
  }, [summary]);

  const patchBook = useCallback(async (patch) => {
    if (!book) return;
    await db.books.update(book.id, { ...patch, updatedAt: new Date().toISOString() });
    const next = await db.books.get(book.id);
    setBook(next);
  }, [book]);

  if (loading || !book || !summary) {
    return <div className="book-page loading">読み込み中...</div>;
  }

  return (
    <div className="book-page">
      <BookPageHeader
        book={book}
        summary={summary}
        onPatchSummary={patchSummary}
        onPatchBook={patchBook}
      />

      <nav className="book-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={activeTab === t.key}
            className={activeTab === t.key ? 'tab active' : 'tab'}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <section className="book-tab-content">
        {activeTab === 'structure' && (
          <StructureTab summary={summary} onPatch={patchSummary} />
        )}
        {activeTab === 'characters' && (
          <CharactersTab summary={summary} onPatch={patchSummary} />
        )}
        {activeTab === 'favorites' && (
          <FavoritesTab summary={summary} onPatch={patchSummary} />
        )}
        {activeTab === 'personal' && (
          <PersonalSummaryTab summary={summary} onPatch={patchSummary} />
        )}
        {activeTab === 'ai' && (
          <AiSummaryTab book={book} summary={summary} onPatch={patchSummary} />
        )}
        {activeTab === 'tags' && (
          <TagsTab summary={summary} allTags={allTags} onPatch={patchSummary} />
        )}
      </section>

      <footer className="book-footer">
        <Link to="/library" className="back-link">← 書架へもどる</Link>
        <button
          type="button"
          className="danger-link"
          onClick={async () => {
            if (!confirm(`「${book.title}」の読書まとめを削除しますか?(書籍データと抜き書きは残ります)`)) return;
            await db.bookSummaries.delete(summary.id);
            navigate('/library');
          }}
        >
          このまとめを削除
        </button>
      </footer>
    </div>
  );
}

// ヘッダー部(表紙 + メタ + Amazon URL欄)
function BookPageHeader({ book, summary, onPatchSummary, onPatchBook }) {
  const [amazonUrl, setAmazonUrl] = useState(summary.amazon_url || '');
  const [fetching, setFetching] = useState(false);
  const [toast, setToast] = useState(null);
  // 表紙画像読み込み失敗フラグ(refined-6: img onError 用)
  const [imageFailed, setImageFailed] = useState(false);

  const showToast = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleFetchCover = async () => {
    if (!amazonUrl.trim()) {
      showToast('Amazon URL を入力してください', 'warn');
      return;
    }
    setFetching(true);
    const result = await fetchCoverFromAmazonUrl(amazonUrl);
    if (result.ok) {
      const patch = { cover_url: result.coverUrl, amazon_url: amazonUrl };
      await onPatchSummary(patch);
      const bookPatch = {};
      if (!book.title && result.title) bookPatch.title = result.title;
      if (!book.author && result.author) bookPatch.author = result.author;
      if (result.isbn) bookPatch.isbn = result.isbn;
      if (result.asin) bookPatch.asin = result.asin;
      if (Object.keys(bookPatch).length > 0) await onPatchBook(bookPatch);
      // 表紙画像取得成功 → 表示失敗フラグをリセット(URL 差し替えに追従)
      setImageFailed(false);
      showToast(`表紙を取得しました(${result.source})`, 'ok');
    } else {
      showToast(`自動取得失敗: ${result.error}。手動アップロードしてください`, 'warn');
    }
    setFetching(false);
  };

  const handleManualUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { blob, dataUrl, mime, size } = await readCoverFile(file);
      await onPatchSummary({ cover_blob: blob, cover_url: dataUrl });
      setImageFailed(false);
      showToast(`手動アップロード完了(${(size / 1024).toFixed(0)}KB ${mime})`, 'ok');
    } catch (err) {
      showToast(`アップロード失敗: ${err.message}`, 'warn');
    }
  };

  const displayCoverUrl = summary.cover_url || null;

  return (
    <header className="book-header">
      <div className="book-cover">
        {displayCoverUrl && !imageFailed ? (
          <img
            src={displayCoverUrl}
            alt={`${book.title} 表紙`}
            className="cover-img"
            onError={() => {
              // refined-6: 表紙画像が 404 等で読めない時の段階的フォールバック
              // 1次失敗: book の ISBN/ASIN から Amazon URL を組み立てて差し替え
              // 2次失敗: imageFailed=true でプレースホルダ表示
              const fallback = buildAmazonCoverUrl({
                isbn10: book.isbn,
                asin: book.asin,
              });
              if (fallback && fallback !== displayCoverUrl) {
                onPatchSummary({ cover_url: fallback });
              } else {
                setImageFailed(true);
              }
            }}
          />
        ) : (
          <div className="cover-placeholder">
            {imageFailed ? '表紙画像読込失敗' : '表紙未設定'}
          </div>
        )}
      </div>

      <div className="book-meta">
        <h1 className="book-title">{book.title || '(無題)'}</h1>
        <p className="book-author">{book.author || '著者不明'}</p>

        <div className="book-meta-row">
          <span className={`format-badge format-${book.format || 'paper'}`}>
            {FORMAT_LABEL_JA[book.format || 'paper']}
          </span>
          <select
            value={summary.read_status}
            onChange={(e) => onPatchSummary({ read_status: e.target.value })}
            className="read-status-select"
          >
            {Object.values(READ_STATUS).map((s) => (
              <option key={s} value={s}>{READ_STATUS_LABEL_JA[s]}</option>
            ))}
          </select>
          <RatingInput
            value={summary.rating}
            onChange={(rating) => onPatchSummary({ rating })}
          />
        </div>

        <div className="book-meta-row">
          <label className="meta-label">
            読み始め:
            <input
              type="date"
              value={summary.read_started_at || ''}
              onChange={(e) => onPatchSummary({ read_started_at: e.target.value || null })}
            />
          </label>
          <label className="meta-label">
            読了:
            <input
              type="date"
              value={summary.read_finished_at || ''}
              onChange={(e) => onPatchSummary({ read_finished_at: e.target.value || null })}
            />
          </label>
        </div>

        <div className="amazon-url-row">
          <input
            type="url"
            placeholder="Amazon URL を貼り付け(例: https://www.amazon.co.jp/dp/...)"
            value={amazonUrl}
            onChange={(e) => setAmazonUrl(e.target.value)}
            className="amazon-url-input"
          />
          <button
            type="button"
            onClick={handleFetchCover}
            disabled={fetching}
            className="cover-fetch-btn"
          >
            {fetching ? '取得中...' : '表紙取得'}
          </button>
          <label className="cover-upload-btn">
            手動UP
            <input
              type="file"
              accept="image/*"
              onChange={handleManualUpload}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        {toast && (
          <div className={`toast toast-${toast.type}`}>{toast.msg}</div>
        )}
      </div>
    </header>
  );
}

function RatingInput({ value, onChange }) {
  return (
    <div className="rating-input" role="radiogroup" aria-label="評価">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          className={value === n ? 'star filled' : 'star'}
          onClick={() => onChange(value === n ? null : n)}
          title={`${n}つ星`}
        >
          {value !== null && n <= value ? '★' : '☆'}
        </button>
      ))}
    </div>
  );
}

function StructureTab({ summary, onPatch }) {
  const [text, setText] = useState(summary.structure || '');
  return (
    <div className="tab-pane">
      <p className="tab-hint">ストーリー全体の構成、転換点、起承転結 などを書く欄です(Markdown 可)。</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onPatch({ structure: text })}
        className="structure-textarea"
        placeholder="例:&#10;- 第1幕: 主人公が父の手紙を見つける&#10;- ミッドポイント: 駅で父と再会&#10;- 第3幕: 父が口にしなかった真実が明らかに"
        rows={20}
      />
    </div>
  );
}

function CharactersTab({ summary, onPatch }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [memo, setMemo] = useState('');

  const handleAdd = async () => {
    if (!name.trim()) return;
    const next = addCharacter(summary, { name: name.trim(), role: role.trim(), memo: memo.trim() });
    await onPatch({ characters: next.characters });
    setName(''); setRole(''); setMemo('');
  };

  const handleRemove = async (charId) => {
    const next = removeCharacter(summary, charId);
    await onPatch({ characters: next.characters });
  };

  const handleMove = async (idx, delta) => {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= summary.characters.length) return;
    const next = reorderCharacters(summary, idx, newIdx);
    await onPatch({ characters: next.characters });
  };

  return (
    <div className="tab-pane characters-tab">
      <p className="tab-hint">登場キャラを記録します。役割(主人公 / 対立軸 / 助力者 等)とメモを残せます。</p>

      <ul className="character-list">
        {(summary.characters || []).map((c, idx) => (
          <li key={c.id} className="character-card">
            <div className="char-row1">
              <strong className="char-name">{c.name}</strong>
              {c.role && <span className="char-role">— {c.role}</span>}
              <span className="char-controls">
                <button type="button" onClick={() => handleMove(idx, -1)} title="上へ">↑</button>
                <button type="button" onClick={() => handleMove(idx, +1)} title="下へ">↓</button>
                <button type="button" onClick={() => handleRemove(c.id)} title="削除">✕</button>
              </span>
            </div>
            {c.memo && <div className="char-memo">{c.memo}</div>}
          </li>
        ))}
      </ul>

      <div className="character-form">
        <h3>キャラを追加</h3>
        <input
          type="text"
          placeholder="名前(必須)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="text"
          placeholder="役割(主人公 / 対立軸 / 助力者 等)"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        />
        <textarea
          placeholder="メモ(年齢、口癖、原体験、印象的な行動 など)"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          rows={3}
        />
        <button type="button" onClick={handleAdd} disabled={!name.trim()}>キャラを追加</button>
      </div>
    </div>
  );
}

function FavoritesTab({ summary, onPatch }) {
  // refined-7: 「引用文」→「ポイント」リネーム(本人指示)
  // 引用文に限らず、キャラ名・シーン・語感など “気に入った点” を入れる緩い容器。
  const [point, setPoint] = useState('');
  const [page, setPage] = useState('');
  const [memo, setMemo] = useState('');

  const handleAdd = async () => {
    if (!point.trim()) return;
    const next = addFavorite(summary, { point: point.trim(), page: page.trim(), memo: memo.trim() });
    await onPatch({ favorites: next.favorites });
    setPoint(''); setPage(''); setMemo('');
  };

  const handleRemove = async (favId) => {
    const next = removeFavorite(summary, favId);
    await onPatch({ favorites: next.favorites });
  };

  const handleMove = async (idx, delta) => {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= summary.favorites.length) return;
    const next = reorderFavorites(summary, idx, newIdx);
    await onPatch({ favorites: next.favorites });
  };

  return (
    <div className="tab-pane favorites-tab">
      <p className="tab-hint">
        気に入ったポイントを残します。引用文だけでなく、キャラ・シーン・語感など、
        引っかかった “点” を自由に並べてください。
      </p>

      <ul className="favorite-list">
        {(summary.favorites || []).map((f, idx) => {
          // 旧形式 (quote) と新形式 (point) の両方を受ける
          const text = f.point ?? f.quote ?? '';
          return (
            <li key={f.id} className="favorite-card">
              <div className="fav-point">{text}</div>
              <div className="fav-meta">
                {f.page && <span className="fav-page">{f.page}</span>}
                <span className="fav-controls">
                  <button type="button" onClick={() => handleMove(idx, -1)}>↑</button>
                  <button type="button" onClick={() => handleMove(idx, +1)}>↓</button>
                  <button type="button" onClick={() => handleRemove(f.id)}>✕</button>
                </span>
              </div>
              {f.memo && <div className="fav-memo">{f.memo}</div>}
            </li>
          );
        })}
      </ul>

      <div className="favorite-form">
        <h3>ポイントを追加</h3>
        <textarea
          placeholder="ポイント(必須)— 気に入った文章 / キャラ / シーン / 言葉 など"
          value={point}
          onChange={(e) => setPoint(e.target.value)}
          rows={3}
        />
        <input
          type="text"
          placeholder="ページ番号 / 位置(任意。文章引用以外なら空でも可)"
          value={page}
          onChange={(e) => setPage(e.target.value)}
        />
        <textarea
          placeholder="メモ(なぜ気に入ったか、創作で使えそうな所 など)"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          rows={2}
        />
        <button type="button" onClick={handleAdd} disabled={!point.trim()}>追加</button>
      </div>
    </div>
  );
}

function PersonalSummaryTab({ summary, onPatch }) {
  const [text, setText] = useState(summary.personal_summary || '');
  return (
    <div className="tab-pane">
      <p className="tab-hint">自分の総合まとめを書きます(Markdown 可)。読了後の感想、創作との接続、テーマの解釈 等。</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onPatch({ personal_summary: text })}
        className="personal-summary-textarea"
        rows={20}
      />
    </div>
  );
}

function AiSummaryTab({ book, summary, onPatch }) {
  // refined-7: AI要約 1000字 + Gemini API 自動生成(本人指示で Phase 3 → MVP に繰り上げ)
  const [text, setText] = useState(summary.ai_summary || '');
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [lastGeneratedAt, setLastGeneratedAt] = useState(null);

  // localStorage は副作用なので useEffect で安全参照
  useEffect(() => {
    setHasApiKey(getGeminiApiKey() !== '');
    setLastGeneratedAt(getAiSummaryLastGeneratedAt(summary.bookId));
  }, [summary.bookId]);

  const charCount = text.length;
  const targetReached = charCount >= AI_SUMMARY_TARGET_CHARS * 0.8;
  const overLimit = charCount > AI_SUMMARY_MAX_CHARS;

  const handleGenerate = async () => {
    setErrorMsg(null);
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      setErrorMsg('Gemini API キーが未設定です。「設定」ページでキーを入力してください。');
      return;
    }
    if (text.trim() !== '') {
      const ok = window.confirm('既に要約が入力されています。上書きしますか?(キャンセルすると現状を保持)');
      if (!ok) return;
    }
    setGenerating(true);
    const result = await generateAiSummary({ book, summary, apiKey });
    setGenerating(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'AI要約の生成に失敗しました');
      return;
    }
    setText(result.text);
    await onPatch({ ai_summary: result.text });
    recordAiSummaryGenerated(summary.bookId);
    setLastGeneratedAt(new Date().toISOString());
  };

  return (
    <div className="tab-pane ai-summary-tab">
      <p className="tab-hint">
        AI による要約欄(目標 約{AI_SUMMARY_TARGET_CHARS.toLocaleString()}文字)。
        Gemini(gemini-2.0-flash-lite、無料枠)で自動生成できます。手入力でも構いません。
      </p>

      <div className="ai-summary-actions">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating || !hasApiKey}
          className="ai-generate-btn"
          title={hasApiKey ? '構成・キャラ・ポイント・まとめ から要約を生成します' : 'API キーを設定してください'}
        >
          {generating ? '生成中...' : 'AI要約を生成(Gemini)'}
        </button>
        {!hasApiKey && (
          <span className="ai-key-missing">
            <Link to="/settings">設定</Link>で API キーを入れてください
          </span>
        )}
        {hasApiKey && lastGeneratedAt && (
          <span className="ai-meta">
            最終生成: {new Date(lastGeneratedAt).toLocaleString('ja-JP')} / モデル: gemini-2.0-flash-lite
          </span>
        )}
      </div>

      {errorMsg && <div className="ai-error">{errorMsg}</div>}

      <div className="ai-summary-stats">
        <span className={overLimit ? 'over-limit' : (targetReached ? 'on-target' : 'under-target')}>
          現在 {charCount.toLocaleString()} 文字 / 目標 {AI_SUMMARY_TARGET_CHARS.toLocaleString()} 文字
          {overLimit && ` ⚠ 上限 ${AI_SUMMARY_MAX_CHARS.toLocaleString()} 文字を超えています`}
        </span>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onPatch({ ai_summary: text })}
        className="ai-summary-textarea"
        rows={20}
        placeholder="自分で要約を書く / 上の「AI要約を生成」ボタンで Gemini に依頼する。"
      />
    </div>
  );
}

function TagsTab({ summary, allTags, onPatch }) {
  const genreTags = allTags.filter((t) => t.kind === 'genre');
  const themeTags = allTags.filter((t) => t.kind === 'theme');

  const toggleGenre = async (name) => {
    const cur = summary.genre_tags || [];
    const next = cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name];
    await onPatch({ genre_tags: next });
  };

  const toggleTheme = async (name) => {
    const cur = summary.theme_tags || [];
    const next = cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name];
    await onPatch({ theme_tags: next });
  };

  return (
    <div className="tab-pane tags-tab">
      <section className="tag-section">
        <h3>ジャンル</h3>
        <div className="tag-chips">
          {genreTags.map((t) => (
            <button
              key={t.id}
              type="button"
              className={(summary.genre_tags || []).includes(t.name) ? 'chip selected' : 'chip'}
              onClick={() => toggleGenre(t.name)}
            >
              {t.label_ja || t.name}
            </button>
          ))}
        </div>
      </section>

      <section className="tag-section">
        <h3>主題(テーマ)</h3>
        <div className="tag-chips">
          {themeTags.map((t) => (
            <button
              key={t.id}
              type="button"
              className={(summary.theme_tags || []).includes(t.name) ? 'chip selected' : 'chip'}
              onClick={() => toggleTheme(t.name)}
            >
              {t.label_ja || t.name}
            </button>
          ))}
        </div>
      </section>

      <p className="tab-hint">
        ※ タグは <Link to="/tags">タグ管理画面</Link> で追加・編集できます。
      </p>
    </div>
  );
}
