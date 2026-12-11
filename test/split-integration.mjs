import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const {TEST_URL,TEST_USER,TEST_PASSWORD,TEST_OTHER_USER,TEST_OTHER_PASSWORD,TEST_PDFS,PLAYWRIGHT_CHANNEL}=process.env;
assert.ok(TEST_URL&&TEST_USER&&TEST_PASSWORD&&TEST_OTHER_USER&&TEST_OTHER_PASSWORD&&TEST_PDFS,
 'Use two disposable QA users and three synthetic PDF paths separated by |.');
const pdfs=TEST_PDFS.split('|');
assert.equal(pdfs.length,3);
assert.equal(new Set(pdfs).size,3);
const origin=new URL(TEST_URL).origin;
const browser=await chromium.launch(PLAYWRIGHT_CHANNEL?{channel:PLAYWRIGHT_CHANNEL}:{});
const context=await browser.newContext();
const page=await context.newPage();
const errors=[];
page.on('pageerror', error=>errors.push(error.message));

async function login(tab,user,password) {
 await tab.goto(origin+'/login');
 assert.match(await tab.title(),/^PDF Extractor HDM/u);
 await tab.locator('#username').fill(user);
 await tab.locator('#password').fill(password);
 await Promise.all([tab.waitForURL(url=>url.pathname==='/portal'),tab.locator('#submit').click()]);
 await tab.locator('#file').waitFor();
}

async function document(id) {
 const response=await context.request.get(origin+'/api/documents/'+id);
 assert.equal(response.status(),200);
 const record=await response.json();
 assert.equal(record.status,'complete');
 const fields=record.pages.flatMap(p=>p.fields).filter(f=>f.kind!=='checkbox');
 assert.ok(fields.length,'Fixture did not exercise the three-reader field path');
 for(const field of fields){
  const evidence=field.ocrComparison;
  const readers=evidence.readings.map(reading=>reading.reader);
  assert.equal(readers.length,3);
  assert.deepEqual(readers.slice(0,2),['RapidOCR','Tesseract']);
  assert.match(readers[2],/^API model \(.+\)$/);
  if(evidence.agreed)assert.ok(evidence.complete&&evidence.readings.every(reading=>reading.state==='read'));
  else assert.ok(!field.value&&field.verification.status==='attention');
 }
 return fields.length;
}

try {
 assert.equal((await context.request.get(origin+'/api/documents')).status(),401);
 await login(page,TEST_USER,TEST_PASSWORD);
 const session=await (await context.request.get(origin+'/api/auth/me')).json();
 const badUpload=await context.request.post(origin+'/api/documents',{headers:{Origin:origin,
  'X-CSRF-Token':session.csrf,'Content-Type':'application/pdf','X-File-Name':'invalid.pdf'},data:Buffer.from('invalid')});
 assert.equal(badUpload.status(),400);
 assert.match((await badUpload.json()).error,/valid PDF/u);

 await page.locator('#file').setInputFiles(pdfs[0]);
 const accepted=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/documents'&&response.request().method()==='POST');
 await page.locator('#confirm-process').click();
 const upload=await accepted;
 assert.equal(upload.status(),202);
 await page.waitForURL(url=>url.searchParams.has('document'));
 const id=new URL(page.url()).searchParams.get('document');
 await page.locator('#results').waitFor({timeout:300000});
 const fields=await document(id);
 const preview=await context.request.get(origin+'/api/documents/'+id+'/page-1.png');
 assert.equal(preview.status(),200);
 assert.match(preview.headers()['content-type'],/image\/png/u);
 const original=await context.request.get(origin+'/api/documents/'+id+'/original.pdf');
 assert.equal(original.status(),200);
 assert.equal((await original.body()).subarray(0,5).toString(),'%PDF-');
 const download=page.waitForEvent('download',{timeout:60000});
 await page.locator('#download-excel').click();
 const workbook=await download;
 assert.match(workbook.suggestedFilename(),/\.xlsx$/u);
 assert.equal((await readFile(await workbook.path())).subarray(0,2).toString(),'PK');

 await page.goto(origin+'/portal');
 await page.locator('#file').setInputFiles(pdfs.slice(1));
 await page.getByRole('button',{name:'Process 2 PDFs'}).click();
 await page.waitForURL(url=>url.searchParams.has('batch'));
 await page.waitForFunction(()=>document.querySelectorAll('.batch-status[data-status="complete"]').length===2,undefined,{timeout:360000});
 const batchId=new URL(page.url()).searchParams.get('batch');
 const batch=await context.request.get(origin+'/api/documents?batch='+encodeURIComponent(batchId));
 assert.equal(batch.status(),200);
 const {rows}=await batch.json();
 assert.equal(rows.length,2);
 assert.ok(rows.every(row=>row.status==='complete'));
 const batchFields=await Promise.all(rows.map(row=>document(row.id)));

 const other=await browser.newContext();
 try {
  await login(await other.newPage(),TEST_OTHER_USER,TEST_OTHER_PASSWORD);
  assert.equal((await other.request.get(origin+'/api/documents/'+id)).status(),404);
  assert.equal((await other.request.get(origin+'/api/documents/'+id+'/original.pdf')).status(),404);
  assert.deepEqual((await (await other.request.get(origin+'/api/documents?batch='+encodeURIComponent(batchId))).json()).rows,[]);
 } finally {
  await other.close();
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({login:true,invalidUpload:400,singleComplete:1,bulkComplete:2,
  verifiedReaderFields:fields+batchFields.reduce((a,b)=>a+b,0),preview:true,originalPdf:true,excel:true,accountIsolation:true}));
} finally {
 await browser.close();
}
