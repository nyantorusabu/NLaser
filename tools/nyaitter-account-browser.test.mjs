import {wav} from './scratch-audio-fixture.mjs';
import {tapTitleStart} from './canvas-title-fixture.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS;
const origin='https://ne-laser.test';
const base='/api/account/nyaitter';
const goodAuthUrl='https://provider.test/#nyaitter-auth?request_id=req_'+'a'.repeat(48);
const profile={id:314,name:'Fixture player',handle:'sample#0314'};

async function openApp(t,{viewport={width:480,height:360},hasTouch=true,screenMode='scratch',engine='Chromium'}={}){
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:process.env.RELASER_WEBKIT_PATH});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport,hasTouch,reducedMotion:'reduce',deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);t.diagnostic(e.message);});
 page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
 const appUrl='http://127.0.0.1:'+server.address().port;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===appUrl)return route.continue();
  if(url.hostname==='assets.scratch.mit.edu')
   return route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  if(url.hostname==='provider.test')
   return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Provider</title>ok'});
  return route.abort();
 });
 await page.addInitScript(mode=>{try{localStorage.setItem('rustlaser-screen-mode',mode);}catch{}},screenMode);
 return {packed,page,errors,appUrl};
}

const phase=page=>page.evaluate(()=>document.body.dataset.phase);
const waitPhase=(page,value)=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:25,timeout:15000});
const waitReady=page=>page.waitForFunction(()=>document.body.dataset.titleReady==='true',null,{polling:25,timeout:20000});
const waitStatus=(page,needle)=>page.waitForFunction(text=>document.querySelector('#account-status').textContent.includes(text),needle,{polling:25,timeout:10000});
const accountTab=page=>page.locator('#settings-account');
const openTab=async page=>{
 await page.locator('#picker-settings').tap();await waitPhase(page,'settings');
 await accountTab(page).tap();
 assert.equal(await accountTab(page).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#settings-account-panel').isVisible(),true);
};
const enterSongs=async page=>{
 await tapTitleStart(page);await waitPhase(page,'packs');
 await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();await waitPhase(page,'songs');
};
function absentShortcuts(page){
 return page.locator('#picker-account,#title-account,#account-stage').count();
}
for(const engine of ['Chromium','WPE WebKit'])test(engine+' keeps Account in the shared settings while link, return and unlink still work',
 {skip:!deps||engine==='WPE WebKit'&&!process.env.RELASER_WEBKIT_PATH,timeout:90000},async t=>{
 const {packed,page,errors,appUrl}=await openApp(t,{viewport:{width:412,height:915},screenMode:'native',engine});
 const session=await packed.fetch(new Request(origin+base+'/session'));
 assert.equal(session.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await session.json(),{available:false,linked:false});
 await page.goto(appUrl);await waitReady(page);
 assert.equal(await absentShortcuts(page),0);
 await enterSongs(page);await openTab(page);
 await waitStatus(page,'未構成');
 assert.equal(await page.locator('#account-link').isVisible(),false);
 assert.equal(await page.locator('#account-unlink').isVisible(),false);
 await page.locator('#settings-display').tap();
 assert.equal(await accountTab(page).getAttribute('aria-pressed'),'false');
 assert.equal(await page.locator('#settings-account-panel').isVisible(),false);
 await page.locator('#settings-close').tap();await waitPhase(page,'songs');
 const apiCalls=[];
 let signedIn=false,invalidUrl=false,sessionError=false;
 await page.route('**/api/account/nyaitter/**',async route=>{
  const end=new URL(route.request().url()).pathname.split('/').at(-1);
  apiCalls.push(end);
  if(end==='start')return route.fulfill({json:{authorizationUrl:invalidUrl?'http://provider.test/invalid':goodAuthUrl}});
  if(end==='session'&&sessionError)return route.fulfill({status:503,json:{error:'fixture'}});
  if(end==='unlink')signedIn=false;
  return route.fulfill({json:signedIn?{available:true,linked:true,profile}:{available:true,linked:false}});
 });
 await openTab(page);await waitStatus(page,'未連携');
 const b=await page.locator('#account-link').boundingBox();
 assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=412&&b.y+b.height<=915&&b.height>=44,JSON.stringify(b));
 await page.locator('#account-link').tap();
 await page.waitForURL('https://provider.test/**');
 assert.match(page.url(),/#nyaitter-auth\?request_id=/);
 signedIn=true;
 await page.goto(appUrl+'/?nyaitter-link=linked#keep');await waitPhase(page,'settings');
 assert.equal(await accountTab(page).getAttribute('aria-pressed'),'true');
 await waitStatus(page,'Fixture player');
 assert.ok(!page.url().includes('nyaitter-link'));
 assert.ok(page.url().endsWith('#keep'));
 await page.locator('#account-unlink').tap();await waitStatus(page,'未連携');
 assert.ok(apiCalls.includes('start')&&apiCalls.includes('unlink'));
 assert.equal(await page.locator('#account-link').isVisible(),true);
 await page.locator('#settings-close').tap();await waitPhase(page,'title');
 assert.equal(await absentShortcuts(page),0);
 await page.goto(appUrl+'/?nyaitter-link=linked');await waitPhase(page,'settings');
 await waitStatus(page,'連携状態を確認できませんでした');
 invalidUrl=true;
 await page.locator('#account-link').tap();await waitStatus(page,'連携を開始できませんでした');
 assert.equal(new URL(page.url()).origin,appUrl);
 sessionError=true;
 await page.locator('#settings-display').tap();await accountTab(page).tap();
 await waitStatus(page,'アカウント情報を取得できませんでした');
 assert.equal(await page.locator('#account-link').isVisible(),false);
 assert.deepEqual(errors,[]);
});
