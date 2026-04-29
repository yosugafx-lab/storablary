// ストブラリ — 書籍追加(Amazon URL 入力)コンポーネント (refined-5 新規)
//
// 役割:
//   /capture ページのタブ「書籍を追加」の中身。
//   - URL 入力 → 取得 → プレビュー → 保存 の3段階
//   - 取得失敗時は手動入力フォームへフォールバック
//
// 流れ:
//   1. 本人が Amazon URL を貼り付け
//   2. 「取得」押下 → fetchCoverFromAmazonUrl
//   3a. 成功 → プレビュー(表紙 / タイトル / 著者 / 形式 / 出版社 / 出版日) + 「保存」ボタン
//   3b. 失敗 → エラー文言 + 手動入力フォーム表示
//   4. 「保存」 → createBookWithSummary → 書籍ページ /books/:id へ遷移

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../db/schema.js';
import { fetchCoverFromAmazonUrl, readCoverFile } from '../lib/coverFetcher.js';
import { isShortAmazonUrl, buildAmazonCoverUrl } from '../lib/amazonUrl.js';
import { createBookWithSummary, buildBookParamsFromFetchResult } from '../lib/bookCreate.js';
import { FORMAT, FORMAT_LABEL_JA } from '../lib/bookSummary.js';

// 取得結果のエラーコードを日本語メッセージに変換
function describeError(error) {
  if (!error) return '';
  if (error === 'short_url') {
    return 'amzn.to の短縮 URL は対応していません。Amazon の通常 URL(https://www.amazon.co.jp/dp/...)を貼り付けてください。';
  }
  if (error === 'asin_isbn_extract_failed') {
    return 'URL から商品IDを取得できませんでした。Amazon の商品ページの URL であることを確認してください。';
  }
  if (error === 'asin_only_kindle') {
    return 'Kindle 専売タイトルは書誌取得 API(openBD)で引けません。下のフォームで手動入力してください(表紙はファイル選択で指定できます)。';
  }
  if (error.startsWith('openbd_not_found')) {
    return 'openBD に該当書誌がありませんでした。下のフォームで手動入力してください。';
  }
  if (error.startsWith('openbd_network')) {
    return 'openBD への通信に失敗しました(ネットワークまたはタイムアウト)。少し時間をおいて再試行するか、下のフォームで手動入力してください。';
  }
  if (error.startsWith('openbd_http_')) {
    return `openBD 側でエラー応答(${error}). 下のフォームで手動入力してください。`;
  }
  return `取得失敗: ${error}`;
}

export default function AddBook() {
  const navigate = useNavigate();

  // フォーム状態
  const [amazonUrl, setAmazonUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchResult, setFetchResult] = useState(null); // 取得成功時のオブジェクト
  const [fetchError, setFetchError] = useState(null);   // 取得失敗時のエラー文言

  // 表紙画像の読み込み失敗フラグ(img onError でセット → プレースホルダ表示)
  const [imageFailed, setImageFailed] = useState(false);

  // 手動入力モード(失敗時 or 「手動入力に切替」押下時に表示)
  const [manualMode, setManualMode] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthor, setManualAuthor] = useState('');
  const [manualFormat, setManualFormat] = useState(FORMAT.PAPER);
  const [manualPublisher, setManualPublisher] = useState('');
  const [manualCoverDataUrl, setManualCoverDataUrl] = useState(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // ========== 取得 ==========
  async function handleFetch() {
    setFetchResult(null);
    setFetchError(null);
    setSaveError(null);
    setImageFailed(false);
    if (!amazonUrl.trim()) {
      setFetchError('Amazon の URL を入力してください。');
      return;
    }
    if (isShortAmazonUrl(amazonUrl)) {
      setFetchError(describeError('short_url'));
      setManualMode(true);
      return;
    }
    setFetching(true);
    try {
      const r = await fetchCoverFromAmazonUrl(amazonUrl);
      if (r.ok) {
        setFetchResult(r);
        // プレビュー値を手動入力欄にも詰めておく(本人が後で修正可能)
        setManualTitle(r.title || '');
        setManualAuthor(r.author || '');
        setManualFormat(r.format || FORMAT.PAPER);
        setManualPublisher(r.publisher || '');
      } else {
        setFetchError(describeError(r.error));
        setManualMode(true);
        // 抽出できた ASIN/format があれば手動モードに引き継ぐ
        setManualFormat(r.format || FORMAT.PAPER);
      }
    } catch (e) {
      setFetchError(`想定外のエラー: ${e.message}`);
      setManualMode(true);
    } finally {
      setFetching(false);
    }
  }

  // ========== 手動アップロード(表紙) ==========
  async function handleCoverUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl, size, mime } = await readCoverFile(file);
      setManualCoverDataUrl(dataUrl);
      setSaveError(null);
      void size; void mime;
    } catch (err) {
      setSaveError(`画像読み込み失敗: ${err.message}`);
    }
  }

  // ========== 保存(自動取得結果から) ==========
  async function handleSaveFromFetch() {
    if (!fetchResult) return;
    setSaving(true);
    setSaveError(null);
    try {
      const params = buildBookParamsFromFetchResult(fetchResult, { amazonUrl });
      const { bookId, isNew } = await createBookWithSummary({
        booksTable: db.books,
        bookSummariesTable: db.bookSummaries,
        ...params,
      });
      navigate(`/books/${bookId}`, { state: { addedAt: Date.now(), isNew } });
    } catch (e) {
      setSaveError(`保存失敗: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  // ========== 保存(手動入力から) ==========
  async function handleSaveManual() {
    if (!manualTitle.trim()) {
      setSaveError('タイトルは必須です。');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const { bookId, isNew } = await createBookWithSummary({
        booksTable: db.books,
        bookSummariesTable: db.bookSummaries,
        title: manualTitle.trim(),
        author: manualAuthor.trim() || null,
        asin: fetchResult?.asin || null,
        isbn: fetchResult?.isbn || null,
        format: manualFormat,
        publisher: manualPublisher.trim() || null,
        pubdate: fetchResult?.pubdate || null,
        coverUrl: manualCoverDataUrl || fetchResult?.coverUrl || null,
        amazonUrl: amazonUrl.trim() || null,
      });
      navigate(`/books/${bookId}`, { state: { addedAt: Date.now(), isNew } });
    } catch (e) {
      setSaveError(`保存失敗: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  // ========== レンダリング ==========
  return (
    <div className="add-book">
      <p className="tab-hint" style={{ marginTop: 0 }}>
        Amazon の商品ページ URL を貼り付けると、表紙・タイトル・著者を自動で取得します。
        紙の本(ISBN-10 互換 ASIN)は openBD API から書誌情報を取得します。
        Kindle 専売タイトルや openBD 未登録の本は、下の手動入力フォームをお使いください。
      </p>

      {/* URL 入力欄 */}
      <div className="add-book-url-row">
        <input
          type="url"
          className="add-book-url-input"
          placeholder="https://www.amazon.co.jp/dp/4XXXXXXXXX"
          value={amazonUrl}
          onChange={(e) => setAmazonUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !fetching) handleFetch(); }}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleFetch}
          disabled={fetching || !amazonUrl.trim()}
        >
          {fetching ? '取得中...' : '取得'}
        </button>
      </div>

      {fetchError && (
        <div className="card add-book-error">
          {fetchError}
        </div>
      )}

      {/* 自動取得成功 → プレビュー */}
      {fetchResult && !manualMode && (
        <div className="card book-preview">
          <h2 style={{ marginTop: 0 }}>取得結果プレビュー</h2>
          <div className="book-preview-row">
            <div className="book-preview-cover">
              {fetchResult.coverUrl && !imageFailed ? (
                <img
                  src={fetchResult.coverUrl}
                  alt={`${fetchResult.title || '表紙'} 表紙`}
                  onError={() => {
                    // 1次失敗: 現在の URL が openBD 由来なら Amazon にフォールバック
                    // 2次失敗: imageFailed=true でプレースホルダ表示
                    const fallback = buildAmazonCoverUrl({
                      isbn10: fetchResult.isbn,
                      asin: fetchResult.asin,
                    });
                    if (fallback && fallback !== fetchResult.coverUrl) {
                      setFetchResult({
                        ...fetchResult,
                        coverUrl: fallback,
                        coverSource: 'amazon',
                      });
                    } else {
                      setImageFailed(true);
                    }
                  }}
                />
              ) : (
                <div className="cover-placeholder">表紙取得不可</div>
              )}
            </div>
            <div className="book-preview-meta">
              <p><strong>タイトル:</strong> {fetchResult.title || '(取得不可)'}</p>
              <p><strong>著者:</strong> {fetchResult.author || '(取得不可)'}</p>
              <p><strong>形式:</strong> {FORMAT_LABEL_JA[fetchResult.format] || '不明'}</p>
              <p><strong>出版社:</strong> {fetchResult.publisher || '—'}</p>
              <p><strong>出版日:</strong> {fetchResult.pubdate || '—'}</p>
              {fetchResult.asin && <p className="book-preview-asin">ASIN: <code>{fetchResult.asin}</code></p>}
              {fetchResult.isbn && fetchResult.isbn !== fetchResult.asin && (
                <p className="book-preview-asin">ISBN: <code>{fetchResult.isbn}</code></p>
              )}
            </div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={saving} onClick={handleSaveFromFetch}>
              {saving ? '保存中...' : '保存して書籍ページへ'}
            </button>
            <button className="btn" onClick={() => { setFetchResult(null); setAmazonUrl(''); }} disabled={saving}>
              やり直す
            </button>
            <button
              className="btn"
              onClick={() => setManualMode(true)}
              disabled={saving}
              title="取得値を上書きして保存したい場合"
            >
              手動で上書き
            </button>
          </div>
          {saveError && (
            <div className="add-book-error" style={{ marginTop: 8 }}>
              {saveError}
            </div>
          )}
        </div>
      )}

      {/* 手動入力モード */}
      {manualMode && (
        <div className="card add-book-manual">
          <h2 style={{ marginTop: 0 }}>手動入力</h2>
          <p className="tab-hint">
            タイトルと著者だけでも登録できます。
            表紙画像はあとから書籍ページでも追加・差し替えできます。
          </p>

          <div className="manual-field">
            <label>
              タイトル <span className="required">*</span>
              <input
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="例: 物語の体操"
              />
            </label>
          </div>

          <div className="manual-field">
            <label>
              著者
              <input
                type="text"
                value={manualAuthor}
                onChange={(e) => setManualAuthor(e.target.value)}
                placeholder="例: 大塚 英志"
              />
            </label>
          </div>

          <div className="manual-field">
            <label>
              形式
              <select value={manualFormat} onChange={(e) => setManualFormat(e.target.value)}>
                <option value={FORMAT.PAPER}>{FORMAT_LABEL_JA[FORMAT.PAPER]}</option>
                <option value={FORMAT.KINDLE}>{FORMAT_LABEL_JA[FORMAT.KINDLE]}</option>
              </select>
            </label>
          </div>

          <div className="manual-field">
            <label>
              出版社(任意)
              <input
                type="text"
                value={manualPublisher}
                onChange={(e) => setManualPublisher(e.target.value)}
                placeholder="例: 星海社"
              />
            </label>
          </div>

          <div className="manual-field">
            <label>
              表紙画像(任意、5MB まで)
              <input type="file" accept="image/*" onChange={handleCoverUpload} />
            </label>
            {manualCoverDataUrl && (
              <div className="manual-cover-preview">
                <img
                  src={manualCoverDataUrl}
                  alt="表紙プレビュー"
                  onError={() => setManualCoverDataUrl(null)}
                />
              </div>
            )}
          </div>

          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={saving || !manualTitle.trim()} onClick={handleSaveManual}>
              {saving ? '保存中...' : '保存して書籍ページへ'}
            </button>
            <button className="btn" onClick={() => {
              setManualMode(false);
              setManualCoverDataUrl(null);
            }} disabled={saving}>
              やめる
            </button>
          </div>
          {saveError && (
            <div className="add-book-error" style={{ marginTop: 8 }}>
              {saveError}
            </div>
          )}
        </div>
      )}

      {!fetchResult && !manualMode && !fetchError && (
        <div className="empty">
          上の欄に Amazon の商品 URL を貼り付けて「取得」を押してください。
          取得後にタイトル・著者・表紙のプレビューが出ます。
          <br />
          うまく取得できない本は、下の <button type="button" className="btn-link" onClick={() => setManualMode(true)}>手動入力</button> から登録できます。
        </div>
      )}
    </div>
  );
}
