import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createTrainingRouter } from '../server/training-router.js';

test('training API rewrites preserve each public route, query, body and original handler', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)));
  const calls = [];
  const handlers = Object.fromEntries(['modules','seed-instructors','training-plan','relations-cases','relations-summary'].map(section => [section, (req,res) => {calls.push({section,req,res}); return section;} ]));
  const router = createTrainingRouter(handlers);
  for (const section of Object.keys(handlers)) {
    const rule = config.rewrites.find(rule => rule.source === `/api/${section}`);
    assert.equal(rule.destination, `/api/training?section=${section}`);
    for (const method of ['GET','PUT']) {
      // Vercel can expose the original URL or the destination URL with parsed query.
      for (const url of [rule.source, rule.destination, '/api/training']) {
        const req = {url,method,headers:{cookie:'session'},body:{title:'Saved draft'},query:{section}};
        const res = {};
        assert.equal(router(req,res), section);
        assert.equal(calls.at(-1).req, req);
        assert.equal(calls.at(-1).res, res);
      }
      assert.equal(router({url:rule.destination,method},{}),section);
    }
  }
  for (const section of ['toString','constructor','unknown', ['modules','training-plan'], undefined]) {
    const res = {setHeader(){},status(code){this.code=code;return this;},json(value){return value;}};
    assert.deepEqual(router({url:'/api/training',query:{section}},res),{code:'NOT_FOUND'});
    assert.equal(res.code,404);
  }
});

test('shared training Function retains session authorization for every bundled API', async () => {
  const router = createTrainingRouter();
  const testEnv = {DATA_MODE:'live',ACCESS_PIN:'48261937',SESSION_SECRET:'test-only-secret-with-at-least-thirty-two-characters'};
  const priorEnv = Object.fromEntries(Object.keys(testEnv).map(key=>[key,process.env[key]]));
  Object.assign(process.env,testEnv);
  try {
    for (const section of ['modules','seed-instructors','training-plan','relations-cases','relations-summary']) {
      const res = {setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
      await router({url:`/api/training?section=${section}`,method:'GET',headers:{}},res);
      assert.equal(res.code,401);
      assert.equal(res.body.code,'SIGN_IN_REQUIRED');
    }
  } finally {
    for (const [key,value] of Object.entries(priorEnv)) {
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});

test('deployment stays within the Hobby limit and obsolete entrypoints are removed', async () => {
  const entries = (await readdir(new URL('../api/',import.meta.url))).filter(name=>name.endsWith('.js'));
  assert.ok(entries.length<=12);
  assert.ok(entries.includes('training.js'));
  for (const section of ['modules','seed-instructors','training-plan']) assert.ok(!entries.includes(`${section}.js`));
});
