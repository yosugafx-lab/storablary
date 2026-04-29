// ストブラリ — 取り込み実行(Kindle My Clippings.txt → IndexedDB)
//
// v2 schema 準拠:
//   - books: format = 'kindle' / 'paper'、addedAt
//   - snippets: text (本文)、capturedAt、tags = [] (v1 の tagIds から rename)

import { db } from '../db/schema.js';
import { parseClippings, toImportPlan } from './kindleParser.js';

const newId = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

export async function previewKindleFile(text) {
  const items = parseClippings(text);
  const plan = toImportPlan(items);
  return { itemCount: items.length, plan };
}

// 取り込みを実行: 既存と同じ (title, author) の book は再利用、snippet は同 (book, location, text先頭) で重複回避
export async function importKindlePlan(plan) {
  const now = nowIso();
  let booksAdded = 0;
  let snippetsAdded = 0;
  let snippetsSkipped = 0;
  for (const b of plan.books) {
    const existing = await db.books
      .where({ title: b.title })
      .filter((x) => (x.author || '') === (b.author || ''))
      .first();
    let bookId;
    if (existing) {
      bookId = existing.id;
    } else {
      bookId = newId();
      await db.books.put({
        id: bookId,
        title: b.title,
        author: b.author || null,
        format: 'kindle',
        addedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      booksAdded++;
    }
    for (const s of b.snippets) {
      const dupKey = `${bookId}|${s.location ?? ''}|${(s.text || '').slice(0, 80)}`;
      const dup = await db.snippets.where('bookId').equals(bookId).filter((x) => {
        const k = `${x.bookId}|${x.location ?? ''}|${(x.text || '').slice(0, 80)}`;
        return k === dupKey;
      }).first();
      if (dup) {
        snippetsSkipped++;
        continue;
      }
      await db.snippets.put({
        id: newId(),
        bookId,
        type: s.type,
        text: s.text,
        location: s.location,
        page: s.page,
        tags: [],
        capturedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      snippetsAdded++;
    }
  }
  return { booksAdded, snippetsAdded, snippetsSkipped };
}
