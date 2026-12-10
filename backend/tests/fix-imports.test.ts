import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { rewriteTsExtensionImports } from '../scripts/fix-imports.js';

test('rewrites relative .ts imports to .js, leaves the rest', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fix-imports-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'api'));
  mkdirSync(join(dir, 'lib'));
  writeFileSync(join(dir, 'api', 'a.ts'), "import { x } from '../lib/x.ts';\nimport y from 'pkg';\n");
  writeFileSync(join(dir, 'lib', 'x.ts'), 'export const x = 1;\n');

  assert.deepEqual(rewriteTsExtensionImports(dir), ['api/a.ts']);
  assert.match(readFileSync(join(dir, 'api', 'a.ts'), 'utf8'), /'\.\.\/lib\/x\.js'/);
  assert.match(readFileSync(join(dir, 'api', 'a.ts'), 'utf8'), /from 'pkg'/);
  assert.match(readFileSync(join(dir, 'lib', 'x.ts'), 'utf8'), /export const x/);
  // Second run is a no-op (idempotent).
  assert.deepEqual(rewriteTsExtensionImports(dir), []);
});

test('cli entry rewrites a backend-shaped tree in place', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fix-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'api'));
  mkdirSync(join(dir, 'lib'));
  mkdirSync(join(dir, 'scripts'));
  copyFileSync(
    fileURLToPath(new URL('../scripts/fix-imports.js', import.meta.url)),
    join(dir, 'scripts', 'fix-imports.js'),
  );
  writeFileSync(join(dir, 'api', 'a.ts'), "import { x } from '../lib/x.ts';\n");
  writeFileSync(join(dir, 'lib', 'x.ts'), 'export const x = 1;\n');
  execFileSync(process.execPath, [join(dir, 'scripts', 'fix-imports.js')], { stdio: 'pipe' });
  assert.match(readFileSync(join(dir, 'api', 'a.ts'), 'utf8'), /'\.\.\/lib\/x\.js'/);
});
