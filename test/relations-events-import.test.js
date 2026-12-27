import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createModuleDatabase} from '../server/module-handler.js';
import {eventEntry} from '../js/relations-events-model.js';

test('initial employee care import preserves edits and never restores deleted rows',async()=>{
  const seed=['penalty','injury'].map((kind,i)=>eventEntry(kind,{date:'2026-11-19',employeeId:'E1'},'event-'+String(i).repeat(64)));
  const edited={...seed[0],name:'Edited',revision:'saved',updatedAt:new Date().toISOString()};
  let records={[edited.id]:edited},writes=0;
  const db=createModuleDatabase({TASKS_DATABASE_URL:'https://example.firebaseio.com'},{
    accessToken:async()=>'test',readEvents:async()=>seed,
    fetch:async(url,opts)=>{
      if(opts.method==='PUT'){
        assert.equal(opts.headers['If-Match'],'"v1"');
        records=JSON.parse(opts.body);
        writes++;
      }
      return new Response(JSON.stringify(records),{headers:{etag:'"v1"'}});
    }
  });
  const list=await db.list();
  assert.equal(list.length,2);
  assert.deepEqual(list.find(r=>r.id===edited.id),edited);
  delete records[seed[1].id];
  assert.deepEqual(await db.list(),[edited]);
  assert.equal(writes,1);
});
