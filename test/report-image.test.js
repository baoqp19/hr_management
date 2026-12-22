import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {createReportSnapshot,downloadReportImage,reportCanvasBlob,reportImageSize,cancelReportImageExport,reportImageBusy} from '../js/report-image.js';

const week={start:'2026-11-28',end:'2026-12-04'};
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkWsAAAAASUVORK5CYII=';
function fixture() {
  const {document}=parseHTML(`<html><body><section class="dashboard-overview"><strong>2896</strong><strong>44</strong></section><article id="weekly-report"><section class="completed-activities-panel"><table><tbody>${Array.from({length:9},(_,i)=>`<tr><td>Activity ${i+1}</td><td><button data-activity-photo="photo-${i}"><img loading="lazy" src="${photo}"></button></td></tr>`).join('')}</tbody></table><div class="completed-activities-footer">Manage records</div><dialog open>Photo viewer</dialog></section><section class="weekly-work"><p>Last weekly task</p></section></article></body></html>`);
  return {doc:document,source:{overview:document.querySelector('.dashboard-overview'),report:document.querySelector('#weekly-report'),week}};
}
const ready=async stage=>{Object.defineProperty(stage,'scrollHeight',{value:2100});stage.getBoundingClientRect=()=>({height:2100});};

test('report snapshot retains every activity, saved photo, task and summary, without modifying the live DOM or including controls',()=>{
  const {doc,source}=fixture();const before=doc.body.innerHTML;
  const stage=createReportSnapshot(source,doc);
  assert.equal(stage.querySelectorAll('tr').length,9);
  assert.match(stage.textContent,/Activity 9/);assert.match(stage.textContent,/Last weekly task/);
  assert.equal(stage.querySelector('.report-export-period').textContent,'12月WK1越南HR周报');
  assert.equal(stage.querySelectorAll('img').length,9);
  assert.equal(stage.querySelector('img').src,photo);
  assert.equal(stage.querySelector('dialog'),null);
  assert.equal(stage.querySelector('.completed-activities-footer'),null);
  assert.equal(stage.querySelector('#weekly-report'),null);
  assert.equal(stage.parentElement.className,'report-export-host');
  assert.equal(stage.hasAttribute('inert'),false);
  stage.parentElement.remove();assert.equal(doc.body.innerHTML,before);
});

test('export puts activities beside consultations and uses the selected reporting week title',()=>{
  const {doc,source}=fixture();
  const grid=doc.createElement('div');grid.className='dashboard-overview-grid';
  grid.innerHTML='<a data-overview="cases">咨询与异常处理</a>';source.overview.append(grid);
  const before=doc.body.innerHTML;
  const stage=createReportSnapshot({...source,week:{start:'2026-12-06',end:'2026-12-12'}},doc);
  assert.equal(stage.querySelector('.report-export-period').textContent,'12月WK2越南HR周报');
  const cases=stage.querySelector('[data-overview="cases"]');
  assert.ok(cases.nextElementSibling.classList.contains('report-export-activities'));
  assert.equal(cases.nextElementSibling.querySelectorAll('img').length,9);
  stage.parentElement.remove();assert.equal(doc.body.innerHTML,before);
});

test('PNG validation rejects background-only or transparent canvas without downloading it',async()=>{
  let encoded=0;
  const pixels=new Uint8ClampedArray(32*32*4);
  const canvas={width:32,height:32,getContext:()=>({getImageData:()=>({data:pixels})}),toBlob:callback=>{encoded++;callback(new Blob(['PNG'],{type:'image/png'}));}};
  await assert.rejects(reportCanvasBlob(canvas),/REPORT_IMAGE_FAILED/);
  for(let i=0;i<pixels.length;i+=4)pixels.set([22,74,107,255],i);
  await assert.rejects(reportCanvasBlob(canvas),/REPORT_IMAGE_FAILED/);
  for(let i=0;i<16*4;i+=4)pixels.set([255,255,255,255],i);
  assert.equal((await reportCanvasBlob(canvas)).type,'image/png');
  encoded=0;
  for(let i=0;i<pixels.length;i+=4)pixels.set([240,245,255,255],i);
  await assert.rejects(reportCanvasBlob(canvas),/REPORT_IMAGE_FAILED/);
  assert.equal(encoded,0);
  for(let i=0;i<16*4;i+=4)pixels.set([34,52,77,255],i);
  assert.equal((await reportCanvasBlob(canvas)).type,'image/png');
  assert.equal(encoded,1);
});

test('snapshot preserves rendered chart pixels as an image and keeps the live chart intact',()=>{
  const {doc,source}=fixture();
  const canvas=doc.createElement('canvas');
  canvas.setAttribute('aria-label','Business types');canvas.style.width='140px';canvas.style.height='140px';
  canvas.toDataURL=()=>photo;source.overview.append(canvas);
  const before=doc.body.innerHTML;
  const stage=createReportSnapshot(source,doc);
  assert.equal(stage.querySelector('canvas'),null);
  const chartImage=stage.querySelector('.dashboard-overview img');
  assert.equal(chartImage.src,photo);assert.equal(chartImage.alt,'Business types');
  assert.equal(chartImage.style.width,'140px');assert.equal(source.overview.querySelector('canvas'),canvas);
  stage.parentElement.remove();assert.equal(doc.body.innerHTML,before);
  canvas.toDataURL=()=>{throw Error('Cannot read canvas');};
  assert.throws(()=>createReportSnapshot(source,doc),/REPORT_IMAGE_FAILED/);
  assert.equal(doc.querySelector('.report-export-host'),null);
});

test('full-height PNG export uses the selected week filename, downloads once, then releases its snapshot',async()=>{
  const {doc,source}=fixture();const before=doc.body.innerHTML;
  const saves=[];
  const result=await downloadReportImage(source,{doc,ready,fonts:async()=>'',renderImage:async(stage,options)=>{
    assert.equal(reportImageBusy(),true);
    assert.equal(stage.querySelectorAll('tr').length,9);
    assert.equal(options.height,2100);assert.equal(options.width,1600);
    assert.ok(options.pixelRatio>1);
    return new Blob(['PNG'],{type:'image/png'});
  },save:(blob,filename)=>saves.push({blob,filename})});
  assert.equal(result,true);assert.equal(saves.length,1);
  assert.equal(saves[0].filename,'VN-HR_2026-11-28_2026-12-04.png');
  assert.equal(reportImageBusy(),false);assert.equal(doc.body.innerHTML,before);
});

test('exiting or logging out cancels an in-progress image export and never downloads a late result',async()=>{
  const {doc,source}=fixture();
  let finishRender,started;
  const rendering=new Promise(resolve=>{started=resolve;});
  let downloads=0;
  const operation=downloadReportImage(source,{doc,ready,fonts:async()=>'',renderImage:async()=>{
    started();return new Promise(resolve=>{finishRender=resolve;});
  },save:()=>{downloads++;}});
  await rendering;
  cancelReportImageExport();
  assert.equal(reportImageBusy(),false);assert.equal(doc.querySelector('.report-export-stage'),null);
  finishRender(new Blob(['PNG'],{type:'image/png'}));
  assert.equal(await operation,false);assert.equal(downloads,0);
});

test('failed photos or rendering never produce a success/download and always release temporary content',async()=>{
  const {doc,source}=fixture();
  let downloads=0;
  await assert.rejects(downloadReportImage(source,{doc,ready:async()=>{throw Error('REPORT_IMAGE_PHOTO');},save:()=>downloads++}),/REPORT_IMAGE_PHOTO/);
  await assert.rejects(downloadReportImage(source,{doc,ready,fonts:async()=>'',renderImage:async()=>null,save:()=>downloads++}),/REPORT_IMAGE_FAILED/);
  assert.equal(downloads,0);assert.equal(doc.querySelector('.report-export-stage'),null);assert.equal(reportImageBusy(),false);
  const large=reportImageSize(1600,10000);
  assert.ok(1600*10000*large.pixelRatio**2<=32000001);
  assert.ok(10000*large.pixelRatio<=16000);
  assert.throws(()=>reportImageSize(1600,100000),/REPORT_IMAGE_TOO_LARGE/);
});
