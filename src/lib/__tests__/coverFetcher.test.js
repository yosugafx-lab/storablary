// coverFetcher ユニットテスト(refined-5 新規)
//
// fetch をモックして openBD レスポンスのパースを検証する。
// 実際のネットワーク通信は行わない。
//
// 実行: node --test src/lib/__tests__/coverFetcher.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchCoverFromOpenBD,
  fetchCoverFromAmazonUrl,
  readCoverFile,
} from '../coverFetcher.js';

// =============================================================================
// fetch モック生成ヘルパ
// =============================================================================

/**
 * 引数で渡された配列(openBD レスポンス)を返すモック fetch を作る。
 */
function makeMockFetch(payload, { status = 200, ok = true } = {}) {
  return async (_url, _opts) => ({
    ok,
    status,
    async json() {
      return payload;
    },
  });
}

function makeFailingFetch(errorMessage = 'mock network error') {
  return async () => {
    throw new Error(errorMessage);
  };
}

// =============================================================================
// fetchCoverFromOpenBD
// =============================================================================

test('fetchCoverFromOpenBD: 正常応答(summary 完備)', async () => {
  const payload = [{
    summary: {
      isbn: '9784061594852',
      title: '物語の体操',
      author: '大塚 英志',
      publisher: '講談社',
      pubdate: '2003-05',
      cover: 'https://cover.openbd.jp/9784061594852.jpg',
    },
  }];
  const r = await fetchCoverFromOpenBD('4061594850', { fetchImpl: makeMockFetch(payload), retries: 0 });
  assert.equal(r.title, '物語の体操');
  assert.equal(r.author, '大塚 英志');
  assert.equal(r.publisher, '講談社');
  assert.equal(r.pubdate, '2003-05');
  assert.equal(r.coverUrl, 'https://cover.openbd.jp/9784061594852.jpg');
  assert.equal(r.error, null);
});

test('fetchCoverFromOpenBD: not_found(配列が [null])', async () => {
  const r = await fetchCoverFromOpenBD('9999999999', {
    fetchImpl: makeMockFetch([null]),
    retries: 0,
  });
  assert.equal(r.coverUrl, null);
  assert.equal(r.title, null);
  assert.equal(r.error, 'not_found');
});

test('fetchCoverFromOpenBD: not_found(空配列)', async () => {
  const r = await fetchCoverFromOpenBD('9999999999', {
    fetchImpl: makeMockFetch([]),
    retries: 0,
  });
  assert.equal(r.error, 'not_found');
});

test('fetchCoverFromOpenBD: HTTP エラー応答', async () => {
  const r = await fetchCoverFromOpenBD('4061594850', {
    fetchImpl: makeMockFetch({}, { ok: false, status: 503 }),
    retries: 0,
  });
  assert.match(r.error, /^http_503/);
});

test('fetchCoverFromOpenBD: ネットワーク失敗(リトライ後も失敗)', async () => {
  const r = await fetchCoverFromOpenBD('4061594850', {
    fetchImpl: makeFailingFetch('ECONNREFUSED'),
    retries: 1,
  });
  assert.match(r.error, /^network:/);
});

test('fetchCoverFromOpenBD: ISBN 未指定', async () => {
  const r = await fetchCoverFromOpenBD('', { fetchImpl: makeMockFetch([]), retries: 0 });
  assert.equal(r.error, 'no_isbn');
});

test('fetchCoverFromOpenBD: ISBN-10 を渡したら自動で ISBN-13 にして問い合わせる', async () => {
  let capturedUrl = null;
  const fetchImpl = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      status: 200,
      async json() {
        return [{ summary: { title: 'OK', cover: null, author: null } }];
      },
    };
  };
  await fetchCoverFromOpenBD('4061594850', { fetchImpl, retries: 0 });
  assert.match(capturedUrl, /isbn=9784061594852/);
});

// =============================================================================
// fetchCoverFromAmazonUrl(統合)
// =============================================================================

test('fetchCoverFromAmazonUrl: 紙の本の URL → 成功', async () => {
  const payload = [{
    summary: {
      isbn: '9784061594852',
      title: '物語の体操',
      author: '大塚 英志',
      cover: 'https://cover.openbd.jp/9784061594852.jpg',
    },
  }];
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/4061594850',
    { fetchImpl: makeMockFetch(payload), retries: 0 }
  );
  assert.equal(r.ok, true);
  assert.equal(r.title, '物語の体操');
  assert.equal(r.coverUrl, 'https://cover.openbd.jp/9784061594852.jpg');
  assert.equal(r.format, 'paper');
  assert.equal(r.source, 'openbd');
});

test('fetchCoverFromAmazonUrl: Kindle ASIN は asin_only_kindle で返す', async () => {
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/B07Q42L9HJ',
    { fetchImpl: makeMockFetch([]), retries: 0 }
  );
  assert.equal(r.ok, false);
  assert.equal(r.error, 'asin_only_kindle');
  assert.equal(r.asin, 'B07Q42L9HJ');
  assert.equal(r.format, 'kindle');
});

test('fetchCoverFromAmazonUrl: 認識できない URL は asin_isbn_extract_failed', async () => {
  const r = await fetchCoverFromAmazonUrl('https://example.com/foo', {
    fetchImpl: makeMockFetch([]),
    retries: 0,
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'asin_isbn_extract_failed');
});

test('fetchCoverFromAmazonUrl: amzn.to 短縮 URL は short_url で返す(fetch せず)', async () => {
  let fetchCalled = false;
  const fetchImpl = async () => {
    fetchCalled = true;
    return { ok: true, status: 200, async json() { return []; } };
  };
  const r = await fetchCoverFromAmazonUrl('https://amzn.to/3abcd', { fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'short_url');
  assert.equal(fetchCalled, false, 'amzn.to 検出時は fetch を呼ばないこと');
});

test('fetchCoverFromAmazonUrl: openBD で見つからない場合 openbd_not_found', async () => {
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/9999999999',
    { fetchImpl: makeMockFetch([null]), retries: 0 }
  );
  assert.equal(r.ok, false);
  assert.match(r.error, /^openbd_not_found/);
  // ASIN 抽出は成功している
  assert.equal(r.asin, '9999999999');
});

// =============================================================================
// readCoverFile
// =============================================================================

test('readCoverFile: file 未指定はエラー', async () => {
  await assert.rejects(() => readCoverFile(null), /file 必須/);
});

test('readCoverFile: 画像でない MIME はエラー', async () => {
  await assert.rejects(
    () => readCoverFile({ type: 'application/pdf', size: 100 }),
    /画像ファイルではありません/
  );
});

test('readCoverFile: 5MB を超えるファイルはエラー', async () => {
  await assert.rejects(
    () => readCoverFile({ type: 'image/jpeg', size: 6 * 1024 * 1024 }),
    /上限 5MB/
  );
});

// =============================================================================
// refined-6: 表紙画像フォールバック(openBD cover 空 → Amazon)
// =============================================================================

test('fetchCoverFromAmazonUrl: openBD は書誌を返したが cover が空文字 → Amazon にフォールバック', async () => {
  // openBD は title/author は返すが cover を持たない書籍が多い(本人報告のバグの本質)
  const payload = [{
    summary: {
      isbn: '9784334767068',
      title: 'テスト書籍',
      author: 'テスト著者',
      publisher: 'テスト社',
      pubdate: '2023',
      cover: '', // ← cover が空
    },
  }];
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/4334767060',
    { fetchImpl: makeMockFetch(payload), retries: 0 }
  );
  assert.equal(r.ok, true, 'タイトルが取れていれば成功扱い');
  assert.equal(r.title, 'テスト書籍');
  assert.equal(
    r.coverUrl,
    'https://images-na.ssl-images-amazon.com/images/P/4334767060.09.LZZZZZZZ.jpg',
    'openBD cover 空時は Amazon URL にフォールバック'
  );
  assert.equal(r.coverSource, 'amazon');
  assert.equal(r.source, 'openbd_with_amazon_cover');
});

test('fetchCoverFromAmazonUrl: openBD cover が null の時も Amazon にフォールバック', async () => {
  const payload = [{
    summary: {
      isbn: '9784061594852',
      title: '物語の体操',
      author: '大塚 英志',
      cover: null,
    },
  }];
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/4061594850',
    { fetchImpl: makeMockFetch(payload), retries: 0 }
  );
  assert.equal(r.ok, true);
  assert.equal(
    r.coverUrl,
    'https://images-na.ssl-images-amazon.com/images/P/4061594850.09.LZZZZZZZ.jpg'
  );
  assert.equal(r.coverSource, 'amazon');
});

test('fetchCoverFromAmazonUrl: openBD が cover を返したら openbd ソースのまま', async () => {
  const payload = [{
    summary: {
      isbn: '9784061594852',
      title: '物語の体操',
      author: '大塚 英志',
      cover: 'https://cover.openbd.jp/9784061594852.jpg',
    },
  }];
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/4061594850',
    { fetchImpl: makeMockFetch(payload), retries: 0 }
  );
  assert.equal(r.ok, true);
  assert.equal(r.coverUrl, 'https://cover.openbd.jp/9784061594852.jpg');
  assert.equal(r.coverSource, 'openbd');
  assert.equal(r.source, 'openbd');
});

test('fetchCoverFromAmazonUrl: Kindle ASIN でも Amazon 画像 URL を返す(書誌は無し)', async () => {
  // refined-6 設計ノート D: asin_only_kindle でも Amazon 画像を返す
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/B07Q42L9HJ',
    { fetchImpl: makeMockFetch([]), retries: 0 }
  );
  assert.equal(r.ok, false, '書誌が取れていないので ok=false 維持');
  assert.equal(r.error, 'asin_only_kindle');
  // 表紙だけは取得可能(Amazon 画像)
  assert.equal(r.coverUrl, 'https://m.media-amazon.com/images/P/B07Q42L9HJ.jpg');
  assert.equal(r.coverSource, 'amazon');
  assert.equal(r.asin, 'B07Q42L9HJ');
  assert.equal(r.format, 'kindle');
});

test('fetchCoverFromAmazonUrl: openBD not_found の時は Amazon フォールバックを試みない', async () => {
  // refined-6 仕様: openBD で書誌そのものが無い時は Amazon 画像があっても保存しない
  // (本のタイトルすら無い状態で表紙だけ保存しても本人にとって意味が無い)
  const r = await fetchCoverFromAmazonUrl(
    'https://www.amazon.co.jp/dp/9999999999',
    { fetchImpl: makeMockFetch([null]), retries: 0 }
  );
  assert.equal(r.ok, false);
  assert.match(r.error, /^openbd_not_found/);
  assert.equal(r.coverUrl, null);
});
