// ストブラリ — 取り込み画面 (refined-5 でタブ構造に拡張)
//
// タブ構成:
//   1. 書籍を追加 (Amazon URL)  ← デフォルト表示、新規(refined-5)
//   2. Kindle ハイライト取り込み ← 既存(refined-4)
//
// 既存ロジック(Kindle 取り込み)は本ファイル下部の `KindleClippingsTab` に移植。
// 新規(Amazon URL からの書籍追加)は `pages/AddBook.jsx` を読み込む。

import { useState } from 'react';
import { previewKindleFile, importKindlePlan } from '../lib/import.js';
import AddBook from './AddBook.jsx';

const TABS = Object.freeze([
  { key: 'add-book', label: '書籍を追加' },
  { key: 'kindle',   label: 'Kindle ハイライト取り込み' },
]);

export default function Capture() {
  const [activeTab, setActiveTab] = useState('add-book');

  return (
    <div className="capture-page">
      <h1>取り込み</h1>

      <nav className="capture-tabs" role="tablist">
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

      <section className="capture-tab-content">
        {activeTab === 'add-book' && <AddBook />}
        {activeTab === 'kindle' && <KindleClippingsTab />}
      </section>
    </div>
  );
}

// =============================================================================
// 既存の Kindle ハイライト取り込み機能(refined-4 までの Capture.jsx 全体)
// =============================================================================
function KindleClippingsTab() {
  const [over, setOver] = useState(false);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  async function handleFile(file) {
    setError(null);
    setResult(null);
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setError('ファイルサイズが20MBを超えています。Kindle の My Clippings.txt のはずなのでサイズを確認してください。');
      return;
    }
    const text = await file.text();
    try {
      const p = await previewKindleFile(text);
      setPreview(p);
    } catch (e) {
      setError(e.message || '解析に失敗しました');
    }
  }

  function onDrop(e) {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    handleFile(f);
  }

  async function commit() {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await importKindlePlan(preview.plan);
      setResult(r);
      setPreview(null);
    } catch (e) {
      setError(e.message || '取り込みに失敗しました');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p style={{ color: 'var(--muted)', marginTop: 0 }}>
        Kindle 端末の <code>documents/My Clippings.txt</code> をドロップしてください。
        または Kindle Cloud Reader の Notebook を書き出したテキストファイルにも対応しています。
      </p>

      <div
        className={over ? 'dropzone over' : 'dropzone'}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        onClick={() => document.getElementById('clippings-input')?.click()}
      >
        ⬇ ここに My Clippings.txt をドラッグ
        <br />
        またはクリックしてファイルを選択
        <input
          id="clippings-input"
          type="file"
          accept=".txt,text/plain"
          style={{ display: 'none' }}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>

      {error && (
        <div className="card" style={{ borderColor: '#dc2626', color: '#dc2626' }}>
          {error}
        </div>
      )}

      {preview && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>解析プレビュー: {preview.itemCount} 件 / {preview.plan.books.length} 冊</h2>
          <ul>
            {preview.plan.books.slice(0, 8).map((b) => (
              <li key={b.title}>
                <strong>{b.title}</strong>
                {b.author && <span style={{ color: 'var(--muted)' }}> / {b.author}</span>}
                <span style={{ color: 'var(--muted)' }}> — {b.snippets.length} 件</span>
              </li>
            ))}
          </ul>
          {preview.plan.books.length > 8 && (
            <div style={{ color: 'var(--muted)' }}>...他 {preview.plan.books.length - 8} 冊</div>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={busy} onClick={commit}>
              {busy ? '取り込み中...' : '全件を取り込む'}
            </button>
            <button className="btn" onClick={() => setPreview(null)} disabled={busy}>
              キャンセル
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="card" style={{ marginTop: 16, borderColor: 'var(--accent)' }}>
          <strong>取り込み完了</strong>
          <ul>
            <li>新規書籍: {result.booksAdded} 冊</li>
            <li>新規抜き書き: {result.snippetsAdded} 件</li>
            <li>重複でスキップ: {result.snippetsSkipped} 件</li>
          </ul>
        </div>
      )}
    </div>
  );
}
