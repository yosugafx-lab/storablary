// ストブラリ — bookSummary ヘルパのテスト(refined-7 で新設)
// 主目的: addFavorite の `point` キー対応(refined-7) と旧 `quote` 互換

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addFavorite,
  removeFavorite,
  reorderFavorites,
  validateBookSummaryPatch,
  AI_SUMMARY_TARGET_CHARS,
  AI_SUMMARY_MAX_CHARS,
} from '../bookSummary.js';

function makeSummary() {
  return {
    id: 'sum1', bookId: 'b1', favorites: [],
    updated_at: '2026-04-29T00:00:00.000Z',
  };
}

test('addFavorite: 新キー point で追加できる', () => {
  const s = makeSummary();
  const next = addFavorite(s, { point: '雨が好き', page: 'p.10', memo: '' });
  assert.equal(next.favorites.length, 1);
  assert.equal(next.favorites[0].point, '雨が好き');
  assert.equal('quote' in next.favorites[0], false);
  // 元 summary は破壊しない(immutable)
  assert.equal(s.favorites.length, 0);
});

test('addFavorite: 旧キー quote 互換 — point に転記して内部表現は新キーに統一', () => {
  const s = makeSummary();
  const next = addFavorite(s, { quote: '旧コードからの呼出', page: '', memo: '' });
  assert.equal(next.favorites[0].point, '旧コードからの呼出');
  assert.equal('quote' in next.favorites[0], false);
});

test('addFavorite: 両方指定したら point が優先', () => {
  const s = makeSummary();
  const next = addFavorite(s, { point: '新', quote: '旧' });
  assert.equal(next.favorites[0].point, '新');
});

test('addFavorite: point 空文字でエラー', () => {
  const s = makeSummary();
  assert.throws(() => addFavorite(s, { point: '' }), /point 必須/);
  assert.throws(() => addFavorite(s, {}), /point 必須/);
});

test('addFavorite: 複数追加で order が連番', () => {
  let s = makeSummary();
  s = addFavorite(s, { point: 'A' });
  s = addFavorite(s, { point: 'B' });
  s = addFavorite(s, { point: 'C' });
  assert.equal(s.favorites.length, 3);
  assert.equal(s.favorites[0].order, 0);
  assert.equal(s.favorites[1].order, 1);
  assert.equal(s.favorites[2].order, 2);
});

test('removeFavorite + reorderFavorites: 既存ロジックと整合', () => {
  let s = makeSummary();
  s = addFavorite(s, { point: 'A' });
  s = addFavorite(s, { point: 'B' });
  s = addFavorite(s, { point: 'C' });
  // B を消す
  const idB = s.favorites[1].id;
  s = removeFavorite(s, idB);
  assert.equal(s.favorites.length, 2);
  assert.equal(s.favorites[0].point, 'A');
  assert.equal(s.favorites[1].point, 'C');
  // 並べ替え
  s = reorderFavorites(s, 0, 1);
  assert.equal(s.favorites[0].point, 'C');
  assert.equal(s.favorites[1].point, 'A');
});

test('validateBookSummaryPatch: ai_summary の上限が refined-7 で 3000 字に下がっている', () => {
  // refined-7: AI_SUMMARY_MAX_CHARS = 3000
  assert.equal(AI_SUMMARY_MAX_CHARS, 3000);
  assert.equal(AI_SUMMARY_TARGET_CHARS, 1000);

  const ok = validateBookSummaryPatch({ ai_summary: 'a'.repeat(2999) });
  assert.equal(ok.ok, true);

  const ng = validateBookSummaryPatch({ ai_summary: 'a'.repeat(3001) });
  assert.equal(ng.ok, false);
  assert.match(ng.errors.join(','), /3000/);
});
