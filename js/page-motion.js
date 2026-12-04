import { getLocale } from './i18n.js';

const revealDuration = 560;
let counterFrame;
let activeCounters = [];

export function stopPageMotion() {
  if (counterFrame !== undefined) window.cancelAnimationFrame(counterFrame);
  counterFrame = undefined;
  activeCounters.forEach(({ display, final }) => { display.textContent = final; });
  activeCounters = [];
}

function mountCounters(enteredAt) {
  if (!window.requestAnimationFrame || entryElapsed(enteredAt) >= 1450) return;
  activeCounters = [...document.querySelectorAll('#app-view [data-count-value]')].filter(element => !element.closest('#staffing-section')).map((element, index) => {
    const target = Number(element.dataset.countValue) * (element.dataset.countFormat === 'percent' ? 100 : 1);
    return {
      display: element.querySelector('[data-counter-display]'),
      final: element.getAttribute('aria-label'), target,
      suffix: element.dataset.countFormat === 'percent' ? '%' : '',
      formatter: new Intl.NumberFormat(getLocale(), { maximumFractionDigits: Number.isInteger(target) ? 0 : 1 }),
      delay: 120 + Math.min(index * 35, 280),
    };
  }).filter(item => item.display && Number.isFinite(item.target));
  const tick = () => {
    counterFrame = undefined;
    const elapsed = entryElapsed(enteredAt);
    activeCounters = activeCounters.filter(item => {
      if (!item.display.isConnected) return false;
      const progress = Math.min(1, Math.max(0, (elapsed - item.delay) / 1050));
      if (progress === 1 || reducedMotion()) { item.display.textContent = item.final; return false; }
      const value = item.target * (1 - (1 - progress) ** 3);
      item.display.textContent = `${item.formatter.format(value)}${item.suffix}`;
      return true;
    });
    if (activeCounters.length) counterFrame = window.requestAnimationFrame(tick);
  };
  tick();
}

function entryElapsed(enteredAt) {
  return Number.isFinite(enteredAt) ? Math.max(0, performance.now() - enteredAt) : Infinity;
}

function reducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

export function mountPageMotion(enteredAt) {
  stopPageMotion();
  if (reducedMotion()) return;
  const elapsed = entryElapsed(enteredAt);
  const elements = document.querySelectorAll('#app-view > :not(.kpi-grid):not(.chart-row):not(.module-grid):not(.recruitment-chart-grid), #app-view > .kpi-grid > .kpi-card, #app-view > .kpi-grid > .idl-open-positions, #app-view > .chart-row > .panel, #app-view > .module-grid > .module-card, #app-view > .recruitment-chart-grid > .panel');
  elements.forEach((element, index) => {
    const delay = Math.min(index * 45, 540) - elapsed;
    // Resume an entry in progress when data arrives; later updates stay still.
    if (delay <= -revealDuration) return;
    element.style.setProperty('--page-enter-delay', `${delay}ms`);
    element.classList.add('page-reveal');
  });
  mountCounters(enteredAt);
}

export function pageChartAnimation(enteredAt) {
  const elapsed = entryElapsed(enteredAt);
  const duration = Math.min(850, 1030 - elapsed);
  return duration > 0 && !reducedMotion()
    ? { duration, delay: Math.max(0, 180 - elapsed), easing: 'easeOutQuart' }
    : false;
}
