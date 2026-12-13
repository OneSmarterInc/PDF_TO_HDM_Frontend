import test from 'node:test';
import assert from 'node:assert/strict';
import {expandPreview} from '../src/document-recovery.js';
test('reuses unchanged fields and rejects cross-document or stale updates',()=>{
 const base={id:'a',cursor:'old',pages:[{number:1,fields:[{value:'first'}]}]};
 const next={id:'a',baseCursor:'old',cursor:'new',updates:[{meta:null,count:2,changed:[[1,{value:'second'}]]}]};
 const result=expandPreview(base,next);
 assert.equal(result.pages[0].fields[0],base.pages[0].fields[0]);
 assert.equal(result.pages[0].fields[1].value,'second');
 assert.equal(base.pages[0].fields.length,1);
 assert.throws(()=>expandPreview({...base,id:'b'},next));
 assert.throws(()=>expandPreview({...base,cursor:'other'},next));
});
