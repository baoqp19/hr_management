import { getLocale } from './i18n.js';

const revealDuration = 560;
let counterFrame;
let activeCounters = [];
let overviewEntry;
const overviewCounters = new Map();

export function stopPageMotion() {
  if (counterFrame !== undefined) window.cancelAnimationFrame(counterFrame);
  counterFrame = undefined;
  activeCounters.forEach(({ display, final, meter }) => { display.textContent = final; if(meter)meter.style.transform='scaleX(1)'; });
  activeCounters = [];
}

function mountCounters(enteredAt) {
  const overview=document.querySelector('#app-view .dashboard-overview');
  const basic=document.querySelector('#app-view [data-basic-module]');
  if(overviewEntry!==enteredAt || (!overview && !basic)) { overviewCounters.clear(); overviewEntry=enteredAt; }
  if (!window.requestAnimationFrame || !Number.isFinite(enteredAt) || (!overview && !basic && entryElapsed(enteredAt) >= 1450)) return;
  const now=performance.now();
  activeCounters = [...document.querySelectorAll('#app-view [data-count-value]')].filter(element => !element.closest('#staffing-section')).map((element, index) => {
    const target = Number(element.dataset.countValue) * (element.dataset.countFormat === 'percent' ? 100 : 1);
    let startAt=enteredAt,from=0,state;
    const card=element.closest('[data-overview]');
    const metric=element.closest('[data-overview-metric]');
    if((overview && card) || basic) {
      const key=card ? `${card.dataset.overview}:${metric?.dataset.overviewMetric || index}` : `${basic.dataset.basicModule}:${index}`;
      let saved=overviewCounters.get(key);
      if(!saved || saved.target!==target) {
        saved={target,from:saved?.current ?? saved?.target ?? 0,startAt:now};
        overviewCounters.set(key,saved);
      }
      ({startAt,from}=saved);
      state=saved;
    }
    return {
      display: element.querySelector('[data-counter-display]'),
      final: element.getAttribute('aria-label'), target,from,startAt,state,
      meter:element.closest('[data-overview-cell]')?.querySelector('[data-overview-fill]'),
      suffix: element.dataset.countFormat === 'percent' ? '%' : '',
      formatter: new Intl.NumberFormat(getLocale(), { maximumFractionDigits: Number.isInteger(target) ? 0 : Number(metric?.dataset.countDigits || 1) }),
      delay: 120 + Math.min(index * 35, 280),
    };
  }).filter(item => item.display && Number.isFinite(item.target));
  const tick = () => {
    counterFrame = undefined;
    activeCounters = activeCounters.filter(item => {
      if (!item.display.isConnected) return false;
      const elapsed = entryElapsed(item.startAt);
      const progress = Math.min(1, Math.max(0, (elapsed - item.delay) / 1050));
      if (progress === 1 || reducedMotion()) { item.display.textContent = item.final; if(item.state)item.state.current=item.target; if(item.meter)item.meter.style.transform='scaleX(1)'; return false; }
      const value = item.from + (item.target-item.from) * (1 - (1 - progress) ** 3);
      if(item.state)item.state.current=value;
      item.display.textContent = `${item.formatter.format(value)}${item.suffix}`;
      if(item.meter)item.meter.style.transform=`scaleX(${item.target>0?Math.min(1,Math.max(0,value/item.target)):1})`;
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
  if (reducedMotion() || document.body.classList.contains('weekly-report-capture')) return;
  const elapsed = entryElapsed(enteredAt);
  const elements = document.querySelectorAll('#app-view > :not(.kpi-grid):not(.chart-row):not(.module-grid):not(.recruitment-chart-grid):not(.dashboard-overview), #app-view > .kpi-grid > .kpi-card, #app-view > .kpi-grid > .idl-open-positions, #app-view > .chart-row > .panel, #app-view > .module-grid > .module-card, #app-view > .recruitment-chart-grid > .panel, #app-view .dashboard-overview .module-card');
  elements.forEach((element, index) => {
    const delay = Math.min(index * 45, 540) - elapsed;
    // Resume an entry in progress when data arrives; later updates stay still.
    if (delay <= -revealDuration) return;
    element.style.setProperty('--page-enter-delay', `${delay}ms`);
    element.classList.add('page-reveal');
  });
  mountCounters(enteredAt);
  document.querySelectorAll('#app-view .overview-comparison').forEach(element=>{
    if(elapsed<1450) {
      element.style.setProperty('--comparison-delay',`${-elapsed}ms`);
      element.classList.add('comparison-animate');
    }
  });
}

export function pageChartAnimation(enteredAt) {
  const elapsed = entryElapsed(enteredAt);
  const duration = Math.min(850, 1030 - elapsed);
  return duration > 0 && !reducedMotion()
    ? { duration, delay: Math.max(0, 180 - elapsed), easing: 'easeOutQuart' }
    : false;
}
