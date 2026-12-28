import { reportImageSize } from './report-image.js';
import { today } from './utils.js';
import { workItemOwnerStyle, ownerNames } from './work-items-owners.js';

export const workItemsCaption='以下为本周人资早会会议记录，请大家知悉并执行，谢谢!';

export function createWorkItemsSnapshot(root,doc=document) {
  const host=doc.createElement('div');
  host.style.cssText='position:fixed;left:-20000px;top:0;pointer-events:none;';
  host.setAttribute('aria-hidden','true');host.inert=true;
  const stage=doc.createElement('div');
  stage.style.cssText='width:1400px;padding:48px;background:#F5FAF7;color:var(--text);font-family:"Microsoft YaHei","微软雅黑",sans-serif;box-sizing:border-box;';
  stage.setAttribute('data-no-translate','');
  const title=doc.createElement('h1');title.textContent='工作事项';
  title.style.cssText='margin:0 0 20px;font-size:38px;color:var(--text-core);border-left:8px solid #007E3A;padding-left:18px;';
  const caption=doc.createElement('p');caption.textContent=workItemsCaption;
  caption.style.cssText='font-size:24px;line-height:1.7;margin:0 0 32px;color:var(--muted);';
  const table=doc.createElement('table');
  table.style.cssText='width:100%;border-collapse:collapse;table-layout:fixed;font-size:24px;color:var(--text);';
  const head=doc.createElement('thead'),header=doc.createElement('tr');
  ['项目','工作内容','负责人','完成时间'].forEach((label,index)=>{
    const cell=doc.createElement('th');cell.textContent=label;
    cell.style.cssText=`background:#007E3A;color:#FFFFFF;border:1px solid #DFE7E2;text-align:left;padding:20px;width:${[20,44,16,20][index]}%;`;header.append(cell);
  });head.append(header);table.append(head);
  const body=doc.createElement('tbody');
  root.querySelectorAll('tbody tr').forEach(row=>{
    if(row.hidden||!row.querySelector('[name="project"]'))return;
    const tr=doc.createElement('tr');
    ['project','content','owner','date'].forEach(name=>{
      const cell=doc.createElement('td');
      const value=row.querySelector(`[name="${name}"]`)?.value||'—';
      cell.textContent=name==='date'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):value;
      cell.style.cssText='background:#FFFFFF;border:1px solid #DFE7E2;padding:22px 18px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;';
      if(name==='owner') {
        cell.replaceChildren();
        const avatars=row.querySelectorAll('.work-items-avatar');
        ownerNames(value).forEach((name,index)=>{
          const line=doc.createElement('div');
          line.style.cssText='white-space:nowrap;margin-bottom:4px;';
          const badge=doc.createElement('span');badge.textContent=name;
          badge.style.cssText=`display:inline-block;border:1px solid;border-radius:10px;padding:6px 14px;${workItemOwnerStyle(name)}`;
          line.append(badge);
          const source=avatars[index]?.querySelector('img');
          if(source?.complete&&source.naturalWidth){
            const photo=doc.createElement('img');photo.src=source.src;photo.alt=name;
            photo.style.cssText=`width:52px;height:52px;border-radius:50%;object-fit:cover;object-position:${source.style.objectPosition};vertical-align:middle;margin-left:10px;border:2px solid #007E3A;`;
            line.append(photo);
          }
          cell.append(line);
        });
      }
      tr.append(cell);
    });body.append(tr);
  });
  if(!body.children.length){const tr=doc.createElement('tr'),cell=doc.createElement('td');cell.colSpan=4;cell.textContent='暂无数据';cell.style.cssText='padding:36px;text-align:center;border:1px solid #DFE7E2;';tr.append(cell);body.append(tr);}
  table.append(body);stage.append(title,caption,table);host.append(stage);doc.body.append(host);
  return {host,stage};
}

export async function downloadWorkItemsImage(root,{
  doc=document,
  render=(node,options)=>window.htmlToImage.toBlob(node,options),
  save=blob=>{
    const url=URL.createObjectURL(blob),link=doc.createElement('a');
    link.href=url;link.download=`HR_work-items_${today()}.png`;doc.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  },
}={}) {
  await Promise.all([...root.querySelectorAll('.work-items-avatar img')].map(img=>img.decode()));
  const {host,stage}=createWorkItemsSnapshot(root,doc);
  try {
    await doc.fonts?.ready;
    await Promise.all([...stage.querySelectorAll('img')].map(img=>img.decode()));
    const height=Math.ceil(Math.max(stage.scrollHeight,stage.getBoundingClientRect().height));
    const blob=await render(stage,{...reportImageSize(1400,height),backgroundColor:'#F5FAF7',fontEmbedCSS:'',skipAutoScale:true});
    if(!blob?.size||blob.type!=='image/png')throw new Error('WORK_IMAGE_FAILED');
    save(blob);
  } finally {host.remove();}
}
