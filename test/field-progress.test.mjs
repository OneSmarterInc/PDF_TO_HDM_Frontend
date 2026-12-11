import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldProgressDisplay,documentProgress} from '../src/progress-polling.js';
test('page OCR percentage is not presented as verified field progress',()=>{
 const locating={processingPhase:'locating',pageProgress:27,verified:0};
 assert.equal(fieldProgressDisplay(locating).title,'LOCATING FIELDS');
 assert.equal(fieldProgressDisplay(locating).value,undefined);
 assert.match(fieldProgressDisplay(locating).label,/No field checks completed/);
 const verifying={...locating,processingPhase:'verifying',verified:1,message:'Checking Date of birth…'};
 assert.match(fieldProgressDisplay(verifying).label,/0 fields ready to view/);
 assert.match(fieldProgressDisplay(verifying).label,/further verification pending/);
 assert.notEqual(documentProgress(locating),documentProgress(verifying));
});
