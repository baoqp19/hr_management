import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(projectRoot);
const outputPath = resolve(projectRoot, 'public');
if (dirname(outputPath) !== projectRoot) throw new Error('Build output must be inside the project');
await import('./vendor.mjs');
await rm(outputPath, { recursive: true, force: true });
await mkdir('public/config', { recursive: true });
for (const path of ['index.html', 'css', 'js', 'data', 'assets']) {
  await cp(path, `public/${path}`, { recursive: true });
}
await cp('config/app.config.js', 'public/config/app.config.js');
console.log('Static frontend built in public/. Server source and secrets excluded.');
