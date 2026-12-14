import { getLocale, t } from './i18n.js';
const charts = new Map();
export const fontFamily = '"Microsoft YaHei","微软雅黑","Segoe UI","PingFang SC",sans-serif';
// Keep series swatches aligned with the reference colours in css/dark-theme.css.
export const colors = { blue: '#2864ff', purple: '#a394ee', coral: '#ff9852', coralText: '#ffb47d', orange: '#ffd15b', green: '#18d5a0', pink: '#ee4b83', teal: '#28d4ed', red: '#fa7196', grey: '#303957', text: '#eef2ff', muted: '#b7bdd6', grid: '#2a3151', surface: '#13162e' };
export const chartPalette = [colors.green, colors.blue, colors.purple, colors.orange, colors.pink, colors.teal, colors.coral, '#6366f1', '#84cc16', '#c084fc'];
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
      responsive: true, maintainAspectRatio: false,
      animation: doughnut && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches && !document.body.classList.contains('weekly-report-capture')
        ? {duration:1050,easing:'easeOutQuart',animateRotate:true,animateScale:false} : false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#202b49', titleColor: colors.text, bodyColor: colors.text, borderColor: '#415379', borderWidth: 1, padding: 11, cornerRadius: 6 }, ...plugins },
      ...(doughnut ? { cutout: '80%', borderWidth: 0 } : { scales: { x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0 } }, y: { beginAtZero: true, grid: { color: colors.grid, drawTicks: false }, border: { display: false }, ticks: { padding: 10, precision: 0 } }, ...scales } }),
      ...rest,
    },
  });
  charts.set(id, instance);
  return instance;
}
export function barSet(label, data, color = colors.blue) { return { label: t(label), data, backgroundColor: color, borderRadius: 4, maxBarThickness: 26, categoryPercentage: .55, barPercentage: .8 }; }
export function lineSet(label, data, color = colors.blue) { return { label: t(label), data, borderColor: color, backgroundColor: `${color}13`, pointBackgroundColor: color, pointRadius: 3, tension: .3, fill: true, borderWidth: 2, spanGaps: false }; }
export function donut(id, labels, values, palette = [colors.green, colors.blue, colors.grey], options = {}) {
  return chart(id, 'doughnut', labels.map(label => t(label)), [{ data: values.some(value => value > 0) ? values : values.map(() => null), backgroundColor: palette, borderWidth: 0, hoverOffset: 2 }], options);
}
