// ストブラリ — タグ別集計 / フィルタ評価ロジック(refined-3 から昇格)
//
// 役割:
//   1. タグ別の「紐づく BookSummary 数 + Snippet 数」を集計
//   2. ダッシュボード用の Top10 抽出
//   3. 書架(Library)用のフィルタ評価(タグ複数 + AND/OR + 形式 + 読書ステータス)
//   4. 単一タグに紐づく書籍・抜き書きの取得
//
// 設計原則:
//   - スキーマ追加なし。BookSummaries.genre_tags[] / theme_tags[] / Snippet.tags[] を横断クエリで集計
//   - 副作用なしの純関数(テスト容易性最優先)
//   - 入力配列は immutable に扱う(in-place 変更しない)

/**
 * BookSummary に含まれる「全タグ name」を 1 配列で返す。
 * genre_tags + theme_tags を結合(両方 string[] 想定)。
 */
export function collectBookSummaryTags(summary) {
  if (!summary) return [];
  const set = new Set();
  for (const t of summary.genre_tags || []) if (t) set.add(t);
  for (const t of summary.theme_tags || []) if (t) set.add(t);
  return [...set];
}

/**
 * Snippet に含まれる「全タグ name」を返す。
 */
export function collectSnippetTags(snippet) {
  if (!snippet) return [];
  const set = new Set();
  for (const t of snippet.tags || []) if (t) set.add(t);
  return [...set];
}

/**
 * 全 BookSummary + Snippet をなめて、タグ別の出現回数を集計する。
 */
export function aggregateTagCounts({ bookSummaries = [], snippets = [] } = {}) {
  const map = new Map();

  const ensure = (name) => {
    if (!map.has(name)) {
      map.set(name, { name, bookCount: 0, snippetCount: 0, total: 0 });
    }
    return map.get(name);
  };

  for (const s of bookSummaries) {
    for (const tag of collectBookSummaryTags(s)) {
      const e = ensure(tag);
      e.bookCount += 1;
      e.total += 1;
    }
  }

  for (const sn of snippets) {
    for (const tag of collectSnippetTags(sn)) {
      const e = ensure(tag);
      e.snippetCount += 1;
      e.total += 1;
    }
  }

  return map;
}

/**
 * Top N タグを取得する。
 * 並び替え: total 降順 → bookCount 降順 → label_ja(あれば)/ name 昇順
 */
export function aggregateTagTopN({ bookSummaries = [], snippets = [], tags = [], limit = 10 } = {}) {
  const counts = aggregateTagCounts({ bookSummaries, snippets });

  const meta = new Map();
  for (const t of tags) {
    if (t && t.name) meta.set(t.name, { label_ja: t.label_ja || null, kind: t.kind || null });
  }

  const arr = [];
  for (const [name, c] of counts.entries()) {
    const m = meta.get(name) || {};
    arr.push({
      name,
      label_ja: m.label_ja || null,
      kind: m.kind || null,
      bookCount: c.bookCount,
      snippetCount: c.snippetCount,
      total: c.total,
    });
  }

  arr.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    if (b.bookCount !== a.bookCount) return b.bookCount - a.bookCount;
    const aa = a.label_ja || a.name || '';
    const bb = b.label_ja || b.name || '';
    return aa.localeCompare(bb, 'ja');
  });

  return arr.slice(0, Math.max(0, limit));
}

/**
 * 単一タグに紐づく BookSummary と Snippet を取り出す。
 */
export function findItemsForTag({ tagName, bookSummaries = [], snippets = [] } = {}) {
  if (!tagName) return { books: [], snippets: [], totalBooks: 0, totalSnippets: 0 };

  const matchedBooks = bookSummaries.filter((s) => collectBookSummaryTags(s).includes(tagName));
  const matchedSnippets = snippets.filter((s) => collectSnippetTags(s).includes(tagName));

  return {
    books: matchedBooks,
    snippets: matchedSnippets,
    totalBooks: matchedBooks.length,
    totalSnippets: matchedSnippets.length,
  };
}

/**
 * BookSummary が指定タグセットに合致するか判定。
 */
export function bookSummaryMatchesTags(summary, requiredTags, op) {
  if (!requiredTags || requiredTags.length === 0) return true;
  const own = collectBookSummaryTags(summary);
  if (op === 'and') {
    return requiredTags.every((t) => own.includes(t));
  }
  return requiredTags.some((t) => own.includes(t));
}

/**
 * 書架画面 (Library) のフィルタ評価関数。
 */
export function evaluateLibraryFilter({
  books = [],
  bookSummaries = [],
  filters = {},
} = {}) {
  const {
    tags = [],
    tagOp = 'or',
    formats = [],
    readStatuses = [],
    query = '',
  } = filters;

  const summaryByBookId = new Map();
  for (const s of bookSummaries) {
    if (s && s.bookId) summaryByBookId.set(s.bookId, s);
  }

  const q = (query || '').trim().toLowerCase();

  const result = [];
  for (const b of books) {
    if (!b) continue;

    if (formats.length > 0) {
      const fmt = b.format || 'paper';
      if (!formats.includes(fmt)) continue;
    }

    const summary = summaryByBookId.get(b.id) || null;

    if (readStatuses.length > 0) {
      const status = summary?.read_status || 'unread';
      if (!readStatuses.includes(status)) continue;
    }

    if (tags.length > 0) {
      if (!summary) continue;
      if (!bookSummaryMatchesTags(summary, tags, tagOp)) continue;
    }

    if (q) {
      const hay = [b.title, b.author].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) continue;
    }

    result.push({ book: b, summary });
  }

  return result;
}

/**
 * URL クエリ文字列からフィルタ条件を復元する。
 */
export function parseLibraryFilterQuery(input) {
  let params;
  if (typeof input === 'string') {
    params = new URLSearchParams(input.startsWith('?') ? input.slice(1) : input);
  } else if (input instanceof URLSearchParams) {
    params = input;
  } else {
    params = new URLSearchParams();
    for (const [k, v] of Object.entries(input || {})) {
      if (Array.isArray(v)) params.set(k, v.join(','));
      else if (v != null) params.set(k, String(v));
    }
  }

  const splitCsv = (raw) => (raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : []);
  const opRaw = (params.get('op') || 'or').toLowerCase();
  return {
    tags: splitCsv(params.get('tags')),
    tagOp: opRaw === 'and' ? 'and' : 'or',
    formats: splitCsv(params.get('format')),
    readStatuses: splitCsv(params.get('status')),
    query: params.get('q') || '',
  };
}

/**
 * フィルタ条件を URL クエリ文字列に直す。
 */
export function buildLibraryFilterQuery(filters = {}) {
  const params = new URLSearchParams();
  if (filters.tags?.length) params.set('tags', filters.tags.join(','));
  if (filters.tagOp && filters.tagOp !== 'or') params.set('op', filters.tagOp);
  if (filters.formats?.length) params.set('format', filters.formats.join(','));
  if (filters.readStatuses?.length) params.set('status', filters.readStatuses.join(','));
  if (filters.query) params.set('q', filters.query);
  return params.toString();
}
