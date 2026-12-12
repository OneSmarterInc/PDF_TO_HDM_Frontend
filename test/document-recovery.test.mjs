import test from 'node:test';import assert from 'node:assert/strict';import {mergeDocumentSnapshot} from '../src/document-recovery.js';
const old={id:'a',version:2,status:'processing',fieldSequence:true,pages:[{number:1,fields:[{label:'Name',group:'Patient',value:'TEST',fieldReady:true}]}]};
test('status-only, empty, malformed or regressed snapshots retain fields and version',()=>{
 for(const pages of [undefined,[],null,[null],[{number:1}],[{number:1,fields:[]}],[{number:1,fields:[{label:'DOB',group:'Patient'}]}]]){
  const merged=mergeDocumentSnapshot(old,{id:'a',version:0,status:'processing',pages});assert.deepEqual(merged.pages,old.pages);assert.equal(merged.recoveryPending,true);assert.equal(merged.version,2);
 }
});
test('a current complete snapshot clears recovery; old terminal data cannot hide missing results',()=>{
 const recovered=mergeDocumentSnapshot(old,{...old,status:'complete'});assert.equal(recovered.recoveryPending,false);
 assert.equal(mergeDocumentSnapshot(old,{id:'a',status:'complete'}).status,'processing');
 assert.deepEqual(mergeDocumentSnapshot(old,{id:'b',status:'processing'}).pages,[]);
 assert.deepEqual(mergeDocumentSnapshot(null,{id:'b',pages:[null]}).pages,[]);
});
import {requireCorrectionFields} from '../src/document-recovery.js';
test('missing correction fields are rejected before React state is changed',()=>{
 for(const snapshot of [{},{pages:[]},{pages:[{number:1,fields:[]}]},{pages:[{number:1,fields:[{label:'DOB',group:'Patient'}]}]}])assert.throws(()=>requireCorrectionFields(snapshot,old,[{page:0,field:0}]),/temporarily unavailable/);
 assert.doesNotThrow(()=>requireCorrectionFields(old,old,[{page:0,field:0}]));
});
test('complete response without pages keeps polling instead of exposing an empty completed document',()=>{
 const merged=mergeDocumentSnapshot(null,{id:'a',status:'complete'});
 assert.equal(merged.status,'processing');assert.equal(merged.recoveryPending,true);assert.deepEqual(merged.pages,[]);
});
