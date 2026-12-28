import { cp, mkdir } from 'node:fs/promises';
await mkdir('assets/vendor', { recursive: true });
for (const [from, to] of [
  ['node_modules/pdfjs-dist/build/pdf.min.mjs','pdf.js'],
  ['node_modules/pdfjs-dist/build/pdf.worker.min.mjs','pdf.worker.js'],
  ['node_modules/pdfjs-dist/cmaps','cmaps'],
  ['node_modules/pdfjs-dist/LICENSE','pdf.LICENSE.txt'],
  ['node_modules/fflate/esm/browser.js','fflate.js'],
  ['node_modules/fflate/LICENSE','fflate.LICENSE.txt'],
  ['node_modules/bootstrap/dist/css/bootstrap.min.css', 'bootstrap.min.css'],
  ['node_modules/bootstrap/dist/js/bootstrap.bundle.min.js', 'bootstrap.bundle.min.js'],
  ['node_modules/bootstrap-icons/font', 'icons'],
  ['node_modules/chart.js/dist/chart.umd.js', 'chart.umd.js'],
  ['node_modules/html-to-image/dist/html-to-image.js', 'html-to-image.js'],
  ['node_modules/html-to-image/LICENSE', 'html-to-image.LICENSE.txt'],
  ['node_modules/xlsx/dist/xlsx.full.min.js', 'xlsx.full.min.js'],
  ['node_modules/xlsx/LICENSE', 'xlsx.LICENSE.txt'],
]) await cp(from, `assets/vendor/${to}`, { recursive: true });
console.log('Local Bootstrap, Icons and Chart.js assets prepared.');
