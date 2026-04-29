// ストブラリ — 書籍作成ヘルパ(refined-5 新設)
//
// 役割:
//   AddBook.jsx などから呼ばれて、Books と BookSummaries の 1:1 ペアを生成する。
//
// 重複ポリシー:
//   - 同じ ASIN を持つ既存 book があればそれを返す(isNew=false)
//   - 同じ (title, author) を持つ既存 book があればそれを返す(isNew=false)
//   - どちらもなければ新規作成 (isNew=true)
//
// テスト容易性:
//   - DB アクセスは最低限に絞り、引数で db / 必要テーブル群を受け取る形にしている
//   - bookCreate.test.js で fake-db を流し込んでテストする(本物の Dexie は使わない)

import { createEmptyBookSummary, FORMAT } from './bookSummary.js';

const newId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
};

const nowIso = () => new Date().toISOString();

/**
 * 入力データのうち、null や空文字を除外した部分集合を返す。
 */
function trimNulls(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== null && v !== undefined && v !== '') out[k] = v;
  }
  return out;
}

/**
 * Books と BookSummaries を 1:1 で作成。
 *
 * @param {object} params
 *   - booksTable: Dexie テーブル(books)
 *   - bookSummariesTable: Dexie テーブル(bookSummaries)
 *   - title: string (必須、空なら 'タイトル不明' で代替)
 *   - author: string|null
 *   - asin: string|null
 *   - isbn: string|null
 *   - format: 'kindle'|'paper' (既定 'paper')
 *   - publisher: string|null
 *   - pubdate: string|null
 *   - coverUrl: string|null
 *   - amazonUrl: string|null
 * @returns {Promise<{ bookId: string, bookSummaryId: string, isNew: boolean }>}
 */
export async function createBookWithSummary(params) {
  const {
    booksTable,
    bookSummariesTable,
    title,
    author = null,
    asin = null,
    isbn = null,
    format = FORMAT.PAPER,
    publisher = null,
    pubdate = null,
    coverUrl = null,
    amazonUrl = null,
  } = params || {};

  if (!booksTable || !bookSummariesTable) {
    throw new Error('createBookWithSummary: booksTable / bookSummariesTable 必須');
  }

  const safeTitle = (title && title.trim()) || 'タイトル不明';
  const now = nowIso();

  // 1. 重複検索: ASIN 一致 → (title, author) 一致 の順で
  let existing = null;
  if (asin) {
    existing = await booksTable.where('asin').equals(asin).first();
  }
  if (!existing) {
    // (title, author) で検索(author が null なら author=null のみ拾う)
    existing = await booksTable
      .where('title').equals(safeTitle)
      .filter((b) => (b.author || null) === (author || null))
      .first();
  }

  if (existing) {
    // 既存の BookSummary があるか確認、無ければ作る(lazy 補完)
    let summary = await bookSummariesTable.where('bookId').equals(existing.id).first();
    if (!summary) {
      summary = createEmptyBookSummary({ bookId: existing.id, format: existing.format || format });
      // 取得情報で BookSummary を補完
      const patch = trimNulls({ cover_url: coverUrl, amazon_url: amazonUrl });
      Object.assign(summary, patch);
      await bookSummariesTable.add(summary);
    }
    return { bookId: existing.id, bookSummaryId: summary.id, isNew: false };
  }

  // 2. 新規作成
  const bookId = newId();
  const bookRecord = {
    id: bookId,
    title: safeTitle,
    author: author || null,
    isbn: isbn || null,
    asin: asin || null,
    format: format === FORMAT.KINDLE ? 'kindle' : 'paper',
    publisher: publisher || null,
    pubdate: pubdate || null,
    addedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  await booksTable.put(bookRecord);

  const summary = createEmptyBookSummary({ bookId, format: bookRecord.format });
  if (coverUrl) summary.cover_url = coverUrl;
  if (amazonUrl) summary.amazon_url = amazonUrl;
  await bookSummariesTable.add(summary);

  return { bookId, bookSummaryId: summary.id, isNew: true };
}

/**
 * 取得結果(fetchCoverFromAmazonUrl の戻り値)+本人入力 から、
 * createBookWithSummary が受け取るパラメータ形に整形する。
 *
 * UI 側の責務を減らすためのアダプタ。
 */
export function buildBookParamsFromFetchResult(fetchResult, manualOverrides = {}) {
  const r = fetchResult || {};
  const m = manualOverrides || {};
  return {
    title: m.title ?? r.title ?? '',
    author: m.author ?? r.author ?? null,
    asin: m.asin ?? r.asin ?? null,
    isbn: m.isbn ?? r.isbn ?? null,
    format: m.format ?? r.format ?? FORMAT.PAPER,
    publisher: m.publisher ?? r.publisher ?? null,
    pubdate: m.pubdate ?? r.pubdate ?? null,
    coverUrl: m.coverUrl ?? r.coverUrl ?? null,
    amazonUrl: m.amazonUrl ?? null,
  };
}
