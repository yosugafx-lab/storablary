// ストブラリ — 表紙画像取得モジュール(refined-5 で強化版)
//
// 機能:
//   - openBD API で書誌情報(タイトル / 著者 / 表紙URL / 出版社 / 出版日)取得
//   - Amazon URL → ASIN/ISBN 抽出は `amazonUrl.js` に委譲
//   - フェッチのタイムアウト(5s) / リトライ(1回)/ エラー詳細
//   - 取得失敗時のフォールバック(手動アップロード)
//
// 関連:
//   - amazonUrl.js — 純粋な URL 解析ロジック
//   - bookCreate.js — Books + BookSummaries 1組作成のヘルパ(本ファイルの結果を消費)
//   - __tests__/coverFetcher.test.js — fetch をモックしてレスポンスのパース確認

import { extractAsinFromAmazonUrl, isbn10To13, isShortAmazonUrl, buildAmazonCoverUrl } from './amazonUrl.js';

const OPENBD_ENDPOINT = 'https://api.openbd.jp/v1/get';
const RAKUTEN_ENDPOINT = 'https://app.rakuten.co.jp/services/api/BooksBook/Search/20170404';

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_COUNT = 1; // 失敗時に1回だけ再試行(計2回)

// =============================================================================
// 1. fetch ラッパ(タイムアウト + リトライ)
// =============================================================================

/**
 * AbortController でタイムアウトを実装した fetch。
 * fetchImpl はテスト用差し込み。
 */
async function fetchWithTimeout(url, { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  // AbortSignal.timeout() は新しい環境のみ。古い環境用に AbortController フォールバック。
  let signal;
  let timeoutHandle;
  if (typeof AbortController === 'function') {
    const ctrl = new AbortController();
    timeoutHandle = setTimeout(() => ctrl.abort(), timeoutMs);
    signal = ctrl.signal;
  }
  try {
    const res = await fetchImpl(url, signal ? { signal } : {});
    return res;
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

/**
 * fetch + リトライ。
 * @returns {Promise<Response>}
 * @throws {Error} 全リトライ失敗時に最後のエラーを投げる
 */
async function fetchWithRetry(url, opts = {}) {
  const retries = opts.retries ?? DEFAULT_RETRY_COUNT;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url, opts);
    } catch (e) {
      lastErr = e;
      // 通信ログ(本人指示: 「fetch 失敗時の通信ログを console に出す」)
      if (typeof console !== 'undefined' && console.warn) {
        console.warn(`[coverFetcher] fetch failed (attempt ${attempt + 1}/${retries + 1}): ${e.message}`);
      }
    }
  }
  throw lastErr || new Error('fetch failed');
}

// =============================================================================
// 2. openBD API 経由で書誌取得
// =============================================================================

/**
 * openBD API から ISBN で書誌情報を取得する。
 *
 * @param {string} isbn ISBN-10 または ISBN-13
 * @param {object} opts
 *   - fetchImpl: テスト用 fetch 差し込み
 *   - timeoutMs: タイムアウト(ms)、デフォルト 5000
 *   - retries: リトライ回数、デフォルト 1
 * @returns {Promise<{
 *   coverUrl: string|null,
 *   title: string|null,
 *   author: string|null,
 *   publisher: string|null,
 *   pubdate: string|null,
 *   isbn: string|null,
 *   raw: object|null,
 *   error: string|null,
 * }>}
 */
export async function fetchCoverFromOpenBD(isbn, opts = {}) {
  if (!isbn) {
    return { coverUrl: null, title: null, author: null, publisher: null, pubdate: null, isbn: null, raw: null, error: 'no_isbn' };
  }
  const isbn13 = isbn.length === 10 ? isbn10To13(isbn) : isbn;
  if (!isbn13) {
    return { coverUrl: null, title: null, author: null, publisher: null, pubdate: null, isbn: null, raw: null, error: 'isbn_convert_failed' };
  }

  const url = `${OPENBD_ENDPOINT}?isbn=${encodeURIComponent(isbn13)}`;
  let res;
  try {
    res = await fetchWithRetry(url, opts);
  } catch (e) {
    return { coverUrl: null, title: null, author: null, publisher: null, pubdate: null, isbn: isbn13, raw: null, error: `network: ${e.message}` };
  }

  if (!res.ok) {
    return { coverUrl: null, title: null, author: null, publisher: null, pubdate: null, isbn: isbn13, raw: null, error: `http_${res.status}` };
  }

  let arr;
  try {
    arr = await res.json();
  } catch (e) {
    return { coverUrl: null, title: null, author: null, publisher: null, pubdate: null, isbn: isbn13, raw: null, error: `json_parse: ${e.message}` };
  }

  if (!Array.isArray(arr) || arr.length === 0 || !arr[0]) {
    return { coverUrl: null, title: null, author: null, publisher: null, pubdate: null, isbn: isbn13, raw: null, error: 'not_found' };
  }

  const entry = arr[0];
  const summary = entry.summary || {};
  return {
    coverUrl: summary.cover || null,
    title: summary.title || null,
    author: summary.author || null,
    publisher: summary.publisher || null,
    pubdate: summary.pubdate || null,
    isbn: summary.isbn || isbn13,
    raw: entry,
    error: null,
  };
}

// =============================================================================
// 3. 統合: Amazon URL → 書誌+表紙取得(MVP メイン関数)
// =============================================================================

/**
 * Amazon URL を渡すと、ASIN/ISBN を抽出し openBD で書誌+表紙を取得する。
 *
 * 戻り値の `ok` フラグで成功判定。失敗時の `error` で原因識別:
 *   - 'short_url' : amzn.to 短縮 URL(展開後 URL を貼る必要)
 *   - 'asin_isbn_extract_failed' : URL がそもそも認識できない
 *   - 'asin_only_kindle' : Kindle 専売、openBD非対応
 *   - 'openbd_*' : openBD 取得失敗(network / not_found / http_xxx 等)
 */
export async function fetchCoverFromAmazonUrl(amazonUrl, opts = {}) {
  if (isShortAmazonUrl(amazonUrl)) {
    return {
      ok: false,
      coverUrl: null,
      coverSource: null,
      title: null,
      author: null,
      publisher: null,
      pubdate: null,
      asin: null,
      isbn: null,
      format: null,
      source: null,
      error: 'short_url',
    };
  }

  const { asin, isbn, format } = extractAsinFromAmazonUrl(amazonUrl);

  if (isbn) {
    const ob = await fetchCoverFromOpenBD(isbn, opts);
    if (ob.coverUrl || ob.title) {
      // openBD が cover を返したらそれを採用。空(null/'')なら Amazon にフォールバック
      let finalCoverUrl = ob.coverUrl || null;
      let coverSource = ob.coverUrl ? 'openbd' : null;
      let resolvedSource = 'openbd';
      if (!finalCoverUrl) {
        const amazonCoverUrl = buildAmazonCoverUrl({ isbn10: isbn, asin });
        if (amazonCoverUrl) {
          finalCoverUrl = amazonCoverUrl;
          coverSource = 'amazon';
          resolvedSource = 'openbd_with_amazon_cover';
        }
      }
      return {
        ok: true,
        coverUrl: finalCoverUrl,
        coverSource,
        title: ob.title,
        author: ob.author,
        publisher: ob.publisher,
        pubdate: ob.pubdate,
        asin,
        isbn,
        format: format || 'paper',
        source: resolvedSource,
        error: null,
      };
    }
    return {
      ok: false,
      coverUrl: null,
      coverSource: null,
      title: null,
      author: null,
      publisher: null,
      pubdate: null,
      asin,
      isbn,
      format: format || 'paper',
      source: null,
      error: `openbd_${ob.error || 'no_entry'}`,
    };
  }

  if (asin) {
    // refined-6: Kindle ASIN でも Amazon 画像 URL は組み立てて返す(書誌は無し)
    // ok=false は維持(タイトル等が無いので UI 側は手動入力フォームに誘導する)
    const amazonCoverUrl = buildAmazonCoverUrl({ asin });
    return {
      ok: false,
      coverUrl: amazonCoverUrl,
      coverSource: amazonCoverUrl ? 'amazon' : null,
      title: null,
      author: null,
      publisher: null,
      pubdate: null,
      asin,
      isbn: null,
      format: format || 'kindle',
      source: null,
      error: 'asin_only_kindle',
    };
  }

  return {
    ok: false,
    coverUrl: null,
    coverSource: null,
    title: null,
    author: null,
    publisher: null,
    pubdate: null,
    asin: null,
    isbn: null,
    format: null,
    source: null,
    error: 'asin_isbn_extract_failed',
  };
}

// =============================================================================
// 4. 楽天ブックス API(Phase 3+ スケルトン、現在は未使用)
// =============================================================================

export async function fetchCoverFromRakuten(_isbn, _opts = {}) {
  return {
    coverUrl: null,
    title: null,
    author: null,
    error: 'not_implemented_yet (Phase 3+: 楽天デベロッパーアプリID取得後に有効化)',
  };
}

// =============================================================================
// 5. 手動アップロード(フォールバック)
// =============================================================================

/**
 * ローカルファイル選択 → Blob + dataUrl で返す。
 * @param {File} file
 * @returns {Promise<{blob: Blob, dataUrl: string, mime: string, size: number}>}
 */
export async function readCoverFile(file) {
  if (!file) throw new Error('readCoverFile: file 必須');
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error(`画像ファイルではありません: ${file.type || '(不明な MIME)'}`);
  }
  const MAX_SIZE = 5 * 1024 * 1024; // 5MB
  if (file.size > MAX_SIZE) {
    throw new Error(`ファイルが大きすぎます(上限 5MB)。現在: ${(file.size / 1024 / 1024).toFixed(2)}MB`);
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return {
    blob: file,
    dataUrl,
    mime: file.type,
    size: file.size,
  };
}

// =============================================================================
// 6. 後方互換: extractAsinFromAmazonUrl / isbn10To13 を再エクスポート
// =============================================================================
// (refined-4 まで本ファイルが提供していたので、既存の import 経路を壊さないため)

export { extractAsinFromAmazonUrl, isbn10To13, buildAmazonCoverUrl } from './amazonUrl.js';

export const _internal = Object.freeze({
  OPENBD_ENDPOINT,
  RAKUTEN_ENDPOINT,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_RETRY_COUNT,
  fetchWithTimeout,
  fetchWithRetry,
});
