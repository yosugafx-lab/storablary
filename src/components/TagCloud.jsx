// ストブラリ — タグ雲(Dashboard 用、refined-3 から昇格)
//
// 仕様:
//   - 種別ごとに上位タグをチップ雲で表示
//   - フォントサイズで頻度を可視化
//   - クリックで /tags/:tagId へ
//   - 最大表示はジャンル+主題の2種別 × 各6件 = 12件まで

import TagChip from './TagChip.jsx';
import { aggregateTagCounts } from '../lib/tagAggregation.js';
import { KIND_LABELS_JA } from '../db/defaults.js';

const DEFAULT_KINDS = ['genre', 'theme'];
const TOP_PER_KIND = 6;

export default function TagCloud({
  bookSummaries = [],
  snippets = [],
  tags = [],
  kinds = DEFAULT_KINDS,
  topPerKind = TOP_PER_KIND,
}) {
  const counts = aggregateTagCounts({ bookSummaries, snippets });

  const sections = kinds.map((kind) => {
    const candidates = tags.filter((t) => t.kind === kind);
    const enriched = candidates
      .map((t) => {
        const c = counts.get(t.name) || { total: 0, bookCount: 0, snippetCount: 0 };
        return { ...t, total: c.total, bookCount: c.bookCount, snippetCount: c.snippetCount };
      })
      .filter((t) => t.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, topPerKind);
    return { kind, items: enriched };
  });

  if (sections.every((s) => s.items.length === 0)) {
    return (
      <div className="tag-cloud empty">
        <p className="tag-cloud-empty-msg">タグがまだ使われていません。</p>
      </div>
    );
  }

  const allItems = sections.flatMap((s) => s.items);
  const maxTotal = Math.max(1, ...allItems.map((t) => t.total));

  return (
    <div className="tag-cloud">
      {sections.map(({ kind, items }) => {
        if (items.length === 0) return null;
        return (
          <div key={kind} className="tag-cloud-section">
            <h4 className="tag-cloud-heading">{KIND_LABELS_JA[kind] || kind}</h4>
            <div className="tag-cloud-chips">
              {items.map((t) => (
                <span
                  key={t.id || t.name}
                  className="tag-cloud-chip-wrap"
                  style={{
                    fontSize: `${10 + Math.round((t.total / maxTotal) * 6)}px`,
                  }}
                >
                  <TagChip tag={t} count={t.total} />
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
