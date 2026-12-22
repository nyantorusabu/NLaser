import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';
import {parseProject,parseRows,projectText,readNativeModMember,readRustLaserMap,readScratchAudio} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH,template=process.env.RELASER_SCRATCH_TEMPLATE;
const asset='1'.repeat(32)+'.wav';
const part=(title,modSources=[])=>writeNativeMap({
 title,charts:parseRows(['#'+title+'/132/10','*EASY/2','1/1/0/1/2','4/3/23/1.2/null','cam/2/1/abs']),
 embeddedAudio:{0:asset},files:new Map([[asset,wav]]),modSources,
});
for(const engine of ['Chromium','WPE WebKit'])test(engine+' downloads portable and Scratch editor exports in portrait and reports unsupported Mod sources',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:150000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const b=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:390,height:780},reducedMotion:'reduce',hasTouch:true,acceptDownloads:true});
 const address='http://127.0.0.1:'+server.address().port,remote=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',e=>{if(e.type()==='error')t.diagnostic(e.text());});
 await page.route('**/*',r=>{
  const url=r.request().url();if(url.startsWith(address+'/'))return r.continue();
  remote.push(url);
  if(/(?:^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$|^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/\d+\/assets\/[a-z0-9]{32}\.(?:wav|mp3)$)/.test(url))
   return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  return r.abort();
 });
 const btn=name=>page.getByRole('button',{name,exact:true});
 const phase=p=>page.waitForFunction(n=>document.body.dataset.phase===n,p,{polling:40});
 const open=async(title,blob)=>{
  await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
  await btn('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await btn('Manage Package').tap();await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'portable.rlmap',mimeType:'application/octet-stream',buffer:Buffer.from(await blob.arrayBuffer())});
  await phase('songs');
  await btn('EDIT').tap();await btn(title+' EASY 2 Unpackaged').tap();await phase('editor');
 };
 const exportMenu=()=>page.locator('[data-editor-export] summary').tap();
 const getDownload=async name=>{
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),btn(name).tap()]).catch(async e=>{
   t.diagnostic(await page.locator('#chart-editor [role=status]').textContent());throw e;
  });
  return new File([await readFile(await download.path())],download.suggestedFilename());
 };
 const scratchSetup=async()=>{
  await exportMenu();await btn('Scratch (.sb3)').tap();
  if(template){
   await page.locator('[data-export-template] input[type=file]').setInputFiles(template);
   await page.locator('[data-template-rights]').check();
  }
 };
 await open('Portable QA',await part('Portable QA'));
 const expectedCalls=remote.length;
 await exportMenu();
 const native=await getDownload('Ne:Laser (.rlmap)'),packet=await readRustLaserMap(native);
 assert.match(native.name,/\.rlmap$/);
 assert.deepEqual(packet.charts[0].edges,[[0,1]]);assert.equal(packet.charts[0].notes[1].height,23);
 const nativeAudio=await readScratchAudio(native,Object.values(packet.embeddedAudio)[0]);
 const decoded=await page.evaluate(async bytes=>{
  const audio=await new OfflineAudioContext(1,1,48000).decodeAudioData(new Uint8Array(bytes).buffer);
  return {rate:audio.sampleRate,samples:audio.length};
 },[...new Uint8Array(await nativeAudio.arrayBuffer())]);
 assert.deepEqual(decoded,{rate:48000,samples:48000});

 await scratchSetup();
 if(template){
  const sb3=await getDownload('Scratch用に書き出す'),project=JSON.parse(await projectText(sb3)),content=parseProject(project);
  assert.match(sb3.name,/\.sb3$/);assert.deepEqual(content.charts[0].edges,[[0,1]]);
  assert.equal(project.targets.find(v=>v.name==='MUSIC').sounds[0].sampleCount,48000);
  assert.deepEqual(Buffer.from(await (await readScratchAudio(sb3,Object.values(content.embeddedAudio)[0])).arrayBuffer()),wav);
 }
 assert.equal(remote.length,expectedCalls);

 const sourceBytes=new TextEncoder().encode('export const example = true;\r\n');
 await open('Mod QA',await part('Mod QA',[{id:'local',name:'test.ts',language:'hikkaku-ts',bytes:sourceBytes}]));
 const noNewRemote=remote.length;await exportMenu();
 const withMod=await getDownload('Ne:Laser (.rlmap)'),orig=await readRustLaserMap(withMod);
 const member=await readNativeModMember(withMod,orig.nativeMods[0].entry);
 assert.deepEqual(new Uint8Array(await member.arrayBuffer()),sourceBytes);
 assert.equal(orig.nativeMods[0].chartIndex,0);assert.equal(orig.nativeMods[0].language,'hikkaku-ts');
 if(template){
  await scratchSetup();await btn('Scratch用に書き出す').tap();
  await page.getByText('この譜面のModはScratch版に書き出せません。.rlmapで保存してください。').waitFor();
  await phase('editor');
 }
 assert.equal(remote.length,noNewRemote);
 assert.deepEqual(errors,[]);
});
