# ストブラリ (Phase 1 統合版 / skeleton-v2)

> あなたの本棚を、創作の素材庫に。

このディレクトリは refinement #1 (和訳) / #2 (改名+書籍ページ) / #3 (タグ別一覧 A+B+C) の成果物を、
初回 `skeleton/` に正式統合した Phase 1 の動作版です。

## 含まれているもの

- React + Vite + Dexie の SPA 起動構成 (`package.json`, `vite.config.js`, `index.html`)
- ルーティング (ダッシュボード / 書架 / 取り込み / 抜き書き詳細 / 書籍ページ / タグ / タグ詳細)
- IndexedDB スキーマ v2 (BookSummary 追加、bookSummaries テーブル)
- 組み込みタグ taxonomy 約35件 (label_ja 付き、`src/db/defaults.js`)
- **Kindle My Clippings.txt パーサー** (`src/lib/kindleParser.js`)
  - 日/英メタ行対応、BOM・CRLF 吸収、重複排除、書籍ごとに集約
- **タグ集計ロジック** (`src/lib/tagAggregation.js`)
  - aggregateTagCounts / aggregateTagTopN / findItemsForTag
  - evaluateLibraryFilter / parseLibraryFilterQuery / buildLibraryFilterQuery
- **書籍ページ機能** (`src/pages/BookPage.jsx` + `src/lib/bookSummary.js`)
  - 構成 / キャラ / フェイバリット / まとめ / AI要約 / タグ の6タブ
  - Amazon URL → openBD API で表紙自動取得 (`src/lib/coverFetcher.js`)
- **書架** にタグ複数選択 + AND/OR + 形式 + 読書ステータス + フリーテキスト
- **ダッシュボード** に「よく使うタグ Top10」+ タグ雲
- **タグ詳細画面** `/tags/:tagId`
- 単体テスト合計 **45件** (kindleParser 11 + tagAggregation 34、`npm test` で全 pass)

## 含まれていないもの (Phase 2 以降)

- Project / Character / Draft / Session の UI (schema は用意済み)
- Project Canvas
- 紙の本 OCR (tesseract.js)
- LLM AI要約の自動生成 (Phase 3、本人課金確認後)
- クラウド同期 (HANDOFF Q5 で MVP外確定 → JSON エクスポート/インポートで代替)

## 起動手順

```bash
cd skeleton-v2
npm install
npm run dev
# → http://localhost:5173
```

## テスト

```bash
npm test
# または個別
node --test src/lib/__tests__/kindleParser.test.js
node --test src/lib/__tests__/tagAggregation.test.js
```

## 採用した仮判断

`spec-final.md` § 仮判断A1〜A24 を参照。要点:

- DB ID: `crypto.randomUUID()`
- ブランド: 「ストブラリ」(カタカナ) / 内部識別子: `storablary`
- 同期: なし (IndexedDB ローカルのみ、JSON エクスポート/インポートで代替)
- 取り込み元: Kindle + 紙のみ
- 配信ホスティング: なし (ローカル `npm run dev`)

## 本人 GO 後の移植手順

1. `gh repo create yosugafx-lab/storablary --public` (秘書側で確認)
2. `cd storablary && git init && cp -r ../skeleton-v2/* . && cp -r ../skeleton-v2/.* . 2>/dev/null`
3. `npm install && npm run dev` で起動確認
4. (Vercel 接続は HANDOFF Q4 でスコープ外。必要になったら再検討)

## ディレクトリ構成

```
skeleton-v2/
├── package.json
├── vite.config.js
├── index.html
├── README.md
├── scripts/
│   └── run-tests.mjs       # Node v24 のディレクトリ走査回避ランナー
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── styles.css
    ├── db/
    │   ├── schema.js        # Dexie v2 (storablary DB、bookSummaries 追加)
    │   ├── defaults.js      # BUILTIN_TAGS + label_ja + KIND_LABELS_JA + SNIPPET_TYPES
    │   └── seed.js
    ├── components/
    │   ├── SnippetCard.jsx
    │   ├── TagChip.jsx
    │   ├── TagFilterBar.jsx
    │   └── TagCloud.jsx
    ├── pages/
    │   ├── Dashboard.jsx    # Stat + Top10 + タグ雲 + 最近の抜き書き
    │   ├── Library.jsx      # タグフィルタ + 形式 + 状態 + 書籍/抜き書きタブ
    │   ├── Capture.jsx
    │   ├── SnippetDetail.jsx
    │   ├── BookPage.jsx     # 6タブ (構成/キャラ/フェイバリット/まとめ/AI要約/タグ)
    │   ├── Tags.jsx
    │   └── TagDetail.jsx    # /tags/:tagId
    └── lib/
        ├── kindleParser.js
        ├── import.js
        ├── tagAggregation.js
        ├── bookSummary.js   # BookSummary モデル + ヘルパ
        ├── coverFetcher.js  # Amazon URL → openBD API
        └── __tests__/
            ├── kindleParser.test.js  (11件)
            └── tagAggregation.test.js (34件)
```
