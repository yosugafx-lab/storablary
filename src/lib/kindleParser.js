// Kindle "My Clippings.txt" 形式のパーサー
//
// レコード区切り: "==========" の行
// 各レコードは 4-5 行:
//   1行目: 書籍タイトル (著者)
//   2行目: メタ情報 (- ハイライト | 位置 No. 1432-1434 | 作成日時: ...)
//   3行目: (空行)
//   4行目以降: ハイライト本文
//
// 国際化対応: 日/英の両方に対応する正規表現。
//   位置: "位置 No. 1432" / "Location 1432" / "ページ 45"
//   タイプ: "ハイライト" / "Highlight" / "メモ" / "Note" / "ブックマーク" / "Bookmark"

const SEPARATOR = '==========';

const RX_LOC = /(?:位置\s*No\.?|Location)\s*(\d+)(?:[-–](\d+))?/i;
const RX_PAGE = /(?:ページ|Page)\s*(\d+)(?:[-–](\d+))?/i;
const RX_TYPE = /^-\s*(?:お気に入りの?ハイライト|ハイライト|メモ|ブックマーク|Highlight|Note|Bookmark)/i;

/**
 * "Wonder Boys (Michael Chabon)" → { title: "Wonder Boys", author: "Michael Chabon" }
 * "物語の体操 (大塚 英志)" → { title: "物語の体操", author: "大塚 英志" }
 * 著者抽出に失敗した場合は author=null
 */
export function splitTitleAuthor(line) {
  const trimmed = line.replace(/^﻿/, '').trim();
  // 末尾の括弧を著者と推定 (英括弧 / 全角括弧 両対応)
  const m = trimmed.match(/^(.*)[\s]*[\((](.+?)[\))]\s*$/);
  if (m) return { title: m[1].trim(), author: m[2].trim() };
  return { title: trimmed, author: null };
}

export function parseMetaLine(line) {
  const t = (line || '').trim();
  const typeMatch = t.match(RX_TYPE);
  const type = typeMatch ? typeMatch[0].replace(/^-\s*/, '').trim() : null;
  const loc = t.match(RX_LOC);
  const page = t.match(RX_PAGE);
  return {
    type,
    location: loc ? Number(loc[1]) : null,
    locationEnd: loc && loc[2] ? Number(loc[2]) : null,
    page: page ? Number(page[1]) : null,
  };
}

export function parseClippings(content) {
  if (typeof content !== 'string') throw new TypeError('content must be string');
  // BOM 除去 + 行末統一
  const normalized = content.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(SEPARATOR);
  const out = [];
  for (const raw of blocks) {
    const lines = raw.split('\n').map((l) => l.replace(/\s+$/, ''));
    // 先頭の空行を捨てる
    while (lines.length && lines[0].trim() === '') lines.shift();
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    if (lines.length < 2) continue; // 不完全ブロックは捨てる
    const { title, author } = splitTitleAuthor(lines[0]);
    const meta = parseMetaLine(lines[1]);
    const bodyLines = lines.slice(2).filter((l) => l.trim() !== '');
    const text = bodyLines.join('\n').trim();
    if (!text) continue; // 本文が無いブックマーク等はスキップ
    if (!title) continue;
    out.push({
      title,
      author,
      type: meta.type,
      location: meta.location,
      locationEnd: meta.locationEnd,
      page: meta.page,
      text,
    });
  }
  return dedupe(out);
}

function dedupe(items) {
  const seen = new Set();
  const result = [];
  for (const it of items) {
    const key = [it.title, it.location, it.page, it.text.slice(0, 80)].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(it);
  }
  return result;
}

// 取り込み結果を books / snippets 用のドラフトに整形する
export function toImportPlan(parsedItems) {
  const bookKey = (it) => `${it.title}|${it.author || ''}`;
  const bookMap = new Map();
  for (const it of parsedItems) {
    const k = bookKey(it);
    if (!bookMap.has(k)) bookMap.set(k, { title: it.title, author: it.author, snippets: [] });
    bookMap.get(k).snippets.push({
      type: classifySnippetType(it),
      text: it.text,
      location: it.location ?? null,
      page: it.page ?? null,
      sourceType: it.type ?? null,
    });
  }
  return { books: Array.from(bookMap.values()) };
}

function classifySnippetType(it) {
  // 簡易ヒューリスティクス: 「」を含めば dialogue、? や ! が末尾なら insight、それ以外 quote
  const t = it.text;
  if (/[「『][^」』]+[」』]/.test(t)) return 'dialogue';
  if (/[?!?!]$/.test(t)) return 'insight';
  return 'quote';
}
