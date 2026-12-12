import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage();
const doc={id:'checkbox-test',name:'Synthetic.pdf',status:'complete',version:1,pages:[{number:1,type:'Professional claim',width:600,height:800,fields:[
 {group:'Checkbox selections',label:'Outside laboratory',kind:'checkbox',value:'None selected',options:[{label:'Yes',state:'unselected'},{label:'No',state:'unselected'}]},
 {group:'Checkbox selections',label:'Assignment',kind:'checkbox',value:'',verification:{status:'attention'},options:[{label:'Yes',state:'uncertain'},{label:'No',state:'failed'}]},
 {group:'Patient',label:'Patient name',value:'TEST',ocrComparison:{readings:[{reader:'Tesseract',state:'read',text:'TEST'}]}},
 {group:'Service 2',label:'CPT / HCPCS',value:'',verification:{status:'attention'},ocrComparison:{agreed:false,readings:[{reader:'RapidOCR',state:'read',text:'99214i',normalizedValue:''},{reader:'Tesseract',state:'read',text:'99214',normalizedValue:'99214'}]}},
],serviceLines:[]}]};
await page.route('**/api/**',route=>{
 const path=new URL(route.request().url()).pathname;
 return route.fulfill({json:path==='/api/auth/me'?{user:{role:'member'},localReader:true}:path==='/api/documents/checkbox-test'?doc:{}});
});
try{
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/portal?document=checkbox-test`);
 const fields=page.locator('.edit-field');await fields.first().waitFor();
 assert.equal(await fields.first().getByText('Checkbox detected',{exact:true}).count(),1);
 await fields.first().getByText('Checkbox detection',{exact:true}).click();
 assert.equal(await fields.first().locator('.ocr-readings li').count(),2);
 assert.equal(await fields.first().getByText('Blank',{exact:true}).count(),2);
 assert.equal(await fields.first().getByText('Compare readings',{exact:true}).count(),0);
 assert.equal(await fields.nth(1).evaluate(el=>el.classList.contains('verification-issue')),true);
 await fields.nth(1).getByText('Checkbox detection',{exact:true}).click();
 await fields.nth(1).getByText('Uncertain — check the original',{exact:true}).waitFor();
 await fields.nth(1).getByText('Detection unavailable — check the original',{exact:true}).waitFor();
 assert.equal(await fields.nth(2).getByText('Compare readings',{exact:true}).count(),1);
 assert.equal(await page.locator('.ocr-readings:empty').count(),0);
 assert.equal(await fields.first().getByRole('button',{name:'Check Outside laboratory with AI',exact:true}).count(),1);
 await fields.nth(3).getByText('A reading does not match the expected format. Compare it with the original PDF.',{exact:true}).waitFor();
 assert.equal(await fields.nth(3).getByText('Service line 2',{exact:true}).count(),1);
 await fields.nth(3).getByText('Compare readings',{exact:true}).click();
 assert.equal(await fields.nth(3).locator('mark.reading-difference').innerText(),'i');
 await fields.nth(3).getByText('Not accepted automatically: invalid format or printed label.',{exact:true}).waitFor();
 console.log('PASS review explanations, character difference, row context, checkbox evidence, review status, existing text comparison, AI access, no empty lists');
}finally{await browser.close();await server.close();}
