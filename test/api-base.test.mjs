import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeApiBase,resolveApiUrl} from '../src/api-base.js';

test('configurable API base covers requests, previews, and original PDF links',()=>{
 assert.equal(normalizeApiBase(),'/api');
 assert.equal(resolveApiUrl('/api/documents?batch=example',normalizeApiBase('/gateway/api/')),'/gateway/api/documents?batch=example');
 const base=normalizeApiBase('https://api.example.invalid/api');
 assert.equal(resolveApiUrl('/api/documents/id/original.pdf#page=2',base),base+'/documents/id/original.pdf#page=2');
});

test('rejects credential-bearing, insecure, and scheme-relative API bases',()=>{
 for(const base of ['//example.invalid/api','http://example.invalid/api','https://user@example.invalid/api',
  'https://example.invalid/api?key=secret','https://example.invalid/elsewhere','/not/../api']){
  assert.throws(()=>normalizeApiBase(base),/VITE_API_BASE_URL/u);
 }
 assert.throws(()=>resolveApiUrl('//example.invalid/api','/api'),/application API/u);
});
