// ALL now presents a Map first, then distinct difficulty/source choices.
// Drive the user-visible selection rather than conflating it into one row.
export async function enterEditorFromAll(page,{title,level,copy=false}){
 const match=page.locator('#pick-list button[data-group-key]').filter({has:page.getByText(title,{exact:true})});
 await match.first().waitFor({state:'visible'});
 const count=await match.count();
 if(count===1)await match.tap();else{
  const row=copy?match.filter({hasText:'編集コピー'}):match.filter({hasNotText:'編集コピー'});
  await row.tap();
 }
 await page.waitForFunction(()=>document.body.dataset.phase==='difficulty'&&!document.querySelector('#song-picker').inert);
 const base=page.locator('#pick-list button[data-map-key]').filter({has:page.getByText('EASY',{exact:true})});
 const difficulty=copy?base.filter({hasText:'編集コピー'}):base.filter({hasNotText:'編集コピー'});
 await difficulty.waitFor({state:'visible'});
 const value=await difficulty.locator('.pick-level strong').textContent();if(Number(value)!==level)throw new Error('Different difficulty level');
 await difficulty.tap();
}
