// ストブラリ — タグ CRUD 純関数レイヤ(refined-8 新規)
//
// 役割:
//   - 入力検証 / payload 整形 / 削除影響件数算出 などの「DB 非依存」ロジックをまとめる
//   - Dexie に触れる薄いラッパは src/lib/tagOperations.js に分離
//   - すべて純関数。テストは fake テーブルや plain object で完結する
//
// 設計判断(refined-8 delta.md A46〜):
//   - slug は ASCII 英数字 + ハイフン。日本語ラベルは ASCII 化が重いので
//     `t-{8桁hex}` の短いランダム slug を採用(衝突確率 1/4,294,967,296)
//   - 組み込みタグ(builtin: true)は kind / name の変更不可、削除不可
//   - 自由タグ(builtin: false)は label_ja / kind / parentId をフル編集可能
//   - 親タグ循環参照(自分自身を親に / 子孫を親に)は防止
//   - 削除時のカスケード対象:
//       1. snippets.tags(string[] of tag.name)から該当 name を除去
//       2. bookSummaries.theme_tags / genre_tags(string[] of tag.name)から除去
//       3. tags.parentId が削除対象 id を指している子タグ → parentId を null に書き換え
//   - 旧 schema には bookTags / snippetTags の中間テーブルは無いので、
//     上記の string array が実質中間テーブル

const HEX_CHARS = '0123456789abcdef';

/**
 * ランダム 8 桁 16 進文字列を返す(slug 用)。
 * crypto.getRandomValues がある環境では使う、無ければ Math.random フォールバック。
 */
export function randomHex8(rngFn) {
  if (typeof rngFn === 'function') return rngFn();
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint8Array(4);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += HEX_CHARS[Math.floor(Math.random() * 16)];
  return out;
}

/**
 * 日本語ラベル → ASCII slug 生成。
 * - ASCII 英数字 + ハイフンのみの場合: そのまま slugify(空白→ハイフン、小文字化)
 * - それ以外(日本語等): `t-{8桁hex}` ランダム slug を採用
 * 既存名と衝突した場合は `t-{8桁hex}` を再生成(最大 5 回)。
 *
 * @param {string} labelJa 日本語ラベル
 * @param {string[]} existingNames 既存タグの name 一覧
 * @param {function} [rngFn] テスト用 RNG
 * @returns {string} 一意な slug
 */
export function slugifyLabel(labelJa, existingNames = [], rngFn) {
  const set = new Set(existingNames);
  const trimmed = String(labelJa || '').trim();
  if (!trimmed) {
    // 空ラベルは t-{hex} で発番
    for (let i = 0; i < 5; i++) {
      const slug = `t-${randomHex8(rngFn)}`;
      if (!set.has(slug)) return slug;
    }
    return `t-${randomHex8(rngFn)}-x`;
  }
  // ASCII 限定パターン: 英数字 + 空白 + ハイフン + アンダースコアのみ
  if (/^[A-Za-z0-9\s\-_]+$/.test(trimmed)) {
    const base = trimmed
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (base && !set.has(base)) return base;
    // 衝突時は連番付与
    for (let i = 1; i <= 999; i++) {
      const candidate = `${base || 'tag'}-${i}`;
      if (!set.has(candidate)) return candidate;
    }
  }
  // 日本語 / その他は `t-{8桁hex}` で発番
  for (let i = 0; i < 5; i++) {
    const slug = `t-${randomHex8(rngFn)}`;
    if (!set.has(slug)) return slug;
  }
  // 万一 5 回連続衝突したら末尾に枝番
  return `t-${randomHex8(rngFn)}-x`;
}

const VALID_KINDS = new Set([
  'theme', 'motif', 'archetype', 'setting',
  'emotion', 'technique', 'genre', 'custom',
]);

/**
 * タグ入力ドラフトを検証する。
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateTag(tagDraft, existingTags = [], { editingId = null } = {}) {
  const errors = [];
  const labelJa = String(tagDraft?.label_ja || '').trim();
  const kind = String(tagDraft?.kind || '').trim();
  if (!labelJa) errors.push('日本語ラベルは必須です');
  if (!kind) errors.push('種別は必須です');
  if (kind && !VALID_KINDS.has(kind)) errors.push(`不明な種別: ${kind}`);
  // 同一 kind + label_ja の重複(自身は除外)
  if (labelJa && kind) {
    const dup = existingTags.find(
      (t) => t.kind === kind && (t.label_ja || '').trim() === labelJa && t.id !== editingId,
    );
    if (dup) errors.push(`同じ種別「${kind}」に同名タグ「${labelJa}」が既に存在します`);
  }
  // 親タグ循環参照(自身が親)
  if (tagDraft?.parentId && editingId && tagDraft.parentId === editingId) {
    errors.push('自分自身を親タグにすることはできません');
  }
  // 子孫が親に指定されたら拒否
  if (tagDraft?.parentId && editingId) {
    const descendants = collectDescendantIds(editingId, existingTags);
    if (descendants.has(tagDraft.parentId)) {
      errors.push('循環参照: 子孫タグを親に指定することはできません');
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * 指定タグの子孫 id 一覧を収集する(再帰)。
 */
export function collectDescendantIds(rootId, allTags) {
  const result = new Set();
  const stack = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const t of allTags) {
      if (t.parentId === cur && !result.has(t.id)) {
        result.add(t.id);
        stack.push(t.id);
      }
    }
  }
  return result;
}

/**
 * 新規タグ作成用の payload を生成する(DB 書き込み直前の record)。
 *
 * @param {object} draft  { label_ja, kind, parentId? }
 * @param {object[]} existingTags 既存タグ一覧
 * @param {object} [opts] { now?, idFn?, rngFn? }
 * @returns {{ ok: boolean, errors: string[], record?: object }}
 */
export function prepareCreateTag(draft, existingTags = [], opts = {}) {
  const v = validateTag(draft, existingTags);
  if (!v.ok) return { ok: false, errors: v.errors };
  const labelJa = String(draft.label_ja).trim();
  const kind = draft.kind;
  const parentId = draft.parentId || null;
  const existingNames = existingTags.map((t) => t.name);
  const name = slugifyLabel(labelJa, existingNames, opts.rngFn);
  const now = opts.now || new Date().toISOString();
  const id = (opts.idFn || (() => cryptoRandomUUID()))();
  return {
    ok: true,
    errors: [],
    record: {
      id,
      name,
      kind,
      parentId,
      builtin: false,
      label_ja: labelJa,
      updatedAt: now,
    },
  };
}

/**
 * タグ更新用の payload を生成する。
 * 組み込みタグの場合は kind / name の変更を拒否(label_ja / parentId / memo のみ可)。
 *
 * @param {string} id 編集対象タグ id
 * @param {object} draft  { label_ja?, kind?, parentId? }
 * @param {object[]} existingTags 全タグ
 * @param {object} [opts] { now? }
 * @returns {{ ok, errors, patch? }}
 */
export function prepareUpdateTag(id, draft, existingTags = [], opts = {}) {
  const tag = existingTags.find((t) => t.id === id);
  if (!tag) return { ok: false, errors: [`タグ id=${id} が見つかりません`] };
  const builtin = tag.builtin === true;

  // 組み込みタグの kind 変更を拒否
  if (builtin && draft.kind && draft.kind !== tag.kind) {
    return { ok: false, errors: ['組み込みタグの種別は変更できません'] };
  }
  // 組み込みタグの name 変更は受け付けない(API でも上書きしない)
  // → patch から name を抜く。

  const merged = {
    label_ja: draft.label_ja !== undefined ? String(draft.label_ja).trim() : tag.label_ja,
    kind: builtin ? tag.kind : (draft.kind || tag.kind),
    parentId: draft.parentId !== undefined ? (draft.parentId || null) : (tag.parentId || null),
  };

  const v = validateTag(merged, existingTags, { editingId: id });
  if (!v.ok) return { ok: false, errors: v.errors };

  const now = opts.now || new Date().toISOString();
  const patch = {
    label_ja: merged.label_ja,
    parentId: merged.parentId,
    updatedAt: now,
  };
  if (!builtin) {
    patch.kind = merged.kind;
  }
  return { ok: true, errors: [], patch };
}

/**
 * 削除前の影響範囲を計算する。
 *
 * @param {string} id 削除対象タグ id
 * @param {object[]} tags 全タグ
 * @param {object[]} bookSummaries 全 BookSummary
 * @param {object[]} snippets 全 Snippet
 * @returns {{
 *   ok: boolean,
 *   errors: string[],
 *   tag?: object,
 *   bookCount?: number,
 *   snippetCount?: number,
 *   childTagIds?: string[],
 *   bookSummaryIds?: string[],
 *   snippetIds?: string[]
 * }}
 */
export function prepareDeleteTag(id, tags = [], bookSummaries = [], snippets = []) {
  const tag = tags.find((t) => t.id === id);
  if (!tag) return { ok: false, errors: [`タグ id=${id} が見つかりません`] };
  if (tag.builtin === true) {
    return { ok: false, errors: ['組み込みタグは削除できません'] };
  }
  const tagName = tag.name;

  // 子タグ
  const childTagIds = tags.filter((t) => t.parentId === id).map((t) => t.id);

  // BookSummary 側: theme_tags / genre_tags に name が含まれているもの
  const bookSummaryIds = bookSummaries
    .filter((s) =>
      (Array.isArray(s.theme_tags) && s.theme_tags.includes(tagName)) ||
      (Array.isArray(s.genre_tags) && s.genre_tags.includes(tagName)),
    )
    .map((s) => s.id);

  // Snippet 側: tags に name が含まれているもの
  const snippetIds = snippets
    .filter((s) => Array.isArray(s.tags) && s.tags.includes(tagName))
    .map((s) => s.id);

  return {
    ok: true,
    errors: [],
    tag,
    bookCount: bookSummaryIds.length,
    snippetCount: snippetIds.length,
    childTagIds,
    bookSummaryIds,
    snippetIds,
  };
}

/**
 * BookSummary の theme_tags / genre_tags から name を除去した patch を生成する。
 */
export function buildBookSummaryTagRemovalPatch(summary, tagName, now) {
  const patch = { updated_at: now || new Date().toISOString() };
  if (Array.isArray(summary.theme_tags) && summary.theme_tags.includes(tagName)) {
    patch.theme_tags = summary.theme_tags.filter((n) => n !== tagName);
  }
  if (Array.isArray(summary.genre_tags) && summary.genre_tags.includes(tagName)) {
    patch.genre_tags = summary.genre_tags.filter((n) => n !== tagName);
  }
  return patch;
}

/**
 * Snippet の tags から name を除去した patch を生成する。
 */
export function buildSnippetTagRemovalPatch(snippet, tagName, now) {
  if (!Array.isArray(snippet.tags) || !snippet.tags.includes(tagName)) {
    return null;
  }
  return {
    tags: snippet.tags.filter((n) => n !== tagName),
    updatedAt: now || new Date().toISOString(),
  };
}

// ブラウザ / Node 両対応の uuid
function cryptoRandomUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // フォールバック(テスト時にも安定)
  const hex = (n) => {
    let s = '';
    for (let i = 0; i < n; i++) s += HEX_CHARS[Math.floor(Math.random() * 16)];
    return s;
  };
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${hex(4)}-${hex(12)}`;
}
