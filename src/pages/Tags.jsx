// ストブラリ — タグ管理画面 v3(refined-8: CRUD 統合)
//
// 機能:
//   - 種別ごとに TagChip(<Link>)で一覧表示、件数バッジ付き
//   - 「+ 新規タグ」ボタンでタグ作成モーダル
//   - 各チップに編集 / 削除アクション(組み込みタグの削除は disabled)

import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema.js';
import { KIND_LABELS_JA, KIND_ORDER, getTagLabelJa } from '../db/defaults.js';
import { aggregateTagCounts } from '../lib/tagAggregation.js';
import { createTag, updateTag, planDeleteTag, deleteTagWithCascade } from '../lib/tagOperations.js';
import TagFormModal from '../components/TagFormModal.jsx';
import TagDeleteDialog from '../components/TagDeleteDialog.jsx';

const KIND_COLOR_CLASS = {
  theme:     'tag-chip-theme',
  motif:     'tag-chip-motif',
  archetype: 'tag-chip-archetype',
  setting:   'tag-chip-setting',
  emotion:   'tag-chip-emotion',
  technique: 'tag-chip-technique',
  genre:     'tag-chip-genre',
  custom:    'tag-chip-custom',
};

export default function Tags() {
  const tags = useLiveQuery(() => db.tags.orderBy('name').toArray(), []);
  const summaries = useLiveQuery(() => db.bookSummaries.toArray(), []) || [];
  const snippets = useLiveQuery(() => db.snippets.toArray(), []) || [];

  const [modalMode, setModalMode] = useState(null); // 'create' | 'edit' | null
  const [editingTag, setEditingTag] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); // { tag, plan } | null

  // 削除確認ダイアログに渡す子タグ詳細(早期 return より前で定義する)
  const childTagsForDelete = useMemo(() => {
    if (!deleteTarget || !tags) return [];
    const ids = new Set(deleteTarget.plan.childTagIds || []);
    return tags.filter((t) => ids.has(t.id));
  }, [deleteTarget, tags]);

  if (!tags) return <div className="empty">読み込み中...</div>;

  const counts = aggregateTagCounts({ bookSummaries: summaries, snippets });

  const grouped = tags.reduce((acc, t) => {
    (acc[t.kind] ||= []).push(t);
    return acc;
  }, {});
  const orderedKinds = [
    ...KIND_ORDER.filter((k) => grouped[k]),
    ...Object.keys(grouped).filter((k) => !KIND_ORDER.includes(k)),
  ];

  const builtinCount = tags.filter((t) => t.builtin).length;
  const customCount = tags.filter((t) => !t.builtin).length;

  // ---- ハンドラ ----
  const openCreate = () => {
    setEditingTag(null);
    setModalMode('create');
  };

  const openEdit = (tag) => {
    setEditingTag(tag);
    setModalMode('edit');
  };

  const closeModal = () => {
    setModalMode(null);
    setEditingTag(null);
  };

  const handleSubmitForm = async (draft) => {
    if (modalMode === 'create') {
      const r = await createTag({ tagsTable: db.tags, draft });
      if (!r.ok) return r;
      closeModal();
      return r;
    }
    if (modalMode === 'edit' && editingTag) {
      const r = await updateTag({ tagsTable: db.tags, id: editingTag.id, draft });
      if (!r.ok) return r;
      closeModal();
      return r;
    }
    return { ok: false, errors: ['不明なモードです'] };
  };

  const openDelete = async (tag) => {
    const plan = await planDeleteTag({
      tagsTable: db.tags,
      bookSummariesTable: db.bookSummaries,
      snippetsTable: db.snippets,
      id: tag.id,
    });
    if (!plan.ok) {
      alert(plan.errors.join('\n'));
      return;
    }
    setDeleteTarget({ tag, plan });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const r = await deleteTagWithCascade({
      tagsTable: db.tags,
      bookSummariesTable: db.bookSummaries,
      snippetsTable: db.snippets,
      id: deleteTarget.tag.id,
    });
    if (!r.ok) {
      throw new Error(r.errors.join('\n'));
    }
    setDeleteTarget(null);
  };

  return (
    <div className="tags-page">
      <div className="tags-page-header">
        <h1>タグ</h1>
        <button type="button" className="btn btn-primary tag-add-btn" onClick={openCreate}>
          + 新規タグ
        </button>
      </div>
      <p style={{ color: 'var(--muted)' }}>
        組み込みタグ {builtinCount} 件 / 自由タグ {customCount} 件
        ・ チップを押すと詳細ページへ、編集 / 削除はチップ右の小アイコンから
      </p>

      {orderedKinds.map((kind) => {
        const list = grouped[kind] || [];
        const heading = KIND_LABELS_JA[kind] || kind;
        return (
          <div key={kind} className="tag-kind-section">
            <h2>{heading}</h2>
            <div className="tag-chip-row tag-chip-row-with-actions">
              {list.map((t) => {
                const c = counts.get(t.name);
                const total = c?.total || 0;
                return (
                  <TagChipWithActions
                    key={t.id}
                    tag={t}
                    count={total}
                    onEdit={() => openEdit(t)}
                    onDelete={() => openDelete(t)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}

      {modalMode && (
        <TagFormModal
          mode={modalMode}
          initialTag={editingTag}
          allTags={tags}
          onSubmit={handleSubmitForm}
          onClose={closeModal}
        />
      )}

      {deleteTarget && (
        <TagDeleteDialog
          tag={deleteTarget.tag}
          plan={deleteTarget.plan}
          childTags={childTagsForDelete}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

// =============================================================================
// 編集 / 削除ボタン付きの拡張 TagChip
// =============================================================================

function TagChipWithActions({ tag, count, onEdit, onDelete }) {
  const kindClass = KIND_COLOR_CLASS[tag.kind] || '';
  const builtin = tag.builtin === true;

  return (
    <div className={`tag-chip-wrapper ${kindClass}`}>
      <Link
        to={`/tags/${encodeURIComponent(tag.id || tag.name)}`}
        className={`tag-chip ${kindClass} as-link`}
        title={tag.name}
      >
        <span className="tag-chip-label">#{getTagLabelJa(tag)}</span>
        {count > 0 && <span className="tag-chip-count">{count}</span>}
      </Link>
      <div className="tag-chip-actions" aria-label="タグ操作">
        <button
          type="button"
          className="tag-action-btn"
          onClick={onEdit}
          title="編集"
          aria-label={`${tag.label_ja || tag.name} を編集`}
        >
          <span aria-hidden="true">✎</span>
        </button>
        <button
          type="button"
          className={`tag-action-btn ${builtin ? 'disabled' : 'danger'}`}
          onClick={builtin ? undefined : onDelete}
          disabled={builtin}
          title={builtin ? '組み込みタグは削除できません' : '削除'}
          aria-label={`${tag.label_ja || tag.name} を削除`}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
