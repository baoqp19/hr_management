import { labels } from './i18n.js';
let currentPage = 'dashboard';
let onChange;
export const getPage = () => currentPage;
function closeSidebar() {
  document.querySelector('#sidebar').classList.remove('open');
  document.querySelector('#sidebar-scrim').classList.remove('visible');
  document.querySelector('#menu-toggle').setAttribute('aria-expanded', 'false');
}
function setRecruitmentExpanded(expanded) {
  document.querySelector('#recruitment-toggle').setAttribute('aria-expanded', String(expanded));
  document.querySelector('#recruitment-nav').hidden = !expanded;
  try { localStorage.setItem('vnhr.ui.recruitmentExpanded', String(expanded)); } catch { /* UI preference only */ }
}
function route() {
  const page = location.hash.slice(1) || 'dashboard';
  currentPage = Object.hasOwn(labels.pages, page) ? page : 'dashboard';
  if (page !== currentPage) history.replaceState(null, '', `#${currentPage}`);
  document.querySelectorAll('[data-page]').forEach(link => {
    const active = link.dataset.page === currentPage;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  if (['dl', 'idl'].includes(currentPage)) setRecruitmentExpanded(true);
  document.querySelector('#breadcrumb-title').textContent = labels.pages[currentPage];
  document.title = `${labels.pages[currentPage]} · VN-HR工作台`;
  closeSidebar();
  onChange(currentPage);
}
export function navigate(page) {
  if (location.hash === `#${page}`) route(); else location.hash = page;
}
export function initNavigation(callback) {
  onChange = callback;
  try { setRecruitmentExpanded(localStorage.getItem('vnhr.ui.recruitmentExpanded') !== 'false'); } catch { setRecruitmentExpanded(true); }
  document.querySelector('#recruitment-toggle').addEventListener('click', event => setRecruitmentExpanded(event.currentTarget.getAttribute('aria-expanded') !== 'true'));
  document.querySelector('#menu-toggle').addEventListener('click', () => {
    const expanded = document.querySelector('#sidebar').classList.toggle('open');
    document.querySelector('#sidebar-scrim').classList.toggle('visible', expanded);
    document.querySelector('#menu-toggle').setAttribute('aria-expanded', String(expanded));
  });
  document.querySelector('#sidebar-scrim').addEventListener('click', closeSidebar);
  document.querySelectorAll('[data-page="dashboard"], [data-page="dl"], [data-page="idl"], [data-page="visas"]').forEach(link => link.addEventListener('click', event => {
    if (event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (currentPage === link.dataset.page && (location.hash === `#${currentPage}` || (!location.hash && currentPage === 'dashboard'))) {
      event.preventDefault();
      route();
    }
  }));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSidebar(); });
  window.addEventListener('hashchange', route);
  route();
}
