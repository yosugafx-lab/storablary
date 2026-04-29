// ストブラリ — 設定値の永続化(localStorage)
//
// 役割:
//   Gemini API キー等の本人ローカル設定を localStorage に保存・取得する薄いラッパ。
//
// セキュリティ:
//   - API キーは localStorage(本人 PC のブラウザ内)にのみ保持。サーバ送信なし。
//   - git に含まれる成果物には決して書かない。
//   - 例外メッセージにキーを含めない。
//
// 設計原則:
//   - localStorage が無い環境(Node テスト等)でも壊れないよう、try-catch で吸収
//   - キープレフィクス: `storablary.` で他アプリと衝突しない

const KEY_GEMINI_API = 'storablary.geminiApiKey';
const KEY_AI_SUMMARY_LAST = 'storablary.aiSummary.lastGeneratedAt';

function safeStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch (_) { /* noop */ }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch (_) { /* noop */ }
  return null;
}

export function getGeminiApiKey() {
  const ls = safeStorage();
  if (!ls) return '';
  try {
    return ls.getItem(KEY_GEMINI_API) || '';
  } catch (_) {
    return '';
  }
}

export function setGeminiApiKey(key) {
  const ls = safeStorage();
  if (!ls) return false;
  try {
    if (key === '' || key === null || key === undefined) {
      ls.removeItem(KEY_GEMINI_API);
    } else {
      ls.setItem(KEY_GEMINI_API, String(key));
    }
    return true;
  } catch (_) {
    return false;
  }
}

export function clearGeminiApiKey() {
  return setGeminiApiKey('');
}

export function recordAiSummaryGenerated(bookId) {
  const ls = safeStorage();
  if (!ls) return;
  try {
    ls.setItem(`${KEY_AI_SUMMARY_LAST}.${bookId}`, new Date().toISOString());
  } catch (_) { /* noop */ }
}

export function getAiSummaryLastGeneratedAt(bookId) {
  const ls = safeStorage();
  if (!ls) return null;
  try {
    return ls.getItem(`${KEY_AI_SUMMARY_LAST}.${bookId}`);
  } catch (_) {
    return null;
  }
}
