import { getLocale, t } from './i18n.js';
const charts = new Map();
export const fontFamily = '"Microsoft YaHei","微软雅黑","Segoe UI","PingFang SC",sans-serif';
// Chart.js and exported SVGs use the same flat palette as the application.
export const colors = {
  blue:'#287EF5', green:'#0CA875', target:'#F8A51F', red:'#DF5344',
  primary:'#1855B9', cyan:'#19B4D3', tooltip:'#172B25', text:'#172B25', muted:'#607169', positive:'#00A878', negative:'#E45757', grid:'#DFE7E2', surface:'#FFFFFF',
  soft:'#F5FAF7', track:'#E5F7ED', successSoft:'#E5F8F1',
};
// High-contrast series for dark chart panels. Keep doughnuts on their light palette.
export const plotColors = {
  ...colors, blue:'#42baff', green:'#12e587', red:'#ff987e', target:'#ffd35c',
  cyan:'#12e587', text:'#ffffff', muted:'#ffffff', grid:'rgba(220,255,240,.16)', labelOutline:'#19463f',
};
export const chartPalette = [colors.blue,colors.cyan,colors.primary,colors.green,'#83BAFF'];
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
  const axes = doughnut ? null : {
    x: { grid: { display:false }, border: { display:false }, ticks: { maxRotation:0 } },
    y: { beginAtZero:true, grid: { color:plotColors.grid, drawTicks:false }, border: { display:false, dash:[8,6] }, ticks: { padding:10, precision:0 } },
    ...scales,
  };
  if (axes) for (const axis of Object.values(axes)) {
    axis.ticks = { color:plotColors.muted, ...axis.ticks };
  }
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
      ...(!doughnut && { color:plotColors.muted, borderColor:plotColors.grid }),
      animations: { colors: false },
      responsive: true, maintainAspectRatio: false,
      animation: doughnut && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches && !document.body.classList.contains('weekly-report-capture')
        ? {duration:1050,easing:'easeOutQuart',animateRotate:true,animateScale:false} : false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: colors.tooltip, titleColor: colors.surface, bodyColor: colors.surface, borderColor: colors.blue, borderWidth: 1, padding: 11, cornerRadius: 6 }, ...plugins },
      ...(doughnut ? { cutout: '80%', borderWidth: 0 } : { scales: axes }),
      ...rest,
    },
  });
  charts.set(id, instance);
  return instance;
}
export function barSet(label, data, color = plotColors.blue) {
  return {
    label:t(label), data, backgroundColor:color+'55', hoverBackgroundColor:color+'88',
    borderColor:color, borderWidth:{top:5}, borderRadius:2,
    maxBarThickness:26, categoryPercentage:.55, barPercentage:.8,
  };
}
export function lineSet(label, data, color = plotColors.blue) { return { label: t(label), data, borderColor: color, backgroundColor: 'transparent', pointBackgroundColor: color, pointRadius: 3, tension: .3, fill: false, borderWidth: 3, spanGaps: false }; }
export function donut(id, labels, values, palette = [colors.green, colors.blue, colors.grid], options = {}) {
  return chart(id, 'doughnut', labels.map(label => t(label)), [{ data: values.some(value => value > 0) ? values : values.map(() => null), backgroundColor: palette, borderWidth: 0, hoverOffset: 2 }], options);
}
