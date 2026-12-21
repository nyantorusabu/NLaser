import {versionOk,versionsView,itemFilePath} from './versions.mjs';
import {linkedBoards} from './catalog-boards.mjs';
import {nodenoteActions,youtubeInput} from './nodenote-playback.mjs';
import {boardOverview,differences} from './overview.mjs';
import {CATALOG,SESSION,BOARDS,formats,sources,fmt,timeCode,seg,boardId,itemId,subId,query,ApiError,read,errorText,route} from './ui-api.mjs';
import {createScoreboardClient} from './scoreboard-client.mjs';
const boardReader=createScoreboardClient();
const root=document.querySelector('#view'),main=document.querySelector('#main'),$=(s,r=root)=>r.querySelector(s);
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={back:'<path d="M15 5 8 12l7 7"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m14.6 14.6 5 5"/>',plus:'<path d="M12 5v14M5 12h14"/>',down:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icons[k]+'</svg>';
const tabTitle=t=>({scores:'スコア・リプレイ',maps:'創作譜面',plugins:'Plugin'})[t];
const appRoute=(p,args={})=>query('#/'+p,args);
const nameOf=k=>k==='map'?'譜面':'Plugin';
const back=(to,label)=>'<a class="back" href="'+E(to)+'">'+icon('back')+E(label)+'</a>';
const label=(s,klass='')=>'<span class="badge '+klass+'">'+E(s)+'</span>';
const heroArt='<svg class="hero-art" viewBox="0 0 260 140" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><g fill="none" stroke="#b6bee8" stroke-width="1.5" transform="skewX(-20)"><path d="M19-5v159m49-159v159m49-159v159m49-159v159m49-159v159m49-159v159"/></g><g fill="none" stroke="currentColor" stroke-width="6"><path d="m44 132 28-70h67l17-42h53"/><path d="M163 142l15-39h57l39-96" opacity=".35"/></g><g fill="#fff" stroke="currentColor" stroke-width="3.5"><path d="M53 59h38l-3 7H50zm86-43h40l-4 8h-39zm18 84h40l-4 8h-39z"/></g></svg>';
const hero=(en,title,description)=>'<header class="hero"><div class="hero-txt"><div class="smallcaps">'+E(en)+'</div><h1>'+E(title)+'</h1><p>'+E(description)+'</p></div>'+heroArt+'</header>';
let ctrl,routeNr=0,dispose=()=>{},knownBoards=new Map(),lastCatalog={maps:'#/maps',plugins:'#/plugins'};
function start(){++routeNr;ctrl?.abort();ctrl=new AbortController();dispose();dispose=()=>{};return {n:routeNr,signal:ctrl.signal};}
function state(box,t,d,kind='',retry){box.setAttribute('aria-busy',kind==='loading'?'true':'false');box.innerHTML='<div role="status" class="statusbox '+kind+'"><strong>'+E(t)+'</strong><p>'+E(d)+'</p>'+(retry?'<button type="button" class="btn">再試行</button>':'')+'</div>';if(retry)box.querySelector('button').onclick=retry;}
function fail(box,e,retry){if(e?.name!=='AbortError')state(box,...errorText(e),'failure',retry);}
function busy(box){state(box,'読み込み中…','サーバーに問い合わせています。','loading');}
function valid(condition){if(!condition)throw new ApiError(502,'BAD_RESPONSE');}
const scoreNumber=n=>Number.isFinite(n)?fmt(n):'—';const just=n=>Number.isFinite(n)?n.toFixed(2)+'%':'—';
function rating(r){return Number.isInteger(r?.count)&&r.count>0&&Number.isFinite(r.average)?r.average.toFixed(1)+' / 5（'+fmt(r.count)+'件）':'評価なし';}
function formatLabel(f){return (sources[f]??'その他')+' · .'+f;}
function badges(x){return '<div class="badges">'+label(formatLabel(x.format),'cool')+label(x.version)+'</div>';}
function catalogCard(x,k,tab){valid(x&&itemId(x.id)&&x.kind===k&&formats[k].includes(x.format)&&x.status==='published');return '<a class="card" href="#/'+tab+'/item/'+seg(x.id)+'">'+badges(x)+'<strong>'+E(x.title)+'</strong><span class="meta">'+E(x.author)+' ・ '+E(rating(x.rating))+'</span></a>';}
function boardCard(b){valid(b&&boardId(b.rankedChartId));const overview=boardOverview(b.overview,b),id=b.rankedChartId;knownBoards.set(id,{overview});return '<a class="card" href="#/scores/board/'+seg(id)+'"><div class="badges">'+(overview.difficulty?label(overview.difficulty):'')+'</div><strong>'+E(overview.title||id)+'</strong><span class="meta">'+E(overview.author?'譜面作者：'+overview.author:'スコアを見る')+'</span></a>';}
function differenceBlock(raw,base){const rows=differences(raw,base);return rows.length?'<details class="overview-diff"><summary>この記録の譜面表記</summary><dl class="facts">'+rows.map(({label,value})=>'<dt>'+E(label)+'</dt><dd>'+E(value)+'</dd>').join('')+'</dl></details>':'';}
function setBoardHeading(id,value,fromReplay=false){const old=knownBoards.get(id)?.overview||{},m=boardOverview(value,old);knownBoards.set(id,{overview:m});const h=$('.hero h1'),p=$('.hero p');if(h&&!fromReplay)h.textContent=m.title||id;if(p)p.textContent=[fromReplay?(m.title||id):'',m.difficulty,m.author?'譜面作者：'+m.author:''].filter(Boolean).join(' ・ ')||'この譜面の公開スコア';}
function entryRow(b,id){valid(b?.rankedChartId===id&&subId(b.submissionId)&&Number.isFinite(b.score));return '<article class="entry"><span class="position" aria-label="表示順">'+(Number.isInteger(b.position)?E(b.position):'·')+'</span><div><div class="inline"><span class="amount">'+scoreNumber(b.score)+'</span>'+label(b.rank)+'</div><p class="quiet">'+(b.publicPlayer?E(b.publicPlayer)+' ・ ':'')+'Just '+just(b.justPercent)+'</p>'+differenceBlock(b.overviewDifferences,knownBoards.get(id)?.overview)+'</div><a class="rowlink" href="#/scores/board/'+seg(id)+'/'+seg(b.submissionId)+'">リプレイ</a></article>';}
async function pages(c,{key,box,fetchAt,row,nextKey,buttonLabel='さらに表示',empty,css='cards',first=null}){
 let token=first,items=0,busyFlag=false;const seenTokens=new Set();
 async function load(){if(busyFlag||c.n!==routeNr)return;busyFlag=true;
 if(!items)busy(box);else{const old=box.querySelector('.next');if(old){old.disabled=true;old.textContent='読み込み中…';}box.querySelector('.page-error')?.remove();}
 try{const res=await fetchAt(token);if(c.n!==routeNr)return;valid(Array.isArray(res[key])&&res[key].length<=50);
 const chunk=res[key].map(row).join(''),next=res[nextKey];valid(next===null||((typeof next==='string'&&next.length>0&&next.length<=512)||(Number.isSafeInteger(next)&&next>=0)));if(next!==null){valid(res[key].length>0&&next!==token&&!seenTokens.has(next));seenTokens.add(next);}
 if(!items)box.innerHTML='<div class="'+css+'"></div>';const list=box.firstElementChild,wasMore=items>0,startAt=list.children.length;list.insertAdjacentHTML('beforeend',chunk);items+=res[key].length;box.setAttribute('aria-busy','false');box.querySelector('.next')?.remove();
 if(!items){state(box,...empty);return;}token=next;if(next!==null){box.insertAdjacentHTML('beforeend','<button class="btn next" type="button">'+E(buttonLabel)+'</button>');box.querySelector('.next').onclick=load;}if(wasMore){const lead=list.children[startAt];(lead?.matches('a')?lead:lead?.querySelector('a'))?.focus({preventScroll:true});}
 }catch(e){if(c.n!==routeNr)return;if(!items)fail(box,e,load);else{box.querySelector('.next')?.remove();const s=document.createElement('div');s.className='page-error';box.append(s);fail(s,e,load);}}finally{busyFlag=false;}
 }await load();
}
function catalog(c,r){
 const tab=r.tab,k=r.kind;lastCatalog[tab]=location.hash||appRoute(tab);
 const title=k==='map'?'創作譜面':'Plugin',lead=k==='map'?'作品名や作者から、遊びたい譜面を探せます。':'配布された Plugin を探して、説明と評価を確認できます。';
 root.innerHTML=hero(k==='map'?'MAP LIBRARY':'PLUGIN LIBRARY',title,lead)+'<section class="section"><div class="sectionhead"><h2>公開作品</h2><a class="btn primary" href="#/'+tab+'/upload">'+icon('plus')+E(nameOf(k))+'を投稿</a></div><form id="filters" class="toolbar"><label class="field">検索<span class="search">'+icon('search')+'<input type="search" name="q" maxlength="120" placeholder="作品名・作者" value="'+E(r.q)+'"></span></label><label class="field">形式<select name="format"><option value="">すべての形式</option>'+formats[k].map(v=>'<option value="'+v+'"'+(v===r.format?' selected':'')+'>'+E(formatLabel(v))+'</option>').join('')+'</select></label><button hidden type="submit">検索</button></form><div id="results"></div></section>';
 const form=$('#filters'),box=$('#results');let timer=0,activeCtrl,seq=0;
 function run(initial=false){clearTimeout(timer);const q=form.elements.q.value.trim(),format=form.elements.format.value;if(!initial){const h=appRoute(tab,{q,format});if(location.hash!==h)history.replaceState(null,'',h);lastCatalog[tab]=h;}
 activeCtrl?.abort();activeCtrl=new AbortController();const signal=activeCtrl.signal,s=++seq,p={get n(){return s===seq?c.n:-1;}};
 pages(p,{key:'items',box,nextKey:'nextCursor',empty:q||format?['一致する作品がありません','キーワードや形式を変えてみてください。']:['まだ公開作品はありません','投稿が公開されると、ここに表示されます。'],fetchAt:cursor=>read(query(CATALOG,{kind:k,q,format,limit:24,cursor}),{signal}),row:x=>catalogCard(x,k,tab)});}
 form.onsubmit=e=>{e.preventDefault();run();};form.elements.q.oninput=()=>{clearTimeout(timer);timer=setTimeout(run,220);};form.elements.format.onchange=()=>run();dispose=()=>{clearTimeout(timer);activeCtrl?.abort();};run(true);
}
function boards(c){root.innerHTML=hero('SCORE ARCHIVE','スコア・リプレイ','譜面と難易度を選んで、公開スコアとそのプレイの入力を確認。')+'<section class="section"><div class="sectionhead"><h2>譜面別のスコア</h2>'+label('Ne:013')+'</div><div id="results"></div><p class="notice">NODENOTE のスコア・リプレイは今後対応予定です。作品ファイルは<a href="#/maps?format=ndnt">創作譜面の .ndnt 一覧</a>から探せます。</p></section>';
 pages(c,{key:'scoreboards',box:$('#results'),nextKey:'nextOffset',first:0,empty:['公開ランキングはまだありません','集計対象の Ne:013 譜面が公開されると、ここに表示されます。'],fetchAt:offset=>boardReader.list(offset,c.signal),row:boardCard});}
function entries(c,r){const b=knownBoards.get(r.id)?.overview,title=b?.title||r.id;root.innerHTML=back('#/scores','譜面別のスコア')+hero('SCOREBOARD',title,b?.difficulty?b.difficulty+' の公開スコア':'この譜面の公開スコア')+'<section class="section"><div class="sectionhead"><h2>スコア順</h2></div><div id="results"></div></section>';
 pages(c,{key:'entries',box:$('#results'),css:'entries',nextKey:'nextOffset',first:0,empty:['公開スコアはまだありません','リプレイ付きの提出が受理されると、ここに表示されます。'],fetchAt:async offset=>{const p=await boardReader.entries(r.id,offset,c.signal);if(c.n===routeNr)setBoardHeading(r.id,p.overview);return p;},row:x=>entryRow(x,r.id)});}

async function actor(c,box,onReady){
 busy(box);try{const x=await read(SESSION,{signal:c.signal});if(c.n!==routeNr)return;valid(x&&Object.hasOwn(x,'user'));if(!x.user){state(box,'ログインが必要です','投稿・評価には Nyaitter アカウントの連携が必要です。');return;}
 valid(typeof x.user.displayName==='string'&&x.user.displayName.trim());onReady(x.user);
 }catch(e){if(c.n===routeNr)fail(box,e,()=>actor(c,box,onReady));}
}
function upload(c,r){
 const k=r.kind,tab=r.tab,revising=Boolean(r.id),rootItem=revising?CATALOG+'/'+seg(r.id):null;root.innerHTML=back(revising?'#/'+tab+'/item/'+seg(r.id):lastCatalog[tab],revising?'作品詳細':tabTitle(tab)+'一覧')+hero('SUBMISSION',revising?'新しい版を投稿':nameOf(k)+'を投稿','ファイルと作品情報を提出します。公開されるまで一覧には表示されません。')+'<section id="formBox" class="section"></section>';
 const box=$('#formBox');actor(c,box,async user=>{
 let storage,base,prior; try {if(revising){const [hist,detail]=await Promise.all([read(rootItem+'/versions',{signal:c.signal}),read(rootItem,{signal:c.signal})]);if(c.n!==routeNr)return;if(hist.canUploadVersion!==true){state(box,'この版は更新できません','所有者、最新公開版、審査中の版の有無を確認してください。');return;}base=versionsView(hist).latestVersion;prior=detail.item;valid(prior?.id===r.id&&prior.kind===k&&prior.version===base);} storage=await read('/api/hub/storage',{signal:c.signal});if(c.n!==routeNr)return;valid(storage&&['availableBytes','maxFileBytes','mapMaxBytes'].every(k=>Number.isSafeInteger(storage[k])&&storage[k]>=0));}catch(e){if(c.n===routeNr)fail(box,e,()=>upload(c,r));return;} const byte=(n)=>fmt(n)+' B';
 box.setAttribute('aria-busy','false');box.innerHTML='<form class="panel formgrid"><div class="span"><h2>作品情報</h2><p class="quiet">投稿者：'+E(user.displayName)+'　／　説明以外は必須です。</p></div><label class="field">作品名<input name="title" required maxlength="160"></label><label class="field">バージョン<input name="version" placeholder="例：1.0" required maxlength="64"></label><label class="field span">説明（任意）<textarea name="description" maxlength="2000" rows="3"></textarea></label><label class="field span">ライセンス・配布条件<input name="license" required maxlength="250" placeholder="作者が指定した利用条件"></label><label class="field span">配布ファイル<input type="file" name="file" required accept="'+formats[k].map(x=>'.'+x).join(',')+'"><span class="quiet">'+formats[k].map(x=>'.'+x).join(' / ')+'。NyaitterUserStorage の空き：'+byte(storage.availableBytes)+'、1ファイルの上限：'+byte(storage.maxFileBytes)+'。'+(revising?'新版の空き容量は保存差分で判定します。':'')+(k==='plugin'?'Hub は JavaScript を実行しません。':'Map は1つ10 MBまで。Pack 内の各 Map にも適用されます。')+'</span></label>'+(k==='map'?'<label class="field span" id="nodenote-video-field" hidden>YouTube 動画 URL / ID<input name="nodenoteVideo" spellcheck="false" autocapitalize="none" maxlength="512" placeholder="https://www.youtube.com/watch?v=…" aria-describedby="nodenote-video-help" disabled><span class="quiet" id="nodenote-video-help">この版に同梱する楽曲の YouTube 動画を指定します。取得できない場合、投稿は完了しません。</span></label>':'')+'<label class="check span"><input type="checkbox" name="rightsConfirmed" value="true" required><span id="rights-copy">添付内容を含め、このファイルを配布する権利または許可があります。</span></label><div class="span"><button class="btn primary" type="submit">審査に提出</button><p class="live" role="status"></p></div></form>';
 const f=$('form',box),msg=$('.live',f),b=$('button',f);if(prior){f.elements.file.accept='.'+prior.format;for(const key of ['title','description','license'])f.elements[key].value=prior[key]||'';f.elements.version.placeholder='現在の公開版：'+base;}
 const fileFormat=()=>f.elements.file.files[0]?.name.split('.').pop().toLowerCase();
 const youtube=f.elements.nodenoteVideo,onYoutube=$('#nodenote-video-field',f),rights=$('#rights-copy',f);
 if(youtube){
  let ndntMode=false;
  const uploadRights=rights.textContent;
  const sync=()=>{
   const show=(prior?.format??fileFormat())==='ndnt';
   onYoutube.hidden=youtube.disabled=!show;youtube.required=show;
   if(ndntMode!==show){f.elements.rightsConfirmed.checked=false;ndntMode=show;}
   rights.textContent=show?'譜面を配布し、指定の楽曲を取得して譜面に同梱・配布する権利または許可があります。':uploadRights;
  };
  f.elements.file.onchange=sync;sync();
 }
 f.onsubmit=async e=>{e.preventDefault();if(b.disabled||!f.reportValidity())return;if(!versionOk(f.elements.version.value)){msg.textContent='バージョンの名前に使用できない文字があります。';return;}if(revising&&f.elements.version.value===base){msg.textContent='新しいバージョン名を指定してください。';return;}const file=f.elements.file.files[0],ext=fileFormat();if(!file?.size||!formats[k].includes(ext)||(prior&&ext!==prior.format)||file.size>Math.min(revising?Infinity:storage.availableBytes,storage.maxFileBytes,(k==='map'&&ext!=='rlpack')?storage.mapMaxBytes:Infinity)){msg.textContent='対応する形式と容量のファイルを選んでください。';return;}
 let videoId=null;
 if(k==='map'&&ext==='ndnt'){try{videoId=youtubeInput(youtube?.value);if(!videoId)throw Error('この版に同梱する楽曲の YouTube 動画 URL または ID を入力してください。');}catch(err){msg.textContent=err.message;youtube?.focus();return;}}
 const data=new FormData(f);data.delete('nodenoteVideo');if(videoId)data.set('youtubeVideoId',videoId);data.set('kind',k);if(revising)data.set('baseVersion',base);b.disabled=true;f.setAttribute('aria-busy','true');msg.textContent=videoId?'楽曲を準備して譜面と一緒に提出しています…':'ファイルを送信中…';const controls=[...f.elements];controls.forEach(x=>x.disabled=true);
 try{const result=await read(revising?rootItem+'/versions':CATALOG,{method:'POST',body:data,signal:c.signal});if(c.n!==routeNr)return;const x=result?.item;valid(x&&itemId(x.id)&&x.kind===k&&x.status==='pending');const receipt='#/'+tab+'/item/'+seg(x.id)+(revising&&versionOk(x.version)?'/v/'+seg(x.version):'');box.innerHTML='<div class="statusbox" role="status"><strong>審査待ちです</strong><p>「'+E(x.title)+'」を受け付けました。公開一覧にはまだ載っていません。</p><a class="btn" href="'+E(receipt)+'">提出した作品を確認</a></div>';box.querySelector('a').focus();
 }catch(err){if(c.n!==routeNr)return;msg.textContent=err.status===409?'バージョンが重複しているか、元の版が更新されています。作品詳細を確認してください。':errorText(err).join('。').replaceAll('。。','。');controls.forEach(x=>x.disabled=false);if(youtube)youtube.disabled=onYoutube.hidden;f.setAttribute('aria-busy','false');}
 };
 });
}
async function versionHistory(c,r,current){
 const box=$('#versions'),path=CATALOG+'/'+seg(r.id)+'/versions';if(!box)return;busy(box);
 try{const raw=await read(path,{signal:c.signal});if(c.n!==routeNr)return;const h=versionsView(raw),currentVersion=current.version;
 box.setAttribute('aria-busy','false');box.innerHTML='<div class="version-list">'+h.versions.map(v=>{const selected=v.version===currentVersion,latest=v.version===h.latestVersion;return '<a class="version-link" href="#/'+r.tab+'/item/'+seg(r.id)+'/v/'+seg(v.version)+'"'+(selected?' aria-current="true"':'')+'><strong class="code">'+E(v.version)+'</strong><span>'+(latest?label('最新公開版'):'過去の公開版')+(selected?' ・ 表示中':'')+'</span></a>';}).join('')+'</div>';
 if(!h.versions.length)state(box,'公開版はありません','この作品の公開履歴はありません。');
 if(raw.pendingVersion){const v=typeof raw.pendingVersion==='string'?raw.pendingVersion:raw.pendingVersion.version;box.insertAdjacentHTML('beforeend','<p class="notice">審査中の版'+(v?'：'+E(v):'があります')+'。公開されると履歴に追加されます。</p>');}
 if(!raw.pendingVersion&&(raw.canUploadVersion===true||current.canUploadVersion===true))box.insertAdjacentHTML('beforeend','<a class="btn version-action" href="#/'+r.tab+'/item/'+seg(r.id)+'/update">新しい版を投稿</a>');
 }catch(e){if(c.n!==routeNr)return;fail(box,e,()=>versionHistory(c,r,current));}
}
function nodenotePanel(item){
 const actions=nodenoteActions(item);
 if(!actions)return '';
 const youtube=actions.watchUrl
  ? '<a class="btn primary" aria-describedby="nodenote-help" href="'+E(actions.watchUrl)+'" target="_blank" rel="noopener noreferrer">NODENOTEでプレイ</a>'
  : '<button class="btn" type="button" aria-describedby="nodenote-help" disabled>NODENOTEでプレイ</button>';
 return '<section class="panel section" aria-labelledby="play-heading"><div class="sectionhead"><h2 id="play-heading">この版をプレイ</h2></div><div class="play-actions"><div>'+youtube+'<p class="quiet" id="nodenote-help">'+E(actions.youtubeNote)+'</p></div><div><button class="btn" type="button" aria-describedby="nelaser-help" disabled>Ne:Laserでプレイ</button><p class="quiet" id="nelaser-help">'+E(actions.neLaserNote)+'</p></div></div><p class="notice">NODENOTE のスコア・リプレイは今後対応予定です。</p></section>';
}
async function item(c,r){
 const {kind:k,tab,id}=r;root.innerHTML=back(lastCatalog[tab],tabTitle(tab)+'一覧')+'<div id="detailbox"></div>';const box=$('#detailbox');busy(box);
 try{const endpoint=CATALOG+'/'+seg(id)+(r.ver?'/versions/'+seg(r.ver):'');const x=(await read(endpoint,{signal:c.signal})).item;if(c.n!==routeNr)return;valid(x&&x.id===id&&itemId(x.id)&&(!r.ver||r.ver===x.version)&&x.kind===k&&formats[k].includes(x.format)&&['published','pending','rejected'].includes(x.status));
 const fileUrl=(r.ver||x.status==='published')?itemFilePath(CATALOG,id,r.ver||x.version):CATALOG+'/'+seg(id)+'/file';valid(fileUrl);const links=linkedBoards(x),pub=x.status==='published',status=pub?'公開中':x.status==='pending'?'審査待ち':'非公開';
 box.setAttribute('aria-busy','false');box.innerHTML=hero(k==='map'?'MAP DETAILS':'PLUGIN DETAILS',x.title,formatLabel(x.format))+'<section class="panel section detail"><div class="between"><h2>作品情報</h2>'+label(status)+'</div><dl class="facts"><dt>作者</dt><dd>'+E(x.author)+'</dd><dt>バージョン</dt><dd>'+E(x.version)+'</dd><dt>配布条件</dt><dd>'+E(x.license)+'</dd></dl>'+(x.description?'<p class="bodycopy">'+E(x.description)+'</p>':'')+(k==='plugin'?'<p class="quiet">Plugin は配布ファイルとして保存されます。Hub 上では実行しません。</p>':'')+'<div><a class="btn" download href="'+E(fileUrl)+'">'+icon('down')+'この版をダウンロード</a></div>'+(x.format==='rlmap'?'<p class="quiet">ダウンロード後、Ne:Laser の「Manage Package」からこのファイルを取り込めます。</p>':'')+'</section>'+nodenotePanel(x)+(pub?'<section class="panel section"><div class="sectionhead"><h2>公開バージョン</h2></div><div id="versions"></div></section>':'')+(links.length?'<section class="section"><div class="sectionhead"><h2>スコア・リプレイ</h2></div><div class="cards">'+links.map(b=>'<a class="card" href="#/scores/board/'+seg(b.hash)+'"><div>'+label(b.difficulty||'Ne:013')+'</div><strong>'+E(b.title||x.title)+'</strong><span class="meta">ランキングを見る</span></a>').join('')+'</div></section>':'')+(pub?'<section class="panel section"><div class="sectionhead"><h2>作品の評価</h2><span id="average">'+E(rating(x.rating))+'</span></div><div id="rate"></div></section>':'');
 if(!pub)return;versionHistory(c,r,x);const slot=$('#rate');actor(c,slot,async()=>{let previous;try{previous=await read(CATALOG+'/'+seg(id)+'/rating',{signal:c.signal});if(c.n!==routeNr)return;valid(previous?.myStars===null||Number.isInteger(previous?.myStars)&&previous.myStars>=1&&previous.myStars<=5);}catch(err){if(c.n===routeNr)fail(slot,err,()=>item(c,r));return;}slot.setAttribute('aria-busy','false');slot.innerHTML='<form class="ratingform"><label class="field">自分の評価<select name="stars" required><option value="">選択してください</option>'+[1,2,3,4,5].map(i=>'<option value="'+i+'">'+i+' / 5</option>').join('')+'</select></label><button type="submit" class="btn">評価を保存</button></form><p class="live" role="status"></p>';
 const f=$('form',slot),msg=$('.live',slot),b=$('button',slot);f.elements.stars.value=previous.myStars===null?'':String(previous.myStars);f.onsubmit=async e=>{e.preventDefault();if(b.disabled||!f.reportValidity())return;const stars=Number(f.elements.stars.value);b.disabled=f.elements.stars.disabled=true;msg.textContent='評価を保存中…';try{const z=await read(CATALOG+'/'+seg(id)+'/rating',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({stars}),signal:c.signal});if(c.n!==routeNr)return;valid(z?.myStars===stars&&Number.isFinite(z?.rating?.average)&&z.rating.count>0);$('#average').textContent=rating(z.rating);msg.textContent='あなたの評価（'+stars+' / 5）を保存しました。';}catch(err){if(c.n===routeNr)msg.textContent=errorText(err).join(' ');}finally{if(c.n===routeNr)b.disabled=f.elements.stars.disabled=false;}};});
 }catch(e){if(c.n===routeNr)fail(box,e,()=>item(c,r));}
}
async function replay(c,r){
 const id=r.id,sub=r.play,board=knownBoards.get(id)?.overview;root.innerHTML=back('#/scores/board/'+seg(id),'スコア一覧')+hero('INPUT REPLAY','入力リプレイ',board?[board.title,board.difficulty].filter(Boolean).join(' ・ '):id)+'<section id="data" class="section"></section>';const box=$('#data');busy(box);
 try{const record=await boardReader.replayRecord(id,Number(sub),c.signal);if(c.n!==routeNr)return;const data=record.replay;setBoardHeading(id,record.overview,true);
 const {frames,result,pauses}=data;const t=new Float64Array(frames.length);for(let i=1;i<t.length;i++)t[i]=Math.max(t[i-1],frames[i][0]-frames[0][0]);const end=t.at(-1);
 const tapTimes=[[],[],[],[]];for(let i=0;i<frames.length;i++)for(let j=0;j<4;j++)if(frames[i][2]&(1<<j))tapTimes[j].push(t[i]);
 const upper=(arr,n)=>{let a=0,b=arr.length;while(a<b){const m=(a+b)>>>1;if(arr[m]<=n)a=m+1;else b=m;}return a-1;};
 box.setAttribute('aria-busy','false');box.innerHTML='<div class="panel detail"><div class="sectionhead"><h2>4レーンの入力記録</h2>'+label(result.rank)+'</div><p><span class="amount">'+scoreNumber(result.score)+'</span> 点　・　Just '+just(result.justPercent)+'</p><div class="lanegrid" aria-label="記録されたレーン入力">'+['1','2','3','4'].map(n=>'<span class="lane">'+n+'</span>').join('')+'</div><div class="transport"><button type="button" class="btn primary" id="play">再生</button><input id="seek" aria-label="再生位置" type="range" min="0" max="'+E(end)+'" step="any" value="0"><span class="clock"><span id="clock">0:00</span> / '+timeCode(end)+'</span></div><p class="quiet">青は押したレーン。記録された譜面時刻で再生します。ここでは楽曲や譜面の演出は再生しません。</p><p class="quiet">'+fmt(tapTimes.reduce((n,a)=>n+a.length,0))+' タップ ・ 一時停止 '+fmt(pauses.length)+' 回</p>'+differenceBlock(record.overviewDifferences,knownBoards.get(id)?.overview)+'</div>';
 const lanes=[...box.querySelectorAll('.lane')],button=$('#play'),seek=$('#seek'),clock=$('#clock');let pos=0,last=0,raf=0,playing=false;
 function draw(){const frame=frames[Math.max(0,upper(t,pos))];for(let j=0;j<4;j++){const arr=tapTimes[j],k=upper(arr,pos);lanes[j].classList.toggle('on',!!(frame[1]&(1<<j))||(k>=0&&pos-arr[k]<65));}seek.value=String(pos);seek.setAttribute('aria-valuetext',timeCode(pos));clock.textContent=timeCode(pos);}
 function stop(){playing=false;cancelAnimationFrame(raf);button.textContent=pos>=end&&end>0?'もう一度再生':'再生';}
 function tick(now){if(!playing||c.n!==routeNr)return;pos=Math.min(end,pos+(now-last));last=now;draw();if(pos>=end)stop();else raf=requestAnimationFrame(tick);}
 button.onclick=()=>{if(playing){stop();return;}if(pos>=end)pos=0;playing=true;button.textContent='一時停止';last=performance.now();draw();raf=requestAnimationFrame(tick);};button.disabled=seek.disabled=end===0;seek.oninput=()=>{pos=Number(seek.value);last=performance.now();draw();};const hidden=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hidden);dispose=()=>{stop();document.removeEventListener('visibilitychange',hidden);};draw();
 }catch(e){if(c.n===routeNr)fail(box,e,()=>replay(c,r));}
}
function render(first=false){
 if(location.hash==='#main'){main.focus();return;}const r=route(location.hash),c=start();document.title=tabTitle(r.tab)+' | Ne:Hub';
 document.querySelectorAll('[data-tab]').forEach(a=>{if(a.dataset.tab===r.tab)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 const fn={boards,entries,catalog,item,upload,replay}[r.page];if(fn)fn(c,r);else{root.innerHTML=back('#/scores','Ne:Hub トップ')+hero('NOT FOUND','ページが見つかりません','リンクを確認してください。');}
 if(!first){main.focus({preventScroll:true});window.scrollTo(0,0);}
}
window.addEventListener('hashchange',()=>render());render(true);

