// tagOperations(Dexie 操作レイヤ)— refined-8 新規
// fake テーブルで CRUD + カスケード削除を検証する。
//
// 実行: node --test src/lib/__tests__/tagOperations.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTag,
  updateTag,
  planDeleteTag,
  deleteTagWithCascade,
} from '../tagOperations.js';

// =============================================================================
// fake Dexie テーブル(bookCreate.test.js と同じパターン)
// =============================================================================

function makeFakeTable(seed = []) {
  const records = [...seed];
  return {
    _records: records,
    async toArray() {
      return [...records];
    },
    async get(id) {
      return records.find((r) => r.id === id) || null;
    },
    async put(record) {
      const idx = records.findIndex((r) => r.id === record.id);
      if (idx >= 0) records[idx] = record;
      else records.push(record);
      return record.id;
    },
    async delete(id) {
      const idx = records.findIndex((r) => r.id === id);
      if (idx >= 0) records.splice(idx, 1);
      return undefined;
    },
  };
}

// =============================================================================
// createTag
// =============================================================================

test('createTag: 自由タグを正しく書き込む', async () => {
  const tagsTable = makeFakeTable([]);
  const r = await createTag({
    tagsTable,
    draft: { label_ja: '駅前広場', kind: 'setting' },
    opts: { idFn: () => 'new-id', rngFn: () => '12345678', now: 'T0' },
  });
  assert.equal(r.ok, true);
  assert.equal(tagsTable._records.length, 1);
  const saved = tagsTable._records[0];
  assert.equal(saved.id, 'new-id');
  assert.equal(saved.label_ja, '駅前広場');
  assert.equal(saved.kind, 'setting');
  assert.equal(saved.builtin, false);
  assert.equal(saved.name, 't-12345678');
});

test('createTag: 検証エラー時は DB に書き込まない', async () => {
  const tagsTable = makeFakeTable([]);
  const r = await createTag({
    tagsTable,
    draft: { label_ja: '', kind: '' },
  });
  assert.equal(r.ok, false);
  assert.equal(tagsTable._records.length, 0);
});

// =============================================================================
// updateTag
// =============================================================================

test('updateTag: 自由タグを更新', async () => {
  const tagsTable = makeFakeTable([
    { id: 't1', name: 'foo', kind: 'theme', label_ja: 'フー', builtin: false, parentId: null, updatedAt: 'T0' },
  ]);
  const r = await updateTag({
    tagsTable,
    id: 't1',
    draft: { label_ja: 'フーフー', kind: 'motif' },
    opts: { now: 'T1' },
  });
  assert.equal(r.ok, true);
  const saved = tagsTable._records[0];
  assert.equal(saved.label_ja, 'フーフー');
  assert.equal(saved.kind, 'motif');
  assert.equal(saved.updatedAt, 'T1');
  // name は変更しない
  assert.equal(saved.name, 'foo');
});

test('updateTag: 組み込みタグの kind 変更は拒否、DB 不変', async () => {
  const tagsTable = makeFakeTable([
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true, parentId: null, updatedAt: 'T0' },
  ]);
  const r = await updateTag({
    tagsTable,
    id: 't1',
    draft: { kind: 'motif' },
  });
  assert.equal(r.ok, false);
  // 元のままのはず
  assert.equal(tagsTable._records[0].kind, 'theme');
});

// =============================================================================
// planDeleteTag / deleteTagWithCascade
// =============================================================================

test('planDeleteTag: 削除影響件数を返す', async () => {
  const tagsTable = makeFakeTable([
    { id: 't1', name: 'free', kind: 'custom', label_ja: '自由', builtin: false, parentId: null },
    { id: 't2', name: 'child', kind: 'custom', label_ja: '子', builtin: false, parentId: 't1' },
  ]);
  const bookSummariesTable = makeFakeTable([
    { id: 'b1', theme_tags: ['free'], genre_tags: [] },
  ]);
  const snippetsTable = makeFakeTable([
    { id: 's1', tags: ['free'] },
    { id: 's2', tags: ['other'] },
  ]);
  const plan = await planDeleteTag({
    tagsTable, bookSummariesTable, snippetsTable, id: 't1',
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.bookCount, 1);
  assert.equal(plan.snippetCount, 1);
  assert.deepEqual(plan.childTagIds, ['t2']);
});

test('deleteTagWithCascade: 自由タグ削除でカスケード実行', async () => {
  const tagsTable = makeFakeTable([
    { id: 't1', name: 'free', kind: 'custom', label_ja: '自由', builtin: false, parentId: null },
    { id: 't2', name: 'child', kind: 'custom', label_ja: '子', builtin: false, parentId: 't1' },
  ]);
  const bookSummariesTable = makeFakeTable([
    { id: 'b1', theme_tags: ['free', 'love'], genre_tags: [] },
    { id: 'b2', theme_tags: [], genre_tags: ['free'] },
  ]);
  const snippetsTable = makeFakeTable([
    { id: 's1', tags: ['free', 'other'] },
  ]);

  const r = await deleteTagWithCascade({
    tagsTable, bookSummariesTable, snippetsTable, id: 't1', now: 'T1',
  });
  assert.equal(r.ok, true);
  assert.equal(r.affected.bookCount, 2);
  assert.equal(r.affected.snippetCount, 1);

  // tag 本体は消えた
  assert.equal(tagsTable._records.find((t) => t.id === 't1'), undefined);
  // 子タグは残っているが parentId が null
  const child = tagsTable._records.find((t) => t.id === 't2');
  assert.equal(child.parentId, null);
  // BookSummary から name 除去
  const b1 = bookSummariesTable._records.find((b) => b.id === 'b1');
  assert.deepEqual(b1.theme_tags, ['love']);
  const b2 = bookSummariesTable._records.find((b) => b.id === 'b2');
  assert.deepEqual(b2.genre_tags, []);
  // Snippet からも除去
  const s1 = snippetsTable._records.find((s) => s.id === 's1');
  assert.deepEqual(s1.tags, ['other']);
});

test('deleteTagWithCascade: 組み込みタグは削除されない', async () => {
  const tagsTable = makeFakeTable([
    { id: 't1', name: 'love', kind: 'theme', label_ja: '愛', builtin: true, parentId: null },
  ]);
  const r = await deleteTagWithCascade({
    tagsTable, id: 't1',
  });
  assert.equal(r.ok, false);
  // タグは残っている
  assert.equal(tagsTable._records.length, 1);
});

test('deleteTagWithCascade: 影響対象が無くても削除自体は成功', async () => {
  const tagsTable = makeFakeTable([
    { id: 't1', name: 'lonely', kind: 'custom', label_ja: '孤独', builtin: false, parentId: null },
  ]);
  const bookSummariesTable = makeFakeTable([]);
  const snippetsTable = makeFakeTable([]);
  const r = await deleteTagWithCascade({
    tagsTable, bookSummariesTable, snippetsTable, id: 't1', now: 'T2',
  });
  assert.equal(r.ok, true);
  assert.equal(r.affected.bookCount, 0);
  assert.equal(r.affected.snippetCount, 0);
  assert.equal(tagsTable._records.length, 0);
});
