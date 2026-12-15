import assert from 'node:assert/strict';
import {test} from 'node:test';
import {batchProgress, canOpenFields, createProgressPolling, documentProgress,fieldProgressDisplay} from '../src/progress-polling.js';

test('only a ready field or completed document unlocks Open',()=>{
 const row={id:'one',status:'processing',verified:1,partialResultsAvailable:true};
 const ready={...row,hasReadyFields:true};
 assert.equal(canOpenFields(row),false);
 assert.equal(canOpenFields(ready),true);
 assert.notEqual(batchProgress([row]),batchProgress([ready]));
 for(const status of ['queued','error','cancelled'])assert.equal(canOpenFields({...ready,status}),false);
 assert.equal(canOpenFields({...row,status:'complete'}),true);
});

test('completed initial checks are distinguished from fields ready to display',()=>{
 const job={processingPhase:'verifying',fieldsChecked:2,fieldsReady:0};
 assert.match(fieldProgressDisplay(job).label,/0 fields ready to view/);
 assert.match(fieldProgressDisplay(job).label,/2 initial checks finished; further verification pending/);
 assert.match(fieldProgressDisplay({...job,fieldsReady:1}).label,/1 fields ready to view/);
 assert.match(fieldProgressDisplay({processingPhase:'verifying',pages:[{fields:[{fieldReady:true}]}]}).label,/1 fields ready to view/);
});

test('a new provisional field snapshot restores fast polling',()=>{
 const cadence=createProgressPolling(1000);
 const job={status:'processing',previewRevision:1};
 cadence.observe(documentProgress(job));cadence.observe(documentProgress(job));
 assert.deepEqual(cadence.observe(documentProgress({...job,previewRevision:2})),{changed:true,delay:1000});
});

test('single-document polling slows during unchanged progress and resumes on a field update', () => {
 const cadence = createProgressPolling(1000);
 const job = {status:'processing', message:'Reading fields', verified:2, verifyTotal:10};
 assert.deepEqual([0,1,2,3].map(() => cadence.observe(documentProgress(job)).delay),
  [1000,2000,3000,3000]);
 assert.deepEqual(cadence.observe(documentProgress({...job,verified:3})), {changed:true,delay:1000});
 assert.deepEqual(cadence.observe(documentProgress({...job,verified:3,version:9})), {changed:false,delay:2000});
 cadence.reset();
 assert.deepEqual(cadence.observe(documentProgress(job)), {changed:true,delay:1000});
});

test('bulk polling resumes its initial cadence when a row advances or another PDF appears', () => {
 const cadence = createProgressPolling(2500);
 const rows = [{id:'one',status:'processing'},{id:'two',status:'queued'}];
 assert.equal(cadence.observe(batchProgress(rows)).delay,2500);
 assert.equal(cadence.observe(batchProgress(rows)).delay,3000);
 const advanced = [{id:'one',status:'complete'},{id:'two',status:'processing'}];
 assert.deepEqual(cadence.observe(batchProgress(advanced)), {changed:true,delay:2500});
 assert.equal(cadence.observe(batchProgress(advanced)).delay,3000);
 assert.deepEqual(cadence.observe(batchProgress([...advanced,{id:'three',status:'queued'}])),
  {changed:true,delay:2500});
});

test('independent page reader updates restore the fast single-document cadence', () => {
 const cadence = createProgressPolling(1000);
 const job = {status:'processing',pageEngines:{rapid:{status:'running'},tesseract:{status:'running'}}};
 cadence.observe(documentProgress(job));
 assert.equal(cadence.observe(documentProgress(job)).delay,2000);
 const advanced = {...job,pageEngines:{...job.pageEngines,rapid:{status:'complete'}}};
 assert.deepEqual(cadence.observe(documentProgress(advanced)),{changed:true,delay:1000});
});

for (const [mode, fixedDelay, expected] of [['single',1000,24],['bulk',2500,22]]) {
 test(`${mode} polls less on the same 60-second timeline and sees each progress state`, () => {
  const cadence = createProgressPolling(fixedDelay);
  for (const adaptive of [false,true]) {
   const observed = new Map();
   let elapsed = 0;
   let requests = 0;
   while (true) {
    requests++;
    const phase = Math.floor(elapsed / 20000);
    if (!observed.has(phase)) observed.set(phase,elapsed);
    if (phase === 3) break;
    elapsed += adaptive ? cadence.observe(String(phase)).delay : fixedDelay;
   }
   assert.equal(requests, adaptive ? expected : 60000 / fixedDelay + 1);
   assert.equal(observed.size,4);
   for (const [phase, observedAt] of observed) assert.ok(observedAt - phase * 20000 < 3000);
  }
 });
}
