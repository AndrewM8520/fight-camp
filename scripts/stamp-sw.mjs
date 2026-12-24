// Writes the file list and a version (a hash of every file) into app/sw.js, so a changed
// file always reaches installed copies. `--check` only reports whether it's out of date.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { APP_DIR, appFiles } from './files.mjs';

const SKIP = new Set(['sw.js', '_headers', 'fonts/OFL-kanit.txt']);
const TEXT = /\.(html|css|js|svg|webmanifest)$/;

const files = appFiles().filter(f => !SKIP.has(f));
const hash = createHash('sha256');
for (const file of files) {
  const bytes = readFileSync(APP_DIR + file);
  // Same hash on Windows and Linux, whatever line endings Git checked out
  hash.update(file).update(TEXT.test(file) ? bytes.toString('utf8').replaceAll('\r\n', '\n') : bytes);
}
const version = hash.digest('hex').slice(0, 12);
const list = ['./', ...files.filter(f => f !== 'index.html')];

const before = readFileSync(APP_DIR + 'sw.js', 'utf8').replaceAll('\r\n', '\n');
const after = before
  .replace(/^const VERSION = .*;$/m, `const VERSION = '${version}';`)
  .replace(/^const FILES = .*;$/m, `const FILES = ${JSON.stringify(list)};`);

if (after === before) {
  console.log(`sw.js is up to date (${version})`);
} else if (process.argv.includes('--check')) {
  console.error('app/ changed since sw.js was stamped. Run: npm run stamp');
  process.exit(1);
} else {
  writeFileSync(APP_DIR + 'sw.js', after);
  console.log(`Stamped sw.js as ${version}, ${list.length} files`);
}
