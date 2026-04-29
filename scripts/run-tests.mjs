// ストブラリ — テストランナー
//
// 背景: Node v24 の `node --test {dir}` はディレクトリ走査が動かない (lessons.md 2026-04-24)
// 対策: src/lib/__tests__/*.test.js を readdirSync で列挙し、spawnSync で起動。
//
// 利用: npm test

import { readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const testsDir = resolve(root, 'src/lib/__tests__');

const files = readdirSync(testsDir)
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => join(testsDir, f))
  .sort();

if (files.length === 0) {
  console.error('No test files found in', testsDir);
  process.exit(1);
}

console.log(`Running ${files.length} test file(s):`);
for (const f of files) console.log(`  - ${f.replace(root + '\\', '').replace(root + '/', '')}`);
console.log('');

const r = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  cwd: root,
});

process.exit(r.status ?? 1);
