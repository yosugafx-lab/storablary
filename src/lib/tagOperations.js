// ストブラリ — タグ CRUD の Dexie 操作レイヤ(refined-8 新規)
//
// 純関数(tagCrud.js)で payload を作って、ここでだけ DB に書き込む。
// fake テーブルでテスト可能(refined-5 bookCreate.js と同じパターン)。

import {
  prepareCreateTag,
  prepareUpdateTag,
  prepareDeleteTag,
  buildBookSummaryTagRemovalPatch,
  buildSnippetTagRemovalPatch,
} from './tagCrud.js';

/**
 * 新規タグ作成。
 *
 * @param {object} args
 *   - tagsTable: Dexie テーブル(または fake)
 *   - draft: { label_ja, kind, parentId? }
 *   - opts: { now?, idFn?, rngFn? }
 * @returns {{ ok, errors, record? }}
 */
export async function createTag({ tagsTable, draft, opts }) {
  if (!tagsTable) throw new Error('createTag: tagsTable 必須');
  const allTags = await tagsTable.toArray();
  const r = prepareCreateTag(draft, allTags, opts || {});
  if (!r.ok) return r;
  await tagsTable.put(r.record);
  return r;
}

/**
 * 既存タグを更新。
 */
export async function updateTag({ tagsTable, id, draft, opts }) {
  if (!tagsTable) throw new Error('updateTag: tagsTable 必須');
  const allTags = await tagsTable.toArray();
  const r = prepareUpdateTag(id, draft, allTags, opts || {});
  if (!r.ok) return r;
  // 既存レコードに patch をマージして put
  const existing = allTags.find((t) => t.id === id);
  await tagsTable.put({ ...existing, ...r.patch });
  return r;
}

/**
 * 削除影響件数だけ事前に算出(UI 確認ダイアログ用)。
 * 実際の削除は executeDeleteTag で。
 */
export async function planDeleteTag({
  tagsTable, bookSummariesTable, snippetsTable, id,
}) {
  if (!tagsTable) throw new Error('planDeleteTag: tagsTable 必須');
  const tags = await tagsTable.toArray();
  const summaries = bookSummariesTable ? await bookSummariesTable.toArray() : [];
  const snippets = snippetsTable ? await snippetsTable.toArray() : [];
  return prepareDeleteTag(id, tags, summaries, snippets);
}

/**
 * 削除を実行する(カスケード込み)。
 * 1. snippets.tags から name を除去
 * 2. bookSummaries.theme_tags / genre_tags から name を除去
 * 3. 子タグの parentId を null に書き換え
 * 4. tags レコードを delete
 *
 * @returns {{ ok, errors, deletedTag?, affected? }}
 */
export async function deleteTagWithCascade({
  tagsTable, bookSummariesTable, snippetsTable, id, now,
}) {
  if (!tagsTable) throw new Error('deleteTagWithCascade: tagsTable 必須');
  const plan = await planDeleteTag({
    tagsTable, bookSummariesTable, snippetsTable, id,
  });
  if (!plan.ok) return { ok: false, errors: plan.errors };
  const ts = now || new Date().toISOString();
  const tagName = plan.tag.name;

  // 1. snippets
  if (snippetsTable && plan.snippetIds.length > 0) {
    for (const sid of plan.snippetIds) {
      const sn = await snippetsTable.get(sid);
      if (!sn) continue;
      const patch = buildSnippetTagRemovalPatch(sn, tagName, ts);
      if (patch) await snippetsTable.put({ ...sn, ...patch });
    }
  }

  // 2. bookSummaries
  if (bookSummariesTable && plan.bookSummaryIds.length > 0) {
    for (const bsid of plan.bookSummaryIds) {
      const bs = await bookSummariesTable.get(bsid);
      if (!bs) continue;
      const patch = buildBookSummaryTagRemovalPatch(bs, tagName, ts);
      await bookSummariesTable.put({ ...bs, ...patch });
    }
  }

  // 3. 子タグの parentId クリア
  for (const childId of plan.childTagIds) {
    const child = await tagsTable.get(childId);
    if (!child) continue;
    await tagsTable.put({ ...child, parentId: null, updatedAt: ts });
  }

  // 4. 本体削除
  if (typeof tagsTable.delete === 'function') {
    await tagsTable.delete(id);
  } else if (typeof tagsTable.remove === 'function') {
    await tagsTable.remove(id);
  } else {
    throw new Error('deleteTagWithCascade: tagsTable に delete メソッドが無い');
  }

  return {
    ok: true,
    errors: [],
    deletedTag: plan.tag,
    affected: {
      bookCount: plan.bookCount,
      snippetCount: plan.snippetCount,
      childTagIds: plan.childTagIds,
    },
  };
}
