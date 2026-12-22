import {readFileSync,writeFileSync,mkdirSync,copyFileSync,readdirSync} from 'node:fs';
const mounted=process.argv.includes('--game-mount');
if(mounted&&process.argv.includes('--sites'))throw Error('Do not package a Ne:Hub subpath into the existing Site deployment.');
const assets={};
for(const [file,type] of [['index.html','text/html; charset=utf-8'],['style.css','text/css; charset=utf-8'],['nyaddon.css','text/css; charset=utf-8'],['nyaddon-stage.mjs','text/javascript; charset=utf-8'],['charts.mjs','text/javascript; charset=utf-8'],['studio.mjs','text/javascript; charset=utf-8'],['original-audio.mjs','text/javascript; charset=utf-8'],['download-cache.mjs','text/javascript; charset=utf-8'],['prepared-assets.mjs','text/javascript; charset=utf-8'],['app.mjs','text/javascript; charset=utf-8'],['play-records.mjs','text/javascript; charset=utf-8'],['note-touch.mjs','text/javascript; charset=utf-8'],['replay.mjs','text/javascript; charset=utf-8'],['replay-library.mjs','text/javascript; charset=utf-8'],['main.mjs','text/javascript; charset=utf-8'],['mod-renderer.mjs','text/javascript; charset=utf-8'],['mod-host-state.mjs','text/javascript; charset=utf-8'],['mod-errors.mjs','text/javascript; charset=utf-8'],['mod-interpreter.mjs','text/javascript; charset=utf-8'],['mod-ts.mjs','text/javascript; charset=utf-8'],['mod-tsmod.mjs','text/javascript; charset=utf-8'],['mod-scratch-runtime.mjs','text/javascript; charset=utf-8'],['mod-api.mjs','text/javascript; charset=utf-8'],['mod-runtime.mjs','text/javascript; charset=utf-8'],['mod-variable-api.mjs','text/javascript; charset=utf-8'],['mod-tutorial-target.mjs','text/javascript; charset=utf-8'],['play-mod-layer.mjs','text/javascript; charset=utf-8'],['camera-events.mjs','text/javascript; charset=utf-8'],['color-events.mjs','text/javascript; charset=utf-8'],['chart-guides.mjs','text/javascript; charset=utf-8'],['guide-links.mjs','text/javascript; charset=utf-8'],['playfield.mjs','text/javascript; charset=utf-8'],['pause-stage.mjs','text/javascript; charset=utf-8'],['style-preferences.mjs','text/javascript; charset=utf-8'],['result-stage.mjs','text/javascript; charset=utf-8'],['picker-stage.mjs','text/javascript; charset=utf-8'],['original-art.mjs','text/javascript; charset=utf-8'],['title-stage.mjs','text/javascript; charset=utf-8'],['title-audio.mjs','text/javascript; charset=utf-8'],['title-music.mjs','text/javascript; charset=utf-8'],['menu-preview.mjs','text/javascript; charset=utf-8'],['audio-preferences.mjs','text/javascript; charset=utf-8'],['sfx.mjs','text/javascript; charset=utf-8'],['original-glyphs.mjs','text/javascript; charset=utf-8'],['glyph-stage.mjs','text/javascript; charset=utf-8'],['settings-stage.mjs','text/javascript; charset=utf-8'],['account-stage.mjs','text/javascript; charset=utf-8'],['nyaitter-account.mjs','text/javascript; charset=utf-8'],['playback-clock.mjs','text/javascript; charset=utf-8'],['just-percent.mjs','text/javascript; charset=utf-8'],['practice-mode.mjs','text/javascript; charset=utf-8'],['editor-model.mjs','text/javascript; charset=utf-8'],['editor-stage.mjs','text/javascript; charset=utf-8'],['editor-panels.mjs','text/javascript; charset=utf-8'],['editor-mod-stage.mjs','text/javascript; charset=utf-8'],['mod-sources.mjs','text/javascript; charset=utf-8'],['beatmap-archive.mjs','text/javascript; charset=utf-8'],['package-zip.mjs','text/javascript; charset=utf-8'],['package-formats.mjs','text/javascript; charset=utf-8'],['native-map.mjs','text/javascript; charset=utf-8'],['editor-export-ui.mjs','text/javascript; charset=utf-8'],['beatmap-export.mjs','text/javascript; charset=utf-8'],['pack-library.mjs','text/javascript; charset=utf-8'],['menu-pixel.woff2','font/woff2'],['menu-pixel-OFL.txt','text/plain; charset=utf-8'],['misaki-gothic.woff2','font/woff2'],['misaki-license.txt','text/plain; charset=utf-8'],['rustlaser.wasm','application/wasm']]){
 const binary=/\.(?:wasm|woff2)$/.test(file);
 assets['/'+file]=[type,readFileSync('web-dist/'+file,binary?'base64':'utf8'),binary];
}
for(const name of ['cloud-settings','ne-settings-schema','ne-settings-wire','package-migration','profile-migration','profile-migration-stage','replay-webm','replay-webcodecs','replay-audio-render','replay-webm-container','replay-export','judge-display'])assets['/'+name+'.mjs']=['text/javascript; charset=utf-8',readFileSync('web-dist/'+name+'.mjs','utf8'),false];
for(const name of ['score-submission', 'map-score-submission', 'scoreboard-client', 'scoreboard-result', 'ranked-score-policy', 'ranked-score-settings', 'ne-api-origin', 'scratch-relay', 'map-relay', 'map-release-proof', 'hub-map-release', 'rank-source', 'song-audio-grouping','ndnt-launch','ndnt-game','ndnt-playable','nodenote-data-preview'])
 assets['/'+name+'.mjs']=['text/javascript; charset=utf-8',readFileSync('web-dist/'+name+'.mjs','utf8'),false];
assets['/']=assets['/index.html'];
assets['/game-sfx/bank.rsf']=['application/octet-stream',readFileSync('web-dist/game-sfx/bank.rsf','base64'),true];
assets['/game-sfx/NOTICE.txt']=['text/plain; charset=utf-8',readFileSync('web-dist/game-sfx/NOTICE.txt','utf8'),false];
for(const file of readdirSync('web-dist/original-art')){
 const binary=file.endsWith('.png');
 assets['/original-art/'+file]=[binary?'image/png':'text/plain; charset=utf-8',readFileSync('web-dist/original-art/'+file,binary?'base64':'utf8'),binary];
}
assets['/original-index.mjs']=['text/javascript; charset=utf-8',readFileSync('web-dist/original-index.mjs','utf8'),false];
for(const file of readdirSync('web-dist/original-charts')){
 if(!/^\d+\.json$/.test(file))continue;
 assets['/api/original-chart/'+file.slice(0,-5)]=['application/json; charset=utf-8',readFileSync('web-dist/original-charts/'+file,'utf8'),false];
}

const worker=readFileSync('worker/server.mjs','utf8');
const accountLink=readFileSync('worker/nyaitter-account-link.mjs','utf8');
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/server/index.js',worker+'\n'+accountLink+'\nconst ASSETS = '+JSON.stringify(assets)+';\n'+
 'export const createNe013Handler=(options)=>createApp(ASSETS,options);\n'+
 'export default createNe013Handler({accountLink:createNyaitterAccountLink()'+(mounted?',mountPath:GAME_FAMILY_MOUNT':'')+'});\n');
if(process.argv.includes('--sites'))copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
