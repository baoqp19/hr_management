import { getLocale, t } from './i18n.js';
const charts = new Map();
export const fontFamily = '"Microsoft YaHei","微软雅黑","Segoe UI","PingFang SC",sans-serif';
// Keep chart and canvas colors aligned with the brand tokens in css/style.css.
export const colors = { blue: '#2454f5', purple: '#8247f5', coral: '#ff806b', coralText: '#b84e38', orange: '#ff806b', green: '#168568', red: '#c33c52', grey: '#e2e6f5', text: '#30364c', muted: '#69718a', grid: '#edf0fa' };
export function destroyCharts() { charts.forEach(chart => chart.destroy()); charts.clear(); }
export function chart(id, type, labels, datasets, options = {}) {
  const canvas = document.getElementById(id);
  if (!canvas || !window.Chart) return;
  charts.get(id)?.destroy();
  window.Chart.defaults.font.family = fontFamily;
  window.Chart.defaults.font.size = 15;
  window.Chart.defaults.color = colors.muted;
  const doughnut = type === 'doughnut';
  const { plugins, scales, inlinePlugins = [], ...rest } = options;
  const instance = new window.Chart(canvas, {
    type,
    data: { labels, datasets },
    plugins: inlinePlugins,
    options: {
      locale: getLocale(),
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: colors.text, padding: 11, cornerRadius: 6 }, ...plugins },
      ...(doughnut ? { cutout: '80%', borderWidth: 0 } : { scales: { x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0 } }, y: { beginAtZero: true, grid: { color: colors.grid, drawTicks: false }, border: { display: false }, ticks: { padding: 10, precision: 0 } }, ...scales } }),
      ...rest,
    },
  });
  charts.set(id, instance);
  return instance;
}
export function barSet(label, data, color = colors.blue) { return { label: t(label), data, backgroundColor: color, borderRadius: 4, maxBarThickness: 26, categoryPercentage: .55, barPercentage: .8 }; }
export function lineSet(label, data, color = colors.blue) { return { label: t(label), data, borderColor: color, backgroundColor: `${color}13`, pointBackgroundColor: color, pointRadius: 3, tension: .3, fill: true, borderWidth: 2, spanGaps: false }; }
export function donut(id, labels, values, palette = [colors.blue, colors.green, colors.grey], options = {}) {
  return chart(id, 'doughnut', labels.map(label => t(label)), [{ data: values.some(value => value > 0) ? values : values.map(() => null), backgroundColor: palette, borderWidth: 0, hoverOffset: 2 }], options);
}
