// ストブラリ — favorites マイグレーション(refined-7, v2 → v3)
//
// 役割:
//   bookSummaries.favorites の各要素について、旧キー `quote` を新キー `point` に値コピーする。
//   `quote` は削除する。`point` が既に入っている場合は上書きしない(冪等)。
//
// 純関数として切り出している理由:
//   - schema.js の upgrade() ハンドラから直接呼べる
//   - Node の単体テストで Dexie/IndexedDB に依存せず検証できる(lessons.md 方針: 重い依存を入れない)
//
// 設計原則:
//   - 入力を破壊しない(新オブジェクトを返す)
//   - 未知のキー(memo / page / id / order 等)は素通り
//   - quote が空文字でも point に転記する(本人がそれを残したかったかもしれないので捨てない)

/**
 * favorites 配列の 1 要素を v2 → v3 形式に変換する。
 *
 * @param {object} item - 旧形式 ({ quote, page, memo, ... }) または新形式
 * @returns {object} 新形式 ({ point, page, memo, ... })
 */
export function migrateFavoriteItem(item) {
  if (!item || typeof item !== 'object') return item;
  // 既に point を持つ(= 新形式 or 既マイグレ済み)なら quote だけ捨てる
  if ('point' in item) {
    if ('quote' in item) {
      const { quote: _drop, ...rest } = item;
      return rest;
    }
    return { ...item };
  }
  // quote を point に移し替え
  if ('quote' in item) {
    const { quote, ...rest } = item;
    return { ...rest, point: quote };
  }
  // どちらも無ければそのまま返す(空 favorite)
  return { ...item };
}

/**
 * favorites 配列全体を v2 → v3 形式に変換する。
 *
 * @param {Array<object>} favorites
 * @returns {Array<object>}
 */
export function migrateFavoritesArray(favorites) {
  if (!Array.isArray(favorites)) return favorites;
  return favorites.map((f) => migrateFavoriteItem(f));
}
