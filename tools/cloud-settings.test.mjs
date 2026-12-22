import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createCloudSettings,createSettingsTransport,replaceLocalSettings,SETTINGS_ANCHOR} from '../web/cloud-settings.mjs';
const source='rustlaser-offset', other='rustlaser-scroll-speed', oldEdit='rustlaser-editor-style', key='rustlaser-touch-layout', wait=()=>new Promise(r=>setTimeout(r,15));
const memory=(data={})=>{const map=new Map(Object.entries(data));return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
function hub(){let subject=randomUUID();const records=new Map(),calls=[];return {get subject(){return subject},switch(){subject=randomUUID()},calls,async request(m,b){calls.push([m,b]);const v=records.get(subject)??{revision:null,settings:null};if(m==='GET')return {subject,...v};if(subject!==b.expectedSubject||v.revision!==b.expectedRevision)throw Object.assign(Error(),{status:409});const revision=randomUUID();records.set(subject,{revision,settings:b.settings});return {revision}}}}
test('two devices: initial difference does not upload, explicit choice, stale save conflicts and no automatic overwrite on refresh',async()=>{
 const h=hub(),one=memory({[source]:'-25'}),two=memory({[source]:'30'});
 const a=createCloudSettings({storage:one,request:h.request,delay:1}),b=createCloudSettings({storage:two,request:h.request,delay:1});
 await a.refresh(h.subject);assert.equal(a.mode,'choose');a.changed();await wait();assert.equal(h.calls.filter(([m])=>m==='PUT').length,0);
 await a.save();assert.equal(a.mode,'ready');await b.refresh(h.subject);assert.equal(b.mode,'choose');await b.restore();assert.equal(two.getItem(source),'-25');
 one.setItem(source,'-50');a.changed();await wait();assert.equal(a.mode,'ready');
 two.setItem(source,'30');b.changed();await wait();assert.equal(b.mode,'conflict');await b.refresh(h.subject);assert.equal(b.mode,'choose');
 assert.equal((await h.request('GET')).settings[source],'-50');assert.equal(two.getItem(source),'30');
 await b.restore();assert.equal(two.getItem(source),'-50');assert.equal(b.mode,'ready');
 const n=h.calls.length;b.changed();await wait();assert.equal(h.calls.length,n);
 h.switch();const n2=h.calls.filter(([m])=>m==='PUT').length;await b.refresh(h.subject);assert.equal(b.mode,'choose');b.changed();await wait();assert.equal(h.calls.filter(([m])=>m==='PUT').length,n2);
});
test('fetch restricted to exact mount and no cookies or tokens in settings JSON; protected URI is not configurable',async()=>{
 const fake=(origin,pathname)=>({origin,pathname});const host='https://game.nyaitter.jp';
 for(const loc of [fake(host,'/'),fake(host,'/play/013/other'),fake('https://elsewhere.test','/play/013/')])assert.equal(createSettingsTransport({location:loc}),null);
 let seen;const req=createSettingsTransport({location:fake(host,'/play/013/'),fetchImpl:async(u,init)=>{seen=[u,init];return Response.json({revision:'ok'})}});
 await req('GET');const [url,opt]=seen;assert.equal(url,'https://ne-api.nyaitter.jp/api/hub/settings');assert.equal(opt.credentials,'include');assert.equal(opt.cache,'no-store');assert.equal(opt.redirect,'error');assert.equal(opt.body,undefined);await assert.rejects(req('DELETE'),/Unsupported/);
});
test('explicit restore replaces only portable keys; restores exact original values and anchor if final anchor write fails',()=>{
 const ns=randomUUID(),rev=randomUUID(),s=memory({[source]:'10',[other]:'3',[oldEdit]:'ne013',[SETTINGS_ANCHOR]:'before','nelaser-play-record-v1:me':'secret fixture'});
 const before=[...s.map].sort();const set=s.setItem;let fail=true;
 s.setItem=(k,v)=>{if(k===SETTINGS_ANCHOR&&fail){fail=false;throw Error('quota')}set(k,v)};
 assert.throws(()=>replaceLocalSettings(s,{[key]:'dynamic',[source]:'-25'},ns,rev),/quota/);assert.deepEqual([...s.map].sort(),before);
 replaceLocalSettings(s,{[key]:'dynamic',[source]:'-25'},ns,rev);assert.equal(s.getItem(key),'note');assert.equal(s.getItem(other),null);assert.equal(s.getItem(oldEdit),null);assert.equal(s.getItem('nelaser-play-record-v1:me'),'secret fixture');assert.equal(JSON.parse(s.getItem(SETTINGS_ANCHOR)).revision,rev);
});
test('device changes before explicit cloud restore are never overwritten; no upload after logout',async()=>{
 const h=hub(),s=memory({[source]:'1'}),c=createCloudSettings({storage:s,request:h.request,delay:4});
 await c.refresh(h.subject);await c.save();s.setItem(source,'2');await c.refresh(h.subject);assert.equal(c.mode,'choose');
 s.setItem(source,'3');await c.restore();assert.equal(c.mode,'conflict');assert.equal(s.getItem(source),'3');
 await c.refresh(h.subject);await c.save();s.setItem(source,'4');c.changed();c.stop();await wait();assert.equal((await h.request('GET')).settings[source],'3');
});

test('first-note count is opt-in and old cloud profiles do not silently enable it',async()=>{
 const k='nelaser-initial-four-count',h=hub(),a=memory(),b=memory();
 const first=createCloudSettings({storage:a,request:h.request,delay:1}),second=createCloudSettings({storage:b,request:h.request,delay:1});
 await first.refresh(h.subject);assert.equal(a.getItem(k),null);assert.equal(first.mode,'ready');
 a.setItem(k,'1');first.changed();await wait();assert.equal((await h.request('GET')).settings[k],'1');
 await second.refresh(h.subject);assert.equal(second.mode,'choose');await second.restore();assert.equal(b.getItem(k),'1');
 const {revision}=await h.request('GET');await h.request('PUT',{expectedRevision:revision,expectedSubject:h.subject,settings:{'rustlaser-offset':'0'}});
 await second.refresh(h.subject);assert.equal(b.getItem(k),'1');await second.restore();assert.equal(b.getItem(k),null);
});

test('versioned game negotiates the extended settings representation on GET and PUT without a custom CORS header',async()=>{const seen=[];const transport=createSettingsTransport({location:{origin:'https://game.nyaitter.jp',pathname:'/play/013/'},fetchImpl:async(url,o)=>{seen.push(o);return new Response('{}')}});await transport('GET');await transport('PUT',{});for(const v of seen)assert.equal(v.headers.accept,'application/vnd.ne.settings.v2+json');});
test('after explicitly choosing a new device default OFF instead of cloud ON, a refresh needs no repeated choice or extra PUT',async()=>{
 const h=hub(),one=memory(),k='nelaser-initial-four-count';await h.request('PUT',{expectedRevision:null,expectedSubject:h.subject,settings:{[k]:'1'}});
 const app=createCloudSettings({storage:one,request:h.request,delay:1});await app.refresh(h.subject);assert.equal(app.mode,'choose');await app.save();assert.equal(app.mode,'ready');const cloud=await h.request('GET');assert.equal(cloud.settings[k],'0');const writes=h.calls.filter(([m])=>m==='PUT').length;await app.refresh(h.subject);assert.equal(app.mode,'ready');app.changed();await wait();assert.equal(h.calls.filter(([m])=>m==='PUT').length,writes);
});
