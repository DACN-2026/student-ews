import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readApiJson} from '../lib/api-data';
import {ApiResponseCache} from '../lib/api-response-cache';

async function main(){
 type Items={items:Array<{id:string}>};
 const result={completedAt:"",totals:{pass:0,fail:0},preparedAt:new Date().toISOString(),target:'http://127.0.0.1:3131/sews',type:'Actual client libraries over Postman local HTTP simulation; no browser UI; no real credentials',checks:[] as Array<{name:string;status:string;detail?:unknown;message?:string}>};
 const dir='docs/reports/evidence/part6';
 fs.writeFileSync(dir+'/faults-expected.json',JSON.stringify({preparedAt:result.preparedAt,expected:'401/403/500, HTML, socket disconnect and timeout reject; errors not cached; aborted old key cannot replace newer key',writes:'No database client or authenticated evaluation request exists in this harness'},null,2));
 const url=(route:string)=>result.target+route;
 async function check(name:string,fn:()=>Promise<unknown>){try{result.checks.push({name,status:'PASS technical subcheck',detail:await fn()})}catch(e:unknown){result.checks.push({name,status:'FAIL',message:e instanceof Error?e.message:String(e)})}}
 for(const status of [401,403,500])await check('HTTP '+status+' rejects rather than empty list',async()=>{const response=await fetch(url('/items?status='+status));assert.equal(response.status,status);await assert.rejects(readApiJson(response),new RegExp(String(status)));return{status}});
 await check('invalid non-JSON success rejects',async()=>{await assert.rejects(readApiJson(await fetch(url('/invalid'))),/không hợp lệ/);return{http:200,contentType:'text/html'}});
 await check('socket disconnect rejects',async()=>{const r=await fetch(url('/disconnect'));assert.equal(r.status,502);await assert.rejects(readApiJson(r));await assert.rejects(fetch('http://127.0.0.1:1/'));return{simulationProxyStatus:502,closedPortNetworkRejected:true}});
 await check('timeout abort rejects instead of empty success',async()=>{await assert.rejects(fetch(url('/items?delay=400'),{signal:AbortSignal.timeout(40)}));return{clientTimeoutMs:40,serverDelayMs:400}});
 await check('failed responses never cached; next successful request recovers',async()=>{const cache=new ApiResponseCache();cache.setScope('TEST-P6');const failed=await cache.request('same-key',()=>fetch(url('/items?status=403')));assert.equal(failed.status,403);assert.equal(cache.has('same-key'),false);const ok=await cache.request('same-key',()=>fetch(url('/items?id=RECOVERED')));assert.equal((await readApiJson<Items>(ok)).items[0].id,'RECOVERED');return{failed:403,recovered:200}});
 await check('rapid filter changes keep distinct responses and abort obsolete request',async()=>{const cache=new ApiResponseCache();cache.setScope('TEST-P6');const controller=new AbortController();const old=cache.request('student=A&period=1',signal=>fetch(url('/items?id=A&delay=200'),{signal}),controller.signal);const rejection=assert.rejects(old,(e:unknown)=>e instanceof Error&&e.name==='AbortError');const next=await cache.request('student=B&period=2',signal=>fetch(url('/items?id=B'),{signal}));controller.abort();await rejection;assert.equal((await readApiJson<Items>(next)).items[0].id,'B');assert.equal(cache.has('student=A&period=1'),false);assert.equal(cache.peek<Items>('student=B&period=2')?.items[0].id,'B');cache.setScope('TEST-OTHER-USER');assert.equal(cache.has('student=B&period=2'),false);return{newSelection:'B',oldAborted:true,userScopeCleared:true}});
 result.completedAt=new Date().toISOString();result.totals={pass:result.checks.filter((x)=>x.status.startsWith('PASS')).length,fail:result.checks.filter((x)=>x.status==='FAIL').length};fs.writeFileSync(dir+'/faults-client.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(result.totals.fail)process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
