import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();
const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
let fields=1,posts=0,connectionPosts=0,jobDone=false;
const jobs=new Map();
let savedProvider=null;
let comparison,comparisonRevision=0;
const doc=()=>({id:'11111111-1111-4111-8111-111111111111',name:'Synthetic.pdf',status:'processing',fieldSequence:true,partialResultsAvailable:true,previewRevision:fields+comparisonRevision,fieldsReady:fields,version:0,pages:[{number:1,type:'Professional claim',width:600,height:800,fields:Array.from({length:fields},(_,i)=>({group:'Patient',label:i?'Date of birth':'Patient name',value:i?'01/01/2000':'TEST PATIENT',fieldReady:true,...(i&&comparison?{ocrComparison:{readings:[comparison]}}:{}),bbox:{x0:1,y0:1,x1:10,y1:10}})),serviceLines:[]}]});
await page.route('**/api/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 const respond=(json,status=200)=>route.fulfill({status,json});
 if(path==='/api/auth/me')return respond({user:{role:'member'},localReader:false});
 if(path.startsWith('/api/documents/'))return respond(doc());
 if(path==='/api/ai/options')return respond({localAvailable:true,keyStorageAvailable:true,savedConnection:savedProvider?{method:savedProvider,saved:true}:null,providers:['openai','claude','gemini']});
 if(path==='/api/ai/connections'){
  if(route.request().method()==='DELETE'){savedProvider=null;return respond({ok:true});}
  connectionPosts++;const data=route.request().postDataJSON();
  if(data.apiKey==='invalid')return respond({error:'The API key was rejected.'},409);
  savedProvider=data.provider;return respond({method:data.provider,saved:true});
 }
 if(path==='/api/ai/checks'){
  posts++;const data=route.request().postDataJSON();
  const job={id:String(posts),documentId:doc().id,page:data.page,field:data.field,method:data.method==='local'?'Server model (OvisOCR3)':'gemini',status:'running'};
  jobs.set(job.id,job);return respond(job,202);
 }
 if(path.startsWith('/api/ai/checks/')){
  const job=jobs.get(path.split('/').at(-1));
  if(route.request().method()==='DELETE')job.status='cancelled';
  if(jobDone&&job.status!=='cancelled')return respond({...job,status:'complete',result:{state:'read',text:'TEST PATIENT AI',originalValue:'TEST PATIENT',matches:false}});
  return respond(job);
 }
 return route.fulfill({status:404,body:''});
});
try{
 await page.goto(origin+'/portal?document='+doc().id);
 await page.getByRole('button',{name:'Check Patient name with AI',exact:true}).click();
 await page.getByRole('button',{name:'API provider',exact:true}).click();
 await page.locator('#manual-ai-key').fill('invalid');
 assert.equal(await page.locator('#manual-ai-key').getAttribute('type'),'password');
 await page.getByRole('button',{name:'Show API key',exact:true}).click();
 assert.equal(await page.locator('#manual-ai-key').getAttribute('type'),'text');
 await page.getByRole('button',{name:'Connect and check',exact:true}).click();
 await page.getByText('The API key was rejected.',{exact:true}).waitFor();
 assert.equal(posts,0);
 await page.locator('#manual-ai-key').fill('synthetic-test-key');
 await page.getByRole('button',{name:'Connect and check',exact:true}).click();
 await page.locator('.ai-check-progress').waitFor();
 assert.equal(posts,1);assert.equal(connectionPosts,2);
 assert.ok(await page.getByRole('button',{name:'Check Patient name with AI',exact:true}).isDisabled());
 assert.ok(!(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).includes('synthetic-test-key'));
 fields=2;
 await page.getByRole('button',{name:'Check Date of birth with AI',exact:true}).waitFor();
 assert.equal(await page.locator('#stat-fields').innerText(),'2');
 await page.getByRole('button',{name:'Check Date of birth with AI',exact:true}).click();
 await page.getByRole('button',{name:'Server model · OvisOCR3',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.ai-check-progress').length===2);
 assert.equal(posts,2);
 await page.getByRole('button',{name:'Cancel AI check',exact:true}).nth(1).click();
 await page.getByText('AI check cancelled.',{exact:true}).waitFor();
 assert.ok((await page.locator('.ai-check-progress').innerText()).includes('Gemini'));
 jobDone=true;
 await page.getByRole('button',{name:'Use this reading',exact:true}).waitFor();
 assert.ok(!(await page.locator('.field-display').first().innerText()).includes('AI'));
 assert.equal(await page.getByRole('button',{name:'Check Patient name with AI',exact:true}).count(),0);
 await page.getByRole('button',{name:'Use this reading',exact:true}).click();
 assert.equal(await page.locator('.edit-field input').first().inputValue(),'TEST PATIENT AI');
 assert.ok((await page.locator('#edit-status').innerText()).includes('unsaved'));
 for(const [reader,state,hidden] of [['API model (gemini-test)','read',true],['API model (gemini-test)','unavailable',false],['OvisOCR3','read',true],['OvisOCR3','unreadable',false]]){
  comparison={reader,state,text:''};comparisonRevision++;
  await page.getByRole('button',{name:'Check Date of birth with AI',exact:true}).waitFor({state:hidden?'hidden':'visible'});
 }
 console.log('PASS AI button hides for successful manual/API/local readings, including blanks; failed readings remain retryable');
 // A new page load restores connection metadata from the authenticated server.
 comparison=undefined;comparisonRevision++;
 page.on('dialog',dialog=>dialog.accept());
 await page.reload();
 await page.getByRole('button',{name:'Check Patient name with AI',exact:true}).click();
 await page.getByRole('button',{name:'Disconnect API',exact:true}).waitFor();
 await page.getByRole('button',{name:'API provider',exact:true}).click();
 assert.equal(await page.locator('#manual-ai-key').inputValue(),'');
 await page.getByRole('button',{name:'Check with connected API',exact:true}).click();
 await page.getByRole('button',{name:'Use this reading',exact:true}).waitFor();
 assert.equal(connectionPosts,2,'Reload must not require another key validation');
 await page.getByRole('button',{name:'Check Date of birth with AI',exact:true}).click();
 await page.getByRole('button',{name:'Disconnect API',exact:true}).click();
 await page.getByRole('button',{name:'Disconnect API',exact:true}).waitFor({state:'hidden'});
 assert.equal(savedProvider,null);
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.goto(origin+'/portal');
 await page.locator('#file').waitFor({state:'attached'});
 assert.equal(await page.getByRole('switch',{name:'Use my API key'}).count(),0);
 assert.ok(await page.locator('#file').isEnabled());
 console.log('PASS account connection restored on reload, reusable without re-entering key, disconnect, and two-reader upload without toggle');
 assert.deepEqual(errors.filter(e=>e!=='ResizeObserver loop completed with undelivered notifications.'),[]);
 console.log('PASS key rejection/visibility, API connect, local selection, duplicate protection, concurrent OCR updates, isolated cancellation, and explicit unsaved acceptance');
}finally{await browser.close();await server.close();}
