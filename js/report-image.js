import {dateLabel} from './utils.js';
import {t} from './i18n.js';

let pending;
export const reportImageBusy = () => Boolean(pending && !pending.cancelled);
export function cancelReportImageExport() {
  if (!pending) return;
  pending.cancelled = true;
  pending.stage?.remove();
}

// A fixed layout keeps the PNG legible on both phones and desktop screens.
export function reportImageSize(width,height) {
  if (!(width > 0 && height > 0)) throw new Error('REPORT_IMAGE_FAILED');
  const pixelRatio = Math.min(2,16000 / Math.max(width,height),Math.sqrt(32000000 / (width * height)));
  if (pixelRatio < .5) throw new Error('REPORT_IMAGE_TOO_LARGE');
  return {width,height,pixelRatio};
}

export function createReportSnapshot({overview,report,week},doc=document) {
  if (!overview || !report || !/^20\d{2}-\d{2}-\d{2}$/.test(week?.start) || !/^20\d{2}-\d{2}-\d{2}$/.test(week?.end)) throw new Error('REPORT_IMAGE_FAILED');
  const stage = doc.createElement('div');
  stage.className = 'report-export-stage';
  stage.setAttribute('aria-hidden','true');
  stage.inert = true;
  const period = doc.createElement('div');
  period.className = 'report-export-period';
  period.textContent = `${t('报告周')} · ${dateLabel(week.start)} – ${dateLabel(week.end)}`;
  stage.append(period,overview.cloneNode(true),report.cloneNode(true));
  // Copy a frozen report, never move or edit the live entries or saved photos.
  stage.querySelectorAll('dialog,.completed-activities-footer,.panel-head > a,[data-export-exclude]').forEach(node=>node.remove());
  stage.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  stage.querySelectorAll('img').forEach(img=>{img.loading='eager';img.removeAttribute('loading');});
  doc.body.append(stage);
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

export async function downloadReportImage(source,{
  doc=document,
  renderImage=(node,options)=>window.htmlToImage.toBlob(node,options),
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
      ...reportImageSize(width,height),backgroundColor:'#f0f5ff',fontEmbedCSS,skipAutoScale:true,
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
    job.stage?.remove();
    if (pending === job) pending=null;
  }
}
