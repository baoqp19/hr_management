import { members, database } from './work-items.js';
import { assignedTo } from '../js/work-items-owners.js';
import { workItemDeadline } from '../js/work-items-deadline.js';
import { today } from '../js/utils.js';

export async function outlook(env,request=fetch) {
  const {MS_TENANT_ID:tenant,MS_CLIENT_ID:client,MS_CLIENT_SECRET:secret} = env;
  if (!/^[a-z0-9.-]+$/i.test(tenant || '') || !client || !secret) throw new Error('CONFIG');
  const response = await request('https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
    body:new URLSearchParams({client_id:client,client_secret:secret,grant_type:'client_credentials',scope:'https://graph.microsoft.com/.default'}),
  });
  if (!response.ok) throw new Error('TOKEN');
  const {access_token} = await response.json();
  if (!access_token) throw new Error('TOKEN');
  const sender = encodeURIComponent(members.get('阿德'));
  return async message => {
    const result = await request('https://graph.microsoft.com/v1.0/users/'+sender+'/sendMail',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},
      body:JSON.stringify({message,saveToSentItems:true}),
    });
    if (result.status !== 202) throw new Error('MAIL');
  };
}

export async function dispatch(db,day,makeMailer) {
  const {rows} = await db.read();
  const due = rows.filter(row=>workItemDeadline(row.date,row.progress,day)).sort((a,b)=>a.date.localeCompare(b.date));
  if (!due.length) return {accepted:0,failed:0};
  const send = await makeMailer();
  const results = await Promise.allSettled([...members].map(async ([owner,address],index)=>{
    const tasks = due.filter(row=>assignedTo(row.owner,owner));
    if (!tasks.length) return false;
    const lines = tasks.map(row=>[
      row.date < day ? '已逾期 / Quá hạn' : row.date === day ? '今天到期 / Đến hạn hôm nay' : '即将到期 / Sắp đến hạn',
      row.project+' — '+row.content,
      '负责人 / Phụ trách: '+row.owner,
      '截止日期 / Hạn: '+row.date+' · 进度 / Tiến độ: '+row.progress+'%',
    ].join('\n'));
    // Reserve before sending so duplicate cron invocations cannot resend.
    if (!await db.claim(day,index)) return false;
    await send({
      subject:'工作事项提醒 / Nhắc việc · '+day,
      toRecipients:[{emailAddress:{address}}],
      body:{contentType:'Text',content:owner+',\n\n'+lines.join('\n\n')+
        '\n\n请及时跟进并更新进度。谢谢！\nVui lòng theo dõi và cập nhật tiến độ. Cảm ơn bạn!'},
    });
    return true;
  }));
  return {accepted:results.filter(r=>r.value).length,failed:results.filter(r=>r.status==='rejected').length};
}

export function reminderHandler(env=process.env) {
  return async (req,res) => {
    res.setHeader('Cache-Control','private, no-store');
    if (req.method !== 'GET' || !env.CRON_SECRET || req.headers.authorization !== 'Bearer '+env.CRON_SECRET)
      return res.status(401).json({code:'UNAUTHORIZED'});
    if (env.DATA_MODE !== 'live' || env.WORK_REMINDERS_ENABLED !== 'true')
      return res.status(200).json({disabled:true});
    try {
      const result = await dispatch(await database(env),today(),()=>outlook(env));
      return res.status(result.failed ? 502 : 200).json(result);
    } catch { return res.status(503).json({code:'REMINDERS_UNAVAILABLE'}); }
  };
}
