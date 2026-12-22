// ALL now presents one row per Map/difficulty/source; in EDIT mode a tap opens the editor.
// Drive the user-visible selection directly.
export async function enterEditorFromAll(page,{title,level,copy=false}){
 const candidates=page.locator('#pick-list button').filter({has:page.getByText(title,{exact:true})});
 await candidates.first().waitFor({state:'visible'});
 const copySelector='#pick-list button:is([aria-label*="cpy"],[aria-label*="編集コピー"])';
 const baseSelector='#pick-list button:not([aria-label*="cpy"]):not([aria-label*="編集コピー"])';
 const pool=page.locator(copy?copySelector:baseSelector).filter({has:page.getByText(title,{exact:true})});
 const rows=pool;
 const count=await rows.count();
 for(let i=0;i<count;i++){
  const row=rows.nth(i);
  const value=(await row.locator('.pick-level strong').textContent().catch(()=>''))?.trim();
  if(value!==String(level))continue;
  await row.tap();
  await page.waitForFunction(()=>document.body.dataset.phase==='editor',undefined,{timeout:22000});
  return;
 }
 throw new Error('Matching difficulty row not found: '+title+' level '+level);
}
