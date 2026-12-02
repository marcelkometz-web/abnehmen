import {createClient} from '@supabase/supabase-js';
import {createSharedAuth} from '../../src/shared-auth.mjs';
import config from '../../config.json';

export function createFamilySessionClient({autoRefreshToken=false}={}){
 const shared=createSharedAuth({projectUrl:config.supabaseUrl,legacyKey:'abnehmen-auth'});
 const client=createClient(config.supabaseUrl,config.supabasePublishableKey,{
  auth:{storageKey:shared.storageKey,storage:shared.storage,persistSession:true,autoRefreshToken,detectSessionInUrl:false},
  global:{fetch:(input,options={})=>fetch(input,{...options,cache:'no-store',signal:options.signal||AbortSignal.timeout(12000)})}
 });
 shared.bind(client);
 return {client,shared};
}

// Loaded only if Zuhause has no already initialized embedded auth client.
export async function signOutBrowserSession(options){
 const {shared}=createFamilySessionClient();
 return shared.signOut(options);
}
