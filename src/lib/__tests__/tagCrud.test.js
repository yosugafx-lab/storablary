// tagCrud(純関数)— refined-8 新規
//
// 実行: node --test src/lib/__tests__/tagCrud.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  randomHex8,
  slugifyLabel,
  validateTag,
  collectDescendantIds,
  prepareCreateTag,
  prepareUpdateTag,
  prepareDeleteTag,
  buildBookSummaryTagRemovalPatch,
  buildSnippetTagRemovalPatch,
} from '../tagCrud.js';

// =============================================================================
// slugifyLabel
// =============================================================================

test('slugifyLabel: ASCII ラベル「My Tag」→ my-tag', () => {
  const slug = slugifyLabel('My Tag', []);
  assert.equal(slug, 'my-tag');
});

test('slugifyLabel: ASCII 衝突時は連番付与', () => {
  const slug = slugifyLabel('My Tag', ['my-tag']);
  assert.equal(slug, 'my-tag-1');
});

test('slugifyLabel: 日本語ラベルは t-{hex} ランダム slug', () => {
  let i = 0;
  const rng = () => `aaaaaaa${i++}`;
  const slug = slugifyLabel('父と子', [], rng);
  assert.match(slug, /^t-[0-9a-f]+/);
});

test('slugifyLabel: 日本語ラベル + ランダム slug 衝突時は再生成', () => {
  let i = 0;
  const generated = ['aaaaaaaa', 'bbbbbbbb'];
  const rng = () => generated[i++] || 'cccccccc';
  const slug = slugifyLabel('喪失', ['t-aaaaaaaa'], rng);
  assert.equal(slug, 't-bbbbbbbb');
});

test('slugifyLabel: 空ラベルは t-{hex}', () => {
  const slug = slugifyLabel('', [], () => 'deadbeef');
  assert.equal(slug, 't-deadbeef');
});

test('randomHex8: rngFn を渡せばその値を返す', () => {
  assert.equal(randomHex8(() => '1234abcd'), '1234abcd');
});

// =============================================================================
// validateTag
// =============================================================================

test('validateTag: 必須フィールド欠如はエラー', () => {
  const r = validateTag({ label_ja: '', kind: '' }, []);
  assert.equal(r.ok, false);
  assert.ok(r.errors.length >= 2);
});

test('validateTag: 不明な kind はエラー', () => {
  const r = validateTag({ label_ja: 'foo', kind: 'unknown' }, []);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /不明な種別/.test(e)));
});

test('validateTag: 同 kind 内の重複ラベルはエラー', () => {
  const existing = [
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true },
  ];
  const r = validateTag({ label_ja: '愛', kind: 'theme' }, existing);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /既に存在/.test(e)));
});

test('validateTag: 別 kind なら同名ラベル OK', () => {
  const existing = [
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true },
  ];
  const r = validateTag({ label_ja: '愛', kind: 'motif' }, existing);
  assert.equal(r.ok, true);
});

test('validateTag: 編集中の自分自身は重複扱いしない', () => {
  const existing = [
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true },
  ];
  const r = validateTag(
    { label_ja: '愛', kind: 'theme' },
    existing,
    { editingId: 't1' },
  );
  assert.equal(r.ok, true);
});

test('validateTag: 自分自身を親に指定するとエラー', () => {
  const existing = [
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: false, parentId: null },
  ];
  const r = validateTag(
    { label_ja: '愛', kind: 'theme', parentId: 't1' },
    existing,
    { editingId: 't1' },
  );
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /自分自身/.test(e)));
});

test('validateTag: 子孫タグを親にすると循環参照エラー', () => {
  const existing = [
    { id: 't1', name: 'a', kind: 'theme', label_ja: 'A', builtin: false, parentId: null },
    { id: 't2', name: 'b', kind: 'theme', label_ja: 'B', builtin: false, parentId: 't1' },
    { id: 't3', name: 'c', kind: 'theme', label_ja: 'C', builtin: false, parentId: 't2' },
  ];
  const r = validateTag(
    { label_ja: 'A', kind: 'theme', parentId: 't3' },
    existing,
    { editingId: 't1' },
  );
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /循環参照/.test(e)));
});

// =============================================================================
// collectDescendantIds
// =============================================================================

test('collectDescendantIds: 多段の子孫を全部集める', () => {
  const tags = [
    { id: 't1', parentId: null },
    { id: 't2', parentId: 't1' },
    { id: 't3', parentId: 't2' },
    { id: 't4', parentId: 't1' },
    { id: 't5', parentId: null },
  ];
  const r = collectDescendantIds('t1', tags);
  assert.deepEqual([...r].sort(), ['t2', 't3', 't4']);
});

test('collectDescendantIds: 子無しなら空 Set', () => {
  const tags = [{ id: 't1', parentId: null }];
  const r = collectDescendantIds('t1', tags);
  assert.equal(r.size, 0);
});

// =============================================================================
// prepareCreateTag
// =============================================================================

test('prepareCreateTag: 正常作成(自由タグ)', () => {
  const r = prepareCreateTag(
    { label_ja: '駅前広場', kind: 'setting' },
    [],
    { now: '2026-04-29T00:00:00Z', idFn: () => 'new-id-1', rngFn: () => '12345678' },
  );
  assert.equal(r.ok, true);
  assert.equal(r.record.id, 'new-id-1');
  assert.equal(r.record.label_ja, '駅前広場');
  assert.equal(r.record.kind, 'setting');
  assert.equal(r.record.builtin, false);
  assert.equal(r.record.parentId, null);
  assert.equal(r.record.name, 't-12345678');
  assert.equal(r.record.updatedAt, '2026-04-29T00:00:00Z');
});

test('prepareCreateTag: parentId を保持', () => {
  const existing = [
    { id: 'p1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true, parentId: null },
  ];
  const r = prepareCreateTag(
    { label_ja: '禁断の恋', kind: 'theme', parentId: 'p1' },
    existing,
    { now: '2026-04-29T00:00:00Z', idFn: () => 'new-id-2', rngFn: () => 'abcdef00' },
  );
  assert.equal(r.ok, true);
  assert.equal(r.record.parentId, 'p1');
});

test('prepareCreateTag: 検証失敗時は record を返さない', () => {
  const r = prepareCreateTag({ label_ja: '', kind: '' }, []);
  assert.equal(r.ok, false);
  assert.equal(r.record, undefined);
});

// =============================================================================
// prepareUpdateTag
// =============================================================================

test('prepareUpdateTag: 自由タグの label_ja / kind / parent をフル変更', () => {
  const tags = [
    { id: 't1', name: 'foo', kind: 'theme', label_ja: 'フー', builtin: false, parentId: null, updatedAt: 't0' },
    { id: 't2', name: 'bar', kind: 'theme', label_ja: 'バー', builtin: false, parentId: null, updatedAt: 't0' },
  ];
  const r = prepareUpdateTag(
    't1',
    { label_ja: 'フーフー', kind: 'motif', parentId: 't2' },
    tags,
    { now: 'now-1' },
  );
  assert.equal(r.ok, true);
  assert.equal(r.patch.label_ja, 'フーフー');
  assert.equal(r.patch.kind, 'motif');
  assert.equal(r.patch.parentId, 't2');
  assert.equal(r.patch.updatedAt, 'now-1');
});

test('prepareUpdateTag: 組み込みタグの kind 変更を拒否', () => {
  const tags = [
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true, parentId: null, updatedAt: 't0' },
  ];
  const r = prepareUpdateTag('t1', { kind: 'motif' }, tags);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /組み込みタグの種別/.test(e)));
});

test('prepareUpdateTag: 組み込みタグの label_ja のみ変更は OK', () => {
  const tags = [
    { id: 't1', name: 'father-son', kind: 'theme', label_ja: '父と子', builtin: true, parentId: null, updatedAt: 't0' },
  ];
  const r = prepareUpdateTag(
    't1',
    { label_ja: '親子' },
    tags,
    { now: 'now-2' },
  );
  assert.equal(r.ok, true);
  assert.equal(r.patch.label_ja, '親子');
  assert.equal(r.patch.kind, undefined, '組み込みタグの kind は patch に含まない');
});

test('prepareUpdateTag: 存在しない id はエラー', () => {
  const r = prepareUpdateTag('nope', { label_ja: 'X', kind: 'theme' }, []);
  assert.equal(r.ok, false);
});

// =============================================================================
// prepareDeleteTag
// =============================================================================

test('prepareDeleteTag: 組み込みタグは削除不可', () => {
  const tags = [
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true, parentId: null },
  ];
  const r = prepareDeleteTag('t1', tags, [], []);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /組み込みタグは削除できません/.test(e)));
});

test('prepareDeleteTag: 自由タグの削除影響件数を返す', () => {
  const tags = [
    { id: 't1', name: 'free-tag', kind: 'custom', label_ja: '自由タグ', builtin: false, parentId: null },
    { id: 't2', name: 'sub-tag', kind: 'custom', label_ja: '子タグ', builtin: false, parentId: 't1' },
  ];
  const summaries = [
    { id: 'b1', theme_tags: ['free-tag'], genre_tags: [] },
    { id: 'b2', theme_tags: [], genre_tags: ['free-tag'] },
    { id: 'b3', theme_tags: ['other'], genre_tags: [] },
  ];
  const snippets = [
    { id: 's1', tags: ['free-tag', 'other'] },
    { id: 's2', tags: ['free-tag'] },
    { id: 's3', tags: ['other'] },
  ];
  const r = prepareDeleteTag('t1', tags, summaries, snippets);
  assert.equal(r.ok, true);
  assert.equal(r.bookCount, 2);
  assert.equal(r.snippetCount, 2);
  assert.deepEqual(r.childTagIds, ['t2']);
  assert.deepEqual(r.bookSummaryIds.sort(), ['b1', 'b2']);
  assert.deepEqual(r.snippetIds.sort(), ['s1', 's2']);
});

test('prepareDeleteTag: 未使用タグの削除は影響件数 0', () => {
  const tags = [
    { id: 't1', name: 'unused', kind: 'custom', label_ja: '未使用', builtin: false, parentId: null },
  ];
  const r = prepareDeleteTag('t1', tags, [], []);
  assert.equal(r.ok, true);
  assert.equal(r.bookCount, 0);
  assert.equal(r.snippetCount, 0);
  assert.deepEqual(r.childTagIds, []);
});

test('prepareDeleteTag: 存在しない id はエラー', () => {
  const r = prepareDeleteTag('nope', [], [], []);
  assert.equal(r.ok, false);
});

// =============================================================================
// buildBookSummaryTagRemovalPatch / buildSnippetTagRemovalPatch
// =============================================================================

test('buildBookSummaryTagRemovalPatch: theme_tags / genre_tags 両方から除去', () => {
  const summary = {
    id: 'b1',
    theme_tags: ['love', 'identity'],
    genre_tags: ['love', 'mystery'],
  };
  const patch = buildBookSummaryTagRemovalPatch(summary, 'love', '2026-04-29T00:00:00Z');
  assert.deepEqual(patch.theme_tags, ['identity']);
  assert.deepEqual(patch.genre_tags, ['mystery']);
  assert.equal(patch.updated_at, '2026-04-29T00:00:00Z');
});

test('buildBookSummaryTagRemovalPatch: 該当 name が無ければ tag 配列は patch に含まれない', () => {
  const summary = { id: 'b1', theme_tags: ['identity'], genre_tags: ['mystery'] };
  const patch = buildBookSummaryTagRemovalPatch(summary, 'love', 'now');
  assert.equal(patch.theme_tags, undefined);
  assert.equal(patch.genre_tags, undefined);
  assert.equal(patch.updated_at, 'now');
});

test('buildSnippetTagRemovalPatch: tags から除去', () => {
  const snippet = { id: 's1', tags: ['love', 'identity'] };
  const patch = buildSnippetTagRemovalPatch(snippet, 'love', 'now-3');
  assert.deepEqual(patch.tags, ['identity']);
  assert.equal(patch.updatedAt, 'now-3');
});

test('buildSnippetTagRemovalPatch: 該当無しなら null', () => {
  const snippet = { id: 's1', tags: ['identity'] };
  const patch = buildSnippetTagRemovalPatch(snippet, 'love', 'now-4');
  assert.equal(patch, null);
});
