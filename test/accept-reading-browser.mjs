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

 let accepted=false;
 const readings=[{reader:'RapidOCR',state:'read',text:'JORDAN PEREZ'}, {reader:'Tesseract',state:'read',text:'JORDAN PEREZ',normalizedValue:'JORDAN PEREZ'}, {reader:'API model',state:'unavailable',text:''}];
 const result=()=>({id:'synthetic',name:'Review example.pdf',status:'processing',fieldSequence:true,version:accepted?2:1,total:1,
  pages:[{number:1,type:'Professional claim',width:600,height:800,fields:[{fieldReady:true,backgroundVerification:'complete',group:'Patient',label:'Patient name',value:accepted?'JORDAN PEREZ':'',manuallyConfirmed:accepted,reviewed:accepted,verification:{status:'attention'},ocrComparison:{agreed:false,readings}}],serviceLines:[],warnings:[]}],verification:{issues:[]}});
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/auth/me')return route.fulfill({json:{csrf:'synthetic',user:{id:'qa',full_name:'Synthetic QA',role:'user',must_change_password:false}}});
  if(u.pathname==='/api/documents/synthetic'){
   if(route.request().method()==='PATCH'){
    assert.deepEqual(route.request().postDataJSON(),{page:0,field:0,acceptReading:1,version:1});accepted=true;
   }
   return route.fulfill({json:result()});
  }
  if(u.pathname.endsWith('.png'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"/>'});
  return route.fulfill({json:{}});
 });
 await page.goto(origin+'/portal?document=synthetic');
 await page.getByText('Compare OCR readings',{exact:true}).click();
 assert.equal(await page.getByText('DOCUMENT OVERVIEW',{exact:true}).count(),0);
 assert.equal(await page.getByText('Field-by-field results',{exact:true}).count(),0);
 const tick=page.getByRole('button',{name:'Accept Tesseract reading for Patient name'});
 assert.ok(await tick.isEnabled());
 assert.ok(await page.getByRole('button',{name:'Accept API model reading for Patient name'}).isDisabled());
 await mkdir('tmp/accept-reading',{recursive:true});
 await page.screenshot({path:'tmp/accept-reading/desktop.png'});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'tmp/accept-reading/mobile.png',fullPage:true});
 await tick.click();
 await page.getByRole('button',{name:'Confirm as correct',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#stat-review')?.textContent==='0');
 assert.equal(await page.locator('.field-display').first().innerText(),'JORDAN PEREZ');
 assert.ok(accepted);assert.deepEqual(errors,[]);
 console.log('PASS: per-reader ticks, unavailable reader disabled, accepted value saved, review count cleared, overview heading removed');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
