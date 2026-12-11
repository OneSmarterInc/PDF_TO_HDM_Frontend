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
 let stage=0;
 const labels=['Patient name','Date of birth','Address','City','State'];
 const values=['SYNTHETIC PATIENT','11/23/1974','803 TEST AVENUE','DENVER','CO'];
 const fields=()=>labels.map((label,index)=>({group:'Patient',label,value:index<stage?values[index]:'',backgroundVerification:index<stage?'complete':undefined,
   verificationPending:index>=stage,verificationQueued:index>stage,verificationActive:index===stage,
   status:index<stage?'matched':'pending',verification:{status:index<stage?'passed':'pending'},bbox:{x0:10,y0:10,x1:100,y1:30}}));
 const result=()=>({id:'synthetic',name:'Sequential field example.pdf',fieldSequence:true,status:stage===5?'complete':'processing',total:1,previewRevision:stage+1,version:1,
   pages:[{number:1,type:'Professional claim',width:600,height:800,fields:fields(),serviceLines:[],warnings:[]}],message:'Checking one field',verification:stage===5?{issues:[]}:undefined});
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/auth/me')return route.fulfill({json:{csrf:'synthetic',user:{id:'synthetic-user',full_name:'Synthetic QA',role:'user',must_change_password:false}}});
  if(u.pathname==='/api/documents/synthetic')return route.fulfill({json:u.searchParams.has('progress')&&stage!==5?{id:'synthetic',status:'processing',previewRevision:stage+1,partialResultsAvailable:true}:result()});
  if(u.pathname.endsWith('.png'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><text x="30" y="60">Synthetic test page</text></svg>'});
  return route.fulfill({json:{}});
 });
 await page.goto(origin+'/portal?document=synthetic');
 await page.getByText('All three readers are checking this field',{exact:true}).waitFor();
 assert.equal(await page.locator('#stat-review').innerText(),'0');
 assert.equal(await page.locator('.field-display').nth(0).innerText(),'Reading this field…');
 assert.equal(await page.locator('.field-display').nth(1).innerText(),'Waiting for this field');
 assert.equal(await page.locator('#edit-all').isDisabled(),true);
 stage=1;
 await page.getByText(values[0],{exact:true}).waitFor();
 assert.equal(await page.locator('.field-display').nth(1).innerText(),'Reading this field…');
 assert.equal(await page.locator('.field-display').nth(2).innerText(),'Waiting for this field');
 stage=2;
 await page.getByText('11-23-1974',{exact:true}).waitFor();
 assert.equal(await page.locator('.field-display').nth(2).innerText(),'Reading this field…');
 await mkdir('tmp/field-sequence',{recursive:true});
 await page.screenshot({path:'tmp/field-sequence/in-progress.png'});
 stage=3;
 await page.getByRole('button',{name:'Address: '+values[2]+'. Show in original',exact:true}).waitFor();
 assert.equal(await page.locator('.field-display').nth(3).innerText(),'Reading this field\u2026');
 assert.ok(await page.getByText('Fields found',{exact:true}).isVisible());
 stage=4;
 await page.getByText(values[3],{exact:true}).waitFor();
 assert.equal(await page.locator('.field-display').nth(4).innerText(),'Reading this field\u2026');
 stage=5;
 await page.waitForFunction(()=>!document.querySelector('#edit-all')?.disabled);
 assert.equal(await page.locator('#download-excel').isEnabled(),true);
 assert.equal(await page.getByText('All three readers are checking this field',{exact:true}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS: name, DOB, address, city, state stream continuously, no early values, no false review count, final controls unlock');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
