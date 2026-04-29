// ストブラリ — BookSummary モデル(ヘルパー関数群)
//
// schema 定義は db/schema.js が持つ。本ファイルは:
//   - enum 定数(READ_STATUS / FORMAT / 各 _LABEL_JA)
//   - getOrCreateBookSummary / updateBookSummary / validateBookSummaryPatch
//   - characters / favorites の操作ヘルパー(immutable)
//   - JSON エクスポート / インポート(HANDOFF Q5 同期廃止の代替)
//
// 設計原則:
//   - 1書籍 (books) につき 1件の BookSummary(1:1)
//   - lazy-create: 書籍ページを初めて開いた時にレコード生成
//   - format enum は kindle / paper のみ(HANDOFF Q6 反映)

// =============================================================================
// 1. 列挙値の定数
// =============================================================================

export const READ_STATUS = Object.freeze({
  UNREAD: 'unread',
  READING: 'reading',
  FINISHED: 'finished',
  REREADING: 'rereading',
});

export const READ_STATUS_LABEL_JA = Object.freeze({
  unread: '未読',
  reading: '読書中',
  finished: '読了',
  rereading: '再読中',
});

export const FORMAT = Object.freeze({
  KINDLE: 'kindle',
  PAPER: 'paper',
});

export const FORMAT_LABEL_JA = Object.freeze({
  kindle: 'Kindle',
  paper: '紙の本',
});

// AI要約の想定文字数(refined-7 で本人指示により 10000 → 1000 字に変更)
// 過去判断: A19 (refined-2) は 10000 字。本人レビュー後「1000字にして実装してほしい」(refined-7)。
// 1000字 ≈ Gemini gemini-2.0-flash-lite の maxOutputTokens 1024 で生成しやすい字数。
export const AI_SUMMARY_TARGET_CHARS = 1000;
export const AI_SUMMARY_MAX_CHARS = 3000; // 緩衝余裕、UI で警告ライン

// =============================================================================
// 2. 値オブジェクト・ヘルパ
// =============================================================================

function cryptoRandomUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/**
 * 新規 BookSummary オブジェクトを生成(DB に書き込む直前の値)。
 */
export function createEmptyBookSummary({ bookId, format = FORMAT.PAPER }) {
  if (!bookId) throw new Error('createEmptyBookSummary: bookId 必須');
  if (!Object.values(FORMAT).includes(format)) {
    throw new Error(`createEmptyBookSummary: format は 'kindle' または 'paper' のみ。受領: ${format}`);
  }
  const now = new Date().toISOString();
  return {
    id: cryptoRandomUUID(),
    bookId,
    cover_url: null,
    cover_blob: null,
    amazon_url: null,
    read_status: READ_STATUS.UNREAD,
    read_started_at: null,
    read_finished_at: null,
    format,
    genre_tags: [],
    theme_tags: [],
    structure: '',
    characters: [],
    favorites: [],
    personal_summary: '',
    ai_summary: '',
    rating: null,
    created_at: now,
    updated_at: now,
  };
}

/**
 * BookSummary を取得、無ければ lazy-create。
 */
export async function getOrCreateBookSummary(bookSummariesTable, booksTable, bookId) {
  const existing = await bookSummariesTable.where('bookId').equals(bookId).first();
  if (existing) return existing;
  const book = await booksTable.get(bookId);
  if (!book) throw new Error(`getOrCreateBookSummary: book(id=${bookId}) が存在しません`);
  const summary = createEmptyBookSummary({ bookId, format: book.format || FORMAT.PAPER });
  await bookSummariesTable.add(summary);
  return summary;
}

/**
 * BookSummary を更新(updated_at を自動更新)。
 */
export async function updateBookSummary(bookSummariesTable, id, patch) {
  const valid = validateBookSummaryPatch(patch);
  if (!valid.ok) throw new Error(`updateBookSummary 検証エラー: ${valid.errors.join(', ')}`);
  return bookSummariesTable.update(id, {
    ...patch,
    updated_at: new Date().toISOString(),
  });
}

/**
 * 入力検証(ゆるい型チェック)。
 */
export function validateBookSummaryPatch(patch) {
  const errors = [];
  if ('format' in patch && !Object.values(FORMAT).includes(patch.format)) {
    errors.push(`format='${patch.format}' は無効。'kindle' or 'paper'`);
  }
  if ('read_status' in patch && !Object.values(READ_STATUS).includes(patch.read_status)) {
    errors.push(`read_status='${patch.read_status}' は無効`);
  }
  if ('rating' in patch && patch.rating !== null) {
    const r = Number(patch.rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      errors.push(`rating='${patch.rating}' は 1-5 の整数 or null`);
    }
  }
  if ('characters' in patch && !Array.isArray(patch.characters)) {
    errors.push('characters は配列必須');
  }
  if ('favorites' in patch && !Array.isArray(patch.favorites)) {
    errors.push('favorites は配列必須');
  }
  if ('ai_summary' in patch && typeof patch.ai_summary === 'string'
      && patch.ai_summary.length > AI_SUMMARY_MAX_CHARS) {
    errors.push(`ai_summary は ${AI_SUMMARY_MAX_CHARS} 文字以下推奨。現在: ${patch.ai_summary.length}文字`);
  }
  return { ok: errors.length === 0, errors };
}

// =============================================================================
// 3. characters / favorites の操作ヘルパ(immutable)
// =============================================================================

export function addCharacter(summary, { name, role = '', memo = '' }) {
  if (!name) throw new Error('addCharacter: name 必須');
  const order = (summary.characters || []).length;
  return {
    ...summary,
    characters: [
      ...(summary.characters || []),
      { id: cryptoRandomUUID(), name, role, memo, order },
    ],
    updated_at: new Date().toISOString(),
  };
}

export function removeCharacter(summary, characterId) {
  return {
    ...summary,
    characters: (summary.characters || [])
      .filter((c) => c.id !== characterId)
      .map((c, idx) => ({ ...c, order: idx })),
    updated_at: new Date().toISOString(),
  };
}

export function reorderCharacters(summary, fromIndex, toIndex) {
  const arr = [...(summary.characters || [])];
  const [moved] = arr.splice(fromIndex, 1);
  arr.splice(toIndex, 0, moved);
  return {
    ...summary,
    characters: arr.map((c, idx) => ({ ...c, order: idx })),
    updated_at: new Date().toISOString(),
  };
}

// refined-7: 引数キー quote → point にリネーム(本人指示)。
// 後方互換: 旧呼出 `{ quote }` が渡ってきた場合は警告なしで `point` として受ける。
// 内部表現は新キー `point` のみ。読み出し側 (BookPage.jsx の FavoritesTab) も point 参照に統一。
export function addFavorite(summary, args = {}) {
  const point = args.point ?? args.quote; // 旧形式互換
  const page = args.page ?? '';
  const memo = args.memo ?? '';
  if (point === undefined || point === null || point === '') {
    throw new Error('addFavorite: point 必須');
  }
  const order = (summary.favorites || []).length;
  return {
    ...summary,
    favorites: [
      ...(summary.favorites || []),
      { id: cryptoRandomUUID(), point, page, memo, order },
    ],
    updated_at: new Date().toISOString(),
  };
}

export function removeFavorite(summary, favoriteId) {
  return {
    ...summary,
    favorites: (summary.favorites || [])
      .filter((f) => f.id !== favoriteId)
      .map((f, idx) => ({ ...f, order: idx })),
    updated_at: new Date().toISOString(),
  };
}

export function reorderFavorites(summary, fromIndex, toIndex) {
  const arr = [...(summary.favorites || [])];
  const [moved] = arr.splice(fromIndex, 1);
  arr.splice(toIndex, 0, moved);
  return {
    ...summary,
    favorites: arr.map((f, idx) => ({ ...f, order: idx })),
    updated_at: new Date().toISOString(),
  };
}

// =============================================================================
// 4. JSON エクスポート / インポート(HANDOFF Q5 同期廃止の代替)
// =============================================================================

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function base64ToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

const EXPORT_TABLES = ['books', 'bookSummaries', 'snippets', 'insights',
  'projects', 'characters', 'scenes', 'worldElements', 'outlines',
  'drafts', 'sessions', 'tags', 'tagAliases', 'config'];

/**
 * 全データを JSON 文字列でエクスポート。Blob は base64 化して内包。
 */
export async function exportAllToJson(db) {
  const data = {
    version: 2,
    exportedAt: new Date().toISOString(),
    app: 'storablary',
    tables: {},
  };
  for (const name of EXPORT_TABLES) {
    let tbl;
    try { tbl = db.table(name); } catch (_) { continue; }
    if (!tbl) continue;
    data.tables[name] = await tbl.toArray();
  }
  if (data.tables.bookSummaries) {
    data.tables.bookSummaries = await Promise.all(
      data.tables.bookSummaries.map(async (s) => {
        if (s.cover_blob instanceof Blob) {
          s.cover_blob_base64 = await blobToBase64(s.cover_blob);
          delete s.cover_blob;
        }
        return s;
      })
    );
  }
  return JSON.stringify(data, null, 2);
}

/**
 * JSON 文字列から取り込み(upsert)。
 */
export async function importFromJson(db, jsonText, { mode = 'merge' } = {}) {
  const data = JSON.parse(jsonText);
  if (data.version !== 2) throw new Error(`サポート外のバージョン: ${data.version}`);
  if (data.app !== 'storablary' && data.app !== 'loom') {
    throw new Error(`対応外のアプリデータ: ${data.app}`);
  }
  await db.transaction('rw', db.tables, async () => {
    for (const [name, rows] of Object.entries(data.tables)) {
      let tbl;
      try { tbl = db.table(name); } catch (_) { continue; }
      if (!tbl) continue;
      if (name === 'bookSummaries') {
        for (const r of rows) {
          if (r.cover_blob_base64) {
            r.cover_blob = await base64ToBlob(r.cover_blob_base64);
            delete r.cover_blob_base64;
          }
        }
      }
      if (mode === 'overwrite') {
        await tbl.clear();
      }
      await tbl.bulkPut(rows);
    }
  });
  return { ok: true, imported: Object.keys(data.tables).length };
}
