import { labels } from './i18n.js';
import { initSections, showSection } from './sections.js';
let currentPage = 'dashboard';
let onChange;
export const getPage = () => currentPage;
function route() {
  const [page, section] = (location.hash.slice(1) || 'dashboard').split('/');
  currentPage = Object.hasOwn(labels.pages, page) ? page : 'dashboard';
  if (page !== currentPage) history.replaceState(null, '', `#${currentPage}`);
  document.querySelectorAll('[data-page]').forEach(link => {
    const active = link.dataset.page === currentPage;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  document.querySelector('#navigation [aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  document.querySelector('#breadcrumb-title').textContent = labels.pages[currentPage];
  document.title = `${labels.pages[currentPage]} · VN-HR工作台`;
  onChange(currentPage);
  showSection(currentPage, section);
}
export function navigate(page) {
  if (location.hash === `#${page}`) route(); else location.hash = page;
}
export function initNavigation(callback) {
  onChange = callback;
  initSections(navigate);
  document.querySelectorAll('[data-page="dashboard"], [data-page="dl"], [data-page="idl"], [data-page="visas"]').forEach(link => link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (currentPage === link.dataset.page && (location.hash === `#${currentPage}` || (!location.hash && currentPage === 'dashboard'))) {
      event.preventDefault();
      route();
    }
  }));
  window.addEventListener('hashchange', route);
  route();
}
