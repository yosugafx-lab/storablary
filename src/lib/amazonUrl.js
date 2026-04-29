// ストブラリ — Amazon URL → ASIN/ISBN 抽出ユーティリティ
//
// 役割:
//   - Amazon の商品 URL から ASIN(10桁英数)/ ISBN-10(数字10桁)を抽出する
//   - ISBN-10 → ISBN-13 への変換(openBD API は ISBN-13 推奨)
//   - 形式自動判定(B始まり ASIN = Kindle、数字10桁 = 紙の本)
//
// 設計方針:
//   - すべて純関数(I/O なし)。テスト容易性を最優先。
//   - 既存の coverFetcher.js が呼ぶことを想定し、API は単独で完結する。
//   - amzn.to 短縮URLの展開は MVP 範囲外(本人が展開後 URL を貼る前提)。
//
// 関連:
//   - coverFetcher.js — fetch を伴う書誌取得側(本ファイルを依存に持つ)
//   - __tests__/amazonUrl.test.js — Node test

// =============================================================================
// 1. Amazon URL → ASIN/ISBN 抽出
// =============================================================================

/**
 * Amazon URL の主要パターンを網羅する正規表現。
 * 大文字小文字無視。10桁英数([A-Z0-9]{10}) を捕獲。
 * すべて末尾は `/` `?` `.` `#` または文字列終端で区切れる必要がある(短縮一致を避ける)。
 */
const URL_PATTERNS = Object.freeze([
  /\/dp\/([A-Z0-9]{10})(?:[/?.#]|$)/i,
  /\/gp\/product\/([A-Z0-9]{10})(?:[/?.#]|$)/i,
  /\/exec\/obidos\/asin\/([A-Z0-9]{10})(?:[/?.#]|$)/i,
  /\/o\/ASIN\/([A-Z0-9]{10})(?:[/?.#]|$)/i,
  /\/product\/([A-Z0-9]{10})(?:[/?.#]|$)/i,
]);

/**
 * 入力文字列から ASIN/ISBN を抽出する。
 *
 * @param {string} url Amazon の商品 URL(または ASIN そのもの 10桁)
 * @returns {{ asin: string|null, isbn: string|null, format: 'kindle'|'paper'|null }}
 *   - asin: 10桁の ASIN 文字列(大文字)/ 抽出失敗時は null
 *   - isbn: ASIN が数字のみ10桁ならその値(=ISBN-10)/ それ以外は null
 *   - format: B始まり = 'kindle' / 数字始まり = 'paper' / null = 不明
 */
export function extractAsinFromAmazonUrl(url) {
  if (!url || typeof url !== 'string') {
    return { asin: null, isbn: null, format: null };
  }
  const trimmed = url.trim();
  if (!trimmed) return { asin: null, isbn: null, format: null };

  // ケース: 入力が ASIN そのもの(10桁英数のみ)
  if (/^[A-Z0-9]{10}$/i.test(trimmed)) {
    const code = trimmed.toUpperCase();
    return classifyAsin(code);
  }

  // URL からの抽出
  for (const re of URL_PATTERNS) {
    const m = trimmed.match(re);
    if (m && m[1]) {
      const code = m[1].toUpperCase();
      return classifyAsin(code);
    }
  }

  return { asin: null, isbn: null, format: null };
}

/**
 * 抽出した10桁コードを ASIN / ISBN / format に振り分ける。
 *
 * - 数字10桁: ISBN-10 互換 = 紙の本(format='paper')。isbn = ASIN と同値で返す。
 * - 先頭が 'B' で英数: Kindle 専売(format='kindle')。openBD では引けない。
 * - その他: ASIN のみ返す(format=null)。
 */
function classifyAsin(code) {
  if (/^\d{10}$/.test(code)) {
    return { asin: code, isbn: code, format: 'paper' };
  }
  if (/^B[A-Z0-9]{9}$/.test(code)) {
    return { asin: code, isbn: null, format: 'kindle' };
  }
  // 想定外パターン(古い旧 ASIN や英数ミックス)→ ASIN のみ
  return { asin: code, isbn: null, format: null };
}

// =============================================================================
// 2. ISBN-10 → ISBN-13 変換
// =============================================================================

/**
 * ISBN-10(10桁、末尾チェックデジット)を ISBN-13(13桁、978始まり)に変換する。
 *
 * アルゴリズム:
 *   1. 先頭9桁を取り出す
 *   2. '978' を頭に付ける(計12桁)
 *   3. 12桁目までの位置(0〜11)に対し、偶数位置=1倍 / 奇数位置=3倍で総和
 *   4. (10 - 総和 mod 10) mod 10 = チェックデジット
 *   5. 12桁 + チェックデジット = 13桁
 *
 * @param {string} isbn10 ISBN-10(10桁の数字、最終桁が 'X' の旧形式は未対応 = null 返却)
 * @returns {string|null} ISBN-13(13桁、978始まり)/ 不正入力は null
 */
export function isbn10To13(isbn10) {
  if (!isbn10 || typeof isbn10 !== 'string') return null;
  const trimmed = isbn10.trim();
  // ISBN-10 末尾 X(10 を表す旧表記)は本MVPでは未対応(Amazon URLで遭遇する確率は低い)
  if (!/^\d{10}$/.test(trimmed)) return null;

  const base = '978' + trimmed.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(base[i], 10);
    sum += digit * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return base + String(check);
}

/**
 * ISBN-13 のチェックデジットを再計算して整合性を確認する(検証用ユーティリティ)。
 * @param {string} isbn13
 * @returns {boolean}
 */
export function isValidIsbn13(isbn13) {
  if (!isbn13 || typeof isbn13 !== 'string') return false;
  if (!/^\d{13}$/.test(isbn13)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(isbn13[i], 10) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === parseInt(isbn13[12], 10);
}

// =============================================================================
// 3. Amazon 公開画像 URL の組み立て(refined-6 追加 — 表紙フォールバック)
// =============================================================================

/**
 * ISBN-10 / ASIN から Amazon の公開書影 URL を組み立てる。
 *
 * 用途:
 *   - openBD が書誌は返すが `summary.cover` を持たない書籍の表紙フォールバック
 *   - Kindle 専売(B 始まり ASIN)の表紙取得
 *
 * URL 種別:
 *   - 数字10桁 (ISBN-10 互換 = 紙の本):
 *       https://images-na.ssl-images-amazon.com/images/P/{ISBN10}.09.LZZZZZZZ.jpg
 *   - B 始まり 10桁 (Kindle ASIN):
 *       https://m.media-amazon.com/images/P/{ASIN}.jpg
 *
 * 注:
 *   - これらの URL は Amazon のアフィリエイト画像配信路として広く使われており、
 *     私的利用 + アフィリエイト連携(本人 HFM/Fintokei/Fundora あり)では問題なし
 *   - 永続性は完全保証されないため、img onError で更にプレースホルダにフォールバック
 *
 * @param {{ isbn10?: string|null, asin?: string|null }} arg
 * @returns {string|null} 画像 URL / 組み立て不能なら null
 */
export function buildAmazonCoverUrl(arg) {
  if (!arg || typeof arg !== 'object') return null;
  const { isbn10, asin } = arg;

  // 1. isbn10 を最優先(画像精度が高い + ライセンス的にも書誌画像として明確)
  if (isbn10 && typeof isbn10 === 'string' && /^\d{10}$/.test(isbn10.trim())) {
    return `https://images-na.ssl-images-amazon.com/images/P/${isbn10.trim()}.09.LZZZZZZZ.jpg`;
  }

  // 2. asin が数字10桁(ISBN-10互換)なら同じパス
  if (asin && typeof asin === 'string' && /^\d{10}$/.test(asin.trim())) {
    return `https://images-na.ssl-images-amazon.com/images/P/${asin.trim()}.09.LZZZZZZZ.jpg`;
  }

  // 3. asin が B始まり10桁(Kindle ASIN)なら m.media-amazon
  if (asin && typeof asin === 'string' && /^B[A-Z0-9]{9}$/i.test(asin.trim())) {
    return `https://m.media-amazon.com/images/P/${asin.trim().toUpperCase()}.jpg`;
  }

  return null;
}

// =============================================================================
// 4. 補助: 入力テキストが amzn.to 短縮 URL かを判定
// =============================================================================

/**
 * amzn.to / amzn.asia など短縮URLは MVP 範囲外。
 * UI 側でこれを検知してエラーメッセージを出すために使う。
 */
export function isShortAmazonUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\/amzn\.(to|asia|eu)\//i.test(url.trim());
}

// =============================================================================
// 5. テスト用エクスポート
// =============================================================================

export const _internal = Object.freeze({
  URL_PATTERNS,
  classifyAsin,
});
