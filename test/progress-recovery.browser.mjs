import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

// No AWS calls or real document data: exercise the actual UI against controlled failures.
const server=await createServer({server:{host:'127.0.0.1',port:0}});
await server.listen();
const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1600,height:1000}});
const page=await context.newPage();
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
let mode='processing',requests=0;
const doc={id:'recovery-test',name:'Synthetic test.pdf',status:'processing',fieldSequence:true,
 previewRevision:1,partialResultsAvailable:true,processingPhase:'verifying',fieldsReady:1,fieldsChecked:1,
 total:1,created_at:new Date().toISOString(),version:0,
 pages:[{number:1,type:'Professional claim',width:600,height:800,fields:[{group:'Patient',label:'Patient name',value:'TEST PATIENT',fieldReady:true}],serviceLines:[]}]};
await page.route('**/api/**',async route=>{
 const url=new URL(route.request().url());
 const send=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 if(url.pathname==='/api/auth/me')return send({user:{role:'member',full_name:'Test'},localReader:true});
 if(url.pathname==='/api/documents/recovery-test'){
  requests++;
  if(mode==='outage')return send({error:'The document service is temporarily unavailable. Please retry shortly.'},503);
  if(mode==='network')return route.abort('failed');
  if(mode==='queued')return send({...doc,status:'queued',pages:[],partialResultsAvailable:false,previewRevision:0});
  if(mode==='missing')return send({id:doc.id,status:'processing',version:0,partialResultsAvailable:false});
  if(mode==='malformed')return send({...doc,pages:[null],partialResultsAvailable:false});
  if(mode==='failed')return send({...doc,status:'error',message:'Reading the PDF text failed.',previewRevision:2});
  return send({...doc,status:mode==='complete'?'complete':'processing'});
 }
 return route.fulfill({status:404,body:''});
});
const waitText=(selector,text)=>page.waitForFunction(({selector,text})=>document.querySelector(selector)?.textContent.includes(text),{selector,text});
try{
 await page.goto(origin+'/portal?document=recovery-test');
 await page.locator('#results').waitFor();
 await page.getByRole('button',{name:'Edit Patient name',exact:true}).click();
 await page.locator('.edit-field input').fill('EDIT KEPT');
 mode='outage';
 await page.locator('#results-progress-unavailable').waitFor();
 assert.equal(await page.locator('.edit-field input').inputValue(),'EDIT KEPT');
 assert.equal(await page.locator('#stat-fields').innerText(),'1');
 assert.ok(!(await page.locator('#results').innerText()).includes('Checking the remaining fields in the background'));
 assert.ok(await page.locator('#download-excel').isDisabled());
 mode='processing';
 await page.getByRole('button',{name:'Retry status',exact:true}).click();
 await page.locator('#results-progress-unavailable').waitFor({state:'detached'});
 assert.equal(await page.locator('.edit-field input').inputValue(),'EDIT KEPT');
 assert.ok(await page.locator('#error').isHidden());
 for(const recoveryMode of ['queued','missing','malformed']){
  mode=recoveryMode;
  await page.locator('#results-recovering').waitFor();
  assert.equal(await page.locator('.edit-field input').inputValue(),'EDIT KEPT');
  assert.equal(await page.locator('#stat-fields').innerText(),'1');
  assert.ok(await page.getByRole('button',{name:'Save and confirm Patient name',exact:true}).isDisabled());
  mode='processing';
  await page.locator('#results-recovering').waitFor({state:'detached'});
  assert.equal(await page.locator('.edit-field input').inputValue(),'EDIT KEPT');
 }
 console.log('PASS restart with empty/missing/malformed pages preserves fields and draft; recovery restores controls');
 mode='network';
 await page.locator('#results-progress-unavailable').waitFor();
 const before=requests;
 mode='failed';
 await waitText('#results .notice','Verification stopped');
 assert.ok(requests>before,'automatic retry recovered from a network error');
 assert.equal(await page.locator('.edit-field input').inputValue(),'EDIT KEPT');
 assert.ok(!(await page.locator('#results').innerText()).includes('Checking the remaining fields in the background'));
 console.log('PASS partial results and drafts survive HTTP/network failure; manual/automatic retry; terminal failure is explicit');
 // New context avoids unsaved-change navigation prompts.
 const queuePage=await context.newPage();
 let initialMode='outage';
 await queuePage.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/me')return route.fulfill({json:{user:{role:'member'},localReader:true}});
  if(initialMode==='hung')return;
  if(initialMode==='complete')return route.fulfill({json:{...doc,status:'complete'}});
  return route.fulfill({status:503,json:{error:'Service unavailable'}});
 });
 await queuePage.goto(origin+'/portal?document=recovery-test');
 await queuePage.waitForFunction(()=>document.querySelector('#processing .eyebrow')?.textContent==='PROGRESS UNAVAILABLE');
 assert.ok((await queuePage.locator('#progress-label').innerText()).includes('Cannot confirm processing progress'));
 assert.ok(!(await queuePage.locator('#processing').innerText()).includes('Processing on this server'));
 assert.ok(await queuePage.locator('#progress').isHidden());
 initialMode='hung';
 await queuePage.getByRole('button',{name:'Retry status',exact:true}).click();
 await queuePage.waitForFunction(()=>document.querySelector('#error')?.textContent.includes('timed out'),{},{timeout:20000});
 initialMode='complete';
 await queuePage.locator('#results').waitFor({timeout:10000});
 assert.ok(await queuePage.locator('#error').isHidden());
 assert.ok(await queuePage.locator('#download-excel').isEnabled());
 // Chromium can emit this layout notification while the responsive panes resize.
 assert.deepEqual(errors.filter(message=>message!=='ResizeObserver loop completed with undelivered notifications.'),[]);
 console.log('PASS hung progress request times out and automatic retry reaches completion');
 console.log('PASS unavailable initial progress does not claim queued/running; no misleading progress bar');
}finally{await browser.close();await server.close();}

