// Isolate browser-generated CSP diagnostics without app data or real network calls.
import {launch} from './browser-helper.mjs';
const browser=await launch();
const engine=process.env.AUDIT_ENGINE||'chromium';
try{
 const context=await browser.newContext();
 await context.addInitScript(()=>{
  window.cspReports=[];
  document.addEventListener('securitypolicyviolation',event=>window.cspReports.push({directive:event.violatedDirective,uri:event.blockedURI,source:event.sourceFile,line:event.lineNumber}));
 });
 let content='';
 await context.route('**/*',async route=>{
  if(route.request().url().endsWith('/create.js'))return route.fulfill({contentType:'text/javascript',body:"document.createElement('select');"});
  await route.fulfill({contentType:'text/html',body:`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'"><body>${content}</body>`});
 });
 const page=await context.newPage();
 for(const [name,html]of [['plain','<h1>Test</h1>'],['native-select','<select></select>'],['detached-select','<script src="/create.js"></script>']]){
  content=html;await page.goto('https://csp-probe.invalid/'+name);await page.waitForTimeout(100);
  console.log(JSON.stringify({engine,name,reports:await page.evaluate(()=>window.cspReports)}));
 }
}finally{await browser.close();}
