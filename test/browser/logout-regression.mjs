import assert from 'node:assert/strict';
import {launch,ORIGIN} from './browser-helper.mjs';
import {sessionFixture,AUTH} from './session-fixture.mjs';
const browser=await launch();
async function noUnexpectedErrors(f,app){
 // Firefox reports the legacy Supabase SDK's caught Web Locks skip exception
 // through Playwright pageerror. Reproduced before this change on garden HEAD
 // e68dd41; window error/unhandledrejection remain empty. Do not hide other errors.
 const known=message=>process.env.AUDIT_ENGINE==='firefox'&&['garten','rezepte'].includes(app)&&message==='Acquiring an exclusive Navigator LockManager lock "lock:'+AUTH+'" immediately failed';
 assert.deepEqual(f.pageErrors.filter(message=>!known(message)),[]);
 const audit=await f.page.evaluate(()=>window.__audit);
 assert.deepEqual(audit.errors,[]);assert.deepEqual(audit.rejections,[]);
}
async function ready(page,app){
 await page.goto(ORIGIN+'/'+app+'/');
 if(app==='abnehmen')await page.locator('#dashboard').waitFor({state:'visible'});
 if(app==='garten'||app==='rezepte')await page.locator('.app-shell').waitFor();
 await page.locator('#app-nav-logout').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('#app-nav-logout').disabled);
}
async function loggedOut(page){
 await page.waitForFunction(key=>!localStorage.getItem(key),AUTH);
 await page.waitForFunction(()=>document.querySelector('#app-nav-logout')?.hidden===true);
 assert.equal(await page.locator('#dashboard:visible,.app-shell:visible').count(),0,'private page still visible');
}
try{
 for(const app of ['abnehmen','garten','rezepte','abnehmen/zuhause']){
  const f=await sessionFixture(browser);const {page}=f;
  try{
   await ready(page,app);
   for(const size of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(size);await page.waitForTimeout(100);
    await page.locator('#app-nav-logout').click({trial:true});
    const box=await page.locator('.app-floating-navigation').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=size.width);
    const label=await page.locator('#app-nav-logout .app-nav-label').boundingBox();assert.ok(label.height<=13,'logout label must remain readable on one line');
    if(app==='abnehmen/zuhause'){
     const dock=await page.locator('.shell-nav').boundingBox();
     assert.ok(box.x+box.width<=dock.x||dock.x+dock.width<=box.x||box.y+box.height<=dock.y||dock.y+dock.height<=box.y,'logout row overlaps app navigation');
    }
   }
   await page.locator('#app-nav-logout').click();await loggedOut(page);
   assert.deepEqual(f.logouts,['local']);assert.deepEqual(f.missing,[]);await noUnexpectedErrors(f,app);
   console.log('PASS visible and working logout: '+app);
  }finally{await f.close();}
 }
 for(const app of ['abnehmen','garten','rezepte','abnehmen/zuhause']){
  const f=await sessionFixture(browser,{offline:true,blockLazy:app==='abnehmen/zuhause'});
  try{await ready(f.page,app);await f.page.locator('#app-nav-logout').click();await loggedOut(f.page);assert.ok(f.logouts.every(scope=>scope==='local'));console.log('PASS offline local logout: '+app);}finally{await f.close();}
 }
 const hanging=await sessionFixture(browser,{hangLogout:true});
 try{await ready(hanging.page,'abnehmen');await hanging.page.locator('#app-nav-logout').click();await loggedOut(hanging.page);assert.deepEqual(hanging.logouts,['local']);console.log('PASS stalled logout request ends locally after timeout');}finally{await hanging.close();}
 const draftCase=await sessionFixture(browser);
 try{
  await ready(draftCase.page,'abnehmen');
  for(const [id,name,value]of [['training-form','minutes','25'],['cycle-form','note','Testnotiz'],['import-chat-form','message','Testimport'],['ai-form','message','Entwurf']]){
   await draftCase.page.locator('#'+id).evaluate((form,{name,value})=>{form.elements[name].value=value;form.elements[name].dispatchEvent(new Event('input',{bubbles:true}));},{name,value});
   assert.equal(await draftCase.page.evaluate(()=>ramonaSessionActions.hasDrafts()),true,id+' must protect unsaved input');
   await draftCase.page.locator('#'+id).evaluate(form=>form.reset());
   assert.equal(await draftCase.page.evaluate(()=>ramonaSessionActions.hasDrafts()),false,id+' reset clears draft flag');
  }
  // Simulate a BFCache restore after a sign-out missed while this page slept.
  await draftCase.page.evaluate(key=>{localStorage.removeItem(key);dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));},AUTH);
  await loggedOut(draftCase.page);
  console.log('PASS training/cycle/import/AI draft guards and restored-page cleanup');
 }finally{await draftCase.close();}
 const restored=await sessionFixture(browser);
 try{
  await ready(restored.page,'abnehmen');
  await restored.page.evaluate(key=>{
   const marker=document.createElement('p');marker.id='old-private-dom';marker.textContent='Synthetischer alter Inhalt';document.body.append(marker);
   dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
   const session=JSON.parse(localStorage.getItem(key));session.refresh_token='synthetic-refreshed';localStorage.setItem(key,JSON.stringify(session));
   dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  },AUTH);
  assert.equal(await restored.page.locator('#old-private-dom').count(),1,'token refresh of same session must preserve restored drafts');
  await restored.page.evaluate(key=>{
   dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
   const session=JSON.parse(localStorage.getItem(key)),parts=session.access_token.split('.');
   const claims=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));claims.session_id='44444444-4444-4444-8444-444444444444';
   parts[1]=btoa(JSON.stringify(claims)).replaceAll('=','').replaceAll('+','-').replaceAll('/','_');session.access_token=parts.join('.');
   localStorage.setItem(key,JSON.stringify(session));dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  },AUTH);
  await restored.page.locator('#old-private-dom').waitFor({state:'detached'});
  await restored.page.locator('#dashboard').waitFor({state:'visible'});
  assert.ok(await restored.page.evaluate(key=>localStorage.getItem(key),AUTH));assert.deepEqual(restored.logouts,[]);
  console.log('PASS restored page discards old private DOM after session change and preserves current login');
 }finally{await restored.close();}
 const f=await sessionFixture(browser,{noBroadcast:true});
 try{
  const {page}=f;await ready(page,'abnehmen/zuhause');
  const other=await f.context.newPage();await ready(other,'garten');await page.bringToFront();
  for(const app of ['garten','rezepte','abnehmen']){
   await page.locator(`.shell-nav [data-open=${app}]`).click();
   const handle=await page.waitForSelector('iframe[name=unser-zuhause-'+app+']');const child=await handle.contentFrame();
   if(app==='abnehmen')await child.locator('#dashboard').waitFor({state:'visible'});else await child.locator('.app-shell').waitFor();
  }
  const diary=page.frame({name:'unser-zuhause-abnehmen'});
  const note=diary.locator('#checkin-form [name=note]');
  await note.click();await note.pressSequentially('Ungespeicherter Testentwurf');
  assert.equal(await note.inputValue(),'Ungespeicherter Testentwurf','test must actually enter a draft');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#app-nav-logout').click();await page.waitForTimeout(100);
  assert.ok(await page.evaluate(key=>localStorage.getItem(key),AUTH));
  assert.equal(await diary.locator('#checkin-form [name=note]').inputValue(),'Ungespeicherter Testentwurf');
  // A pending save is never interrupted by logout, including hidden frames.
  await diary.locator('#checkin-form').evaluate(form=>form.dataset.busy='true');
  assert.equal(await page.evaluate(()=>ramonaSessionActions.logout()),false);
  assert.ok(await page.evaluate(key=>localStorage.getItem(key),AUTH));
  await diary.locator('#checkin-form').evaluate(form=>delete form.dataset.busy);
  await page.locator('.shell-nav [data-open=home]').click();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#app-nav-logout').click();await loggedOut(page);await loggedOut(other);
  assert.equal(await page.locator('#frame-host iframe').count(),0,'retained private frames remain');
  assert.deepEqual(f.logouts,['local']);
  console.log('PASS draft confirmation, busy save guard, hidden frames and other tab without BroadcastChannel');
 }finally{await f.close();}
}finally{await browser.close();}
