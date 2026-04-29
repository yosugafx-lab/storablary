// ストブラリ — Dexie schema (DB name: 'storablary', version 3)
//
// v1 → v2 変更点:
//   - DB 名は新規 'storablary'(初回 skeleton では 'loom' だったが、本人 GO 後の本格運用で
//     データが入っていない前提で改名。既存 loom DB が残っていても新規 storablary DB を作る)
//   - bookSummaries テーブル新設(1 書籍 = 1 BookSummary、lazy-create)
//   - books に format(kindle/paper)/ asin / addedAt を index 化
//   - snippets を v2 仕様に統一: text + capturedAt + *tags
//
// v2 → v3 変更点 (refined-7, 2026-04-29):
//   - bookSummaries.favorites の各要素キー `quote` → `point` にリネーム
//     (本人指示「ポイント」: 引用文に限らずキャラ名・シーン・語感などの
//      “気に入った点” を入れる緩い容器)
//   - upgrade ハンドラで旧 `quote` を `point` に値コピーして delete quote
//
// 関連ファイル:
//   - defaults.js    : BUILTIN_TAGS + label_ja
//   - seed.js        : 組み込みタグ投入
//   - lib/bookSummary.js     : BookSummary モデル + ヘルパ
//   - lib/migrateFavorites.js: favorites の純関数マイグレーション(v3 用、テスト容易)

import Dexie from 'dexie';
import { migrateFavoriteItem } from '../lib/migrateFavorites.js';

export const db = new Dexie('storablary');

// v1 (skeleton 初版): 過渡期に開発機にだけ残っているかもしれない、空の互換用
db.version(1).stores({
  books: 'id, title, author, source, createdAt, updatedAt',
  snippets: 'id, bookId, type, createdAt, updatedAt, *tagIds',
  tags: 'id, name, kind, parentId, builtin, updatedAt',
  tagAliases: 'id, alias, tagId',
  projects: 'id, kind, status, updatedAt',
  characters: 'id, projectId, role, updatedAt',
  scenes: 'id, projectId, updatedAt',
  drafts: 'id, projectId, updatedAt',
  sessions: 'id, projectId, startedAt, updatedAt',
});

// v2 (本格運用): bookSummaries 追加 + format / asin / addedAt + snippets 名前統一
db.version(2)
  .stores({
    books: 'id, title, author, isbn, asin, format, addedAt, updatedAt',
    bookSummaries: 'id, bookId, read_status, format, read_finished_at, updated_at',
    snippets: 'id, bookId, type, capturedAt, updatedAt, *tags',
    insights: 'id, snippetId, createdAt, updatedAt',
    tags: 'id, name, kind, parentId, builtin, updatedAt',
    tagAliases: 'id, alias, tagId',
    projects: 'id, title, kind, status, updatedAt',
    characters: 'id, projectId, name, role, updatedAt',
    scenes: 'id, projectId, title, order, updatedAt',
    worldElements: 'id, projectId, kind, name, updatedAt',
    outlines: 'id, projectId, title, updatedAt',
    drafts: 'id, projectId, title, updatedAt',
    sessions: 'id, projectId, startedAt, updatedAt',
    config: 'key, updatedAt',
  })
  .upgrade(async (tx) => {
    // v1 → v2: books.source → format リネーム
    try {
      await tx.table('books').toCollection().modify((book) => {
        if (book.source !== undefined) {
          if (book.source === 'kindle') book.format = 'kindle';
          else book.format = 'paper';
          delete book.source;
        } else if (!book.format) {
          book.format = 'paper';
        }
        if (!book.addedAt) book.addedAt = book.createdAt || new Date().toISOString();
      });
    } catch (e) {
      // v1 が無い新規 DB の場合はそもそも books テーブルが空なので何もしない
    }
    // v1 → v2: snippets の旧フィールド名 (createdAt/tagIds/text) を新仕様に揃える
    try {
      await tx.table('snippets').toCollection().modify((s) => {
        if (s.tagIds && !s.tags) {
          s.tags = s.tagIds;
          delete s.tagIds;
        }
        if (!s.capturedAt) {
          s.capturedAt = s.createdAt || new Date().toISOString();
        }
      });
    } catch (e) {
      // 同上
    }
    // bookSummaries は新規テーブル(空で開始、lazy-create 方針)
  });

// v3 (refined-7): bookSummaries.favorites の `quote` を `point` にリネーム
// schema 自体は v2 と同じ(stores 構造はインデックスを変えていない、要素のキー名変更のみ)
db.version(3)
  .stores({
    books: 'id, title, author, isbn, asin, format, addedAt, updatedAt',
    bookSummaries: 'id, bookId, read_status, format, read_finished_at, updated_at',
    snippets: 'id, bookId, type, capturedAt, updatedAt, *tags',
    insights: 'id, snippetId, createdAt, updatedAt',
    tags: 'id, name, kind, parentId, builtin, updatedAt',
    tagAliases: 'id, alias, tagId',
    projects: 'id, title, kind, status, updatedAt',
    characters: 'id, projectId, name, role, updatedAt',
    scenes: 'id, projectId, title, order, updatedAt',
    worldElements: 'id, projectId, kind, name, updatedAt',
    outlines: 'id, projectId, title, updatedAt',
    drafts: 'id, projectId, title, updatedAt',
    sessions: 'id, projectId, startedAt, updatedAt',
    config: 'key, updatedAt',
  })
  .upgrade(async (tx) => {
    // v2 → v3: bookSummaries.favorites[].quote → point リネーム
    try {
      await tx.table('bookSummaries').toCollection().modify((s) => {
        if (Array.isArray(s.favorites) && s.favorites.length > 0) {
          s.favorites = s.favorites.map((f) => migrateFavoriteItem(f));
        }
      });
    } catch (e) {
      // bookSummaries が空 / 未作成なら何もしない
    }
  });

export async function getDbStats() {
  return {
    books: await db.books.count(),
    snippets: await db.snippets.count(),
    tags: await db.tags.count(),
    projects: await db.projects.count(),
  };
}
