import { getLocale, t } from './i18n.js';
const charts = new Map();
export const fontFamily = '"Microsoft YaHei","微软雅黑","Segoe UI","PingFang SC",sans-serif';
// Chart.js and exported SVGs use the same flat palette as the application.
export const colors = {
  blue:'#1091F1', green:'#47BC61', target:'#FFC928', red:'#FE3A4B',
  text:'#026AC4', muted:'#026AC4', grid:'#C8E5FB', surface:'#FDFDFE',
  soft:'#E9F4FE', successSoft:'#E9FAEB',
};
export const chartPalette = [colors.blue,colors.green,colors.text,colors.grid,colors.successSoft];
export function destroyCharts() { charts.forEach(chart => chart.destroy()); charts.clear(); }
export function chart(id, type, labels, datasets, options = {}) {
  const canvas = document.getElementById(id);
  if (!canvas || !window.Chart) return;
  charts.get(id)?.destroy();
  window.Chart.defaults.font.family = fontFamily;
  window.Chart.defaults.font.size = 15;
  window.Chart.defaults.color = colors.muted;
  window.Chart.defaults.borderColor = colors.grid;
  const doughnut = type === 'doughnut';
  const { plugins, scales, inlinePlugins = [], ...rest } = options;
  const instance = new window.Chart(canvas, {
    type,
    data: { labels, datasets: datasets.map(dataset => ({
      hoverBackgroundColor: dataset.backgroundColor,
      hoverBorderColor: dataset.borderColor ?? colors.blue,
      ...dataset,
    })) },
    plugins: inlinePlugins,
    options: {
      locale: getLocale(),
      animations: { colors: false },
      responsive: true, maintainAspectRatio: false,
      animation: doughnut && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches && !document.body.classList.contains('weekly-report-capture')
        ? {duration:1050,easing:'easeOutQuart',animateRotate:true,animateScale:false} : false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: colors.text, titleColor: colors.surface, bodyColor: colors.surface, borderColor: colors.blue, borderWidth: 1, padding: 11, cornerRadius: 6 }, ...plugins },
      ...(doughnut ? { cutout: '80%', borderWidth: 0 } : { scales: { x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0 } }, y: { beginAtZero: true, grid: { color: colors.grid, drawTicks: false }, border: { display: false }, ticks: { padding: 10, precision: 0 } }, ...scales } }),
      ...rest,
    },
  });
  charts.set(id, instance);
  return instance;
}
export function barSet(label, data, color = colors.blue) { return { label: t(label), data, backgroundColor: color, borderRadius: 4, maxBarThickness: 26, categoryPercentage: .55, barPercentage: .8 }; }
export function lineSet(label, data, color = colors.blue) { return { label: t(label), data, borderColor: color, backgroundColor: 'transparent', pointBackgroundColor: color, pointRadius: 3, tension: .3, fill: true, borderWidth: 2, spanGaps: false }; }
export function donut(id, labels, values, palette = [colors.green, colors.blue, colors.grid], options = {}) {
  return chart(id, 'doughnut', labels.map(label => t(label)), [{ data: values.some(value => value > 0) ? values : values.map(() => null), backgroundColor: palette, borderWidth: 0, hoverOffset: 2 }], options);
}
