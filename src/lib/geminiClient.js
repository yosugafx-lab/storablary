// ストブラリ — Gemini API 呼出ラッパ(refined-7)
//
// 役割:
//   Google Gemini API の generateContent エンドポイントへ POST し、生成テキストを返す。
//   API キーは引数で受け取る(localStorage 由来、設定画面で入力)。
//
// 設計原則:
//   - 純粋: API キーは引数、副作用は fetch のみ(localStorage 等は触らない)
//   - エラーは型付きで返す: { ok: false, error: '...', code: '...' }
//   - タイムアウト: AbortController で 30 秒
//   - リトライ: 呼出側の責務(MVP では1回呼び切り)
//
// セキュリティ:
//   - API キーは決してログ・例外メッセージに含めない
//   - エンドポイント URL も含めない(クエリストリングに key=... が入るため)
//
// モデル:
//   gemini-2.0-flash-lite(無料枠 1000 RPD / 15 RPM、2026-04 時点)
//   本人 FX ダッシュボード GAS で同モデル運用中、追加課金なし

const DEFAULT_MODEL = 'gemini-2.0-flash-lite';
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Gemini generateContent を呼ぶ。
 *
 * @param {object} args
 * @param {string} args.apiKey       - 必須。空文字も拒否。
 * @param {string} args.prompt       - 必須。本文 prompt。
 * @param {string} [args.model]      - デフォルト 'gemini-2.0-flash-lite'
 * @param {number} [args.maxOutputTokens] - デフォルト 1024
 * @param {number} [args.temperature]     - デフォルト 0.4
 * @param {number} [args.timeoutMs]       - デフォルト 30000
 * @param {Function} [args.fetchImpl]     - テスト時注入用。デフォルト globalThis.fetch
 * @returns {Promise<{ ok: boolean, text?: string, error?: string, code?: string, raw?: object }>}
 */
export async function generateContent({
  apiKey,
  prompt,
  model = DEFAULT_MODEL,
  maxOutputTokens = 1024,
  temperature = 0.4,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl,
} = {}) {
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    return { ok: false, error: 'API キーが未設定です', code: 'no_api_key' };
  }
  if (typeof prompt !== 'string' || prompt.trim() === '') {
    return { ok: false, error: 'プロンプトが空です', code: 'empty_prompt' };
  }

  const f = fetchImpl || (typeof globalThis !== 'undefined' ? globalThis.fetch : undefined);
  if (typeof f !== 'function') {
    return { ok: false, error: 'fetch が利用できません', code: 'no_fetch' };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      maxOutputTokens,
    },
  };

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);

  let res;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err && err.name === 'AbortError') {
      return { ok: false, error: 'タイムアウトしました(30秒)', code: 'timeout' };
    }
    return { ok: false, error: `通信エラー: ${err && err.message ? err.message : String(err)}`, code: 'network' };
  }
  clearTimeout(timer);

  // ステータスコード分岐(API キー漏洩防止のため URL は出さない)
  if (res.status === 400) {
    return { ok: false, error: 'リクエスト形式エラー(400)', code: 'bad_request' };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: 'API キーが不正、または権限がありません(認証失敗)', code: 'auth' };
  }
  if (res.status === 429) {
    return { ok: false, error: 'レート制限に達しました(無料枠 1000 リクエスト/日)。時間を置いてください', code: 'rate_limit' };
  }
  if (res.status >= 500) {
    return { ok: false, error: `Gemini サーバ側エラー(${res.status})`, code: 'server' };
  }
  if (!res.ok) {
    return { ok: false, error: `HTTP ${res.status}`, code: 'http_other' };
  }

  let json;
  try {
    json = await res.json();
  } catch (e) {
    return { ok: false, error: 'レスポンスが JSON でありません', code: 'parse' };
  }

  // レスポンス構造: { candidates: [{ content: { parts: [{ text }] }, finishReason }] }
  const text = json
    && Array.isArray(json.candidates)
    && json.candidates[0]
    && json.candidates[0].content
    && Array.isArray(json.candidates[0].content.parts)
    && json.candidates[0].content.parts.map((p) => (p && typeof p.text === 'string' ? p.text : ''))
        .join('');

  if (typeof text !== 'string' || text === '') {
    return { ok: false, error: 'API は応答したが本文が空です', code: 'empty_response', raw: json };
  }

  return { ok: true, text, raw: json };
}
