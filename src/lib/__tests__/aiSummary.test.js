// ストブラリ — aiSummary のテスト(refined-7)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrompt,
  checkInputSufficient,
  trimToTarget,
  generateAiSummary,
} from '../aiSummary.js';
import { AI_SUMMARY_TARGET_CHARS } from '../bookSummary.js';

const sampleBook = { title: 'テスト書籍', author: 'テスト著者', format: 'paper' };
const sampleSummary = {
  bookId: 'b1',
  structure: '起承転結のメモ。\n第1幕で出会い、第2幕で離別。',
  characters: [
    { name: '主人公', role: '青年', memo: '14歳' },
    { name: '老人', role: '助力者', memo: '元軍人' },
  ],
  favorites: [
    { point: '雨が降っていた', page: 'p.10', memo: '冒頭の象徴' },
    { quote: '旧形式互換', page: 'p.20', memo: '' }, // 旧 quote キー互換確認
  ],
  personal_summary: '読了後、自分の創作に活かせる構造があると感じた。',
  genre_tags: ['fantasy'],
  theme_tags: ['identity'],
};

test('buildPrompt: 必要な要素を含む文字列を返す', () => {
  const prompt = buildPrompt({ book: sampleBook, summary: sampleSummary });
  assert.match(prompt, /テスト書籍/);
  assert.match(prompt, /テスト著者/);
  assert.match(prompt, /1000字/);
  assert.match(prompt, /です・ます調/);
  assert.match(prompt, /反ハイプ/);
  assert.match(prompt, /起承転結/);
  assert.match(prompt, /主人公/);
  assert.match(prompt, /老人/);
  assert.match(prompt, /雨が降っていた/);
});

test('buildPrompt: 旧 quote キーも point として読める(後方互換)', () => {
  const prompt = buildPrompt({ book: sampleBook, summary: sampleSummary });
  assert.match(prompt, /旧形式互換/);
});

test('buildPrompt: 空タブは「(未入力)」と表示する', () => {
  const empty = { bookId: 'b2' };
  const prompt = buildPrompt({ book: { title: 'X', author: 'Y' }, summary: empty });
  // 構成 / 登場人物 / ポイント / 個人まとめ いずれも (未入力)
  const matches = prompt.match(/\(未入力\)/g) || [];
  assert.ok(matches.length >= 4, `(未入力) が4箇所以上ない: ${matches.length}箇所`);
});

test('buildPrompt: book / summary が undefined でも壊れない', () => {
  const prompt = buildPrompt({});
  assert.equal(typeof prompt, 'string');
  assert.match(prompt, /タイトル未設定/);
});

test('checkInputSufficient: 全空なら enough=false', () => {
  const r = checkInputSufficient({});
  assert.equal(r.enough, false);
  assert.match(r.reason, /埋めて/);
});

test('checkInputSufficient: 構成が十分なら enough=true', () => {
  const r = checkInputSufficient({ structure: 'a'.repeat(60) });
  assert.equal(r.enough, true);
});

test('checkInputSufficient: キャラ複数でも enough=true', () => {
  const r = checkInputSufficient({
    characters: [{ name: 'A' }, { name: 'B' }],
  });
  assert.equal(r.enough, true);
});

test('trimToTarget: 1000字以下ならそのまま返す', () => {
  const text = 'これは短い文。';
  const r = trimToTarget(text, 1000);
  assert.equal(r, text.trim());
});

test('trimToTarget: 超過時に文末の句点で切る', () => {
  const sentences = '一文目です。二文目です。三文目です。'.repeat(100);
  const r = trimToTarget(sentences, 1000);
  assert.ok(r.length <= 1000, `length=${r.length} が 1000 を超えた`);
  // 切り詰め結果が句点で終わるはず(文末整え)
  assert.match(r, /[。．]$/);
});

test('trimToTarget: 句点が見つからない時は target でハードカット', () => {
  const noPeriod = 'a'.repeat(2000);
  const r = trimToTarget(noPeriod, 1000);
  assert.equal(r.length, 1000);
});

test('trimToTarget: 文字列以外は空文字で返す', () => {
  assert.equal(trimToTarget(null), '');
  assert.equal(trimToTarget(undefined), '');
  assert.equal(trimToTarget(42), '');
});

test('generateAiSummary: 入力不足時は insufficient_input を返す', async () => {
  const r = await generateAiSummary({ book: {}, summary: {}, apiKey: 'k', generate: async () => ({ ok: true, text: 'x' }) });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'insufficient_input');
});

test('generateAiSummary: 注入 generate 呼出 → trim 済みテキストを返す', async () => {
  const longText = '一文目。'.repeat(500); // 5字 × 500 = 2500字
  const r = await generateAiSummary({
    book: sampleBook,
    summary: sampleSummary,
    apiKey: 'k',
    generate: async () => ({ ok: true, text: longText }),
  });
  assert.equal(r.ok, true);
  assert.ok(r.text.length <= AI_SUMMARY_TARGET_CHARS, `length=${r.text.length} > ${AI_SUMMARY_TARGET_CHARS}`);
});

test('generateAiSummary: API 失敗をそのまま伝搬する', async () => {
  const r = await generateAiSummary({
    book: sampleBook,
    summary: sampleSummary,
    apiKey: 'k',
    generate: async () => ({ ok: false, error: 'boom', code: 'rate_limit' }),
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'rate_limit');
  assert.equal(r.error, 'boom');
});

test('generateAiSummary: 注入 generate に apiKey と prompt が渡される', async () => {
  let captured = null;
  await generateAiSummary({
    book: sampleBook,
    summary: sampleSummary,
    apiKey: 'k123',
    generate: async (args) => {
      captured = args;
      return { ok: true, text: 'x' };
    },
  });
  assert.equal(captured.apiKey, 'k123');
  assert.match(captured.prompt, /テスト書籍/);
  assert.equal(captured.maxOutputTokens, 1024);
});
