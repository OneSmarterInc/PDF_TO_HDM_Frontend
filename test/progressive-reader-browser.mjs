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
 let complete=false, revision=1;
 const field={group:'Patient',label:'Patient name',value:'SYNTHETIC PATIENT',status:'provisional',verificationPending:true,verification:{status:'pending'},bbox:{x0:10,y0:10,x1:100,y1:30}};
 const result=()=>({id:'synthetic',name:'Synthetic example.pdf',status:complete?'complete':'processing',total:1,previewRevision:revision,version:1,pages:[{number:1,type:'Professional claim',width:600,height:800,fields:[complete?{...field,verificationPending:false,status:'matched',verification:{status:'passed'}}:field],serviceLines:[],warnings:[]}],message:'Checking fields',verification:complete?{issues:[]}:undefined});
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/auth/me')return route.fulfill({json:{csrf:'synthetic',user:{id:'synthetic-user',full_name:'Synthetic QA',role:'user',must_change_password:false}}});
  if(u.pathname==='/api/documents/synthetic')return route.fulfill({json:u.searchParams.has('progress')&&!complete?{id:'synthetic',status:'processing',previewRevision:revision,partialResultsAvailable:true}:result()});
  return route.fulfill({json:{}});
 });
 await page.goto(origin+'/portal?document=synthetic');
 await page.getByText('Verification running in the background',{exact:true}).waitFor();
 assert.equal(await page.locator('#stat-review').innerText(),'0');
 assert.equal(await page.locator('#edit-all').isDisabled(),true);
 assert.equal(await page.locator('#download-excel').isDisabled(),true);
 await mkdir('tmp/progressive-reader',{recursive:true});
 await page.screenshot({path:'tmp/progressive-reader/pending.png'});
 complete=true;revision++;
 await page.waitForFunction(()=>!document.querySelector('#edit-all')?.disabled);
 assert.equal(await page.getByText('Verification running in the background',{exact:true}).count(),0);
 assert.equal(await page.locator('#download-excel').isEnabled(),true);
 assert.equal(await page.locator('.field-display').innerText(),'SYNTHETIC PATIENT');
 assert.deepEqual(errors,[]);
 console.log('PASS: pending fields, no false review count, automatic completion, editing/export unlock');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
