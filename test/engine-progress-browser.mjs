import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist');
const server=createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;const file=extname(pathname)?resolve(root,'.'+pathname):resolve(root,'index.html');res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[extname(file)]||'text/html');res.end(await readFile(file));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome'});
try{
for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:900}});
 let unavailable=false;
 const doc={id:'test',name:'Synthetic claim.pdf',status:'processing',message:'Reading pages with both OCR engines…',total:1,completed:0,pageProgress:100,pageEngines:{rapidocr:{status:'running'},tesseract:{status:'complete'}}};
 await page.route('**/api/**',route=>{const path=new URL(route.request().url()).pathname;return route.fulfill({status:unavailable&&path.includes('/documents/')?503:200,json:path.endsWith('/me')?{user:{role:'admin',full_name:'Synthetic QA'},csrf:'test'}:unavailable?{error:'Service unavailable'}:doc});});
 await page.goto(origin+'/portal?document=test');
 const engines=page.getByRole('region',{name:'Page reading by engine'});
 await engines.waitFor();
 assert.match(await engines.innerText(),/RapidOCR\s+Reading/);
 assert.match(await engines.innerText(),/Tesseract\s+Page reading complete/);
 assert.equal(await engines.locator('progress').count(),1);
 assert.equal(await engines.locator('progress').getAttribute('value'),null);
 await mkdir('tmp/engine-progress',{recursive:true});
 await page.screenshot({path:`tmp/engine-progress/${width}.png`,fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 unavailable=true;
 await page.getByText('Last reported status. Live updates are temporarily unavailable.').waitFor();
 assert.equal(await engines.locator('progress').count(),0);
 unavailable=false;doc.status='error';doc.message='Reading the PDF text took too long.';doc.pageEngines.rapidocr.status='failed';
 await page.getByRole('button',{name:'Retry status',exact:true}).click();
 await page.getByText('DOCUMENT PROCESSING FAILED',{exact:true}).waitFor();
 assert.match(await engines.innerText(),/RapidOCR\s+Failed/);
 assert.match(await engines.innerText(),/Tesseract\s+Page reading complete/);
 await page.close();console.log(`PASS ${width}px independent statuses, indeterminate progress, stale status, engine failure, no overflow`);
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
