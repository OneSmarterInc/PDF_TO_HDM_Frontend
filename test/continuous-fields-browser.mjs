// Run after npm run build. Uses synthetic API responses; no real accounts.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {chromium} from 'playwright';

const root = resolve('dist');
const config = JSON.parse(await readFile('vercel.json', 'utf8'));
const headers = Object.fromEntries(config.headers.find(rule => rule.source === '/(.*)').headers.map(({key,value}) => [key,value]));
const server = createServer(async (req,res) => {
 const pathname = new URL(req.url, 'http://localhost').pathname;
 const file = resolve(root, '.' + pathname);
 if (!file.startsWith(root + sep)) { res.writeHead(404).end(); return; }
 const types = {'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
 try {
  const asset = extname(file) ? file : resolve(root,'index.html');
  const body = await readFile(asset);
  res.writeHead(200,{...headers,'Content-Type':types[extname(asset)] || 'text/html'}).end(body);
 } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0,'127.0.0.1',done));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
 browser=await chromium.launch({channel:'chrome'});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let stage=0,version=1;
 const labels=['Patient name','Date of birth','Address','City','State'];
 const values=['SYNTHETIC PATIENT','11/23/1974','803 TEST AVENUE','DENVER','CO'];
 const fields=()=>labels.map((label,index)=>({group:'Patient',label,value:index<stage?values[index]:'',backgroundVerification:index<stage?'complete':undefined,fieldReady:index<stage,
   verificationPending:index>=stage,verificationQueued:index>stage,verificationActive:index===stage,
   ocrComparison:index<stage?{agreed:true,readings:[{reader:'RapidOCR',state:'read',text:values[index]},{reader:'Tesseract',state:'read',text:values[index]},{reader:'API model (Gemini)',state:'read',text:values[index]}]}:undefined,status:index<stage?'matched':'pending',verification:{status:index<stage?'passed':'pending'},bbox:{x0:10,y0:10,x1:100,y1:30}}));
 const result=()=>({id:'synthetic',name:'Sequential field example.pdf',fieldSequence:true,status:stage===5?'complete':'processing',total:1,previewRevision:stage+1,version,
   pages:[{number:1,type:'Professional claim',width:600,height:800,fields:fields(),serviceLines:[],warnings:[]}],message:'Checking one field',verification:stage===5?{issues:[]}:undefined});
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/auth/me')return route.fulfill({json:{csrf:'synthetic',user:{id:'synthetic-user',full_name:'Synthetic QA',role:'user',must_change_password:false}}});
  if(u.pathname==='/api/documents/synthetic'){
   if(route.request().method()==='PATCH'){
    const payload=route.request().postDataJSON();assert.equal(payload.version,version);
    assert.equal(payload.page,0);assert.equal(payload.field,0);assert.equal(stage,1);
    values[0]=payload.value;version++;
    return route.fulfill({json:result()});
   }
   return route.fulfill({json:u.searchParams.has('progress')&&stage!==5?{id:'synthetic',status:'processing',previewRevision:stage+1,version,partialResultsAvailable:true}:result()});
  }
  if(u.pathname.endsWith('.png'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><text x="30" y="60">Synthetic test page</text></svg>'});
  return route.fulfill({json:{}});
 });
 await page.goto(origin+'/portal?document=synthetic');
 await page.locator('#processing').waitFor();
 assert.equal(await page.locator('#results').count(),0);
 assert.equal(await page.locator('.field-display').count(),0);
 // Reopening an in-progress document with rendered pages must keep the loader.
 await page.reload();
 await page.locator('#processing').waitFor();
 assert.equal(await page.locator('#results').count(),0);
 stage=1;
 await page.locator('.field-display').filter({hasText:values[0]}).waitFor();
 assert.equal(await page.locator('#processing').count(),0);
 assert.equal(await page.locator('.field-display').count(),1);
 assert.equal(await page.locator('.field-comparison').count(),1);
 assert.equal(await page.locator('.field-comparison[open]').count(),0);
 await page.getByText('Compare readings',{exact:true}).click();
 assert.ok(await page.getByRole('button',{name:'Accept Tesseract reading for Patient name'}).isEnabled());
 await page.getByText('Compare readings',{exact:true}).click();
 assert.equal(await page.locator('.topbar #edit-all').count(),1);
 assert.equal(await page.locator('#results .review-actions').count(),0);
 assert.equal(await page.getByRole('button',{name:'Edit Patient name',exact:true}).isEnabled(),true);
 assert.equal(await page.locator('#download-excel').isDisabled(),true);
 await page.getByRole('button',{name:'Edit Patient name',exact:true}).click();
 await page.locator('[id="entry-0:0"]').fill('CORRECTED PATIENT');
 await page.locator('#save-edits').click();
 await page.locator('.field-display').filter({hasText:'CORRECTED PATIENT'}).waitFor();
 assert.equal(version,2);
 stage=2;
 await page.getByText('11-23-1974',{exact:true}).waitFor();
 assert.equal(await page.locator('.field-display').count(),2);
 await mkdir('tmp/field-sequence',{recursive:true});
 await page.screenshot({path:'tmp/field-sequence/in-progress.png'});
 stage=3;
 await page.getByRole('button',{name:'Address: '+values[2]+'. Show in original',exact:true}).waitFor();
 assert.equal(await page.locator('.field-display').count(),3);
 assert.ok(await page.getByText('Completed fields',{exact:true}).isVisible());
 stage=4;
 await page.locator('.field-display').filter({hasText:values[3]}).waitFor();
 assert.equal(await page.locator('.field-display').count(),4);
 stage=5;
 await page.waitForFunction(()=>!document.querySelector('#download-excel')?.disabled);
 assert.equal(await page.locator('.field-display').first().innerText(),'CORRECTED PATIENT');
 assert.equal(await page.locator('#download-excel').isEnabled(),true);
 assert.equal(await page.getByText('All three readers are checking this field',{exact:true}).count(),0);
 await page.setViewportSize({width:1280,height:700});
 await page.locator('#field-page-select').selectOption('0');
 assert.ok(await page.getByRole('tab',{name:'Page text',exact:true}).isVisible());
 await page.locator('#field-page-select').selectOption('-1');
 const controls=page.locator('.review-fields-controls');
 const before=await controls.boundingBox();
 await page.locator('.review-fields-pane article').evaluate(e=>{e.scrollTop=e.scrollHeight;});
 assert.ok(await page.locator('.review-fields-pane article').evaluate(e=>e.scrollTop>0));
 assert.equal((await controls.boundingBox()).y,before.y);
 await page.locator('.review-fields-pane article').evaluate(e=>{e.scrollTop=0;});
 await page.screenshot({path:'tmp/field-sequence/compact-desktop.png'});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'tmp/field-sequence/compact-mobile.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'Original PDF',exact:true}).click();
 await page.getByRole('button',{name:'Extracted fields',exact:true}).click();
 assert.ok(await controls.isVisible());
 assert.deepEqual(errors,[]);
 console.log('PASS: name, DOB, address, city, state stream continuously, unfinished fields hidden, completed field editable during processing, saved edit survives polling and completion');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
