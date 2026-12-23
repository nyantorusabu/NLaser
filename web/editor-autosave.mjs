// Autosave backup + save indicator for the editor (pure, node-testable).
// The editor keeps a debounced localStorage backup of the working chart
// so an interrupted edit can be restored from the save panel; the
// indicator tells the user whether the last write was a real save or
// only that backup.

// Local time in HH:MM:SS for the indicator.
export function autosaveTimeLabel(at){
 if(!Number.isFinite(at))return '';
 const d=new Date(at);
 const pad=n=>String(n).padStart(2,'0');
 return pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
}

// What the save label says: a real save wins over a backup, and a
// backup is only mentioned while the chart is unsaved.
export function saveIndicatorLabel({dirty,saving,lastSavedAt,autosavedAt}){
 if(saving)return '保存中…';
 if(!dirty)return lastSavedAt?'saved! '+autosaveTimeLabel(lastSavedAt):'saved!';
 const backup=autosavedAt?' · 自動保存 '+autosaveTimeLabel(autosavedAt):'';
 return 'not saved'+backup;
}

// One backup slot per chart identity, so opening another chart never
// offers the wrong backup.
export function autosaveBackupKey({title='',difficulty='',songRow=0}={}){
 return 'rustlaser-editor-backup:'+encodeURIComponent(String(title))+'|'+encodeURIComponent(String(difficulty))+'|'+Number(songRow||0);
}

// Crash journal slot for the same chart: written at gesture start and
// on every committed edit inside the gesture, so an interrupted drag
// still has a recoverable copy even before the gesture-end backup.
export function autosaveJournalKey(identity={}){
 return autosaveBackupKey(identity)+':journal';
}

// Gesture-end autosave (new P0, InferHub §9 / research §J4): edits
// apply immediately in memory; the backup lands at GESTURE END, not
// per pointer move. Repeated edits inside one gesture coalesce into
// one debounced backup write, and the crash journal is written during
// the gesture. `writeBackup`/`writeJournal` take the chart JSON;
// `now`/`setTimeout`/`clearTimeout` are injectable for tests.
export function createGestureAutosave({writeBackup,writeJournal,now=()=>Date.now(),setTimeout:later=globalThis.setTimeout?.bind(globalThis),clearTimeout:clear=globalThis.clearTimeout?.bind(globalThis),debounceMs=2000}={}){
 let pendingJson=null,lastCommittedAt=null,journaled=false,inGesture=false,timer=0;
 const flush=()=>{
  if(timer){clear?.(timer);timer=0;}
  if(pendingJson==null)return false;
  const json=pendingJson;pendingJson=null;
  if(writeBackup?.(json)===false)return false;
  return true;
 };
 return {
  state(){return {pending:pendingJson!=null,inGesture,journaled,lastCommittedAt};},
  lastCommittedAt(){return lastCommittedAt;},
  // Gesture start: journal the chart as it stands, so a crash
  // mid-gesture still recovers.
  beginGesture(chartJson){
   inGesture=true;
   if(chartJson!=null&&writeJournal?.(chartJson)!==false)journaled=true;
  },
  // A committed edit inside (or outside) a gesture: remember the
  // latest committed chart + its time, and debounce the backup.
  noteEdit(chartJson,at=now()){
   if(chartJson==null)return;
   pendingJson=chartJson;lastCommittedAt=at;
   if(inGesture&&writeJournal?.(chartJson)!==false)journaled=true;
   if(timer)clear?.(timer);
   timer=later?.(()=>{timer=0;flush();},debounceMs);
  },
  // Gesture end: the backup lands now, not after the debounce.
  endGesture(){
   inGesture=false;
   return flush();
  },
  cancelGesture(){
   inGesture=false;
   if(timer){clear?.(timer);timer=0;}
  },
 };
}

export function writeAutosaveBackup(storage,key,chartJson){
 try{storage?.setItem(key,chartJson);return true;}catch{return false;}
}

export function readAutosaveBackup(storage,key){
 try{return storage?.getItem(key)??null;}catch{return null;}
}

// Parse a stored backup back into a chart object, or null when it is not
// a usable chart (wrong shape, truncated JSON, anything else).
export function parseAutosaveBackup(json){
 if(typeof json!=='string'||!json)return null;
 let chart;
 try{chart=JSON.parse(json);}catch{return null;}
 if(!chart||typeof chart!=='object'||!Array.isArray(chart.notes))return null;
 return chart;
}
