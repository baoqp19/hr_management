import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { mountPageMotion, stopPageMotion } from '../js/page-motion.js';
import { animatedNumber } from '../js/utils.js';
import { setLocale } from '../js/i18n.js';
import { createReportSnapshot } from '../js/report-image.js';

let entrySequence=0;
function harness({reduced=false,capture=false}={}) {
  const originals={document:globalThis.document,window:globalThis.window,performance:Object.getOwnPropertyDescriptor(globalThis,'performance')};
  const {document}=parseHTML('<html><body><main id="app-view" class="motion-view dashboard-view"></main></body></html>');
  const frames=new Map();let nextFrame=0,now=++entrySequence*10000;
  const enteredAt=now;
  globalThis.document=document;
  globalThis.window={requestAnimationFrame:callback=>{frames.set(++nextFrame,callback);return nextFrame;},cancelAnimationFrame:id=>frames.delete(id),matchMedia:()=>({matches:reduced})};
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
  if(capture)document.body.classList.add('weekly-report-capture');
  const show=(value,{percentage=false,digits=1}={})=>{
    document.querySelector('main').innerHTML=`<section class="dashboard-overview"><a class="module-card" data-overview="dl"><div data-overview-cell><strong data-overview-metric="achievement" data-count-digits="${digits}">${animatedNumber(value,{format:percentage?'percent':'number',text:value===null?'—':percentage?`${(value*100).toFixed(digits)}%`:String(value)})}</strong><div class="overview-meter"><span data-overview-fill style="width:80%"></span></div></div></a></section>`;
    mountPageMotion(enteredAt);
    return document.querySelector('[data-counter-display]');
  };
  return {document,frames,show,
    at(elapsed){now=enteredAt+elapsed;const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(now));},
    cleanup(){stopPageMotion();setLocale('zh-CN');Object.defineProperty(globalThis,'performance',originals.performance);for(const key of ['document','window'])if(originals[key]===undefined)delete globalThis[key];else globalThis[key]=originals[key];}
  };
}

test('overview counters and progress animate together, resume rerenders and never replay unchanged sync values',()=>{
  const h=harness();
  try {
    let display=h.show(100);
    assert.equal(display.textContent,'0');
    assert.equal(display.parentElement.getAttribute('aria-label'),'100');
    assert.equal(h.document.querySelector('[data-overview-fill]').style.transform,'scaleX(0)');
    assert.ok(h.document.querySelector('.module-card.page-reveal'));
    h.at(550);
    const middle=Number(display.textContent);
    assert.ok(middle>0 && middle<100);
    display=h.show(100);assert.equal(Number(display.textContent),middle);
    h.at(1500);assert.equal(display.textContent,'100');
    assert.equal(h.document.querySelector('[data-overview-fill]').style.transform,'scaleX(1)');
    display=h.show(100);assert.equal(display.textContent,'100');assert.equal(h.frames.size,0);
    display=h.show(120);assert.equal(display.textContent,'100');
    h.at(3000);assert.equal(display.textContent,'120');
    stopPageMotion();assert.equal(h.frames.size,0);
  } finally {h.cleanup();}
});

test('late dashboard data still animates, missing data stays missing, zero remains zero and small percentages retain precision',()=>{
  const h=harness();
  try {
    assert.equal(h.show(null),null);assert.match(h.document.querySelector('strong').textContent,/—/);
    h.at(5000);
    let display=h.show(.0029,{percentage:true,digits:2});assert.equal(display.textContent,'0%');
    h.at(5550);assert.match(display.textContent,/^0\.\d{2}%$/);
    h.at(6500);assert.equal(display.textContent,'0.29%');
    display=h.show(0);h.at(8000);assert.equal(display.textContent,'0');
    stopPageMotion();assert.equal(h.frames.size,0);
  } finally {h.cleanup();}
});

test('reduced motion and capture mode show final values immediately without frames or reveal effects',()=>{
  for(const options of [{reduced:true},{capture:true}]) {
    const h=harness(options);
    try {assert.equal(h.show(100).textContent,'100');assert.equal(h.frames.size,0);assert.equal(h.document.querySelector('.page-reveal'),null);} finally {h.cleanup();}
  }
});

test('report image freezes final counter values and full meters without changing the moving live overview',()=>{
  const h=harness();
  try {
    const display=h.show(100);
    const overview=h.document.querySelector('.dashboard-overview');
    const report=h.document.createElement('article');
    const snapshot=createReportSnapshot({overview,report,week:{start:'2026-12-05',end:'2026-12-11'}},h.document);
    assert.equal(snapshot.querySelector('[data-counter-display]').textContent,'100');
    assert.equal(snapshot.querySelector('[data-overview-fill]').style.transform,'scaleX(1)');
    assert.equal(display.textContent,'0');assert.equal(overview.querySelector('[data-overview-fill]').style.transform,'scaleX(0)');
  } finally {h.cleanup();}
});

test('training and relations counters animate late data and retain progress across refreshes',()=>{
  for(const module of ['training','relations']) {
    const h=harness();
    try {
      h.at(5000);
      const show=value=>{
        h.document.querySelector('main').innerHTML=`<div data-basic-module="${module}"><div class="kpi-grid"><article class="kpi-card">${animatedNumber(value)}</article></div></div>`;
        mountPageMotion(entrySequence*10000);
        return h.document.querySelector('[data-counter-display]');
      };
      let display=show(80);
      assert.equal(display.textContent,'0');
      h.at(5500);
      const middle=Number(display.textContent);
      assert.ok(middle>0 && middle<80);
      display=show(80);
      assert.equal(Number(display.textContent),middle);
      h.at(6500);
      assert.equal(display.textContent,'80');
      display=show(80);
      assert.equal(display.textContent,'80');
      assert.equal(h.frames.size,0);
    } finally {h.cleanup();}
  }
});
