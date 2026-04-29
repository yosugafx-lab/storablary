// ストブラリ — タグチップ(統一コンポーネント、refined-3 から昇格)
//
// プロパティ:
//   - tag: { id, name, kind, label_ja } または string (name)
//   - count: number (任意)
//   - selected: boolean (任意、選択状態)
//   - asLink: boolean (default true、false で <button>)
//   - onClick: function (asLink=false 時)
//   - showKind: boolean (default false)

import { Link } from 'react-router-dom';
import { getTagLabelJa } from '../db/defaults.js';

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

export default function TagChip({
  tag,
  count = null,
  selected = false,
  asLink = true,
  onClick,
  showKind = false,
  className = '',
}) {
  const tagObj = typeof tag === 'string' ? { name: tag, label_ja: tag } : tag;
  if (!tagObj || !tagObj.name) return null;

  const kind = tagObj.kind || null;
  const kindClass = KIND_COLOR_CLASS[kind] || '';
  const cls = [
    'tag-chip',
    kindClass,
    selected ? 'selected' : '',
    asLink ? 'as-link' : '',
    className,
  ].filter(Boolean).join(' ');

  const inner = (
    <>
      <span className="tag-chip-label">#{getTagLabelJa(tagObj)}</span>
      {showKind && kind && <span className="tag-chip-kind">{kind}</span>}
      {count != null && <span className="tag-chip-count">{count}</span>}
    </>
  );

  if (asLink) {
    return (
      <Link
        to={`/tags/${encodeURIComponent(tagObj.id || tagObj.name)}`}
        className={cls}
        title={tagObj.name}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={cls} title={tagObj.name}>
      {inner}
    </button>
  );
}
