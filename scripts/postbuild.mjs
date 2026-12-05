// After `ng build serotask`: put the "use client" directive back on the React entry
// (rollup strips module-level directives), so Next.js treats it as client code.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = join('dist', 'serotask', 'fesm2022');
if (!existsSync(dir)) {
  console.error(`postbuild: ${dir} not found - run "ng build serotask" first`);
  process.exit(1);
}
let patched = 0;
for (const file of readdirSync(dir)) {
  if (!/-react\.mjs$/.test(file)) continue;
  const path = join(dir, file);
  const src = readFileSync(path, 'utf8');
  if (/^\s*['"]use client['"]/.test(src)) continue;
  writeFileSync(path, `'use client';\n${src}`);
  patched++;
}
console.log(`postbuild: "use client" added to ${patched} file(s)`);
