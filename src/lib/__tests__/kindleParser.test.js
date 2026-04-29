// Kindle My Clippings.txt パーサー ユニットテスト(skeleton 初版から継承、11件)
//
// 実行: node --test src/lib/__tests__/kindleParser.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClippings, splitTitleAuthor, parseMetaLine, toImportPlan } from '../kindleParser.js';

const SAMPLE = [
  'Wonder Boys (Michael Chabon)',
  '- ハイライト 位置 No. 1432-1434 | 作成日時: 2026年1月15日土曜日 12:00:00',
  '',
  '迷うとき、人は最も雄弁になる。',
  '==========',
  '物語の体操 (大塚 英志)',
  '- ハイライト ページ 45 | 作成日時: 2026年1月20日',
  '',
  'ヘミングウェイは氷山の一角だけを書く。',
  '==========',
  'Wonder Boys (Michael Chabon)',
  '- ハイライト 位置 No. 1567 | 作成日時: 2026年1月21日',
  '',
  '「親が間違うのを見た日が、子の本当の始まりだ」',
  '==========',
  'Skip me (No author)',
  '- ブックマーク 位置 No. 100',
  '',
  '',
  '==========',
].join('\n');

test('splitTitleAuthor: 英括弧 著者抽出', () => {
  assert.deepEqual(splitTitleAuthor('Wonder Boys (Michael Chabon)'), {
    title: 'Wonder Boys',
    author: 'Michael Chabon',
  });
});

test('splitTitleAuthor: 全角括弧 著者抽出', () => {
  assert.deepEqual(splitTitleAuthor('物語の体操 (大塚 英志)'), {
    title: '物語の体操',
    author: '大塚 英志',
  });
});

test('splitTitleAuthor: 著者括弧なし', () => {
  assert.deepEqual(splitTitleAuthor('単体タイトル'), {
    title: '単体タイトル',
    author: null,
  });
});

test('parseMetaLine: 位置と範囲', () => {
  const m = parseMetaLine('- ハイライト 位置 No. 1432-1434 | 作成日時: ...');
  assert.equal(m.type, 'ハイライト');
  assert.equal(m.location, 1432);
  assert.equal(m.locationEnd, 1434);
});

test('parseMetaLine: ページ', () => {
  const m = parseMetaLine('- ハイライト ページ 45 | 作成日時: ...');
  assert.equal(m.page, 45);
});

test('parseMetaLine: 英語 Location', () => {
  const m = parseMetaLine('- Your Highlight on Location 1432-1434 | Added on ...');
  assert.equal(m.location, 1432);
  assert.equal(m.locationEnd, 1434);
});

test('parseClippings: 全体パース + 本文なしのブックマークを除外', () => {
  const items = parseClippings(SAMPLE);
  assert.equal(items.length, 3, '本文ありの3件のみ');
  assert.equal(items[0].title, 'Wonder Boys');
  assert.equal(items[0].text, '迷うとき、人は最も雄弁になる。');
  assert.equal(items[0].location, 1432);
  assert.equal(items[1].title, '物語の体操');
  assert.equal(items[1].page, 45);
});

test('parseClippings: BOM 付き UTF-8 と CRLF 行末を吸収', () => {
  const withBomCrlf = '﻿' + SAMPLE.replace(/\n/g, '\r\n');
  const items = parseClippings(withBomCrlf);
  assert.equal(items.length, 3);
});

test('parseClippings: 重複排除(同じ位置・同じ書名・同じ本文先頭)', () => {
  const items = parseClippings(SAMPLE + '\n' + SAMPLE);
  assert.equal(items.length, 3, 'コピペ重複は1件として扱う');
});

test('toImportPlan: 書籍ごとに集約', () => {
  const items = parseClippings(SAMPLE);
  const plan = toImportPlan(items);
  assert.equal(plan.books.length, 2, 'Wonder Boys と 物語の体操 の2冊');
  const wb = plan.books.find((b) => b.title === 'Wonder Boys');
  assert.equal(wb.snippets.length, 2);
  // 「親が間違うのを見た日が…」は dialogue 判定
  const dialogue = wb.snippets.find((s) => s.text.includes('始まりだ'));
  assert.equal(dialogue.type, 'dialogue');
});

test('parseClippings: 不完全ブロックを捨てる', () => {
  const broken = 'incomplete title only\n==========';
  const items = parseClippings(broken);
  assert.equal(items.length, 0);
});
