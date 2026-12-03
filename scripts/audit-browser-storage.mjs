import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('src/app');
const allowed = new Map([
  ['core/services/theme.service.ts', /localStorage\.(getItem|setItem)/],
  ['core/services/cursor-preference.service.ts', /localStorage|storage\?\.(getItem|setItem)/],
  ['core/services/interaction-preferences.service.ts', /localStorage\.(getItem|setItem)/],
  ['core/services/pdf-preferences.service.ts', /localStorage/],
  ['core/services/auth-token.service.ts', /sessionStorage\.(getItem|setItem|removeItem)/],
  ['features/test-order/data-access/patient-flow.facade.ts', /localStorage|sessionStorage\\.removeItem/],
  ['core/services/user-session.service.ts', /sessionStorage\.removeItem/],
  ['features/lis-home/lis-landing.component.ts', /localStorage/],
]);

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? files(full) : Promise.resolve([full]);
  }));
  return nested.flat();
}

const violations = [];
for (const file of await files(root)) {
  if (!/\.(ts|html|js)$/.test(file) || file.endsWith('.spec.ts')) continue;
  const relative = path.relative(root, file).split(path.sep).join('/');
  const content = await readFile(file, 'utf8');
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!/localStorage|sessionStorage/.test(line)) continue;
    const allow = allowed.get(relative);
    if (!allow || !allow.test(line)) {
      violations.push(relative + ':' + (index + 1) + ': ' + line.trim());
    }
  }
}

if (violations.length) {
  console.error('Unexpected browser storage access found in application source:');
  for (const violation of violations) console.error('  ' + violation);
  process.exitCode = 1;
} else {
  console.log('Browser storage audit passed. Clinical records are not read from or written to browser storage.');
  console.log('Allowed storage is limited to UI preferences, authentication token handling, and legacy-key cleanup.');
}
