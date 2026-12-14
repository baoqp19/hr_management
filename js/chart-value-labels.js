import { number } from './utils.js';
import { colors, fontFamily } from './charts.js';

export const valueLabels = {
  id: 'valueLabels',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea } = chart;
    const occupied = [];
    const fontSize = chart.options.plugins.valueLabels?.fontSize ?? (chart.width < 600 ? 13 : 14);
    ctx.save();
    ctx.font = `600 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = colors.surface;
    // Place percentage labels first so bar labels can move clear of them.
    const datasets = chart.data.datasets.map((dataset, index) => ({ dataset, index }))
      .sort((a, b) => Number(b.dataset.yAxisID === 'achievement') - Number(a.dataset.yAxisID === 'achievement'));
    datasets.forEach(({ dataset, index }) => {
      if (!chart.isDatasetVisible(index)) return;
      const percentage = dataset.yAxisID === 'achievement';
      chart.getDatasetMeta(index).data.forEach((element, dataIndex) => {
        const value = dataset.data[dataIndex];
        if (typeof value !== 'number' || !Number.isFinite(value) || element.skip || !Number.isFinite(element.x) || !Number.isFinite(element.y)) return;
        const text = typeof dataset.valueLabel==='function' ? dataset.valueLabel(value) : `${number(value)}${percentage ? '%' : ''}`;
        const halfWidth = ctx.measureText(text).width / 2 + 3;
        const x = Math.max(chartArea.left + halfWidth, Math.min(chartArea.right - halfWidth, element.x));
        const baseY = element.y - (percentage ? 16 : 10);
        const minY = chartArea.top - 16;
        const maxY = chartArea.bottom - fontSize / 2;
        let y = Math.max(minY, Math.min(maxY, baseY));
        const labelStep = fontSize + 4;
        for (const offset of [0, -labelStep, -labelStep * 2, labelStep, labelStep * 2]) {
          const candidate = Math.max(minY, Math.min(maxY, baseY + offset));
          if (!occupied.some(box => Math.abs(box.x - x) < box.halfWidth + halfWidth && Math.abs(box.y - candidate) < fontSize + 3)) {
            y = candidate;
            break;
          }
        }
        occupied.push({ x, y, halfWidth });
        ctx.fillStyle = percentage ? (dataset.borderColor === colors.coral ? colors.coralText : dataset.borderColor) : colors.text;
        ctx.strokeText(text, x, y);
        ctx.fillText(text, x, y);
      });
    });
    ctx.restore();
  },
};
