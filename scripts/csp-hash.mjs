// Prints the CSP hash of every inline <script> in a built index.html (default dist/index.html).
// Used by tests/csp.spec.ts to make sure public/_headers allows exactly the inline script that ships.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const html = readFileSync(process.argv[2] ?? 'dist/index.html', 'utf8');
for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
  console.log(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
}
