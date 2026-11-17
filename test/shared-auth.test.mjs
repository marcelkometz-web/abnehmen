import test from 'node:test';
import assert from 'node:assert/strict';
import {createSharedAuth,IDLE_MS} from '../src/shared-auth.mjs';
const projectUrl='https://shared-test.supabase.co';
const store=()=>{const data=new Map();return{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};};
const raw=(id='one',sessionId='session-one',token='access',exp)=>JSON.stringify({access_token:Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({session_id:sessionId,exp})).toString('base64url')+'.'+token,refresh_token:'refresh-only',user:{id}});
function fixture(){let time=1000000;const shared=store(),tab=store(),documentObject=new EventTarget(),timers={setTimeout:()=>{},setInterval:()=>({unref(){}})};const options={projectUrl,sharedStorage:shared,tabStorage:tab,now:()=>time,documentObject,windowObject:new EventTarget(),timers};return{shared,tab,documentObject,options,advance:n=>{time+=n;}};}
test('migrates the current legacy login once and reuses it from another tab',()=>{
 const f=fixture();f.tab.setItem('abnehmen-auth',raw());const a=createSharedAuth({...f.options,legacyKey:'abnehmen-auth'});
 assert.equal(a.storage.getItem(a.storageKey),raw());assert.equal(f.tab.getItem('abnehmen-auth'),null);
 const b=createSharedAuth({...f.options,tabStorage:store()});assert.equal(b.storageKey,a.storageKey);assert.equal(b.storage.getItem(b.storageKey),raw());
});
test('logout clears the shared login and prevents resurrection by a legacy tab',()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());const olderTab=store();olderTab.setItem('abnehmen-auth',raw());
 a.storage.removeItem(a.storageKey);const b=createSharedAuth({...f.options,tabStorage:olderTab,legacyKey:'abnehmen-auth'});
 assert.equal(b.storage.getItem(b.storageKey),null);assert.equal(olderTab.getItem('abnehmen-auth'),null);
});
test('background refresh and page loads cannot extend the idle deadline',()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());f.advance(IDLE_MS-1);
 a.storage.setItem(a.storageKey,raw('one','session-one','refreshed'));createSharedAuth({...f.options,tabStorage:store()});f.advance(2);
 assert.equal(a.isIdle(),true);assert.equal(a.storage.getItem(a.storageKey),null);
 a.storage.setItem(a.storageKey,raw('one','session-one','late-refresh'));assert.equal(a.storage.getItem(a.storageKey),null);
});
test('real activity in another app extends the shared deadline; synthetic activity does not',()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());const listeners=new Map(),doc={hidden:false,addEventListener:(name,fn)=>listeners.set(name,fn)},b=createSharedAuth({...f.options,documentObject:doc});
 b.bind({auth:{onAuthStateChange(){},signOut:async()=>({error:null})}});f.advance(IDLE_MS-1000);
 listeners.get('pointerdown')({isTrusted:true});f.advance(1001);assert.equal(a.isIdle(),false);
 f.advance(IDLE_MS-2000);listeners.get('pointerdown')({isTrusted:false});f.advance(1000);assert.equal(a.isIdle(),true);
});
test('a fresh authenticated session can replace an expired one without accepting a stale refresh',()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());f.advance(IDLE_MS);
 a.storage.setItem(a.storageKey,raw('one','new-login-session'));assert.equal(a.isIdle(),false);assert.equal(a.storage.getItem(a.storageKey),raw('one','new-login-session'));
});
test('password recovery state survives reload and is scoped to its authenticated session',()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());let notify;
 a.bind({auth:{onAuthStateChange(fn){notify=fn;},signOut:async()=>({error:null})}});
 notify('PASSWORD_RECOVERY',JSON.parse(raw()));assert.equal(a.isRecovering(JSON.parse(raw())),true);
 const b=createSharedAuth({...f.options,tabStorage:store()});assert.equal(b.isRecovering(JSON.parse(raw())),true);assert.equal(b.isRecovering(JSON.parse(raw('one','different-session'))),false);
 a.finishRecovery();assert.equal(b.isRecovering(JSON.parse(raw())),false);
});
test('idle expiry clears the browser session even when server sign-out is unavailable',async()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());let calls=0;
 a.bind({auth:{onAuthStateChange(){},async signOut(){calls++;if(calls===1)throw Error('offline');assert.equal(a.storage.getItem(a.storageKey),null);return{error:null};}}});
 f.advance(IDLE_MS);await a.expire();assert.equal(calls,2);assert.equal(a.storage.getItem(a.storageKey),null);
});

const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};
const bind=(auth,signOut)=>auth.bind({auth:{onAuthStateChange(){},signOut}});
test('manual logout uses local scope, clears credentials and reports only token-free events',async()=>{
 const f=fixture(),a=createSharedAuth(f.options),events=[];
 for(const name of['ramona-session-changed','ramona-signed-out'])f.options.windowObject.addEventListener(name,event=>events.push(event));
 a.storage.setItem(a.storageKey,raw());a.storage.setItem(a.storageKey+'-code-verifier','private-verifier');a.storage.setItem(a.storageKey+'-user','private-user');
 bind(a,async options=>{assert.deepEqual(options,{scope:'local'});a.storage.removeItem(a.storageKey);return{error:null};});
 const result=await a.signOut();assert.deepEqual(result,{error:null,remoteSignedOut:true});
 assert.equal(f.shared.getItem(a.storageKey),null);assert.equal(f.shared.getItem(a.storageKey+':activity'),null);assert.equal(f.shared.getItem(a.storageKey+'-code-verifier'),null);assert.equal(f.shared.getItem(a.storageKey+'-user'),null);
 assert.equal(events.filter(event=>event.type==='ramona-signed-out').length,1);assert.ok(events.some(event=>event.type==='ramona-session-changed'));
 assert.ok(events.every(event=>event.detail===undefined));
 const marker=f.shared.getItem(a.storageKey+':signed-out');assert.ok(marker.includes('session-one'));assert.ok(!marker.includes('refresh-only'));assert.ok(!marker.includes(JSON.parse(raw()).access_token));
});
test('manual logout is local and fail-closed when the server returns an error or throws',async()=>{
 for(const throws of[false,true]){
  const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());let calls=0;
  bind(a,async()=>{calls++;if(calls===1){if(throws)throw Error('offline');return{error:Error('offline')};}assert.equal(a.storage.getItem(a.storageKey),null);return{error:null};});
  assert.deepEqual(await a.signOut(),{error:null,remoteSignedOut:false});assert.equal(calls,2);assert.equal(f.shared.getItem(a.storageKey),null);
 }
});
test('logout works before the lazy SDK is available and clears recovery artifacts',async()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());a.storage.setItem(a.storageKey+'-code-verifier','private');a.storage.setItem(a.storageKey+'-user','private');f.shared.setItem(a.storageKey+':recovery','one:session-one');
 assert.deepEqual(await a.signOut({expectedSession:raw()}),{error:null,remoteSignedOut:false});
 for(const key of[a.storageKey,a.storageKey+'-code-verifier',a.storageKey+'-user',a.storageKey+':recovery'])assert.equal(f.shared.getItem(key),null);
});
test('a late refresh cannot resurrect a logged-out session, but a fresh login still works',async()=>{
 const f=fixture(),a=createSharedAuth(f.options),b=createSharedAuth({...f.options,tabStorage:store()});a.storage.setItem(a.storageKey,raw());
 await a.signOut();b.storage.setItem(b.storageKey,raw('one','session-one','late-refresh'));
 assert.equal(f.shared.getItem(a.storageKey),null);assert.equal(b.storage.getItem(b.storageKey),null);
 b.storage.setItem(b.storageKey,raw('one','fresh-session','fresh-access'));assert.equal(a.storage.getItem(a.storageKey),raw('one','fresh-session','fresh-access'));
});
test('ordinary SDK removal also blocks a late refresh of that same session',()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());a.storage.removeItem(a.storageKey);a.storage.setItem(a.storageKey,raw('one','session-one','late'));
 assert.equal(f.shared.getItem(a.storageKey),null);
});
test('a delayed successful logout may revoke only the original session and preserves a new login',async()=>{
 const f=fixture(),a=createSharedAuth(f.options),b=createSharedAuth({...f.options,tabStorage:store()}),gate=deferred();let signedOut=0;
 f.options.windowObject.addEventListener('ramona-signed-out',()=>signedOut++);a.storage.setItem(a.storageKey,raw());
 bind(a,async()=>{await gate.promise;assert.equal(a.storage.getItem(a.storageKey),raw(),'SDK sees only the captured session');a.storage.removeItem(a.storageKey+'-code-verifier');a.storage.removeItem(a.storageKey);return{error:null};});
 const pending=a.signOut();b.storage.setItem(b.storageKey,raw('one','fresh-session'));b.storage.setItem(b.storageKey+'-code-verifier','new-verifier');gate.resolve();
 const result=await pending;assert.ok(result.error);assert.equal(result.remoteSignedOut,true);assert.equal(f.shared.getItem(a.storageKey),raw('one','fresh-session'));assert.equal(f.shared.getItem(a.storageKey+'-code-verifier'),'new-verifier');assert.equal(signedOut,0);
});
test('an offline logout response cannot erase a login created while its request was pending',async()=>{
 const f=fixture(),a=createSharedAuth(f.options),b=createSharedAuth({...f.options,tabStorage:store()}),gate=deferred();a.storage.setItem(a.storageKey,raw());let calls=0;
 bind(a,async()=>{calls++;await gate.promise;return{error:Error('offline')};});
 const pending=a.signOut();b.storage.setItem(b.storageKey,raw('two','fresh-session'));gate.resolve();
 assert.ok((await pending).error);assert.equal(calls,1);assert.equal(f.shared.getItem(a.storageKey),raw('two','fresh-session'));
});
test('the local SDK cleanup cannot submit or remove a newly created session',async()=>{
 const f=fixture(),a=createSharedAuth(f.options),b=createSharedAuth({...f.options,tabStorage:store()}),cleanupStarted=deferred(),release=deferred();a.storage.setItem(a.storageKey,raw());let calls=0;
 bind(a,async()=>{if(++calls===1)return{error:Error('offline')};cleanupStarted.resolve();await release.promise;assert.equal(a.storage.getItem(a.storageKey),null,'cleanup has no remote token');a.storage.removeItem(a.storageKey);return{error:null};});
 const pending=a.signOut();await cleanupStarted.promise;b.storage.setItem(b.storageKey,raw('two','fresh-session'));release.resolve();
 assert.ok((await pending).error);assert.equal(f.shared.getItem(a.storageKey),raw('two','fresh-session'));
});
test('an obsolete caller snapshot is rejected before logout and does not emit a signed-out event',async()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw('one','fresh-session'));let calls=0,events=0;
 bind(a,async()=>{calls++;return{error:null};});f.options.windowObject.addEventListener('ramona-signed-out',()=>events++);
 assert.ok((await a.signOut({expectedSession:raw()})).error);assert.equal(calls,0);assert.equal(events,0);assert.equal(f.shared.getItem(a.storageKey),raw('one','fresh-session'));
});
test('repeated logout clicks share one pending SDK operation',async()=>{
 const f=fixture(),a=createSharedAuth(f.options),gate=deferred();a.storage.setItem(a.storageKey,raw());let calls=0;
 bind(a,async()=>{calls++;await gate.promise;a.storage.removeItem(a.storageKey);return{error:null};});
 const first=a.signOut(),second=a.signOut();gate.resolve();assert.deepEqual(await first,{error:null,remoteSignedOut:true});assert.deepEqual(await second,{error:null,remoteSignedOut:true});assert.equal(calls,1);
});
test('logout markers are bounded, contain no tokens and outlive the original JWT briefly',()=>{
 const f=fixture(),a=createSharedAuth(f.options);
 for(let i=0;i<20;i++){a.storage.setItem(a.storageKey,raw('one','session-'+i));a.storage.removeItem(a.storageKey);}
 let entries=JSON.parse(f.shared.getItem(a.storageKey+':signed-out'));assert.equal(entries.length,16);assert.deepEqual(Object.keys(entries[0]).sort(),['id','until']);
 const expiry=1000000+3600000;a.storage.setItem(a.storageKey,raw('one','expiring-session','access',expiry/1000));a.storage.removeItem(a.storageKey);entries=JSON.parse(f.shared.getItem(a.storageKey+':signed-out'));assert.equal(entries.at(-1).until,expiry+IDLE_MS);
 f.advance(3600000);a.storage.setItem(a.storageKey,raw('one','expiring-session','late'));assert.equal(f.shared.getItem(a.storageKey),null);
});
test('real storage failures are returned and never announced as a successful logout',async()=>{
 const f=fixture(),a=createSharedAuth(f.options);a.storage.setItem(a.storageKey,raw());let events=0;
 f.options.windowObject.addEventListener('ramona-signed-out',()=>events++);
 const set=f.shared.setItem;f.shared.setItem=(key,value)=>{if(key===a.storageKey+':signed-out')throw Error('storage unavailable');set(key,value);};
 const result=await a.signOut();assert.match(result.error.message,/storage unavailable/);assert.equal(result.remoteSignedOut,false);assert.equal(events,0);
});
