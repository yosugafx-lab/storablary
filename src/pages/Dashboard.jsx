// ストブラリ — ダッシュボード(refined-3 v2 を昇格)
//
// 順序: Stat → Top10 タグ → タグ雲(ジャンル+主題)→ 最近の抜き書き

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, getDbStats } from '../db/schema.js';
import { ensureSeed } from '../db/seed.js';
import SnippetCard from '../components/SnippetCard.jsx';
import TagChip from '../components/TagChip.jsx';
import TagCloud from '../components/TagCloud.jsx';
import { aggregateTagTopN } from '../lib/tagAggregation.js';

const TOP_N = 10;

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const [topTags, setTopTags] = useState([]);
  const [bookSummaries, setBookSummaries] = useState([]);
  const [snippets, setSnippets] = useState([]);
  const [allTags, setAllTags] = useState([]);

  useEffect(() => {
    (async () => {
      await ensureSeed();
      setStats(await getDbStats());

      const summaries = await db.bookSummaries.toArray();
      const sn = await db.snippets.toArray();
      const tg = await db.tags.toArray();

      setBookSummaries(summaries);
      setSnippets(sn);
      setAllTags(tg);

      const tops = aggregateTagTopN({
        bookSummaries: summaries,
        snippets: sn,
        tags: tg,
        limit: TOP_N,
      });
      setTopTags(tops);

      // 最近の抜き書き
      const items = await db.snippets
        .orderBy('capturedAt')
        .reverse()
        .limit(5)
        .toArray();
      const enriched = await Promise.all(
        items.map(async (s) => ({ ...s, book: await db.books.get(s.bookId) }))
      );
      setRecent(enriched);
    })();
  }, []);

  return (
    <div>
      <h1>ダッシュボード</h1>
      <p style={{ color: 'var(--muted)' }}>あなたの本棚を、創作の素材庫に。</p>

      <div className="row" style={{ gap: 24 }}>
        <Stat label="抜き書き" value={stats?.snippets ?? '—'} />
        <Stat label="書籍" value={stats?.books ?? '—'} />
        <Stat label="タグ" value={stats?.tags ?? '—'} />
        <Stat label="プロジェクト" value={stats?.projects ?? '—'} />
        <div className="spacer" />
        <Link to="/capture" className="btn btn-primary">+ 取り込み</Link>
      </div>

      <section className="dashboard-section dashboard-top-tags">
        <div className="dashboard-section-header">
          <h2>よく使うタグ Top10</h2>
          <Link to="/tags" className="link-muted">すべて見る →</Link>
        </div>
        {topTags.length === 0 ? (
          <p className="empty">
            まだタグが付けられた書籍・抜き書きがありません。
            <Link to="/capture">取り込み</Link>するとここに集まります。
          </p>
        ) : (
          <div className="top-tags-row">
            {topTags.map((t) => (
              <TagChip
                key={t.name}
                tag={{ name: t.name, label_ja: t.label_ja, kind: t.kind }}
                count={t.total}
                asLink
              />
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-section dashboard-tag-cloud-section">
        <h2>タグ雲</h2>
        <TagCloud
          bookSummaries={bookSummaries}
          snippets={snippets}
          tags={allTags}
        />
      </section>

      <section className="dashboard-section">
        <h2>最近の抜き書き</h2>
        {recent.length === 0 ? (
          <div className="empty">
            まだ抜き書きがありません。
            <Link to="/capture">取り込み</Link>から Kindle ハイライトを取り込んでみてください。
          </div>
        ) : (
          recent.map((s) => <SnippetCard key={s.id} snippet={s} book={s.book} />)
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="card" style={{ minWidth: 120, textAlign: 'center', marginBottom: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>{value}</div>
      <div style={{ color: 'var(--muted)', fontSize: 12 }}>{label}</div>
    </div>
  );
}
