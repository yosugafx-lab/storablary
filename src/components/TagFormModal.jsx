// ストブラリ — タグ作成・編集モーダル(refined-8 新規)
//
// props:
//   - mode: 'create' | 'edit'
//   - initialTag: edit 時の元データ(create 時は null)
//   - allTags: 全タグ(親タグ選択肢用)
//   - onSubmit: ({ label_ja, kind, parentId }) => Promise<{ ok, errors }>
//   - onClose: () => void

import { useState, useMemo, useEffect } from 'react';
import { KIND_LABELS_JA, KIND_ORDER } from '../db/defaults.js';

const ALL_KINDS = KIND_ORDER;

export default function TagFormModal({
  mode = 'create',
  initialTag = null,
  allTags = [],
  onSubmit,
  onClose,
}) {
  const [labelJa, setLabelJa] = useState(initialTag?.label_ja || '');
  const [kind, setKind] = useState(initialTag?.kind || 'custom');
  const [parentId, setParentId] = useState(initialTag?.parentId || '');
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLabelJa(initialTag?.label_ja || '');
    setKind(initialTag?.kind || 'custom');
    setParentId(initialTag?.parentId || '');
    setErrors([]);
  }, [initialTag]);

  const isEdit = mode === 'edit';
  const isBuiltin = isEdit && initialTag?.builtin === true;

  // 親タグ選択肢: 同 kind かつ自分自身・子孫を除外
  const parentOptions = useMemo(() => {
    if (!kind) return [];
    const excludeIds = new Set();
    if (initialTag) {
      excludeIds.add(initialTag.id);
      // 自分の子孫(循環防止)
      const stack = [initialTag.id];
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const t of allTags) {
          if (t.parentId === cur && !excludeIds.has(t.id)) {
            excludeIds.add(t.id);
            stack.push(t.id);
          }
        }
      }
    }
    return allTags.filter((t) => t.kind === kind && !excludeIds.has(t.id));
  }, [allTags, kind, initialTag]);

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrors([]);
    const draft = {
      label_ja: labelJa.trim(),
      kind,
      parentId: parentId || null,
    };
    try {
      const r = await onSubmit(draft);
      if (r && r.ok === false) {
        setErrors(r.errors || ['保存に失敗しました']);
        setSaving(false);
        return;
      }
      // 成功時は親で onClose
    } catch (e) {
      setErrors([e?.message || '保存中にエラーが発生しました']);
      setSaving(false);
    }
  };

  const handleBackdropClick = (ev) => {
    if (ev.target === ev.currentTarget) onClose?.();
  };

  return (
    <div className="tag-modal-backdrop" onClick={handleBackdropClick}>
      <div className="tag-modal" role="dialog" aria-modal="true" aria-labelledby="tag-modal-title">
        <div className="tag-modal-header">
          <h2 id="tag-modal-title" className="tag-modal-title">
            {isEdit ? 'タグの編集' : '新規タグの作成'}
          </h2>
          <button
            type="button"
            className="tag-modal-close"
            onClick={onClose}
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <form className="tag-form" onSubmit={handleSubmit}>
          {isBuiltin && (
            <p className="tag-form-hint">
              組み込みタグです。表示名のみ変更できます(種別 / 内部名 / 削除は不可)。
            </p>
          )}

          <div className="tag-form-field">
            <label htmlFor="tag-label-ja">
              日本語ラベル<span className="required">*</span>
            </label>
            <input
              id="tag-label-ja"
              type="text"
              value={labelJa}
              onChange={(e) => setLabelJa(e.target.value)}
              placeholder="例: 駅前広場"
              maxLength={60}
              autoFocus
            />
          </div>

          <div className="tag-form-field">
            <label htmlFor="tag-kind">
              種別<span className="required">*</span>
            </label>
            <select
              id="tag-kind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setParentId(''); // kind が変わったら親選択をリセット
              }}
              disabled={isBuiltin}
            >
              {ALL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS_JA[k] || k}
                </option>
              ))}
            </select>
          </div>

          <div className="tag-form-field">
            <label htmlFor="tag-parent">親タグ(任意)</label>
            <select
              id="tag-parent"
              value={parentId || ''}
              onChange={(e) => setParentId(e.target.value)}
            >
              <option value="">— 親なし —</option>
              {parentOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label_ja || t.name}
                </option>
              ))}
            </select>
            <p className="tag-form-hint-small">同じ種別のタグからのみ選べます</p>
          </div>

          {isEdit && (
            <div className="tag-form-field">
              <label>内部名(slug)</label>
              <input type="text" value={initialTag?.name || ''} disabled readOnly />
              <p className="tag-form-hint-small">内部 ID。変更できません</p>
            </div>
          )}

          {errors.length > 0 && (
            <ul className="tag-form-errors">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}

          <div className="tag-form-actions">
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={saving}
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !labelJa.trim()}
            >
              {saving ? '保存中...' : isEdit ? '更新する' : '作成する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
