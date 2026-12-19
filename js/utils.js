import { appConfig } from '../config/app.config.js';
import { getLocale, translateText, localize } from './i18n.js';
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: appConfig.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function dateOffset(days, base = today()) {
  const date = new Date(`${base}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export const number = value => typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(value) : '—';
export const percent = value => typeof value === 'number' && Number.isFinite(value) ? `${number(value * 100)}%` : '—';
export function dateLabel(value) {
  return value ? new Intl.DateTimeFormat(getLocale(), { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(`${value}T00:00:00Z`)) : '—';
}
export function timeLabel(value) {
  if (!value) return translateText('尚未同步');
  return new Intl.DateTimeFormat(getLocale(), { timeZone: appConfig.timeZone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(value));
}
export function toast(message, { tone = 'info', title = '' } = {}) {
  const element = document.querySelector('#app-toast');
  const kind = ['info', 'pending', 'success', 'error'].includes(tone) ? tone : 'info';
  element.dataset.tone = kind;
  element.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  element.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
  document.querySelector('#toast-message').textContent = message;
  const heading = element.querySelector('#toast-title');
  if (heading) { heading.textContent = title; heading.hidden = !title; }
  const symbol = element.querySelector('#toast-icon');
  if (symbol) symbol.innerHTML = icon({info:'info-circle', pending:'arrow-repeat', success:'check-circle-fill', error:'exclamation-circle-fill'}[kind]);
  localize(element);
  const Toast = window.bootstrap.Toast;
  // Recreate the toast so a pending message cannot keep the next result open forever.
  Toast.getInstance?.(element)?.dispose();
  Toast.getOrCreateInstance(element, { animation:false, autohide:kind !== 'pending', delay:kind === 'error' ? 6500 : kind === 'success' ? 4500 : 3500 }).show();
}
export function icon(name) { return `<i class="bi bi-${name}" aria-hidden="true"></i>`; }
export function iconBadge(name, color = '') { return `<span class="panel-title-icon ${color}" aria-hidden="true">${icon(name)}</span>`; }
export function animatedNumber(value, { format = 'number', text = format === 'percent' ? percent(value) : number(value) } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return escapeHtml(text);
  return `<span class="counter-number" data-count-value="${value}" data-count-format="${format}" data-no-translate aria-label="${escapeHtml(text)}"><span data-counter-display aria-hidden="true">${escapeHtml(text)}</span></span>`;
}
export function kpi({ label, value, countValue = value, countFormat = 'number', unit = '', icon: name, color = '', tone = '', meta = '' }) {
  return `<article class="kpi-card kpi-${color || 'blue'}"><div class="kpi-top"><span>${escapeHtml(label)}</span><span class="kpi-icon ${color}">${icon(name)}</span></div><div class="kpi-value"${tone && Number.isFinite(countValue) ? ` data-text-tone="${escapeHtml(tone)}"` : ''}>${animatedNumber(countValue, { format: countFormat, text: typeof value === 'number' ? number(value) : String(value ?? '') })}${unit ? `<small>${escapeHtml(unit)}</small>` : ''}</div>${meta === null ? '' : `<div class="kpi-meta">${meta}</div>`}</article>`;
}
export function heading(title, subtitle, actions = '') {
  return `<div class="page-heading"><div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div><div class="heading-actions">${actions}</div></div>`;
}
export const empty = (message = '暂无数据') => `<div class="empty-state">${icon('inbox')}<span>${escapeHtml(message)}</span></div>`;
export function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(text) || /^[\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function downloadCsv(rows, filename) {
  const blob = new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
