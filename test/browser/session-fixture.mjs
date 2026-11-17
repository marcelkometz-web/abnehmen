import {fixture} from './browser-helper.mjs';
export const AUTH='sb-wwybkswpyoyowciumxda-auth-token';
export const USER='11111111-1111-4111-8111-111111111111';
const FAMILY='22222222-2222-4222-8222-222222222222';
export async function sessionFixture(browser,{viewport={width:390,height:844},offline=false,blockLazy=false,noBroadcast=false,hangLogout=false}={}){
 const logouts=[];
 const f=await fixture(browser,{viewport,init:()=>{
  const key='sb-wwybkswpyoyowciumxda-auth-token';
  if(localStorage.getItem('__session_test_seeded'))return;
  const uid='11111111-1111-4111-8111-111111111111';
  const encode=value=>btoa(JSON.stringify(value)).replaceAll('=','').replaceAll('+','-').replaceAll('/','_');
  const jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,session_id:'33333333-3333-4333-8333-333333333333'})+'.synthetic';
  localStorage.setItem(key,JSON.stringify({access_token:jwt,refresh_token:'synthetic-refresh',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:uid,email:'audit@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{}}}));
  localStorage.setItem(key+':activity',String(Date.now()));localStorage.setItem(key+':shared-v1','1');localStorage.setItem('__session_test_seeded','1');
  localStorage.setItem('ramonas-garten-weather:/garten/','off');
 },route:async(route,url,req)=>{
  if(blockLazy&&url.pathname==='/abnehmen/zuhause/logout-client.js'){await route.abort('internetdisconnected');return true;}
  if(!url.hostname.endsWith('.supabase.co'))return false;
  const send=async(json,status=200)=>{await route.fulfill({status,json});return true;};
  if(url.pathname.includes('/auth/v1/')){
   if(url.pathname.endsWith('/logout')){logouts.push(url.searchParams.get('scope'));if(hangLogout)return true;if(offline)await route.abort('internetdisconnected');else await route.fulfill({status:204});return true;}
   return send({id:USER,email:'audit@example.invalid',app_metadata:{},user_metadata:{}});
  }
  if(url.pathname.endsWith('/recipes-daily'))return send({recipes:[]});
  if(url.pathname.endsWith('/recipes-api')){
   const body=req.postDataJSON();if(body.action!=='boot')throw Error('Unexpected recipe write in logout test');
   return send({recipes:[],notes:[],rights:[],canEdit:true,admin:false});
  }
  if(url.pathname.includes('/rpc/')){
   const rpc=url.pathname.split('/').at(-1);
   if(rpc==='rg_app_capabilities')return send({blocked:false,maintenance:false,maintenance_access:false,ai:false,forum:true});
   if(rpc==='rg_invitation')return send({pending:false});
   if(rpc==='ab_current_diary')return send(USER);
   if(rpc==='ab_shared_ai_status')return send({configured:false,shared:true,provider:'openai',model:'synthetic'});
   return send(null);
  }
  if(req.method()!=='GET')throw Error('Unexpected database write in logout test: '+url.pathname);
  const tables={
   rg_members:[{user_id:USER,family_id:FAMILY,role:'owner',joined_at:'2026-11-01T12:00:00Z'}],
   rg_families:[{id:FAMILY,name:'Synthetischer Testgarten',settings_version:1,growing_settings:{}}],rg_profiles:[],
   ab_access:[{enabled:true,diary_user_id:USER}],ab_diary_state:[{revision:1,last_saved_at:'2026-11-01T12:00:00Z'}],ab_profile:[{user_id:USER,height_cm:170}],ab_preferences:[{user_id:USER,birth_year:1986,activity_level:'active'}]
  };
  const rows=tables[url.pathname.split('/').at(-1)]||[];
  return send((req.headers().accept||'').includes('object+json')?rows[0]||null:rows);
 }});
 if(noBroadcast)await f.context.addInitScript(()=>{window.BroadcastChannel=undefined;});
 await f.context.routeWebSocket('**/*',socket=>socket.close());
 return {...f,logouts};
}
