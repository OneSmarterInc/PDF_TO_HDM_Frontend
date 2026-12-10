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
 browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
 for (const width of [1280,390]) {
  const context = await browser.newContext({viewport:{width,height:900}});
  const page = await context.newPage();
  let calls = 0;
  let mode = 'server-error';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
   const path = new URL(route.request().url()).pathname;
   if (path === '/api/auth/logout') {
    calls++;
    assert.equal(route.request().headers()['x-csrf-token'],'synthetic-csrf');
    if (mode === 'network-error') return route.abort('failed');
    return route.fulfill({status:mode === 'success' ? 200 : 503, json:mode === 'success' ? {ok:true} : {error:'Unavailable'}});
   }
   if (path === '/api/auth/me') return route.fulfill({json:{csrf:'synthetic-csrf',user:{id:'synthetic-user',full_name:'Synthetic QA',role:'user',must_change_password:false}}});
   return route.fulfill({json:{}});
  });
  const response = await page.goto(origin+'/change-password');
  assert.equal(response.headers()['x-content-type-options'],'nosniff');
  assert.equal(response.headers()['x-frame-options'],'SAMEORIGIN');
  await page.evaluate(() => sessionStorage.setItem('documentId','preserve-on-failure'));
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(calls,0);
  for (const failure of ['server-error','network-error']) {
   mode = failure;
   await page.getByRole('button',{name:calls ? 'Retry sign out' : 'Sign out',exact:true}).click();
   await page.locator('.portal-confirm').getByRole('button',{name:'Sign out',exact:true}).click();
   await page.locator('.drawer-account [role="alert"]').waitFor();
   assert.match(await page.locator('.drawer-account [role="alert"]').innerText(),/Could not confirm sign-out/);
   assert.equal(new URL(page.url()).pathname,'/change-password');
   assert.equal(await page.evaluate(() => sessionStorage.getItem('documentId')),'preserve-on-failure');
   assert.equal(await page.getByRole('button',{name:'Retry sign out'}).isEnabled(),true);
  }
  await mkdir('tmp/logout-fix',{recursive:true});
  await page.screenshot({path:`tmp/logout-fix/error-${width}.png`});
  // Verify the real CSP allows the configured API host, but rejects an unrelated host.
  await page.route('https://p2dbackend.onesmarter.com/probe', route => route.fulfill({headers:{'access-control-allow-origin':'*'},body:'allowed'}));
  assert.equal(await page.evaluate(async () => (await fetch('https://p2dbackend.onesmarter.com/probe')).text()),'allowed');
  assert.equal(await page.evaluate(async () => {try { await fetch('https://example.invalid/probe'); return false; } catch { return true; }}),true);
  mode = 'success';
  await page.getByRole('button',{name:'Retry sign out'}).click();
  await page.locator('.portal-confirm').getByRole('button',{name:'Sign out',exact:true}).click();
  await page.waitForURL('**/login');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('documentId')),null);
  assert.equal(calls,3);
  assert.deepEqual(errors,[]);
  console.log(`PASS ${width}px: cancel, HTTP/network failure, retry, session preservation/cleanup, CSP`);
  await context.close();
 }
} finally {
 await browser?.close();
 await new Promise(done => server.close(done));
}
