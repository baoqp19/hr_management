import { cp, mkdir } from 'node:fs/promises';
await mkdir('assets/vendor', { recursive: true });
for (const [from, to] of [
  ['node_modules/bootstrap/dist/css/bootstrap.min.css', 'bootstrap.min.css'],
  ['node_modules/bootstrap/dist/js/bootstrap.bundle.min.js', 'bootstrap.bundle.min.js'],
  ['node_modules/bootstrap-icons/font', 'icons'],
  ['node_modules/chart.js/dist/chart.umd.js', 'chart.umd.js'],
]) await cp(from, `assets/vendor/${to}`, { recursive: true });
console.log('Local Bootstrap, Icons and Chart.js assets prepared.');
