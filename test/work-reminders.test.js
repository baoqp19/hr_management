import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch,reminderHandler,outlook} from '../server/work-reminders.js';
import {workHandler,validateRows,members} from '../server/work-items.js';

const task={project:'Meeting',content:'Private item',owner:'庆璃',date:'2026-12-21',progress:80};
test('multiple owners receive one reminder each and invalid selections are rejected',async()=>{
  for(const owner of ['','阿德、ALL','庆璃、庆璃','庆璃、unknown','阿德、',null]){
    assert.throws(()=>validateRows([{...task,owner}]),{status:400});
  }
  const rows=validateRows([{...task,owner:'庆璃、秋梅'}]);
  const messages=[];
  await dispatch({read:async()=>({rows}),claim:async()=>true},'2026-12-19',
    async()=>async message=>messages.push(message));
  assert.deepEqual(messages.map(m=>m.toRecipients[0].emailAddress.address),[members.get('庆璃'),members.get('秋梅')]);
  for(const message of messages)assert.match(message.body.content,/庆璃、秋梅/);
});
test('Graph request uses the selected sender and plain text, without network access',async()=>{
  const calls=[];
  const mock=async(url,options)=>{
    calls.push({url,options});
    return calls.length===1 ? Response.json({access_token:'fake'}) : new Response(null,{status:202});
  };
  const result=await dispatch({read:async()=>({rows:[task]}),claim:async()=>true},'2026-12-19',
    ()=>outlook({MS_TENANT_ID:'test',MS_CLIENT_ID:'test',MS_CLIENT_SECRET:'fake'},mock));
  assert.deepEqual(result,{accepted:1,failed:0});
  assert.equal(calls[1].url,'https://graph.microsoft.com/v1.0/users/Ducky_Fan%40casetekcorp.com/sendMail');
  assert.equal(calls[1].options.headers.Authorization,'Bearer fake');
  assert.equal(JSON.parse(calls[1].options.body).message.body.contentType,'Text');
});
test('digest limits private tasks, expands ALL and prevents duplicate dispatch',async()=>{
  const rows=validateRows([task,{...task,owner:'ALL',content:'Shared',date:'2026-12-05'},
    {...task,content:'Done',progress:100},{...task,content:'Later',date:'2026-12-22'},{...task,content:'No date',date:''}]);
  const claims=new Set(),messages=[];
  const db={read:async()=>({rows}),claim:async(day,id)=>{
    const key=day+id;
    if(claims.has(key))return false;
    claims.add(key);return true;
  }};
  const run=()=>dispatch(db,'2026-12-19',async()=>async message=>messages.push(message));
  await Promise.all([run(),run()]);
  assert.equal(messages.length,5);
  assert.deepEqual(messages.map(m=>m.toRecipients[0].emailAddress.address),[...members.values()]);
  for(const message of messages){
    assert.equal(message.toRecipients.length,1);
    assert.equal(message.body.content.includes('Private item'),message.toRecipients[0].emailAddress.address==='Bella_Lyn@casetekcorp.com');
    assert.match(message.body.content,/Shared/);
    assert.doesNotMatch(message.body.content,/Done|Later|No date/);
  }
});
function response(){return {setHeader(){},status(code){this.code=code;return this;},json(value){this.value=value;}};}
test('cron requires its own secret and explicit enablement',async()=>{
  const handler=reminderHandler({DATA_MODE:'live',CRON_SECRET:'test'});
  const res=response();
  await handler({method:'GET',headers:{}},res);
  assert.equal(res.code,401);
  await handler({method:'GET',headers:{authorization:'Bearer test'}},res);
  assert.equal(res.value.disabled,true);
});
test('board rejects stale updates and arbitrary recipients, allows clearing',async()=>{
  let saved;
  const handler=workHandler({env:{DATA_MODE:'live'},authorize:async()=>{},connect:async()=>({
    read:async()=>({revision:'current',etag:'tag',rows:[task]}),
    save:async(...args)=>{saved=args;}
  })});
  const put=async(revision,rows)=>{
    const res=response();
    await handler({method:'PUT',headers:{'x-vnhr-request':'1'},body:{revision,rows}},res);
    return res.code;
  };
  assert.equal(await put(null,[]),409);
  assert.equal(await put('current',[{...task,owner:'other@example.com'}]),400);
  assert.equal(saved,undefined);
  assert.equal(await put('current',[]),200);
  assert.deepEqual(saved[0],[]);
  assert.equal(saved[2],'tag');
});
