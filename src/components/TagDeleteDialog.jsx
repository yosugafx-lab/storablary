// ストブラリ — タグ削除確認ダイアログ(refined-8 新規)
//
// props:
//   - tag:     削除対象タグ(必須)
//   - plan:    prepareDeleteTag の結果({ bookCount, snippetCount, childTagIds })
//   - childTags: 子タグ詳細(label_ja を表示するため、id → tag のリスト)
//   - onConfirm: () => Promise<void>
//   - onCancel:  () => void

import { useState } from 'react';

export default function TagDeleteDialog({
  tag,
  plan,
  childTags = [],
  onConfirm,
  onCancel,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!tag || !plan) return null;

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(e?.message || '削除中にエラーが発生しました');
      setBusy(false);
    }
  };

  const total = (plan.bookCount || 0) + (plan.snippetCount || 0);

  return (
    <div className="tag-modal-backdrop" onClick={(e) => {
      if (e.target === e.currentTarget && !busy) onCancel?.();
    }}>
      <div className="tag-modal tag-delete-dialog" role="alertdialog" aria-modal="true">
        <div className="tag-modal-header">
          <h2 className="tag-modal-title">タグを削除しますか?</h2>
        </div>

        <div className="tag-delete-body">
          <p className="tag-delete-target">
            削除対象: <strong>#{tag.label_ja || tag.name}</strong>
            <span className="tag-delete-meta"> ({tag.kind})</span>
          </p>

          {total === 0 ? (
            <p className="tag-delete-hint">
              このタグはまだどこにも使われていません。安全に削除できます。
            </p>
          ) : (
            <p className="tag-delete-hint">
              このタグは書籍 <strong>{plan.bookCount || 0}件</strong> ・
              抜き書き <strong>{plan.snippetCount || 0}件</strong> で使われています。
              削除すると関連付けが外れます。
            </p>
          )}

          {(plan.childTagIds && plan.childTagIds.length > 0) && (
            <p className="tag-delete-children">
              子タグ {plan.childTagIds.length}件の親参照を外します:{' '}
              {childTags.length > 0
                ? childTags.map((t) => t.label_ja || t.name).join(', ')
                : plan.childTagIds.join(', ')}
            </p>
          )}

          {error && (
            <p className="tag-form-errors">{error}</p>
          )}
        </div>

        <div className="tag-form-actions">
          <button
            type="button"
            className="btn"
            onClick={onCancel}
            disabled={busy}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy ? '削除中...' : '削除する'}
          </button>
        </div>
      </div>
    </div>
  );
}
