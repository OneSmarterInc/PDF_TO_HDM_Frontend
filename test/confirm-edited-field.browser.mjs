import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage();
const doc={id:'edit-test',name:'Synthetic.pdf',status:'complete',version:1,pages:[{number:1,type:'Professional claim',width:600,height:800,fields:[{group:'Patient',label:'Patient name',value:'OCR NAME',verification:{status:'attention'},ocrComparison:{agreed:false,readings:[]}}],serviceLines:[]}]};
let fail=true,patches=0;
await page.route('**/api/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 if(path==='/api/auth/me')return route.fulfill({json:{user:{role:'member'},localReader:true}});
 if(path==='/api/documents/edit-test'){
  if(route.request().method()==='PATCH'){
   patches++;const payload=route.request().postDataJSON();
   assert.equal(payload.confirmEdited,true);assert.equal(payload.value,'CORRECT NAME');
   assert.equal(payload.version,1);
   if(fail)return route.fulfill({status:409,json:{error:'Please retry.'}});
   Object.assign(doc.pages[0].fields[0],{value:payload.value,manuallyConfirmed:true,reviewed:true,userEdited:true});
   doc.version++;
  }
  return route.fulfill({json:doc});
 }
 return route.fulfill({status:404,body:''});
});
try{
 const url=`http://127.0.0.1:${server.httpServer.address().port}/portal?document=edit-test`;
 await page.goto(url);
 await page.getByRole('button',{name:'Edit Patient name',exact:true}).click();
 await page.locator('.edit-field input').fill('CORRECT NAME');
 await page.getByRole('button',{name:'Save and confirm Patient name',exact:true}).click();
 await page.getByText('Please retry. Your edit has been kept.',{exact:true}).waitFor();
 assert.equal(await page.locator('.edit-field input').inputValue(),'CORRECT NAME');
 assert.equal(await page.locator('dialog[open]').count(),0);
 assert.equal(await page.locator('#stat-review').innerText(),'1');
 fail=false;
 await page.getByRole('button',{name:'Save and confirm Patient name',exact:true}).click();
 await page.locator('.edit-field input').waitFor({state:'hidden'});
 assert.equal(await page.locator('#stat-review').innerText(),'0');
 assert.equal(await page.getByRole('button',{name:'Confirm Patient name as correct',exact:true}).count(),0);
 assert.equal(await page.locator('dialog[open]').count(),0);
 assert.equal(patches,2,'one request per tick; no second confirmation request');
 await page.reload();
 await page.locator('#stat-review').waitFor();
 assert.equal(await page.locator('#stat-review').innerText(),'0');
 console.log('PASS tick saves and confirms in one request, failed save retains edit, no extra confirmation, reload keeps confirmation');
}finally{await browser.close();await server.close();}
