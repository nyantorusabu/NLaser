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

async function openApp(t,{viewport={width:480,height:360},hasTouch=true,screenMode='scratch'}={}){
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport,hasTouch,reducedMotion:'reduce',deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**',route=>route.abort());
 // Registered later so the provider approval page wins over the generic abort.
 await page.route('https://provider.test/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Provider</title>ok'}));
 await page.addInitScript(mode=>localStorage.setItem('rustlaser-screen-mode',mode),screenMode);
 const appUrl='http://127.0.0.1:'+server.address().port;
 return {packed,page,errors,appUrl};
}

const phase=page=>page.evaluate(()=>document.body.dataset.phase);
const waitPhase=(page,value)=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:25,timeout:15000});
const waitReady=page=>page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
const waitStatus=(page,needle)=>page.waitForFunction(text=>document.querySelector('#account-status').textContent.includes(text),needle,{polling:25,timeout:10000});
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
const buttonHidden=(page,id)=>page.locator('#'+id).evaluate(el=>el.hidden);
const statusText=page=>page.locator('#account-status').textContent();
const pixel=(page,selector,x,y)=>page.evaluate(([selector,x,y])=>{
 const c=document.querySelector(selector);
 return [...c.getContext('2d').getImageData(x,y,1,1).data];
},[selector,x,y]);
const countColor=(page,selector,rgb,x0,y0,w,h)=>page.evaluate(([selector,rgb,x0,y0,w,h])=>{
 const c=document.querySelector(selector),d=c.getContext('2d').getImageData(x0,y0,w,h).data;
 let n=0;
 for(let i=0;i<d.length;i+=4)if(d[i]===rgb[0]&&d[i+1]===rgb[1]&&d[i+2]===rgb[2])n++;
 return n;
},[selector,rgb,x0,y0,w,h]);
const LIGHT=[170,204,255,255],ACTIVE=[102,102,255,255];
const openAccountFromTitle=async page=>{
 await page.locator('#title-account').click();
 await waitPhase(page,'account');
};
const enterSongs=async page=>{
 await page.locator('#start').click();
 await waitPhase(page,'packs');
 await page.getByRole('button',{name:'Re:LASER',exact:true}).click();
 await waitPhase(page,'songs');
};

test('Chromium keeps the packaged account unavailable while the Canvas Account screen and its Title/Picker/Settings entries leave local play intact',
 {skip:!deps,timeout:90_000},async t=>{
 const {packed,page,errors,appUrl}=await openApp(t);
 // The packaged Worker has no host configuration, registration or secret.
 const session=await packed.fetch(new Request(origin+base+'/session'));
 assert.equal(session.status,200);
 assert.equal(session.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await session.json(),{available:false,linked:false});
 const start=await packed.fetch(new Request(origin+base+'/start',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}));
 assert.equal(start.status,503);
 const index=await packed.fetch(new Request(origin+'/'));
 assert.equal(index.status,200);
 const html=await index.text();
 assert.ok(html.includes('id="account-stage"'));
 assert.equal(html.includes('createNyaitterAccountLink'),false,'Worker source is not served as an asset');
 const source=await packed.fetch(new Request(origin+'/nyaitter-account-link.mjs'));
 assert.equal(source.status,404);

 await page.goto(appUrl);await waitReady(page);await page.waitForTimeout(250);
 // Title entry is drawn on the title Canvas (bottom-right light-blue capsule).
 assert.deepEqual(await pixel(page,'#title-canvas',450,328),LIGHT);
 assert.equal(await page.getByRole('button',{name:'Nyaitterアカウント'}).count(),1);
 await openAccountFromTitle(page);
 await waitStatus(page,'アカウント連携は未構成です');await settle(page);
 assert.equal(await phase(page),'account');
 assert.equal(await buttonHidden(page,'account-link'),true);
 assert.equal(await buttonHidden(page,'account-unlink'),true);
 // Canvas scene: picker-style light-blue header, white stage, light-blue state
 // capsule with white NOT CONFIGURED pixel label, and the info card.
 assert.deepEqual(await pixel(page,'#account-canvas',10,10),LIGHT);
 assert.deepEqual(await pixel(page,'#account-canvas',10,300),[255,255,255,255]);
 assert.deepEqual(await pixel(page,'#account-canvas',400,115),LIGHT);
 assert.ok(await countColor(page,'#account-canvas',[255,255,255],70,110,270,48)>50);
 assert.deepEqual(await pixel(page,'#account-canvas',60,200),[242,247,255,255]);
 // No visible generic HTML controls: only the Canvas draws.
 assert.equal(await page.locator('#account-stage button').evaluateAll(els=>els.every(el=>getComputedStyle(el).opacity==='0')),true);
 // Escape returns to the title; the screen stays usable.
 await page.keyboard.press('Escape');await waitPhase(page,'title');
 assert.equal(await page.locator('#title-account').evaluate(el=>el.hidden),false);
 // Local play flows still work with no account configured.
 await enterSongs(page);
 assert.ok(await countColor(page,'#picker-canvas',[170,204,255],20,64,50,20)>20,'picker Account capsule is painted on the picker Canvas');
 await settle(page);
 await page.locator('#picker-account').click();await waitPhase(page,'account');
 await waitStatus(page,'アカウント連携は未構成です');await settle(page);
 await page.keyboard.press('Escape');await waitPhase(page,'songs');
 // Settings entry: the extra Account tab keeps the original tab state.
 await page.locator('#picker-settings').click();await waitPhase(page,'settings');await settle(page);
 assert.equal(await page.locator('#settings-account').getAttribute('aria-pressed'),null);
 await page.locator('#settings-account').click();await waitPhase(page,'account');
 await waitStatus(page,'アカウント連携は未構成です');await settle(page);
 await page.keyboard.press('Escape');await waitPhase(page,'settings');
 assert.equal(await page.locator('#settings-screen').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#settings-account').getAttribute('aria-pressed'),null);
 await page.locator('#settings-close').click();await waitPhase(page,'songs');
 assert.deepEqual(errors,[]);
});

test('Chromium Account screen renders unlinked/linked states, starts PKCE link, unlinks, and never trusts the URL hint',{skip:!deps,timeout:120_000},async t=>{
 const {page,errors,appUrl}=await openApp(t);
 let apiState={available:true,linked:false};
 const failures={},requests=[];
 let startReply={authorizationUrl:goodAuthUrl};
 await page.route('**/api/account/nyaitter/**',async route=>{
  const req=route.request(),action=new URL(req.url()).pathname.split('/').pop();
  requests.push({action,method:req.method(),postData:req.postData(),contentType:req.headers()['content-type']});
  const failure=failures[action];
  if(failure)return route.fulfill({status:failure===404?404:500,contentType:'text/plain',body:'failed'});
  if(action==='session')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(apiState)});
  if(action==='start')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(startReply)});
  if(action==='unlink'){apiState={available:true,linked:false};return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(apiState)});}
  return route.fulfill({status:404,contentType:'text/plain',body:'missing'});
 });
 await page.goto(appUrl);await waitReady(page);
 await enterSongs(page);
 await page.locator('#picker-account').click();await waitPhase(page,'account');
 await waitStatus(page,'Nyaitterアカウントは未連携です');await settle(page);
 assert.equal(await buttonHidden(page,'account-link'),false);
 assert.equal(await buttonHidden(page,'account-unlink'),true);
 // Idle capsule is light blue; hovering the invisible native button redraws it active and shifted.
 assert.deepEqual(await pixel(page,'#account-canvas',400,306),LIGHT);
 const linkBox=await page.locator('#account-link').boundingBox();
 await page.mouse.move(linkBox.x+linkBox.width/2,linkBox.y+linkBox.height/2);
 await page.waitForFunction(()=>{const c=document.querySelector('#account-canvas');const d=c.getContext('2d').getImageData(392,306,1,1).data;return d[0]===102&&d[1]===102&&d[2]===255;},null,{polling:25,timeout:3000});
 assert.deepEqual(await pixel(page,'#account-canvas',392,306),ACTIVE);
 // Keyboard arrow focus reaches the action button.
 await page.locator('#account-back').focus();
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'account-link');
 // Activating LINK posts same-origin JSON and navigates to the validated authorization URL.
 await page.keyboard.press('Enter');
 await page.waitForURL(url=>url.href===goodAuthUrl,{timeout:10000});
 await page.waitForFunction(()=>document.title==='Provider',null,{polling:25,timeout:5000});
 const startRequest=requests.filter(r=>r.action==='start').at(-1);
 assert.deepEqual(startRequest,{action:'start',method:'POST',postData:'{}',contentType:'application/json'});
 assert.equal(requests.some(r=>r.action==='session'&&r.method==='GET'),true);

 // Return URL: session is the only proof, the hint is consumed and the page auto-opens Account.
 apiState={available:true,linked:true,profile};
 await page.goto(appUrl+'/?debug=open&nyaitter-link=linked#keep');await waitPhase(page,'account');
 await waitStatus(page,'Nyaitterと連携済み: Fixture player (sample#0314)');await settle(page);
 const linkedStatus=await statusText(page);
 assert.ok(linkedStatus.includes('連携が完了しました'));
 assert.equal(page.url(),appUrl+'/?debug=open#keep');
 assert.equal(await buttonHidden(page,'account-link'),true);
 assert.equal(await buttonHidden(page,'account-unlink'),false);
 // Canvas shows the vivid LINKED state capsule, ink profile name in the info card and the light UNLINK capsule.
 assert.ok(await countColor(page,'#account-canvas',[102,102,255],48,107,384,54)>500);
 assert.deepEqual(await pixel(page,'#account-canvas',400,115),ACTIVE);
 assert.ok(await countColor(page,'#account-canvas',[37,50,77],48,172,384,116)>50);
 assert.deepEqual(await pixel(page,'#account-canvas',400,306),LIGHT);
 // Unlink calls POST /unlink and returns the session-backed unlinked view.
 await page.locator('#account-unlink').click();
 await waitStatus(page,'Nyaitterアカウントは未連携です');await settle(page);
 assert.equal(await buttonHidden(page,'account-link'),false);
 assert.equal(await buttonHidden(page,'account-unlink'),true);
 const unlinkRequest=requests.filter(r=>r.action==='unlink').at(-1);
 assert.deepEqual(unlinkRequest,{action:'unlink',method:'POST',postData:'{}',contentType:'application/json'});
 // No credential or Nyaitter token is kept in browser storage.
 const stored=await page.evaluate(()=>Object.keys(localStorage).filter(k=>/nyaitter|token|account/i.test(k)));
 assert.deepEqual(stored,[]);
 assert.equal(await page.evaluate(()=>document.cookie),'');

 // A redirect hint alone is never linked proof, even when the URL says linked.
 apiState={available:true,linked:false};
 await page.goto(appUrl+'/?nyaitter-link=linked');await waitPhase(page,'account');
 await waitStatus(page,'連携状態を確認できませんでした');await settle(page);
 const hintStatus=await statusText(page);
 assert.ok(hintStatus.includes('Nyaitterアカウントは未連携です'));
 assert.equal(await buttonHidden(page,'account-link'),false);
 assert.equal(await buttonHidden(page,'account-unlink'),true);
 assert.equal(page.url(),appUrl+'/');
 for(const [outcome,text] of [['denied','連携がキャンセルされました'],['failed','連携に失敗しました']]){
  await page.goto(appUrl+'/?nyaitter-link='+outcome);await waitPhase(page,'account');
  await waitStatus(page,text);await settle(page);
  assert.ok((await statusText(page)).includes('Nyaitterアカウントは未連携です'));
  assert.equal(page.url(),appUrl+'/');
 }

 // 404 session is genuinely unavailable; a failed request is an error view with no fake buttons.
 await page.goto(appUrl);await waitReady(page);failures.session=404;
 await openAccountFromTitle(page);await waitStatus(page,'アカウント連携は未構成です');await settle(page);
 assert.equal(await buttonHidden(page,'account-link'),true);
 await page.keyboard.press('Escape');await waitPhase(page,'title');
 failures.session=500;
 await openAccountFromTitle(page);await waitStatus(page,'アカウント情報を取得できませんでした');await settle(page);
 assert.equal(await buttonHidden(page,'account-link'),true);
 assert.equal(await buttonHidden(page,'account-unlink'),true);
 assert.deepEqual(await pixel(page,'#account-canvas',400,115),LIGHT);
 assert.ok(await countColor(page,'#account-canvas',[255,255,255],70,110,270,48)>50);
 await page.keyboard.press('Escape');await waitPhase(page,'title');
 // An unsafe authorization URL is rejected by the browser client before navigation.
 failures.session=0;apiState={available:true,linked:false};startReply={authorizationUrl:'javascript:alert(1)'};
 await openAccountFromTitle(page);await waitStatus(page,'Nyaitterアカウントは未連携です');await settle(page);
 await page.locator('#account-link').click();
 await waitStatus(page,'連携を開始できませんでした');
 assert.equal(await phase(page),'account');
 assert.equal(page.url(),appUrl+'/');
 await page.keyboard.press('Escape');await waitPhase(page,'title');
 // Settings entry returns to the same settings tab.
 startReply={authorizationUrl:goodAuthUrl};apiState={available:true,linked:true,profile};
 await page.locator('#start').click();await waitPhase(page,'packs');
 await page.getByRole('button',{name:'Re:LASER',exact:true}).click();await waitPhase(page,'songs');
 await page.locator('#picker-settings').click();await waitPhase(page,'settings');await settle(page);
 await page.locator('#settings-account').click();await waitPhase(page,'account');
 await waitStatus(page,'Nyaitterと連携済み: Fixture player (sample#0314)');await settle(page);
 await page.keyboard.press('Escape');await waitPhase(page,'settings');
 assert.equal(await page.locator('#settings-screen').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#account-stage').isHidden(),true);
 assert.deepEqual(errors,[]);
});

test('Chromium native mobile viewport keeps the Title entry and Account actions on-screen',{skip:!deps,timeout:90_000},async t=>{
 const {page,errors,appUrl}=await openApp(t,{viewport:{width:412,height:915},screenMode:'native'});
 let apiState={available:true,linked:true,profile};
 await page.route('**/api/account/nyaitter/**',route=>{
  const action=new URL(route.request().url()).pathname.split('/').pop();
  if(action==='unlink')apiState={available:true,linked:false};
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(apiState)});
 });
 await page.goto(appUrl);await waitReady(page);await page.waitForTimeout(250);
 const titleBox=await page.locator('#title-account').boundingBox();
 assert.ok(titleBox.x>=0&&titleBox.y>=0&&titleBox.x+titleBox.width<=412&&titleBox.y+titleBox.height<=915,
  'title Account hit region inside the mobile viewport');
 assert.ok(titleBox.width>=44&&titleBox.height>=44,'title Account touch target at least 44 CSS px');
 await page.locator('#title-account').tap();await waitPhase(page,'account');
 await waitStatus(page,'Nyaitterと連携済み: Fixture player (sample#0314)');await settle(page);
 const backBox=await page.locator('#account-back').boundingBox();
 const unlinkBox=await page.locator('#account-unlink').boundingBox();
 for(const box of [backBox,unlinkBox]){
  assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=412&&box.y+box.height<=915,'account control inside the mobile viewport');
  assert.ok(box.width>=44&&box.height>=44,'account touch target at least 44 CSS px');
 }
 // Canvas header and capsule scale to the native stage.
 assert.deepEqual(await pixel(page,'#account-canvas',10,10),LIGHT);
 const capsule=await page.evaluate(async()=>{
  const m=await import('/account-stage.mjs');
  const c=document.querySelector('#account-canvas');
  const L=m.accountLayout(c.clientWidth,c.clientHeight,document.body.dataset.screenMode);
  const k=c.width/L.width;
  return {x:Math.round(360*k),y:Math.round((L.action.y-14)*k)};
 });
 assert.deepEqual(await pixel(page,'#account-canvas',capsule.x,capsule.y),LIGHT);
 await page.locator('#account-unlink').tap();
 await waitStatus(page,'Nyaitterアカウントは未連携です');await settle(page);
 assert.equal(await buttonHidden(page,'account-link'),false);
 await page.locator('#account-back').tap();await waitPhase(page,'title');
 assert.deepEqual(errors,[]);
});
