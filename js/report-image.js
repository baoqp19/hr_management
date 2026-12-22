export function reportImageTitle(week) {
  const date=new Date(`${week.end}T00:00:00Z`);
  return `${date.getUTCMonth()+1}月WK${Math.ceil(date.getUTCDate()/7)}越南HR周报`;
}

let pending;
const removeSnapshot = stage => (stage?.parentElement?.classList.contains('report-export-host') ? stage.parentElement : stage)?.remove();
export const reportImageBusy = () => Boolean(pending && !pending.cancelled);
export function cancelReportImageExport() {
  if (!pending) return;
  pending.cancelled = true;
  removeSnapshot(pending.stage);
}

// A fixed layout keeps the PNG legible on both phones and desktop screens.
export function reportImageSize(width,height) {
  if (!(width > 0 && height > 0)) throw new Error('REPORT_IMAGE_FAILED');
  const pixelRatio = Math.min(2,16000 / Math.max(width,height),Math.sqrt(32000000 / (width * height)));
  if (pixelRatio < .5) throw new Error('REPORT_IMAGE_TOO_LARGE');
  return {width,height,pixelRatio};
}

function cloneReportNode(node,doc) {
  const copy=node.cloneNode(true);
  const canvases=[...node.querySelectorAll('canvas')];
  // cloneNode copies canvas elements without their pixels. Freeze charts as
  // images before the dashboard rerenders during the download operation.
  [...copy.querySelectorAll('canvas')].forEach((canvas,index)=>{
    let url;
    try {url=canvases[index].toDataURL('image/png');}
    catch {throw new Error('REPORT_IMAGE_FAILED');}
    if(!url?.startsWith('data:image/png;base64,'))throw new Error('REPORT_IMAGE_FAILED');
    const img=doc.createElement('img');
    for(const attr of ['class','style','width','height'])if(canvas.hasAttribute(attr))img.setAttribute(attr,canvas.getAttribute(attr));
    img.src=url;img.alt=canvas.getAttribute('aria-label') || '';
    canvas.replaceWith(img);
  });
  return copy;
}

export function createReportSnapshot({overview,report,week},doc=document) {
  if (!overview || !report || !/^20\d{2}-\d{2}-\d{2}$/.test(week?.start) || !/^20\d{2}-\d{2}-\d{2}$/.test(week?.end)) throw new Error('REPORT_IMAGE_FAILED');
  const stage = doc.createElement('div');
  stage.className = 'report-export-stage';
  // Keep positioning on a separate host. Computed logical inset properties on
  // an offscreen capture root survive SVG cloning and can shift all pixels out
  // of the PNG even when its physical left/top properties are reset.
  const host = doc.createElement('div');
  host.className = 'report-export-host';
  host.setAttribute('aria-hidden','true');
  host.inert = true;
  const period = doc.createElement('div');
  period.className = 'report-export-period';
  period.textContent = reportImageTitle(week);
  period.setAttribute('data-no-translate','');
  stage.append(period,cloneReportNode(overview,doc),cloneReportNode(report,doc));
  if(overview.classList.contains('report-board'))period.hidden=true;
  // Freeze the selected week as text; native select controls vary in PNG renderers.
  stage.querySelectorAll('[data-report-week]').forEach(select=>{
    const label=doc.createElement('span');
    label.className='report-board-week-text';
    label.textContent=[...select.querySelectorAll('option')].find(option=>option.value===week.start)?.textContent || `${week.start} – ${week.end}`;
    const picker=select.closest('.report-board-week');
    picker?.querySelector('.bi-chevron-down')?.remove();
    select.replaceWith(label);
  });
  const cases=stage.querySelector('[data-overview="cases"]');
  const activities=stage.querySelector('.completed-activities-panel');
  if(cases&&activities&&!stage.querySelector('.hr-quadrants')) {
    activities.classList.add('report-export-activities');
    cases.insertAdjacentElement('afterend',activities);
  }
  // Export final values even if a counter is still moving on the live page.
  stage.querySelectorAll('[data-count-value]').forEach(counter=>{
    const display=counter.querySelector('[data-counter-display]');
    if(display)display.textContent=counter.getAttribute('aria-label');
  });
  stage.querySelectorAll('[data-overview-fill]').forEach(fill=>{fill.style.transform='scaleX(1)';});
  // Copy a frozen report, never move or edit the live entries or saved photos.
  stage.querySelectorAll('dialog,.completed-activities-footer,.panel-head > a,[data-export-exclude]').forEach(node=>node.remove());
  stage.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  stage.querySelectorAll('img').forEach(img=>{img.loading='eager';img.removeAttribute('loading');});
  host.append(stage);
  doc.body.append(host);
  return stage;
}

function waitForImages(stage) {
  return Promise.all([...stage.querySelectorAll('img')].map(img=>new Promise((resolve,reject)=>{
    if (img.complete) return img.naturalWidth ? resolve() : reject(new Error('REPORT_IMAGE_PHOTO'));
    const timer=setTimeout(()=>finish(false),15000);
    function finish(ok) {
      clearTimeout(timer);img.removeEventListener('load',loaded);img.removeEventListener('error',failed);
      ok ? resolve() : reject(new Error('REPORT_IMAGE_PHOTO'));
    }
    const loaded=()=>finish(true), failed=()=>finish(false);
    img.addEventListener('load',loaded,{once:true});img.addEventListener('error',failed,{once:true});
  })));
}

async function iconFontCSS() {
  const response=await fetch(new URL('../assets/vendor/icons/fonts/bootstrap-icons.woff2',import.meta.url));
  if (!response.ok) throw new Error('REPORT_IMAGE_FAILED');
  const blob=await response.blob();
  const dataUrl=await new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('REPORT_IMAGE_FAILED'));reader.readAsDataURL(blob);
  });
  return `@font-face{font-family:"bootstrap-icons";src:url("${dataUrl}") format("woff2");font-style:normal;font-weight:normal}`;
}

function downloadImage(blob,filename,doc) {
  const url=URL.createObjectURL(blob);
  const link=doc.createElement('a');link.href=url;link.download=filename;
  doc.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function reportCanvasBlob(canvas) {
  const context=canvas.getContext('2d');
  if (!context || !canvas.width || !canvas.height) throw new Error('REPORT_IMAGE_FAILED');
  // A rendered heading has both a dark background and light lettering.
  const {data}=context.getImageData(0,0,canvas.width,Math.min(canvas.height,256));
  let dark=0,light=0;
  for (let i=0;i<data.length;i+=4) {
    if (data[i+3]<=128) continue;
    const brightness=(data[i]*3+data[i+1]*6+data[i+2])/10;
    if (brightness<150) dark++;
    if (brightness>210) light++;
    if (dark>=16 && light>=16) break;
  }
  if (dark<16 || light<16) throw new Error('REPORT_IMAGE_FAILED');
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.size ? resolve(blob) : reject(new Error('REPORT_IMAGE_FAILED')),'image/png'));
}

export async function downloadReportImage(source,{
  doc=document,
  renderImage=async(node,options)=>reportCanvasBlob(await window.htmlToImage.toCanvas(node,options)),
  fonts=iconFontCSS,
  ready=waitForImages,
  save=downloadImage,
}={}) {
  if (reportImageBusy()) return false;
  const job={cancelled:false,stage:null};pending=job;
  const active=()=>!job.cancelled && job.stage?.isConnected;
  try {
    job.stage=createReportSnapshot(source,doc);
    await doc.fonts?.ready;
    await ready(job.stage);
    if (!active()) return false;
    const fontEmbedCSS=await fonts();
    if (!active()) return false;
    const width=1600;
    const height=Math.ceil(Math.max(job.stage.scrollHeight,job.stage.getBoundingClientRect().height));
    const blob=await renderImage(job.stage,{
      ...reportImageSize(width,height),backgroundColor:'#092958',fontEmbedCSS,skipAutoScale:true,
      style:{position:'relative',left:'0',top:'0',margin:'0',transform:'none',zIndex:'0'},
    });
    if (!active()) return false;
    if (!blob || !blob.size || blob.type !== 'image/png') throw new Error('REPORT_IMAGE_FAILED');
    save(blob,`VN-HR_${source.week.start}_${source.week.end}.png`,doc);
    return true;
  } catch(error) {
    if (job.cancelled) return false;
    throw error;
  } finally {
    removeSnapshot(job.stage);
    if (pending === job) pending=null;
  }
}
