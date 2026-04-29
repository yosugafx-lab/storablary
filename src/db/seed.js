// ストブラリ — 組み込みタグ投入(初回のみ)
//
// label_ja を含めて DB に書き込む。

import { db } from './schema.js';
import { BUILTIN_TAGS } from './defaults.js';

const newId = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

export async function ensureSeed() {
  const tagCount = await db.tags.count();
  if (tagCount > 0) return;
  const now = nowIso();
  const tagsByName = new Map();
  // 1段目: parent=null
  for (const t of BUILTIN_TAGS.filter((x) => !x.parent)) {
    const id = newId();
    tagsByName.set(t.name, id);
    await db.tags.put({
      id,
      name: t.name,
      kind: t.kind,
      parentId: null,
      builtin: true,
      label_ja: t.label_ja || null,
      updatedAt: now,
    });
  }
  // 2段目: parent あり
  for (const t of BUILTIN_TAGS.filter((x) => x.parent)) {
    const id = newId();
    const parentId = tagsByName.get(t.parent) || null;
    tagsByName.set(t.name, id);
    await db.tags.put({
      id,
      name: t.name,
      kind: t.kind,
      parentId,
      builtin: true,
      label_ja: t.label_ja || null,
      updatedAt: now,
    });
  }
}
