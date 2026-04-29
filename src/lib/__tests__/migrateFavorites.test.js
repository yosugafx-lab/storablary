// ストブラリ — migrateFavorites の純関数テスト(refined-7, v2 → v3)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateFavoriteItem, migrateFavoritesArray } from '../migrateFavorites.js';

test('migrateFavoriteItem: quote を point に値コピーして quote を削除する', () => {
  const input = { id: 'a1', quote: '気に入った文', page: 'p.10', memo: 'メモ', order: 0 };
  const out = migrateFavoriteItem(input);
  assert.equal(out.point, '気に入った文');
  assert.equal('quote' in out, false);
  // 他キーは保持
  assert.equal(out.id, 'a1');
  assert.equal(out.page, 'p.10');
  assert.equal(out.memo, 'メモ');
  assert.equal(out.order, 0);
  // 元オブジェクトは破壊しない
  assert.equal(input.quote, '気に入った文');
});

test('migrateFavoriteItem: 既に point があれば quote だけ捨てる(point は上書きしない)', () => {
  const input = { id: 'a2', point: '新ポイント', quote: '旧引用', memo: 'm' };
  const out = migrateFavoriteItem(input);
  assert.equal(out.point, '新ポイント');
  assert.equal('quote' in out, false);
});

test('migrateFavoriteItem: 新形式(point のみ)はそのまま返す(冪等)', () => {
  const input = { id: 'a3', point: 'P', page: '', memo: '', order: 1 };
  const out = migrateFavoriteItem(input);
  assert.deepEqual(out, input);
  // 別オブジェクトであること(防御的コピー)
  assert.notEqual(out, input);
});

test('migrateFavoriteItem: quote が空文字でも point に転記する(本人意思尊重)', () => {
  const input = { id: 'a4', quote: '', page: '', memo: '' };
  const out = migrateFavoriteItem(input);
  assert.equal(out.point, '');
  assert.equal('quote' in out, false);
});

test('migrateFavoriteItem: quote も point も無いオブジェクトは素通り', () => {
  const input = { id: 'a5', page: '', memo: 'memo' };
  const out = migrateFavoriteItem(input);
  assert.deepEqual(out, input);
  assert.equal('point' in out, false);
});

test('migrateFavoriteItem: null / undefined / プリミティブはそのまま返す', () => {
  assert.equal(migrateFavoriteItem(null), null);
  assert.equal(migrateFavoriteItem(undefined), undefined);
  assert.equal(migrateFavoriteItem('string'), 'string');
});

test('migrateFavoritesArray: 配列全体を変換する', () => {
  const input = [
    { id: '1', quote: 'a' },
    { id: '2', point: 'b' },
    { id: '3', quote: 'c', memo: 'm' },
  ];
  const out = migrateFavoritesArray(input);
  assert.equal(out.length, 3);
  assert.equal(out[0].point, 'a');
  assert.equal(out[1].point, 'b');
  assert.equal(out[2].point, 'c');
  assert.equal(out[2].memo, 'm');
  for (const f of out) assert.equal('quote' in f, false);
});

test('migrateFavoritesArray: 配列でない入力はそのまま返す', () => {
  assert.equal(migrateFavoritesArray(null), null);
  assert.equal(migrateFavoritesArray('xxx'), 'xxx');
});
