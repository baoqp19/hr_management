import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
async function scan(path) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const file = `${path}/${entry.name}`;
    if (entry.isDirectory()) await scan(file);
    else if (/\.(js|mjs)$/.test(file)) {
      const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      if (result.status) { console.error(result.stderr); process.exitCode = 1; }
    }
  }
}
for (const path of ['js', 'data', 'config', 'api', 'server', 'scripts', 'test']) await scan(path);
if (!process.exitCode) console.log('All JavaScript syntax checks passed.');
