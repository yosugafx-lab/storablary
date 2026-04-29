// bookCreate ユニットテスト(refined-5 新規)
//
// Dexie テーブルを最小限の fake で再現してテストする。
// fake-indexeddb への依存を増やさず、shape だけ合わせた純粋な JS オブジェクトで検証。
//
// 実行: node --test src/lib/__tests__/bookCreate.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBookWithSummary,
  buildBookParamsFromFetchResult,
} from '../bookCreate.js';

// =============================================================================
// Dexie テーブルの fake 実装
// =============================================================================

/**
 * Dexie テーブルの最小限の fake。
 * 本物の Dexie の where().equals().first() / .filter().first() / put() / add() を
 * メモリ配列で再現する。
 */
function makeFakeTable() {
  const records = [];

  const collectionFor = (predicate) => {
    let filtered = records.filter(predicate);
    return {
      filter(fn) {
        filtered = filtered.filter(fn);
        return this;
      },
      async first() {
        return filtered[0] || null;
      },
      async toArray() {
        return [...filtered];
      },
    };
  };

  return {
    _records: records,
    where(field) {
      return {
        equals(value) {
          return collectionFor((r) => r[field] === value);
        },
      };
    },
    async put(record) {
      // 同じ id があれば置換、無ければ追加
      const idx = records.findIndex((r) => r.id === record.id);
      if (idx >= 0) records[idx] = record;
      else records.push(record);
      return record.id;
    },
    async add(record) {
      records.push(record);
      return record.id;
    },
    async get(id) {
      return records.find((r) => r.id === id) || null;
    },
    async toArray() {
      return [...records];
    },
  };
}

// =============================================================================
// createBookWithSummary
// =============================================================================

test('createBookWithSummary: 新規作成(紙の本、ASIN/ISBN あり)', async () => {
  const books = makeFakeTable();
  const bookSummaries = makeFakeTable();
  const r = await createBookWithSummary({
    booksTable: books,
    bookSummariesTable: bookSummaries,
    title: '物語の体操',
    author: '大塚 英志',
    asin: '4061594850',
    isbn: '4061594850',
    format: 'paper',
    publisher: '講談社',
    pubdate: '2003-05',
    coverUrl: 'https://cover.openbd.jp/9784061594852.jpg',
    amazonUrl: 'https://www.amazon.co.jp/dp/4061594850',
  });
  assert.equal(r.isNew, true);
  assert.equal(typeof r.bookId, 'string');
  assert.equal(typeof r.bookSummaryId, 'string');

  // 書き込まれた中身を検証
  assert.equal(books._records.length, 1);
  const book = books._records[0];
  assert.equal(book.title, '物語の体操');
  assert.equal(book.author, '大塚 英志');
  assert.equal(book.asin, '4061594850');
  assert.equal(book.format, 'paper');
  assert.equal(book.publisher, '講談社');

  assert.equal(bookSummaries._records.length, 1);
  const summary = bookSummaries._records[0];
  assert.equal(summary.bookId, book.id);
  assert.equal(summary.cover_url, 'https://cover.openbd.jp/9784061594852.jpg');
  assert.equal(summary.amazon_url, 'https://www.amazon.co.jp/dp/4061594850');
  assert.equal(summary.format, 'paper');
});

test('createBookWithSummary: 新規作成(Kindle、ASIN のみ)', async () => {
  const books = makeFakeTable();
  const bookSummaries = makeFakeTable();
  const r = await createBookWithSummary({
    booksTable: books,
    bookSummariesTable: bookSummaries,
    title: 'Kindleの本',
    author: null,
    asin: 'B07Q42L9HJ',
    isbn: null,
    format: 'kindle',
    coverUrl: null,
    amazonUrl: 'https://www.amazon.co.jp/dp/B07Q42L9HJ',
  });
  assert.equal(r.isNew, true);
  const book = books._records[0];
  assert.equal(book.format, 'kindle');
  assert.equal(book.asin, 'B07Q42L9HJ');
  assert.equal(book.isbn, null);
  assert.equal(book.author, null);
});

test('createBookWithSummary: 既存(同じ ASIN)があれば再利用、isNew=false', async () => {
  const books = makeFakeTable();
  const bookSummaries = makeFakeTable();
  const existingBookId = 'pre-existing-id';
  await books.put({
    id: existingBookId,
    title: '既存タイトル',
    author: '既存著者',
    asin: '4061594850',
    isbn: '4061594850',
    format: 'paper',
    addedAt: '2026-04-27T00:00:00.000Z',
    createdAt: '2026-04-27T00:00:00.000Z',
    updatedAt: '2026-04-27T00:00:00.000Z',
  });
  await bookSummaries.add({
    id: 'pre-summary-id',
    bookId: existingBookId,
    cover_url: 'old.jpg',
    amazon_url: null,
    read_status: 'unread',
    format: 'paper',
    characters: [],
    favorites: [],
    created_at: '2026-04-27T00:00:00.000Z',
    updated_at: '2026-04-27T00:00:00.000Z',
  });

  const r = await createBookWithSummary({
    booksTable: books,
    bookSummariesTable: bookSummaries,
    title: '別の名前で渡しても',
    author: '別の著者',
    asin: '4061594850',
    format: 'paper',
  });

  assert.equal(r.isNew, false);
  assert.equal(r.bookId, existingBookId);
  assert.equal(books._records.length, 1, '新規 book を作らないこと');
  assert.equal(bookSummaries._records.length, 1, '既存 summary を再利用すること');
});

test('createBookWithSummary: 既存(同じ title+author)があれば再利用', async () => {
  const books = makeFakeTable();
  const bookSummaries = makeFakeTable();
  const existingBookId = 'existing-id-2';
  await books.put({
    id: existingBookId,
    title: '同名の本',
    author: '同じ著者',
    asin: null, // ASIN は無いが、title+author で一致
    isbn: null,
    format: 'paper',
    addedAt: '2026-04-27T00:00:00.000Z',
    createdAt: '2026-04-27T00:00:00.000Z',
    updatedAt: '2026-04-27T00:00:00.000Z',
  });
  await bookSummaries.add({
    id: 'existing-summary',
    bookId: existingBookId,
    cover_url: null,
    amazon_url: null,
    read_status: 'unread',
    format: 'paper',
    characters: [],
    favorites: [],
    created_at: '2026-04-27T00:00:00.000Z',
    updated_at: '2026-04-27T00:00:00.000Z',
  });

  const r = await createBookWithSummary({
    booksTable: books,
    bookSummariesTable: bookSummaries,
    title: '同名の本',
    author: '同じ著者',
    asin: 'B07XXX0001', // 違う ASIN だが title+author 一致が優先される
    format: 'kindle',
  });

  assert.equal(r.isNew, false);
  assert.equal(r.bookId, existingBookId);
});

test('createBookWithSummary: title が空でも保存できる(タイトル不明 で代替)', async () => {
  const books = makeFakeTable();
  const bookSummaries = makeFakeTable();
  const r = await createBookWithSummary({
    booksTable: books,
    bookSummariesTable: bookSummaries,
    title: '',
    author: null,
    asin: 'B0XXAAAA01',
    format: 'kindle',
  });
  assert.equal(r.isNew, true);
  assert.equal(books._records[0].title, 'タイトル不明');
});

test('createBookWithSummary: テーブル未指定はエラー', async () => {
  await assert.rejects(
    () => createBookWithSummary({ title: 'foo' }),
    /booksTable \/ bookSummariesTable 必須/
  );
});

// =============================================================================
// buildBookParamsFromFetchResult
// =============================================================================

test('buildBookParamsFromFetchResult: 取得結果から params を整形', () => {
  const fetchResult = {
    ok: true,
    coverUrl: 'https://cover.example/a.jpg',
    title: 'タイトル',
    author: '著者',
    publisher: '出版社',
    pubdate: '2026-01',
    asin: '4061594850',
    isbn: '4061594850',
    format: 'paper',
  };
  const p = buildBookParamsFromFetchResult(fetchResult, { amazonUrl: 'https://example/dp/x' });
  assert.equal(p.title, 'タイトル');
  assert.equal(p.author, '著者');
  assert.equal(p.format, 'paper');
  assert.equal(p.coverUrl, 'https://cover.example/a.jpg');
  assert.equal(p.amazonUrl, 'https://example/dp/x');
});

test('buildBookParamsFromFetchResult: 手動上書きが優先される', () => {
  const fetchResult = {
    title: 'A',
    author: 'B',
    format: 'paper',
  };
  const p = buildBookParamsFromFetchResult(fetchResult, {
    title: '上書きタイトル',
    author: '上書き著者',
  });
  assert.equal(p.title, '上書きタイトル');
  assert.equal(p.author, '上書き著者');
  assert.equal(p.format, 'paper');
});

test('buildBookParamsFromFetchResult: null フォールバック', () => {
  const p = buildBookParamsFromFetchResult(null, null);
  assert.equal(p.title, '');
  assert.equal(p.author, null);
  assert.equal(p.format, 'paper');
});
