// Amazon URL 抽出ユーティリティ ユニットテスト(refined-5 新規)
//
// 実行: node --test src/lib/__tests__/amazonUrl.test.js
// または: npm test (run-tests.mjs が自動的に拾う)

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractAsinFromAmazonUrl,
  isbn10To13,
  isValidIsbn13,
  isShortAmazonUrl,
  buildAmazonCoverUrl,
} from '../amazonUrl.js';

// =============================================================================
// extractAsinFromAmazonUrl
// =============================================================================

test('extractAsinFromAmazonUrl: /dp/ 形式 ISBN-10(紙の本)', () => {
  const r = extractAsinFromAmazonUrl('https://www.amazon.co.jp/dp/4061594850');
  assert.equal(r.asin, '4061594850');
  assert.equal(r.isbn, '4061594850');
  assert.equal(r.format, 'paper');
});

test('extractAsinFromAmazonUrl: /dp/ 形式 Kindle ASIN(B始まり)', () => {
  const r = extractAsinFromAmazonUrl('https://www.amazon.co.jp/dp/B07Q42L9HJ');
  assert.equal(r.asin, 'B07Q42L9HJ');
  assert.equal(r.isbn, null);
  assert.equal(r.format, 'kindle');
});

test('extractAsinFromAmazonUrl: /gp/product/ 形式', () => {
  const r = extractAsinFromAmazonUrl('https://www.amazon.co.jp/gp/product/4061594850/ref=ox_sc_act_title_1');
  assert.equal(r.asin, '4061594850');
  assert.equal(r.isbn, '4061594850');
  assert.equal(r.format, 'paper');
});

test('extractAsinFromAmazonUrl: 商品名スラッグ + /dp/ 形式', () => {
  const url = 'https://www.amazon.co.jp/物語の体操-星海社新書-大塚-英志/dp/4061385003/ref=sr_1_1';
  const r = extractAsinFromAmazonUrl(url);
  assert.equal(r.asin, '4061385003');
  assert.equal(r.format, 'paper');
});

test('extractAsinFromAmazonUrl: クエリ文字列付き', () => {
  const r = extractAsinFromAmazonUrl('https://www.amazon.co.jp/dp/B07Q42L9HJ?tag=foo&ref=bar');
  assert.equal(r.asin, 'B07Q42L9HJ');
  assert.equal(r.format, 'kindle');
});

test('extractAsinFromAmazonUrl: 末尾スラッシュ付き', () => {
  const r = extractAsinFromAmazonUrl('https://www.amazon.co.jp/dp/4061594850/');
  assert.equal(r.asin, '4061594850');
});

test('extractAsinFromAmazonUrl: ASIN そのもの(英大文字小文字混在)を渡す', () => {
  const r = extractAsinFromAmazonUrl('b07q42l9hj');
  assert.equal(r.asin, 'B07Q42L9HJ');
  assert.equal(r.format, 'kindle');
});

test('extractAsinFromAmazonUrl: 不正入力(空文字 / null / undefined / 数字)', () => {
  assert.deepEqual(extractAsinFromAmazonUrl(''), { asin: null, isbn: null, format: null });
  assert.deepEqual(extractAsinFromAmazonUrl(null), { asin: null, isbn: null, format: null });
  assert.deepEqual(extractAsinFromAmazonUrl(undefined), { asin: null, isbn: null, format: null });
  assert.deepEqual(extractAsinFromAmazonUrl(12345), { asin: null, isbn: null, format: null });
});

test('extractAsinFromAmazonUrl: 認識できない URL', () => {
  const r = extractAsinFromAmazonUrl('https://example.com/foo/bar');
  assert.equal(r.asin, null);
  assert.equal(r.isbn, null);
  assert.equal(r.format, null);
});

test('extractAsinFromAmazonUrl: /exec/obidos/asin/ 旧形式', () => {
  const r = extractAsinFromAmazonUrl('https://www.amazon.co.jp/exec/obidos/asin/4061594850');
  assert.equal(r.asin, '4061594850');
  assert.equal(r.format, 'paper');
});

// =============================================================================
// isbn10To13
// =============================================================================

test('isbn10To13: 既知の正解 ISBN-10 → ISBN-13(物語の体操)', () => {
  // ISBN-10: 4061594850 → ISBN-13: 9784061594852(検算済み)
  assert.equal(isbn10To13('4061594850'), '9784061594852');
});

test('isbn10To13: 既知の正解 ISBN-10 → ISBN-13(任意の数値、計算検証)', () => {
  // 数式で再計算したものに合致するか
  // base = 978 + 0123456789 (先頭9桁) → 9780123456789 のチェックデジット計算
  // 1*9 + 3*7 + 1*8 + 3*0 + 1*1 + 3*2 + 1*3 + 3*4 + 1*5 + 3*6 + 1*7 + 3*8 = 9+21+8+0+1+6+3+12+5+18+7+24 = 114
  // (10 - 114%10) % 10 = (10-4)%10 = 6
  assert.equal(isbn10To13('0123456789'), '9780123456786');
});

test('isbn10To13: 不正入力 → null', () => {
  assert.equal(isbn10To13(''), null);
  assert.equal(isbn10To13(null), null);
  assert.equal(isbn10To13('123'), null);
  assert.equal(isbn10To13('B07Q42L9HJ'), null); // ASIN は ISBN-10 ではない
  assert.equal(isbn10To13('123456789X'), null); // 末尾 X 形式は MVP 範囲外
});

// =============================================================================
// isValidIsbn13(整合性ヘルパ)
// =============================================================================

test('isValidIsbn13: 変換結果は自身の整合性を保つ', () => {
  const isbn13 = isbn10To13('4061594850');
  assert.equal(isValidIsbn13(isbn13), true);
});

test('isValidIsbn13: 不正な値は false', () => {
  assert.equal(isValidIsbn13('1234567890123'), false); // 適当な13桁
  assert.equal(isValidIsbn13('978406159485X'), false); // 桁数足らず
  assert.equal(isValidIsbn13(''), false);
  assert.equal(isValidIsbn13(null), false);
});

// =============================================================================
// isShortAmazonUrl
// =============================================================================

test('isShortAmazonUrl: amzn.to は true', () => {
  assert.equal(isShortAmazonUrl('https://amzn.to/3xyzabc'), true);
  assert.equal(isShortAmazonUrl('http://amzn.to/foo'), true);
});

test('isShortAmazonUrl: 通常の amazon.co.jp は false', () => {
  assert.equal(isShortAmazonUrl('https://www.amazon.co.jp/dp/B07Q42L9HJ'), false);
  assert.equal(isShortAmazonUrl(''), false);
  assert.equal(isShortAmazonUrl(null), false);
});

test('isShortAmazonUrl: amzn.asia / amzn.eu も検出', () => {
  assert.equal(isShortAmazonUrl('https://amzn.asia/d/abc'), true);
  assert.equal(isShortAmazonUrl('https://amzn.eu/d/xyz'), true);
});

// =============================================================================
// buildAmazonCoverUrl (refined-6 追加 — 表紙画像フォールバック)
// =============================================================================

test('buildAmazonCoverUrl: ISBN-10 から images-na の URL を組み立てる', () => {
  const url = buildAmazonCoverUrl({ isbn10: '4334767060' });
  assert.equal(
    url,
    'https://images-na.ssl-images-amazon.com/images/P/4334767060.09.LZZZZZZZ.jpg'
  );
});

test('buildAmazonCoverUrl: 数字10桁の ISBN を渡したら paper 用の URL', () => {
  const url = buildAmazonCoverUrl({ isbn10: '4061594850' });
  assert.equal(
    url,
    'https://images-na.ssl-images-amazon.com/images/P/4061594850.09.LZZZZZZZ.jpg'
  );
});

test('buildAmazonCoverUrl: Kindle ASIN(B始まり)は m.media-amazon の URL', () => {
  const url = buildAmazonCoverUrl({ asin: 'B07Q42L9HJ' });
  assert.equal(url, 'https://m.media-amazon.com/images/P/B07Q42L9HJ.jpg');
});

test('buildAmazonCoverUrl: isbn10 と asin 両方渡したら isbn10 を優先', () => {
  const url = buildAmazonCoverUrl({ isbn10: '4061594850', asin: 'B07Q42L9HJ' });
  assert.equal(
    url,
    'https://images-na.ssl-images-amazon.com/images/P/4061594850.09.LZZZZZZZ.jpg'
  );
});

test('buildAmazonCoverUrl: asin が数字10桁(=ISBN-10互換)なら paper として扱う', () => {
  // AddBook などで extractAsinFromAmazonUrl の戻り値の asin だけ渡されるケース
  const url = buildAmazonCoverUrl({ asin: '4334767060' });
  assert.equal(
    url,
    'https://images-na.ssl-images-amazon.com/images/P/4334767060.09.LZZZZZZZ.jpg'
  );
});

test('buildAmazonCoverUrl: 空 / null / undefined / 不正は null', () => {
  assert.equal(buildAmazonCoverUrl({}), null);
  assert.equal(buildAmazonCoverUrl({ isbn10: '', asin: '' }), null);
  assert.equal(buildAmazonCoverUrl({ isbn10: null, asin: null }), null);
  assert.equal(buildAmazonCoverUrl(null), null);
  assert.equal(buildAmazonCoverUrl(undefined), null);
});

test('buildAmazonCoverUrl: 不正な ASIN/ISBN は null', () => {
  // 9桁、11桁、英字混じり (B以外) は ISBN-10 として却下
  assert.equal(buildAmazonCoverUrl({ isbn10: '12345' }), null);
  assert.equal(buildAmazonCoverUrl({ isbn10: '40615948500' }), null);
  // ASIN 側の場合: B始まり以外で英字混じりは想定外 → null
  assert.equal(buildAmazonCoverUrl({ asin: 'XYZQWERT12' }), null);
});
