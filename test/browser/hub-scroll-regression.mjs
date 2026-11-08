import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {launch,fixture,ORIGIN} from './browser-helper.mjs';

const engine=process.env.AUDIT_ENGINE||'chromium';
const reportDir=process.env.AUDIT_REPORT_DIR||'/tmp/hub-scroll-audit';
await mkdir(reportDir,{recursive:true});
const browser=await launch();
const sizes=[[320,740],[390,844],[430,932],[844,390],[1280,900]];
const overlap=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
async function geometry(page){return page.evaluate(()=>{
 const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON();
 return {header:rect('.topbar'),main:rect('#main'),frame:rect('.frame-region'),dock:rect('.shell-nav'),nav:rect('.app-floating-navigation'),scrollY,scrollX,mainY:document.querySelector('#main').scrollTop,width:innerWidth,docWidth:document.documentElement.scrollWidth,viewport:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-viewport')),offset:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-viewport-top'))||0};
});}
function checkBounds(g,embedded=false){
 const content=embedded?g.frame:g.main;
 assert.equal(g.scrollY,0,'outer page must not scroll');
 assert.equal(g.scrollX,0,'outer page must not scroll sideways');
 assert.ok(g.docWidth<=g.width+1,'document fits horizontally');
 assert.ok(Math.abs(g.header.top-g.offset)<1,'header starts at visible viewport offset');
 assert.ok(content.top>=g.header.bottom-1,'content stays below header');
 assert.ok(content.bottom<=g.dock.top+1,'content stays above app dock');
 assert.ok(!overlap(g.nav,g.dock),'floating navigation and app dock overlap');
 assert.ok(!overlap(g.nav,content),'floating navigation overlaps scrollable content');
 assert.ok(Math.abs(g.dock.bottom-(g.offset+g.viewport))<1,'dock stays at visible viewport bottom');
 for(const rect of [g.header,content,g.dock,g.nav]){
  assert.ok(rect.left>=-1&&rect.right<=g.width+1,'shell control fits width');
 }
}
async function visualViewport(page,values){
 await page.evaluate(values=>{
  for(const [key,value]of Object.entries(values))Object.defineProperty(window.visualViewport,key,{value,configurable:true});
  window.visualViewport.dispatchEvent(new Event('resize'));
  window.visualViewport.dispatchEvent(new Event('scroll'));
 },values);
 await page.waitForTimeout(100);
}
try{
 for(const [width,height]of sizes){
  const x=await fixture(browser,{viewport:{width,height},contextOptions:{hasTouch:width<500},route:async(route,url)=>{
   if(url.pathname.endsWith('/rpc/rg_app_capabilities')){await route.fulfill({status:200,json:{blocked:false,maintenance:false,maintenance_access:false,member_approval_required:true}});return true;}return false;
  }});
  const {page}=x;
  try{
   await page.goto(ORIGIN+'/abnehmen/zuhause/');
   await page.locator('[data-confirmed-socials] a').first().waitFor();
   await page.locator('.app-floating-navigation').waitFor();
   await page.waitForFunction(()=>/px$/.test(document.documentElement.style.getPropertyValue('--app-viewport')));
   const initial=await geometry(page);checkBounds(initial);
   // Real wheel input: only main may move, the surrounding shell stays put.
   await page.mouse.move(width/2,Math.min(initial.main.bottom-40,initial.main.top+180));
   await page.mouse.wheel(0,1600);await page.waitForTimeout(160);
   await page.locator('#main').evaluate(el=>el.scrollTo(0,el.scrollHeight));
   const bottom=await geometry(page);checkBounds(bottom);
   assert.ok(bottom.mainY>0,'start page actually scrolled');
   for(const key of ['header','main','dock','nav'])assert.deepEqual(bottom[key],initial[key],`${key} moved while main scrolled`);
   const lastLink=await page.locator('[data-confirmed-socials] a').last().boundingBox();
   assert.ok(lastLink.y+lastLink.height<=bottom.main.bottom+1,'last footer button fully reachable');

   // Opening/closing a scrollable help dialog must not move the underlying page.
   await page.locator('.topbar [data-info]').click();
   await page.locator('#info-dialog[open]').waitFor();
   await page.waitForFunction(()=>!document.querySelector('#info-content').hasAttribute('aria-busy'));
   await page.locator('#info-content').evaluate(el=>el.scrollTop=el.scrollHeight);
   assert.equal((await geometry(page)).mainY,bottom.mainY,'background moved behind help');
   await page.locator('#close-info').click();await page.waitForTimeout(80);
   assert.equal((await geometry(page)).mainY,bottom.mainY,'closing help changed scroll position');
   checkBounds(await geometry(page));

   // A changing browser bar reduces the visual viewport without changing the
   // layout viewport. Both bottom controls must use the same coordinates.
   for(const shrink of [36,80,20]){
    await visualViewport(page,{height:height-shrink,offsetTop:0,scale:1});checkBounds(await geometry(page));
   }
   await visualViewport(page,{height:height-80,offsetTop:24});checkBounds(await geometry(page));
   const beforeZoom=await geometry(page);
   await visualViewport(page,{height:height/2,offsetTop:80,scale:2});
   const zoomed=await geometry(page);assert.equal(zoomed.viewport,beforeZoom.viewport,'pinch zoom must not shrink app layout');assert.deepEqual(zoomed.nav,beforeZoom.nav,'pinch zoom must not hide/reposition navigation');
   await visualViewport(page,{height,offsetTop:0,scale:1});

   // All three real embedded frontends share the corrected outer geometry.
   for(const area of ['garten','rezepte','abnehmen']){
    await page.locator(`.shell-nav [data-open=${area}]`).click();
    const handle=await page.waitForSelector(`iframe[name=unser-zuhause-${area}]`);const child=await handle.contentFrame();
    await child.waitForLoadState('domcontentloaded');await page.waitForTimeout(180);
    checkBounds(await geometry(page),true);
    await child.evaluate(()=>{document.querySelector('main')?.scrollTo(0,1000);window.scrollTo(0,1000);});
    checkBounds(await geometry(page),true);
    await visualViewport(page,{height:height-50,offsetTop:0,scale:1});checkBounds(await geometry(page),true);
    await visualViewport(page,{height,offsetTop:0,scale:1});
   }
   await page.locator('#app-nav-home').click();await page.waitForTimeout(80);
   assert.equal((await geometry(page)).mainY,0,'Start must return to top of actual scroll container');

   if(width===390){
    await page.locator('.shell-nav [data-open=abnehmen]').click();
    const child=page.frame({name:'unser-zuhause-abnehmen'});
    const input=child.locator('input[type=email]:visible').first();await input.focus();await page.waitForTimeout(180);
    await child.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(100);
    const before=await child.evaluate(()=>({y:scrollY,mainY:document.querySelector('main').scrollTop,inputTop:document.activeElement.getBoundingClientRect().top}));
    assert.ok(before.inputTop<0,'previous input must be outside view for regression');
    await child.evaluate(()=>dispatchEvent(new Event('resize')));await page.waitForTimeout(80);
    const after=await child.evaluate(()=>({y:scrollY,mainY:document.querySelector('main').scrollTop}));
    assert.equal(after.y,before.y,'ordinary resize pulled page back to previously focused input');
    assert.equal(after.mainY,before.mainY,'ordinary resize pulled inner scroller back');
    // Zoom with a focused iframe must not be mistaken for an onscreen keyboard.
    const normal=await geometry(page);
    await visualViewport(page,{height:height/2,offsetTop:40,scale:2});
    assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('keyboard-open')),false);
    assert.equal(await page.locator('.app-floating-navigation').isVisible(),true);
    assert.equal((await geometry(page)).viewport,normal.viewport);
    await visualViewport(page,{height,offsetTop:0,scale:1});
    // Actual keyboard transition may reveal the field once, without moving
    // the outer shell or leaving navigation over the input area.
    await input.focus();
    await visualViewport(page,{height:430,offsetTop:30,scale:1});
    assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('keyboard-open')),true);
    assert.equal(await page.locator('.shell-nav').isVisible(),false);
    assert.equal(await page.locator('.app-floating-navigation').isVisible(),false);
    const field=await input.boundingBox();const frame=await page.locator('.app-frame:visible').boundingBox();
    assert.ok(field.y>=frame.y-1&&field.y+field.height<=frame.y+frame.height+1,'focused input is visible with keyboard');
    assert.equal((await geometry(page)).scrollY,0,'keyboard must not scroll outer document');
    await visualViewport(page,{height,offsetTop:0,scale:1});checkBounds(await geometry(page),true);
    // Portrait → landscape → portrait with the embedded app still open.
    for(const size of [{width:844,height:390},{width,height}]){
     await page.setViewportSize(size);await visualViewport(page,{height:size.height,offsetTop:0,scale:1});checkBounds(await geometry(page),true);
    }
   }
   assert.deepEqual(x.missing,[],'all assets resolve');
   // Firefox reports an SDK-caught, nonblocking LockManager contention through
   // Playwright's protocol as well. Actual window errors/rejections remain fatal.
   const errors=x.pageErrors.filter(message=>engine!=='firefox'||!/^Acquiring an exclusive Navigator LockManager lock "lock:sb-[a-z]+-auth-token" immediately failed$/.test(message));
   assert.deepEqual(errors,[],'no uncaught JavaScript errors');
   let nativeSelectCspReports=0;
   for(const frame of page.frames()){
    const audit=await frame.evaluate(()=>window.__audit);
    assert.deepEqual(audit?.errors,[]);assert.deepEqual(audit?.rejections,[]);
    // WebKit 27.2 reports its own native <select> styling as inline CSS, even
    // on an otherwise empty strict-CSP page. Keep these diagnostics visible;
    // do not relax the production CSP to silence a browser-generated report.
    const csp=(audit?.csp||[]).filter(event=>{
     const nativeSelect=engine==='webkit'&&new URL(frame.url()).pathname==='/abnehmen/'&&event.directive==='style-src-attr'&&event.url==='inline';
     if(nativeSelect)nativeSelectCspReports++;
     return !nativeSelect;
    });
    assert.deepEqual(csp,[],frame.url());
   }
   await page.locator('.shell-nav [data-open=home]').click();
   await page.locator('#main').evaluate(el=>el.scrollTop=el.scrollHeight);
   // Screenshot tools may inject a caret stylesheet; capture after CSP checks.
   await page.screenshot({path:path.join(reportDir,`${engine}-${width}-bottom.png`),caret:'initial'});
   console.log(JSON.stringify({engine,width,height,pass:true,nativeSelectCspReports}));
  }catch(error){await page.screenshot({path:path.join(reportDir,`${engine}-${width}-failure.png`)});throw error;}
  finally{await x.close();}
 }
}finally{await browser.close();}
