import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' keeps extras in Options and imports only from the pack catalogue',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:150_000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):
  await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const address='http://127.0.0.1:'+server.address().port;
 const page=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,reducedMotion:'reduce'});
 const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(address+'/')?route.continue():route.abort());
 const root=page.locator('#settings');
 const button=name=>page.getByRole('button',{name,exact:true});
 const phase=value=>page.waitForFunction(p=>document.body.dataset.phase===p,value,{timeout:10000,polling:25});
 const openFromSongs=async()=>{
  await page.waitForFunction(()=>!document.getElementById('start').disabled,null,{polling:25});
  await button('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await button('Re:LASER').tap();await phase('songs');
  assert.equal(await button('NYADDON').count(),0);
  assert.equal(await page.locator('#picker-nyaddon').count(),0);
  await button('設定').tap();await phase('settings');
 };
 const pressed=async(name,value)=>assert.equal(await button(name).getAttribute('aria-pressed'),String(value));
 const oldTheme=JSON.stringify({rows:[{id:'old',kind:'rustlaser-theme',version:1,name:'Prior theme',
  accent:'#ddaa11',field:'#113355'}],active:'old'});
 await page.goto(address);
 await page.evaluate(raw=>localStorage.setItem('rustlaser-nyaddon-themes',raw),oldTheme);
 await page.reload();await openFromSongs();
 const touchPanel=root.locator('#settings-touch-panel');
 for(const [w,h,mode] of [[390,780,'native'],[860,410,'full'],[300,640,'scratch']]){
  await page.setViewportSize({width:w,height:h});
  await button('画面').tap();
  await root.locator('#option-mode-'+mode).tap();
  await button('タッチ').tap();
  await touchPanel.waitFor();
  for(const [value,modeName] of [['fixed','固定'],['equal','等幅固定'],['dynamic','動的']]){
   await button(modeName).tap();
   await pressed(modeName,true);
   assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-touch-layout')),value);
   assert.equal(await page.locator('body').getAttribute('data-phase'),'settings');
   await page.waitForFunction(value=>{
    const target=document.getElementById('option-touch-'+value),canvas=document.getElementById('settings-canvas');
    const r=target.getBoundingClientRect(),b=canvas.getBoundingClientRect();
    const x=(r.right-b.left-28)*canvas.width/b.width,y=(r.top-b.top+r.height/2)*canvas.height/b.height;
    const [red,green,blue,alpha]=canvas.getContext('2d').getImageData(Math.floor(x),Math.floor(y),1,1).data;
    return red===102&&green===102&&blue===255&&alpha===255;
   },value,{polling:25});
  }
 }
 await button('タップ操作').tap();await pressed('タップ操作',false);
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-touch-enabled')),'0');
 assert.equal(await button('動的').getAttribute('aria-description'),
  'カメラに合わせて調整します。高度な譜面では叩けないノートがあるかもしれません');
 await page.setViewportSize({width:390,height:780});
 await button('画面').tap();await root.locator('#option-mode-native').tap();
 const checkNoTheme=async()=>{
  await button('音源').tap();
  assert.equal(await root.locator('#addon,#settings-themes').count(),0);
  assert.equal(await root.getByText(/テーマ|Prior theme/).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--accent')),'');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-nyaddon-themes')),oldTheme);
 };
 await checkNoTheme();
 await button('閉じる').tap();await phase('songs');
 assert.equal(await button('設定').evaluate(el=>el===document.activeElement),true);
 await page.reload();await openFromSongs();
 await button('タッチ').tap();await pressed('タップ操作',false);await pressed('動的',true);
 await checkNoTheme();
 await button('閉じる').tap();await phase('songs');
 await button('Package一覧に戻る').tap();await phase('packs');
 await button('Manage Package').tap();await phase('nyaddon');
 await page.getByRole('heading',{name:'Manage Package'}).waitFor();
 assert.equal(await button('ScratchプロジェクトURL').isVisible(),true);
 assert.deepEqual(failures,[]);
});
