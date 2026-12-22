import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStylePreferences,EDIT_STYLE_KEY,UI_STYLE_KEY} from '../web/style-preferences.mjs';

test('UI and Edit Style keep their own stored choices and events',()=>{
 const values=new Map([[EDIT_STYLE_KEY,'re013'],[UI_STYLE_KEY,'nodenote']]);
 const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 const a=createStylePreferences(storage);
 const edit=[],ui=[];
 a.subscribe(v=>edit.push(v));
 const stop=a.onUI(v=>ui.push(v));
 assert.deepEqual([a.edit,a.ui],['re013','nodenote']);
 assert.equal(a.setUI('constructor'),false);
 assert.equal(a.setUI('nodenote'),false);
 assert.equal(a.setUI('nelaser'),true);
 assert.deepEqual([edit,ui],[[],['nelaser']]);
 assert.equal(a.setEdit('nodenote'),true);
 assert.deepEqual([edit,ui],[['nodenote'],['nelaser']]);
 stop();
 a.setUI('nodenote');
 assert.deepEqual(ui,['nelaser']);
 const restored=createStylePreferences(storage);
 assert.deepEqual([restored.edit,restored.ui],['nodenote','nodenote']);
});

test('the old Edit key is read only if the current key is absent',()=>{
 const values=new Map([['rustlaser-editor-style','re013'],[UI_STYLE_KEY,'nodenote']]);
 const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 const a=createStylePreferences(storage);
 assert.equal(a.edit,'re013');
 assert.equal(a.ui,'nodenote');
 a.setEdit('ne013');
 assert.equal(createStylePreferences(storage).edit,'ne013');
 assert.equal(values.get('rustlaser-editor-style'),'re013');
});
