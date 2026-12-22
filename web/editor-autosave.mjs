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
