import {createSharedAuth} from '../../src/shared-auth.mjs';
import config from '../../config.json';
/* Shared logout UI. Only session availability is exposed here, never tokens. */
(()=>{
 'use strict';
 const localAuth=createSharedAuth({projectUrl:config.supabaseUrl,legacyKey:'abnehmen-auth'});
 const AUTH=localAuth.storageKey;
 const root=document.documentElement;
 const hub=window.self===window.top&&root.dataset.appShell==='unser-zuhause-v1';
 const framed=window.unserZuhauseFrame===true;
 if(window.self!==window.top&&!framed)return;
 let adapter=null,pending=false,leaving=false;
 function storedValue(){try{return localStorage.getItem(AUTH)||(!localStorage.getItem(AUTH+':shared-v1')&&(sessionStorage.getItem(AUTH)||sessionStorage.getItem('abnehmen-auth')))||null;}catch{return null;}}
 function storedIdentity(){try{const session=JSON.parse(storedValue()),claims=JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));return session.user.id+':'+claims.session_id;}catch{return storedValue();}}
 let pageSession=storedIdentity();
 const stored=()=>Boolean(storedValue());
 function hasSession(){return stored()||Boolean(adapter?.isSignedIn?.());}
 function refresh(){root.classList.toggle('has-session-logout',hasSession());window.dispatchEvent(new Event('ramona-session-state'));}
 function announce(text){let status=document.getElementById('app-navigation-status');if(!status){status=document.createElement('p');status.id='app-navigation-status';status.className='app-navigation-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');document.body.append(status);}status.textContent=text;status.hidden=!text;}
 function contexts(){const list=[window];if(hub)for(const frame of document.querySelectorAll('#frame-host iframe'))try{if(frame.contentWindow?.unserZuhauseFrame===true)list.push(frame.contentWindow);}catch{}return list;}
 function isBusy(){return Boolean(adapter?.isBusy?.()||document.querySelector('form[data-busy],form[aria-busy="true"],button[aria-busy="true"]'));}
 function hasDrafts(){return Boolean(adapter?.hasDrafts?.()||document.querySelector('form[data-dirty="true"],[data-drawing="true"]'));}
 async function prepare(){return adapter?.prepare?await adapter.prepare():true;}
 // A fresh document also disposes retained frames, private dialogs, object URLs
 // and pending render callbacks. It cannot display a previous account's DOM.
 function reloadDocument(heading,text){
  try{adapter?.dispose?.();}catch{}
  const main=document.createElement('main');main.className='session-logged-out';
  const title=document.createElement('h1');title.textContent=heading;
  const copy=document.createElement('p');copy.textContent=text;
  main.append(title,copy);document.body.replaceChildren(main);
  const target=hub?'/abnehmen/zuhause/#home':location.pathname;
  history.replaceState(null,'',target);location.reload();
 }
 function finish(){
  if(leaving||stored())return;
  leaving=true;
  if(framed){try{window.parent.ramonaSessionActions?.finish();}catch{}}
  reloadDocument('Du bist abgemeldet.','Die gemeinsame Anmeldung in diesem Browser wurde beendet.');
 }
 async function logout(){
  if(framed)return window.parent.ramonaSessionActions?.logout();
  if(pending||leaving)return false;
  const participants=contexts().map(context=>context.ramonaSessionActions).filter(Boolean);
  if(participants.some(item=>item.isBusy())){announce('Bitte warte, bis die laufende Speicherung abgeschlossen ist.');return false;}
  pending=true;refresh();
  try{
   for(const item of participants)if(await item.prepare()===false)return false;
   if(participants.some(item=>item.hasDrafts())&&!confirm('Es gibt noch ungespeicherte Eingaben. Aus allen Apps in diesem Browser abmelden und diese Eingaben verwerfen?'))return false;
   // Recheck after confirmations/async note saves, before ending the session.
   if(participants.some(item=>item.isBusy())){announce('Bitte warte, bis die laufende Speicherung abgeschlossen ist.');return false;}
   if(leaving)return false;
   const expectedSession=storedValue()||undefined;
   announce('Du wirst in diesem Browser abgemeldet …');
   const connected=participants.find(item=>item.canSignOut());
   let result;
   if(connected)result=await connected.signOut({expectedSession});
   else try{result=await (await import('/abnehmen/zuhause/logout-client.js?v=20261117')).signOutBrowserSession({expectedSession});}
   catch{result=await localAuth.signOut({expectedSession});}
   if(result?.error)throw result.error;
   if(stored()){announce('Die Anmeldung hat sich inzwischen geändert. Bitte erneut auf „Abmelden“ tippen.');return false;}
   finish();return true;
  }catch{announce('Die Abmeldung konnte nicht vollständig abgeschlossen werden. Bitte erneut versuchen.');return false;}
  finally{pending=false;if(!leaving)refresh();}
 }
 const api=Object.freeze({register(value){adapter=value;refresh();},hasSession,refresh,logout,finish,isBusy,hasDrafts,prepare,canSignOut:()=>typeof adapter?.signOut==='function',signOut:options=>adapter.signOut(options),get pending(){return pending;},get leaving(){return leaving;}});
 Object.defineProperty(window,'ramonaSessionActions',{value:api,writable:false,configurable:false});
 window.addEventListener('ramona-session-changed',refresh);
 window.addEventListener('ramona-signed-out',()=>{if(!stored())finish();else refresh();});
 window.addEventListener('storage',event=>{
  if(event.key===AUTH&&event.oldValue&&!event.newValue&&!stored())finish();
  else if(event.key===AUTH||event.key===AUTH+':shared-v1')refresh();
 });
 window.addEventListener('pagehide',()=>{pageSession=storedIdentity();});
 window.addEventListener('pageshow',event=>{
  if(event.persisted&&!stored())finish();
  else if(event.persisted&&storedIdentity()!==pageSession&&!leaving){leaving=true;reloadDocument('Anmeldung wird aktualisiert.','Die App wird für die aktuelle Anmeldung neu geladen.');}
  else refresh();
 });
 refresh();
})();
