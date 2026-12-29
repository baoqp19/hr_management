import { t } from './i18n.js';
import { jobLibraryTitle } from './idl-jobs.js';

const sections = {
  idl: [['turnover','IDL离职情况','.idl-turnover-section'],['staffing','本土化','#staffing-section'],['jobs',jobLibraryTitle,'.jd-library'],['talent','人才库','[data-talent]']],
  dl: [['charts','招聘趋势','.dl-flows, .recruitment-chart-grid'],['details','招聘数据明细','.recruitment-data-panel']],
  training: [['teachers','种子教官','.seed-instructors'],['list','培训计划清单','.basic-module-table'],['plan','2027年培训规划','[data-training-plan]']],
  relations: [['cases','员工关爱','[data-event-panel]'],['activities','员关活动','[data-relation-section="activities"]'],['plan','27年活动规划','.activity-plan']],
};

let pending;
export function showSection(page, key) {
  pending?.disconnect();
  const selector = Object.hasOwn(sections,page) && sections[page].find(([id]) => id === key)?.[2];
  if (!selector) { window.scrollTo(0,0); return; }
  const view = document.querySelector('#app-view');
  function jump() {
    const target = view.querySelector(selector);
    if (!target) return false;
    pending?.disconnect();
    const block = target.closest('section.panel') || target;
    block.style.scrollMarginTop = (document.querySelector('#sidebar').offsetHeight + 16) + 'px';
    block.scrollIntoView({block:'start'});
    return true;
  }
  if (!jump() && view.querySelector('[data-loading]')) {
    pending = new MutationObserver(jump);
    pending.observe(view,{childList:true,subtree:true});
  }
}

export function initSections(navigate) {
  const panel = document.createElement('div');
  panel.id = 'section-links';
  panel.hidden = true;
  document.body.append(panel);
  let trigger;
  function close() {
    trigger?.setAttribute('aria-expanded','false');
    panel.hidden = true;
    trigger = null;
  }
  for (const link of document.querySelectorAll('#navigation [data-page]')) {
    const page = link.dataset.page;
    if (!sections[page]) continue;
    link.setAttribute('aria-controls',panel.id);
    link.setAttribute('aria-expanded','false');
    link.addEventListener('click',event=>{
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      const same = link === trigger;
      close();
      if (same) return;
      trigger = link;
      trigger.setAttribute('aria-expanded','true');
      panel.replaceChildren();
      for (const [id,title] of [['','概览'],...sections[page]]) {
        const item = document.createElement('a');
        const route = id ? page+'/'+id : page;
        item.href = '#'+route;
        item.textContent = t(title);
        item.onclick = e=>{
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          close();
          if (location.hash === '#'+route) showSection(page,id);
          else navigate(route);
        };
        panel.append(item);
      }
      panel.hidden = false;
      const rect = link.getBoundingClientRect();
      panel.style.left = Math.max(8,Math.min(rect.left,innerWidth-panel.offsetWidth-8))+'px';
      panel.style.top = rect.bottom+6+'px';
      panel.firstChild.focus({preventScroll:true});
    });
  }
  document.addEventListener('pointerdown',e=>{if (!panel.contains(e.target) && !trigger?.contains(e.target)) close();});
  document.addEventListener('focusin',e=>{if (!panel.contains(e.target) && !trigger?.contains(e.target)) close();});
  document.addEventListener('keydown',e=>{if (trigger && e.key==='Escape') {trigger.focus();close();}});
  window.addEventListener('resize',close);
  window.addEventListener('hashchange',close);
  document.querySelector('#navigation').addEventListener('scroll',close);
}
