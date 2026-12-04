import { getLocale } from './i18n.js';

let active;
let previousValues = new Map();

export function stopStaffingMotion() {
  if (!active) return;
  previousValues = new Map(active.values);
  active.cancel();
  active = undefined;
}

export function resetStaffingMotion() {
  stopStaffingMotion();
  previousValues.clear();
}

export function mountStaffingMotion(root) {
  stopStaffingMotion();
  const browser = globalThis.window;
  const preference = browser?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const formatter = new Intl.NumberFormat(getLocale(), { maximumFractionDigits:1 });
  const entries = [...root.querySelectorAll('[data-staffing-rate]')].map((row, index) => {
    const counter = row.querySelector('[data-count-value]');
    const target = counter ? Number(counter.dataset.countValue) : NaN;
    return { key:row.dataset.staffingRate, target, from:previousValues.get(row.dataset.staffingRate) ?? 0,
      display:counter?.querySelector('[data-counter-display]'), final:counter?.getAttribute('aria-label'),
      bar:row.querySelector('.staffing-meter > span'), delay:index * 35 };
  }).filter(entry => entry.display && entry.bar && Number.isFinite(entry.target));
  let frame;
  let observer;
  let startedAt;
  let started = false;
  let canceled = false;
  const values = new Map();
  const render = (entry, value, complete = false) => {
    values.set(entry.key, value);
    entry.display.textContent = complete ? entry.final : `${formatter.format(value * 100)}%`;
    entry.bar.style.width = `${Math.min(100, Math.max(0, value * 100))}%`;
  };
  const finish = () => entries.forEach(entry => render(entry, entry.target, true));
  const cancel = () => {
    canceled = true;
    if (frame !== undefined) browser?.cancelAnimationFrame?.(frame);
    observer?.disconnect();
  };
  active = { values, cancel };
  if (!entries.length || !browser?.requestAnimationFrame || preference?.matches) { finish(); return; }
  entries.forEach(entry => render(entry, entry.from, entry.from === entry.target));
  if (entries.every(entry => entry.from === entry.target)) return;
  const tick = now => {
    frame = undefined;
    if (canceled) return;
    if (!root.isConnected) { cancel(); return; }
    if (preference?.matches) { finish(); return; }
    startedAt ??= now;
    let pending = false;
    for (const entry of entries) {
      const progress = Math.min(1, Math.max(0, (now - startedAt - entry.delay) / 850));
      const eased = 1 - (1 - progress) ** 3;
      render(entry, entry.from + (entry.target - entry.from) * eased, progress === 1);
      pending ||= progress < 1;
    }
    if (pending) frame = browser.requestAnimationFrame(tick);
  };
  const start = () => {
    if (started || canceled) return;
    started = true;
    observer?.disconnect();
    frame = browser.requestAnimationFrame(tick);
  };
  // The section can be far below the recruitment chart. Start when its cards are visible.
  if (browser.IntersectionObserver) {
    observer = new browser.IntersectionObserver(records => {
      if (records.some(record => record.isIntersecting)) start();
    }, { threshold:0.15 });
    observer.observe(root.querySelector('.staffing-rate-grid') || root);
  } else start();
}
