// ストブラリ — tagAggregation.js のユニットテスト(refined-3 から継承、34件)
// 実行: node --test src/lib/__tests__/tagAggregation.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  collectBookSummaryTags,
  collectSnippetTags,
  aggregateTagCounts,
  aggregateTagTopN,
  findItemsForTag,
  bookSummaryMatchesTags,
  evaluateLibraryFilter,
  parseLibraryFilterQuery,
  buildLibraryFilterQuery,
} from '../tagAggregation.js';

// =============================================================================
// テスト用フィクスチャ
// =============================================================================

const TAGS = [
  { name: 'love', kind: 'theme', label_ja: '愛' },
  { name: 'loss', kind: 'theme', label_ja: '喪失' },
  { name: 'identity', kind: 'theme', label_ja: '自己同一性' },
  { name: 'door', kind: 'motif', label_ja: '扉' },
  { name: 'mirror', kind: 'motif', label_ja: '鏡' },
  { name: 'mystery', kind: 'genre', label_ja: 'ミステリー' },
  { name: 'literary', kind: 'genre', label_ja: '純文学' },
];

const BOOKS = [
  { id: 'b1', title: 'ノルウェイの森', author: '村上春樹', format: 'paper' },
  { id: 'b2', title: '百年の孤独', author: 'マルケス', format: 'paper' },
  { id: 'b3', title: 'デューン砂の惑星', author: 'ハーバート', format: 'kindle' },
  { id: 'b4', title: '罪と罰', author: 'ドストエフスキー', format: 'paper' },
  { id: 'b5', title: 'カフカの変身', author: 'カフカ', format: 'kindle' },
];

const SUMMARIES = [
  { id: 's1', bookId: 'b1', read_status: 'finished', genre_tags: ['literary'], theme_tags: ['love', 'loss'] },
  { id: 's2', bookId: 'b2', read_status: 'finished', genre_tags: ['literary'], theme_tags: ['identity'] },
  { id: 's3', bookId: 'b3', read_status: 'reading',  genre_tags: [],           theme_tags: ['identity', 'door'] },
  { id: 's4', bookId: 'b4', read_status: 'finished', genre_tags: ['literary'], theme_tags: ['love', 'identity'] },
  // b5 にはまだ summary 無し
];

const SNIPPETS = [
  { id: 'sn1', bookId: 'b1', tags: ['love', 'door'] },
  { id: 'sn2', bookId: 'b1', tags: ['loss'] },
  { id: 'sn3', bookId: 'b2', tags: ['identity', 'mirror'] },
  { id: 'sn4', bookId: 'b3', tags: [] },
];

// =============================================================================
// 1. 空入力
// =============================================================================

test('空入力で aggregateTagCounts は空 Map を返す', () => {
  const m = aggregateTagCounts({ bookSummaries: [], snippets: [] });
  assert.equal(m.size, 0);
});

test('空入力で aggregateTagTopN は空配列', () => {
  const arr = aggregateTagTopN({ bookSummaries: [], snippets: [], tags: [] });
  assert.deepEqual(arr, []);
});

test('空入力で evaluateLibraryFilter は空配列', () => {
  const r = evaluateLibraryFilter({ books: [], bookSummaries: [], filters: {} });
  assert.deepEqual(r, []);
});

test('引数 undefined でも壊れない', () => {
  assert.deepEqual(collectBookSummaryTags(undefined), []);
  assert.deepEqual(collectSnippetTags(undefined), []);
  assert.equal(aggregateTagCounts().size, 0);
});

// =============================================================================
// 2. 単一タグの集計
// =============================================================================

test('aggregateTagCounts: BookSummary だけ', () => {
  const m = aggregateTagCounts({ bookSummaries: SUMMARIES, snippets: [] });
  assert.equal(m.get('love').bookCount, 2);
  assert.equal(m.get('love').snippetCount, 0);
  assert.equal(m.get('love').total, 2);
  assert.equal(m.get('identity').bookCount, 3);
  assert.equal(m.get('literary').bookCount, 3);
});

test('aggregateTagCounts: Snippet だけ', () => {
  const m = aggregateTagCounts({ bookSummaries: [], snippets: SNIPPETS });
  assert.equal(m.get('love').snippetCount, 1);
  assert.equal(m.get('love').bookCount, 0);
  assert.equal(m.get('door').snippetCount, 1);
  assert.equal(m.get('mirror').snippetCount, 1);
});

test('aggregateTagCounts: 横断合算', () => {
  const m = aggregateTagCounts({ bookSummaries: SUMMARIES, snippets: SNIPPETS });
  assert.equal(m.get('love').total, 3);
  assert.equal(m.get('love').bookCount, 2);
  assert.equal(m.get('love').snippetCount, 1);
  assert.equal(m.get('door').total, 2);
  assert.equal(m.get('mirror').total, 1);
});

test('findItemsForTag: 単一タグに紐づく書籍と抜き書きを返す', () => {
  const r = findItemsForTag({ tagName: 'love', bookSummaries: SUMMARIES, snippets: SNIPPETS });
  assert.equal(r.totalBooks, 2);
  assert.equal(r.totalSnippets, 1);
  assert.deepEqual(r.books.map((b) => b.bookId).sort(), ['b1', 'b4']);
  assert.deepEqual(r.snippets.map((s) => s.id), ['sn1']);
});

test('findItemsForTag: 該当ゼロ', () => {
  const r = findItemsForTag({ tagName: 'sf', bookSummaries: SUMMARIES, snippets: SNIPPETS });
  assert.equal(r.totalBooks, 0);
  assert.equal(r.totalSnippets, 0);
});

test('findItemsForTag: tagName 空で安全', () => {
  const r = findItemsForTag({ tagName: '', bookSummaries: SUMMARIES, snippets: SNIPPETS });
  assert.equal(r.totalBooks, 0);
  assert.equal(r.totalSnippets, 0);
});

// =============================================================================
// 3. AND / OR
// =============================================================================

test('bookSummaryMatchesTags: AND 全合致のみ true', () => {
  const s = SUMMARIES[0];
  assert.equal(bookSummaryMatchesTags(s, ['love', 'loss'], 'and'), true);
  assert.equal(bookSummaryMatchesTags(s, ['love', 'identity'], 'and'), false);
});

test('bookSummaryMatchesTags: OR 1件でも一致なら true', () => {
  const s = SUMMARIES[0];
  assert.equal(bookSummaryMatchesTags(s, ['love', 'identity'], 'or'), true);
  assert.equal(bookSummaryMatchesTags(s, ['mystery', 'sf'], 'or'), false);
});

test('bookSummaryMatchesTags: 必須タグなしなら無条件 true', () => {
  const s = SUMMARIES[0];
  assert.equal(bookSummaryMatchesTags(s, [], 'and'), true);
  assert.equal(bookSummaryMatchesTags(s, [], 'or'), true);
});

test('evaluateLibraryFilter: AND で love+identity → b4 のみ', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { tags: ['love', 'identity'], tagOp: 'and' },
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].book.id, 'b4');
});

test('evaluateLibraryFilter: OR で love or identity → b1, b2, b3, b4', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { tags: ['love', 'identity'], tagOp: 'or' },
  });
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((x) => x.book.id).sort(), ['b1', 'b2', 'b3', 'b4']);
});

// =============================================================================
// 4. 形式・読書ステータスフィルタ
// =============================================================================

test('evaluateLibraryFilter: format=kindle → b3, b5', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { formats: ['kindle'] },
  });
  assert.deepEqual(r.map((x) => x.book.id).sort(), ['b3', 'b5']);
});

test('evaluateLibraryFilter: read_status=reading → b3 のみ', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { readStatuses: ['reading'] },
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].book.id, 'b3');
});

test('evaluateLibraryFilter: summary 未作成の本は read_status=unread 扱い', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { readStatuses: ['unread'] },
  });
  assert.deepEqual(r.map((x) => x.book.id), ['b5']);
});

test('evaluateLibraryFilter: フリーテキストで部分一致', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { query: 'カフカ' },
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].book.id, 'b5');
});

test('evaluateLibraryFilter: 複合(format=paper + 読了 + love AND)', () => {
  const r = evaluateLibraryFilter({
    books: BOOKS, bookSummaries: SUMMARIES,
    filters: { formats: ['paper'], readStatuses: ['finished'], tags: ['love'], tagOp: 'and' },
  });
  assert.deepEqual(r.map((x) => x.book.id).sort(), ['b1', 'b4']);
});

// =============================================================================
// 5. Top10 ソート
// =============================================================================

test('aggregateTagTopN: total 降順で並ぶ', () => {
  const arr = aggregateTagTopN({ bookSummaries: SUMMARIES, snippets: SNIPPETS, tags: TAGS, limit: 10 });
  assert.equal(arr[0].name, 'identity');
  assert.equal(arr[0].total, 4);
});

test('aggregateTagTopN: 同点 total なら bookCount 降順', () => {
  const arr = aggregateTagTopN({ bookSummaries: SUMMARIES, snippets: SNIPPETS, tags: TAGS, limit: 10 });
  const literaryIdx = arr.findIndex((t) => t.name === 'literary');
  const loveIdx = arr.findIndex((t) => t.name === 'love');
  assert.equal(arr[literaryIdx].total, 3);
  assert.equal(arr[loveIdx].total, 3);
  assert.ok(literaryIdx < loveIdx, `literary(${literaryIdx}) should be before love(${loveIdx})`);
});

test('aggregateTagTopN: limit で件数を絞る', () => {
  const arr = aggregateTagTopN({ bookSummaries: SUMMARIES, snippets: SNIPPETS, tags: TAGS, limit: 3 });
  assert.equal(arr.length, 3);
});

test('aggregateTagTopN: limit=0 で空配列', () => {
  const arr = aggregateTagTopN({ bookSummaries: SUMMARIES, snippets: SNIPPETS, tags: TAGS, limit: 0 });
  assert.deepEqual(arr, []);
});

test('aggregateTagTopN: tags テーブルから label_ja / kind を解決', () => {
  const arr = aggregateTagTopN({ bookSummaries: SUMMARIES, snippets: SNIPPETS, tags: TAGS, limit: 10 });
  const identity = arr.find((t) => t.name === 'identity');
  assert.equal(identity.label_ja, '自己同一性');
  assert.equal(identity.kind, 'theme');
});

test('aggregateTagTopN: tags テーブル無しでも label_ja=null で動く', () => {
  const arr = aggregateTagTopN({ bookSummaries: SUMMARIES, snippets: SNIPPETS, limit: 10 });
  const identity = arr.find((t) => t.name === 'identity');
  assert.equal(identity.label_ja, null);
});

// =============================================================================
// 6. URL クエリ往復
// =============================================================================

test('parseLibraryFilterQuery: tags=love,door&op=and&format=kindle', () => {
  const f = parseLibraryFilterQuery('tags=love,door&op=and&format=kindle&status=reading,finished&q=村上');
  assert.deepEqual(f.tags, ['love', 'door']);
  assert.equal(f.tagOp, 'and');
  assert.deepEqual(f.formats, ['kindle']);
  assert.deepEqual(f.readStatuses, ['reading', 'finished']);
  assert.equal(f.query, '村上');
});

test('parseLibraryFilterQuery: ? prefix も受け付ける', () => {
  const f = parseLibraryFilterQuery('?tags=love');
  assert.deepEqual(f.tags, ['love']);
  assert.equal(f.tagOp, 'or');
});

test('parseLibraryFilterQuery: 無効 op は or にフォールバック', () => {
  const f = parseLibraryFilterQuery('op=xor');
  assert.equal(f.tagOp, 'or');
});

test('buildLibraryFilterQuery: 往復で同じ', () => {
  const original = { tags: ['love', 'door'], tagOp: 'and', formats: ['kindle'], readStatuses: [], query: '' };
  const qs = buildLibraryFilterQuery(original);
  const parsed = parseLibraryFilterQuery(qs);
  assert.deepEqual(parsed.tags, original.tags);
  assert.equal(parsed.tagOp, original.tagOp);
  assert.deepEqual(parsed.formats, original.formats);
});

test('buildLibraryFilterQuery: 空フィルタは空文字', () => {
  assert.equal(buildLibraryFilterQuery({}), '');
  assert.equal(buildLibraryFilterQuery({ tags: [], tagOp: 'or' }), '');
});

// =============================================================================
// 7. Edge cases
// =============================================================================

test('BookSummary が genre_tags / theme_tags どちらか欠けてても集計できる', () => {
  const partial = [
    { id: 'p1', bookId: 'pb1', genre_tags: ['mystery'] },
    { id: 'p2', bookId: 'pb2', theme_tags: ['love'] },
    { id: 'p3', bookId: 'pb3' },
  ];
  const m = aggregateTagCounts({ bookSummaries: partial, snippets: [] });
  assert.equal(m.get('mystery').bookCount, 1);
  assert.equal(m.get('love').bookCount, 1);
});

test('Snippet.tags が undefined でも壊れない', () => {
  const sn = [{ id: 'a' }, { id: 'b', tags: null }];
  const m = aggregateTagCounts({ bookSummaries: [], snippets: sn });
  assert.equal(m.size, 0);
});

test('collectBookSummaryTags: genre + theme の重複排除', () => {
  const s = { genre_tags: ['love'], theme_tags: ['love', 'loss'] };
  const tags = collectBookSummaryTags(s);
  assert.equal(tags.length, 2);
  assert.ok(tags.includes('love'));
  assert.ok(tags.includes('loss'));
});
