import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { mountStaffingMotion, resetStaffingMotion } from '../js/staffing-motion.js';
import { animatedNumber, percent } from '../js/utils.js';
import { setLocale } from '../js/i18n.js';

function harness({ reduced=false, observe=true } = {}) {
  const originalDocument=globalThis.document, originalWindow=globalThis.window;
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const frames=new Map(); const observers=[]; let nextFrame=0;
  globalThis.document=document;
  globalThis.window=Object.assign(new EventTarget(), {requestAnimationFrame:callback=>{frames.set(++nextFrame,callback);return nextFrame;},
    cancelAnimationFrame:id=>frames.delete(id), matchMedia:()=>({matches:reduced})});
  if(observe) window.IntersectionObserver=class {
    constructor(callback){this.callback=callback;observers.push(this);}
    observe(target){this.target=target;}
    disconnect(){this.disconnected=true;}
  };
  const show = (ratio, missing=false) => {
    document.querySelector('main').innerHTML=`<section><div class="staffing-rate-grid"><div data-staffing-rate="bu1-cn">${animatedNumber(missing ? null : ratio,{format:'percent'})}<div class="staffing-meter"><span style="width:${Math.min(100,ratio*100)}%"></span></div></div></div></section>`;
    const root=document.querySelector('section'); mountStaffingMotion(root); return root;
  };
  return {document,frames,observers,show,
    frame(now){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(now));},
    cleanup(){resetStaffingMotion();if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;setLocale('zh-CN');}};
}

test('staffing numbers and meters animate together only when visible and retain final accessible values above 100%', () => {
  const h=harness();
  try {
    const root=h.show(1.302);
    const display=root.querySelector('[data-counter-display]'), bar=root.querySelector('.staffing-meter > span');
    assert.equal(display.textContent,'0%'); assert.equal(bar.style.width,'0%'); assert.equal(h.frames.size,0);
    assert.equal(root.querySelector('[aria-label]').getAttribute('aria-label'),'130.2%');
    assert.equal(h.observers[0].target,root.querySelector('.staffing-rate-grid'));
    h.observers[0].callback([{isIntersecting:true}]); h.frame(0); h.frame(425);
    assert.ok(parseFloat(display.textContent)>0 && parseFloat(display.textContent)<130.2);
    h.frame(850);
    assert.equal(display.textContent,'130.2%'); assert.equal(bar.style.width,'100%'); assert.equal(h.frames.size,0);
  } finally {h.cleanup();}
});

test('month changes start from the current displayed value and cancel older frames, including rapid changes', () => {
  const h=harness({observe:false});
  try {
    h.show(.8); h.frame(0);h.frame(850);
    let root=h.show(.5);
    assert.equal(root.querySelector('[data-counter-display]').textContent,'80%');
    assert.equal(root.querySelector('.staffing-meter > span').style.width,'80%');
    h.frame(900);h.frame(1325);
    const middle=root.querySelector('[data-counter-display]').textContent;
    assert.ok(parseFloat(middle)>50 && parseFloat(middle)<80);
    root=h.show(.9);
    assert.equal(root.querySelector('[data-counter-display]').textContent,middle);
    assert.equal(h.frames.size,1);
    h.frame(1400);h.frame(2250);
    assert.equal(root.querySelector('[data-counter-display]').textContent,'90%');
    assert.equal(root.querySelector('.staffing-meter > span').style.width,'90%');
    h.show(.9);assert.equal(h.frames.size,0);
  } finally {h.cleanup();}
});

test('reduced motion and missing values remain immediate and Vietnamese percentages keep their decimal comma', () => {
  const h=harness({reduced:true});
  try {
    setLocale('vi-VN');
    let root=h.show(.924);
    assert.equal(root.querySelector('[data-counter-display]').textContent,percent(.924));
    assert.equal(root.querySelector('.staffing-meter > span').style.width,'92.4%');
    assert.equal(h.observers.length,0);assert.equal(h.frames.size,0);
    root=h.show(0,true);assert.equal(root.querySelector('[data-counter-display]'),null);
    assert.match(root.textContent,/—/);assert.equal(h.frames.size,0);
  } finally {h.cleanup();}
});

test('leaving the page cancels animations and a queued visibility callback cannot restart them', () => {
  const h=harness();
  try {
    h.show(.8); const observer=h.observers[0]; resetStaffingMotion();
    observer.callback([{isIntersecting:true}]);
    assert.equal(h.frames.size,0);assert.equal(observer.disconnected,true);
  } finally {h.cleanup();}
});
