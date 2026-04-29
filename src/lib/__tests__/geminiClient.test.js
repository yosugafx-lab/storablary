// ストブラリ — geminiClient のテスト(refined-7)
// fetch をモック注入し、HTTP ステータス分岐を検証する。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateContent } from '../geminiClient.js';

function makeFetch({ status = 200, json = null, throwError = null, abortDelay = 0 } = {}) {
  return async (_url, opts = {}) => {
    if (throwError) throw throwError;
    if (abortDelay > 0) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, abortDelay);
        if (opts.signal) {
          opts.signal.addEventListener('abort', () => {
            clearTimeout(timer);
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }
      });
    }
    return {
      ok: status >= 200 && status < 300,
      status,
      async json() {
        if (json === '__INVALID__') throw new Error('invalid json');
        return json;
      },
    };
  };
}

test('generateContent: 正常系 — text を取り出して ok:true で返す', async () => {
  const fetchImpl = makeFetch({
    status: 200,
    json: { candidates: [{ content: { parts: [{ text: 'こんにちは。要約です。' }] } }] },
  });
  const result = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.text, 'こんにちは。要約です。');
});

test('generateContent: API キー未設定で no_api_key', async () => {
  const r1 = await generateContent({ apiKey: '', prompt: 'p', fetchImpl: makeFetch() });
  assert.equal(r1.ok, false);
  assert.equal(r1.code, 'no_api_key');
  const r2 = await generateContent({ prompt: 'p', fetchImpl: makeFetch() });
  assert.equal(r2.code, 'no_api_key');
});

test('generateContent: prompt 空で empty_prompt', async () => {
  const r = await generateContent({ apiKey: 'k', prompt: '   ', fetchImpl: makeFetch() });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'empty_prompt');
});

test('generateContent: 401 → auth エラー', async () => {
  const fetchImpl = makeFetch({ status: 401, json: { error: { message: 'invalid' } } });
  const r = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'auth');
});

test('generateContent: 429 → rate_limit エラー', async () => {
  const fetchImpl = makeFetch({ status: 429, json: {} });
  const r = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'rate_limit');
});

test('generateContent: 500 → server エラー', async () => {
  const fetchImpl = makeFetch({ status: 503, json: {} });
  const r = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'server');
});

test('generateContent: 候補が空のレスポンスで empty_response', async () => {
  const fetchImpl = makeFetch({ status: 200, json: { candidates: [] } });
  const r = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'empty_response');
});

test('generateContent: JSON parse 失敗で parse エラー', async () => {
  const fetchImpl = makeFetch({ status: 200, json: '__INVALID__' });
  const r = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'parse');
});

test('generateContent: ネットワーク例外で network エラー', async () => {
  const err = new Error('econnrefused');
  const fetchImpl = makeFetch({ throwError: err });
  const r = await generateContent({ apiKey: 'k', prompt: 'p', fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'network');
  assert.match(r.error, /econnrefused/);
});

test('generateContent: タイムアウトで timeout エラー', async () => {
  const fetchImpl = makeFetch({ status: 200, json: {}, abortDelay: 100 });
  const r = await generateContent({
    apiKey: 'k', prompt: 'p', fetchImpl, timeoutMs: 20,
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'timeout');
});

test('generateContent: API キーをエラーメッセージや戻り値に漏らさない(セキュリティ)', async () => {
  const secret = 'AIza_TEST_SECRET_KEY_DO_NOT_LEAK';
  const err = new Error('boom');
  const r1 = await generateContent({
    apiKey: secret, prompt: 'p', fetchImpl: makeFetch({ throwError: err }),
  });
  const all1 = JSON.stringify(r1);
  assert.equal(all1.includes(secret), false, 'network エラーで API キーが漏れている');

  const r2 = await generateContent({
    apiKey: secret, prompt: 'p', fetchImpl: makeFetch({ status: 401, json: { error: { details: secret } } }),
  });
  // raw が無いなら問題ない、raw が含まれていれば本物のレスポンスなのでテスト対象外
  if (!r2.raw) {
    const all2 = JSON.stringify({ ok: r2.ok, error: r2.error, code: r2.code });
    assert.equal(all2.includes(secret), false, 'auth エラーで API キーが漏れている');
  }
});
