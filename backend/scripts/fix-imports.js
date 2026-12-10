import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const IMPORT_PATTERN = /((?:from|import\()\s*['"])(\.[^'"]*?)\.ts(['"])/g;

/**
 * Rewrite relative `.ts` import specifiers to `.js`, in place.
 *
 * Source of truth stays `.ts` (local `node --test` type-stripping and `tsc`
 * resolve those; plain Node does not map `.js` -> `.ts`). Vercel compiles
 * each serverless function file separately, so the deployed code needs the
 * `.js` form. Vercel runs this via the `vercel-build` npm script.
 *
 * Returns changed paths relative to rootDir.
 */
export function rewriteTsExtensionImports(rootDir, dirs = ['api', 'lib']) {
  const changed = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (!full.endsWith('.ts')) continue;
      const before = readFileSync(full, 'utf8');
      const after = before.replace(IMPORT_PATTERN, '$1$2.js$3');
      if (after !== before) {
        writeFileSync(full, after);
        changed.push(relative(rootDir, full).split(sep).join('/'));
      }
    }
  };
  for (const dir of dirs) walk(join(rootDir, dir));
  return changed;
}

if (process.argv[1]?.endsWith('fix-imports.js')) {
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
  const changed = rewriteTsExtensionImports(rootDir);
  for (const file of changed) console.log(`rewrote imports: ${file}`);
  if (changed.length === 0) console.log('imports already use .js extensions');
}
