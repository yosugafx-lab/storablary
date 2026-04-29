// ストブラリ — AI要約 生成ロジック(refined-7)
//
// 役割:
//   BookSummary + Book の内容から Gemini 用プロンプトを組み立て、
//   geminiClient.generateContent を呼び出して、約1000字に整えた要約テキストを返す。
//
// 設計原則:
//   - プロンプト組立は純関数 buildPrompt() に切り出し、テスト容易性を確保
//   - 字数制御: 書記素単位ではなく String.length(JS の UTF-16 単位)で 1000 文字を上限とし、
//     超過時は文末の句点(「。」「.」)で安全に切り詰める
//   - API 呼出失敗時はそのまま伝搬(呼出側でユーザに表示)
//
// プロンプト方針:
//   - 本人プロファイル: 元小説家(瀬川コウ)、反ハイプ、です・ます調、数字事実ベース
//   - 役割: 創作のための読書記録要約。物語の構成、人物、印象的なポイント、所感を簡潔に。

import { generateContent } from './geminiClient.js';
import { AI_SUMMARY_TARGET_CHARS, AI_SUMMARY_MAX_CHARS } from './bookSummary.js';

/**
 * Book + BookSummary から要約用プロンプトを組み立てる(純関数)。
 *
 * @param {object} args
 * @param {object} args.book     - { title, author, format, ... }
 * @param {object} args.summary  - BookSummary レコード
 * @returns {string}
 */
export function buildPrompt({ book, summary } = {}) {
  const safeBook = book || {};
  const safeSummary = summary || {};
  const title = safeBook.title || '(タイトル未設定)';
  const author = safeBook.author || '(著者未設定)';
  const structure = (safeSummary.structure || '').trim();
  const personal = (safeSummary.personal_summary || '').trim();
  const characters = Array.isArray(safeSummary.characters) ? safeSummary.characters : [];
  const favorites = Array.isArray(safeSummary.favorites) ? safeSummary.favorites : [];
  const genre = Array.isArray(safeSummary.genre_tags) ? safeSummary.genre_tags : [];
  const theme = Array.isArray(safeSummary.theme_tags) ? safeSummary.theme_tags : [];

  const charLines = characters.length === 0
    ? '(未入力)'
    : characters.map((c, i) => {
        const role = c.role ? `(${c.role})` : '';
        const memo = c.memo ? ` — ${c.memo}` : '';
        return `${i + 1}. ${c.name || '(無名)'}${role}${memo}`;
      }).join('\n');

  // refined-7: favorites の値キーは `point` に統一(旧 `quote` 互換読みも保持)
  const favLines = favorites.length === 0
    ? '(未入力)'
    : favorites.map((f, i) => {
        const text = f.point ?? f.quote ?? '';
        const page = f.page ? `[${f.page}]` : '';
        const memo = f.memo ? ` (メモ: ${f.memo})` : '';
        return `${i + 1}. ${text}${page}${memo}`;
      }).join('\n');

  const tagLine = [...new Set([...genre, ...theme])].join(', ') || '(未設定)';

  return [
    'あなたは、ある創作者(元小説家、現在は読書を創作の素材として記録している)の読書記録を要約します。',
    '以下の素材を読み、約1000字で簡潔にまとめてください。',
    '',
    '## 文体ルール(必ず守る)',
    '- です・ます調',
    '- 反ハイプ:「すごい」「最強」「圧巻」など誇張語は使わない',
    '- 数字と事実を優先、抽象的な感情語に逃げない',
    '- 出力は本文のみ。前置きや見出し、注記は付けない',
    '- 約1000字(±100字)。文の途中で切らない',
    '',
    '## 含めるべき要素',
    '1. 物語の構成(起承転結 / 転換点)',
    '2. 主要人物と関係性',
    '3. 印象的なポイント(気に入った文・場面・キャラ)',
    '4. 本人の所感(個人まとめから抽出、無理に水増ししない)',
    '',
    '## 素材',
    `- タイトル: ${title}`,
    `- 著者: ${author}`,
    `- タグ: ${tagLine}`,
    '',
    '### 構成メモ',
    structure || '(未入力)',
    '',
    '### 登場人物',
    charLines,
    '',
    '### 気に入ったポイント',
    favLines,
    '',
    '### 個人まとめ',
    personal || '(未入力)',
    '',
    '## 出力',
    '本文のみを 1000 字程度で出力してください。',
  ].join('\n');
}

/**
 * 入力素材が要約に十分か判定(空タブだけだと有用な要約は出ないため)。
 *
 * @param {object} summary
 * @returns {{ enough: boolean, reason: string }}
 */
export function checkInputSufficient(summary) {
  const s = summary || {};
  const lengths = [
    (s.structure || '').trim().length,
    (s.personal_summary || '').trim().length,
    Array.isArray(s.characters) ? s.characters.length * 30 : 0,
    Array.isArray(s.favorites) ? s.favorites.length * 30 : 0,
  ];
  const total = lengths.reduce((a, b) => a + b, 0);
  if (total < 50) {
    return {
      enough: false,
      reason: '構成・登場人物・ポイント・まとめのいずれかを少し埋めてから生成してください。',
    };
  }
  return { enough: true, reason: '' };
}

/**
 * 文字列を target 文字以内に切り詰める(文末を句点で揃える)。
 * 文末整えで結果が target を超えないことを保証する。
 *
 * @param {string} text
 * @param {number} [target=AI_SUMMARY_TARGET_CHARS]
 * @returns {string}
 */
export function trimToTarget(text, target = AI_SUMMARY_TARGET_CHARS) {
  if (typeof text !== 'string') return '';
  if (text.length <= target) return text.trim();
  // target 以下の領域で最後の句点を探す(target を超えない)
  const slice = text.slice(0, target);
  const lastPeriod = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('．'));
  if (lastPeriod >= Math.floor(target * 0.7)) {
    return slice.slice(0, lastPeriod + 1).trim();
  }
  // 句点が後半に見つからない時は target でハードカット
  return slice.trim();
}

/**
 * BookSummary から AI要約を生成(本体)。
 *
 * @param {object} args
 * @param {object} args.book
 * @param {object} args.summary
 * @param {string} args.apiKey
 * @param {Function} [args.generate] - 注入可。デフォルト geminiClient.generateContent
 * @returns {Promise<{ ok: boolean, text?: string, error?: string, code?: string }>}
 */
export async function generateAiSummary({ book, summary, apiKey, generate } = {}) {
  const sufficient = checkInputSufficient(summary);
  if (!sufficient.enough) {
    return { ok: false, error: sufficient.reason, code: 'insufficient_input' };
  }
  const prompt = buildPrompt({ book, summary });
  const gen = generate || generateContent;
  const result = await gen({
    apiKey,
    prompt,
    maxOutputTokens: 1024,
    temperature: 0.4,
  });
  if (!result.ok) return result;

  const trimmed = trimToTarget(result.text, AI_SUMMARY_TARGET_CHARS);
  // 上限超過チェック(防御的)
  if (trimmed.length > AI_SUMMARY_MAX_CHARS) {
    return { ok: true, text: trimmed.slice(0, AI_SUMMARY_MAX_CHARS), code: 'truncated_max' };
  }
  return { ok: true, text: trimmed };
}
