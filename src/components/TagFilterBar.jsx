// ストブラリ — タグフィルタバー(書架画面用、refined-3 から昇格)
//
// 仕様:
//   - チップ式タグ複数選択 + 検索ボックスでオートコンプリート
//   - AND / OR 切替トグル
//   - 形式(kindle / paper)フィルタ
//   - 読書ステータス(unread / reading / finished / rereading)フィルタ
//   - 「フィルタクリア」ボタン
//   - 結果件数表示

import { useMemo, useState } from 'react';
import { getTagLabelJa, KIND_LABELS_JA } from '../db/defaults.js';
import {
  FORMAT_LABEL_JA,
  READ_STATUS_LABEL_JA,
} from '../lib/bookSummary.js';

export default function TagFilterBar({
  filters = {},
  onChange,
  allTags = [],
  resultCount = 0,
  totalCount = 0,
}) {
  const [tagSearchInput, setTagSearchInput] = useState('');

  const selectedTags = filters.tags || [];
  const tagOp = filters.tagOp || 'or';
  const formats = filters.formats || [];
  const readStatuses = filters.readStatuses || [];
  const query = filters.query || '';

  const tagCandidates = useMemo(() => {
    const q = tagSearchInput.trim().toLowerCase();
    return allTags
      .filter((t) => !selectedTags.includes(t.name))
      .filter((t) => {
        if (!q) return true;
        const label = (t.label_ja || '').toLowerCase();
        const name = (t.name || '').toLowerCase();
        return name.includes(q) || label.includes(q);
      })
      .slice(0, 12);
  }, [allTags, selectedTags, tagSearchInput]);

  const tagByName = useMemo(() => {
    const m = new Map();
    for (const t of allTags) m.set(t.name, t);
    return m;
  }, [allTags]);

  const patch = (next) => onChange?.({ ...filters, ...next });

  const addTag = (name) => {
    if (selectedTags.includes(name)) return;
    patch({ tags: [...selectedTags, name] });
    setTagSearchInput('');
  };

  const removeTag = (name) => {
    patch({ tags: selectedTags.filter((t) => t !== name) });
  };

  const toggleFormat = (f) => {
    patch({
      formats: formats.includes(f)
        ? formats.filter((x) => x !== f)
        : [...formats, f],
    });
  };

  const toggleStatus = (s) => {
    patch({
      readStatuses: readStatuses.includes(s)
        ? readStatuses.filter((x) => x !== s)
        : [...readStatuses, s],
    });
  };

  const clearAll = () => {
    onChange?.({ tags: [], tagOp: 'or', formats: [], readStatuses: [], query: '' });
    setTagSearchInput('');
  };

  const hasAnyFilter =
    selectedTags.length > 0 ||
    formats.length > 0 ||
    readStatuses.length > 0 ||
    !!query;

  return (
    <div className="filter-bar">
      <div className="filter-row">
        <input
          className="filter-text-input"
          placeholder="書名・著者で検索"
          value={query}
          onChange={(e) => patch({ query: e.target.value })}
        />
        <span className="filter-result-count">
          {resultCount} / {totalCount} 件
        </span>
        {hasAnyFilter && (
          <button type="button" className="filter-clear-btn" onClick={clearAll}>
            フィルタクリア
          </button>
        )}
      </div>

      <div className="filter-row filter-row-tags">
        <div className="filter-tags-selected">
          {selectedTags.length === 0 && (
            <span className="filter-hint">タグで絞り込み:</span>
          )}
          {selectedTags.map((name) => {
            const t = tagByName.get(name) || { name, label_ja: name };
            return (
              <span key={name} className="filter-chip selected">
                #{getTagLabelJa(t)}
                <button
                  type="button"
                  className="filter-chip-x"
                  onClick={() => removeTag(name)}
                  aria-label={`${getTagLabelJa(t)} を外す`}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
        {selectedTags.length >= 2 && (
          <div className="filter-op-toggle" role="radiogroup" aria-label="タグの結合論理">
            <button
              type="button"
              className={tagOp === 'or' ? 'op-btn active' : 'op-btn'}
              onClick={() => patch({ tagOp: 'or' })}
              role="radio"
              aria-checked={tagOp === 'or'}
              title="いずれかに該当(OR)"
            >
              いずれか
            </button>
            <button
              type="button"
              className={tagOp === 'and' ? 'op-btn active' : 'op-btn'}
              onClick={() => patch({ tagOp: 'and' })}
              role="radio"
              aria-checked={tagOp === 'and'}
              title="全てに該当(AND)"
            >
              全て
            </button>
          </div>
        )}
      </div>

      <div className="filter-row">
        <input
          className="filter-tag-search"
          placeholder="タグを検索して追加..."
          value={tagSearchInput}
          onChange={(e) => setTagSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && tagCandidates[0]) {
              addTag(tagCandidates[0].name);
            }
          }}
        />
      </div>

      {tagSearchInput && tagCandidates.length > 0 && (
        <div className="filter-row filter-tag-suggestions">
          {tagCandidates.map((t) => (
            <button
              key={t.id || t.name}
              type="button"
              className="filter-chip suggestion"
              onClick={() => addTag(t.name)}
            >
              #{getTagLabelJa(t)}
              <span className="filter-chip-kind">
                {t.kind ? KIND_LABELS_JA[t.kind] || t.kind : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="filter-row filter-row-meta">
        <FilterGroup label="形式">
          {Object.entries(FORMAT_LABEL_JA).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={formats.includes(key) ? 'filter-pill active' : 'filter-pill'}
              onClick={() => toggleFormat(key)}
            >
              {label}
            </button>
          ))}
        </FilterGroup>

        <FilterGroup label="読書状態">
          {Object.entries(READ_STATUS_LABEL_JA).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={readStatuses.includes(key) ? 'filter-pill active' : 'filter-pill'}
              onClick={() => toggleStatus(key)}
            >
              {label}
            </button>
          ))}
        </FilterGroup>
      </div>
    </div>
  );
}

function FilterGroup({ label, children }) {
  return (
    <div className="filter-group">
      <span className="filter-group-label">{label}:</span>
      <div className="filter-group-pills">{children}</div>
    </div>
  );
}
