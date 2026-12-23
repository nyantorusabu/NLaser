import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseProject,groupSongs} from '../web/charts.mjs';
import {relayMapSong,narrowParsedToSong} from '../web/map-release-proof.mjs';
import {createHash} from 'node:crypto';

// One Scratch project holding two Maps: Map A (chart row 0, EASY) and
// Map B (chart row 4, HARD), each with its own audio. The store row for
// Map A must import only Map A — never the whole Package.
const rows=[
 '#Map A/120/0','*EASY/03','2/1/0/1/null','4/2/0/1/null',
 '#Map B/140/0','*HARD/07','2/1/0/1/null','4/3/0/1/null',
];
const project={targets:[
 {isStage:true,lists:{'譜面データ/charts':['譜面データ/charts',rows]}},
 {name:'main',sounds:[{name:'Map A',md5ext:'a'.repeat(32)+'.wav'},{name:'Map B',md5ext:'b'.repeat(32)+'.wav'}]},
 {name:'MUSIC',sounds:[{name:'Map A',md5ext:'a'.repeat(32)+'.wav'},{name:'Map B',md5ext:'b'.repeat(32)+'.wav'}]},
]};
const revision=createHash('sha256').update(JSON.stringify(project)).digest('hex');
const rowFor=(mapKey,sourceRow,position)=>({source:'scratch',id:123456,revision,mapKey,sourceRow,position,
 key:['scratch',123456,revision,mapKey].join(':'),parentTitle:'Fixture Pack',
 difficulties:[{ordinal:0,name:'EASY',level:'3'}]});

test('single-Map import narrows a two-Map Scratch project to that Map only',()=>{
 const parsed=parseProject(project);
 assert.equal(parsed.charts.length,2);
 const songs=groupSongs(parsed.charts);
 assert.deepEqual(songs.map(s=>s.title),['Map A','Map B']);
 const song=relayMapSong(songs,rowFor('row:0',0,0));
 assert.equal(song.title,'Map A');
 const narrowed=narrowParsedToSong(parsed,song);
 // Only Map A's chart lands; Map B's chart, audio and invalid-audio rows go.
 assert.deepEqual(narrowed.charts.map(c=>c.title),['Map A']);
 assert.deepEqual(Object.keys(narrowed.embeddedAudio),['0']);
 assert.equal(narrowed.embeddedAudio['0'],'a'.repeat(32)+'.wav');
 assert.deepEqual(narrowed.invalidAudio,[]);
 assert.equal(groupSongs(narrowed.charts).length,1);
 // The input parsed object is untouched: the whole Package stays
 // importable via the import-all path, which never narrows.
 assert.equal(parsed.charts.length,2);
 assert.deepEqual(Object.keys(parsed.embeddedAudio),['0','4']);
});

test('narrowing keeps only the wanted per-Map metadata (rmpack maps array, legacy maps object, invalid audio)',()=>{
 const charts=[
  {title:'Map A',difficulty:'EASY',level:'3',songRow:0,notes:[]},
  {title:'Map A',difficulty:'HARD',level:'7',songRow:0,notes:[]},
  {title:'Map B',difficulty:'EASY',level:'3',songRow:1,notes:[]},
 ];
 const songs=groupSongs(charts);
 const entry={source:'ne',format:'rlpack',mapKey:'pack:1',position:1};
 const song=relayMapSong(songs,entry);
 assert.equal(song.title,'Map B');
 const parsed={title:'Pack',charts,maps:[
   {entry:'a.rlmap',media:{kind:'map',entry:'a.rlmap',member:'a.wav'},glyphs:[],modSources:[]},
   {entry:'b.rlmap',media:{kind:'map',entry:'b.rlmap',member:'b.wav'},glyphs:[],modSources:[]},
  ],packageFormat:'rmpack',glyphs:[],mods:[],embeddedAudio:{},
  invalidAudio:[0,1]};
 const narrowed=narrowParsedToSong(parsed,song);
 assert.deepEqual(narrowed.charts.map(c=>c.difficulty),['EASY']);
 // The maps array keeps its indices so lookups by the kept charts'
 // original songRow still resolve; the other entry becomes undefined.
 assert.equal(narrowed.maps.length,2);
 assert.equal(narrowed.maps[0],undefined);
 assert.equal(narrowed.maps[1].entry,'b.rlmap');
 assert.deepEqual(narrowed.invalidAudio,[1]);
 // The legacy maps object (keyed by songRow) keeps only the wanted rows.
 const legacy={...parsed,maps:Object.assign(Object.create(null),{
  0:{media:{kind:'legacy',entry:'a.wav'},glyphs:[],modSources:[]},
  1:{media:{kind:'legacy',entry:'b.wav'},glyphs:[],modSources:[]}}),packageFormat:'legacy'};
 const narrowedLegacy=narrowParsedToSong(legacy,song);
 assert.deepEqual(Object.keys(narrowedLegacy.maps),['1']);
 assert.equal(narrowedLegacy.maps[1].media.entry,'b.wav');
});

test('narrowing a one-Map NODENOTE bundle keeps the whole bundle',()=>{
 const charts=[{title:'NDNT',difficulty:'EASY',level:'1',songRow:0,notes:[]}];
 const songs=groupSongs(charts);
 const song=relayMapSong(songs,{source:'ne',format:'ndnt',mapKey:'ndnt:0',position:0});
 const parsed={title:'NDNT',charts,maps:[{media:{kind:'ndnt',entry:'audio.m4a',durationMs:1000,lastEventMs:900},glyphs:[],modSources:[]}],
  packageFormat:'ndnt-audio-v1',glyphs:[],mods:[],embeddedAudio:{},invalidAudio:[]};
 const narrowed=narrowParsedToSong(parsed,song);
 assert.equal(narrowed.charts.length,1);
 assert.equal(narrowed.maps[0].media.entry,'audio.m4a');
});

test('narrowing keeps the kept charts’ nativeSourceIndex so Mod bindings still resolve',()=>{
 const parsed=parseProject(project);
 const mapped=parsed.charts.map((chart,index)=>({...chart,nativeSourceIndex:index}));
 const songs=groupSongs(mapped);
 const song=relayMapSong(songs,rowFor('row:4',4,1));
 const narrowed=narrowParsedToSong(parsed,song);
 assert.equal(narrowed.charts.length,1);
 assert.equal(narrowed.charts[0].title,'Map B');
 // Map B was chart index 1 in the original project; the kept chart
 // still carries that index for mod.chartIndex matching.
 assert.equal(narrowed.charts[0].nativeSourceIndex,1);
});

test('a wanted Map that is not in the Package still fails instead of importing something else',()=>{
 const parsed=parseProject(project);
 const songs=groupSongs(parsed.charts);
 assert.throws(()=>relayMapSong(songs,rowFor('row:99',99,2)),/版が/);
});
