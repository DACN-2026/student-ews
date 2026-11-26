const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const s=JSON.parse(fs.readFileSync('.codex-qa/system-test/private.json','utf8'));
assert.equal(s.marker,'SEWS-TEST-ONLY-v1');assert.equal(new URL(s.databaseUrl).host,'127.0.0.1:54832');assert.equal(new URL(s.databaseUrl).pathname,'/sews_system_test');
const label=process.argv[2]||'before',dir='docs/reports/evidence/followup-20261103';fs.mkdirSync(dir,{recursive:true});assert.match(label,/^[a-z0-9-]+$/);assert.ok(!fs.existsSync(`${dir}/auth-${label}.json`));
const out={label,preparedAt:new Date().toISOString(),expected:'Logout immediately rejects old access and refresh; independent session remains valid; refresh invalidates old access; stale-token logout revokes rotated descendants; access-only logout works.',requests:[],checks:[]};
async function request(cookie,route,body,headers={}){const r=await fetch('http://127.0.0.1:3101/api/v1/auth/'+route,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:3100',...(cookie?{cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});out.requests.push({route,status:r.status});return r;}
const cookies=r=>r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
async function login(){const r=await request('', 'login',{username:'TEST-P5-ADMIN',password:s.accounts['TEST-P5-ADMIN']});assert.equal(r.status,200);return cookies(r);}
async function check(name,fn){try{out.checks.push({name,status:'PASS',detail:await fn()})}catch(e){out.checks.push({name,status:'FAIL',error:e.message})}}
async function main(){
 const a=await login(),b=await login();assert.equal((await request(a,'me')).status,200);
 const logout=await request(a,'logout',{});assert.equal(logout.status,200);
 await check('logout revokes copied access immediately; another session survives',async()=>{const old=await request(a,'me'),other=await request(b,'me'),refresh=await request(a,'refresh',{});assert.equal(other.status,200);assert.equal(refresh.status,401);assert.equal(old.status,401);return{copiedAccess:old.status,independentSession:other.status,refresh:refresh.status}});
 const c=await login(),r=await request(c,'refresh',{});assert.equal(r.status,200);const rotated=cookies(r);
 await check('refresh makes old access inactive and new access valid',async()=>{const old=await request(c,'me'),next=await request(rotated,'me');assert.equal(old.status,401);assert.equal(next.status,200);return{old:old.status,next:next.status}});
 await request(c,'logout',{});
 await check('logout with stale cookies revokes rotated descendant',async()=>{const old=await request(rotated,'me'),refresh=await request(rotated,'refresh',{});assert.equal(old.status,401);assert.equal(refresh.status,401);return{access:old.status,refresh:refresh.status}});
 const d=await login(),access=d.split('; ').find(x=>x.startsWith('sms_access_token='));assert.ok(access);
 await request(access,'logout',{});
 await check('access-only logout revokes matching session without refresh cookie',async()=>{const replay=await request(access,'me');assert.equal(replay.status,401);return{copiedAccess:replay.status}});
 if(label!=='before')await check('concurrent logout and refresh cannot leave a live successor session',async()=>{
  const rounds=[];
  for(let i=0;i<5;i++){
   const session=await login();const [refresh,logout]=await Promise.all([request(session,'refresh',{}),request(session,'logout',{})]);assert.equal(logout.status,200);assert.ok([200,401].includes(refresh.status));
   const original=await request(session,'me');assert.equal(original.status,401);
   let successor=null;if(refresh.status===200){const next=cookies(refresh);successor=(await request(next,'me')).status;assert.equal(successor,401);assert.equal((await request(next,'refresh',{})).status,401);}
   rounds.push({refresh:refresh.status,logout:logout.status,original:original.status,successor});
  }
  return rounds;
 });
 if(label!=='before')await check('expired signed access with a valid session rejects and refresh recovers',async()=>{
  const {SignJWT}=await import('jose'),cookie=await login(),access=cookie.split('; ').find(x=>x.startsWith('sms_access_token=')).slice('sms_access_token='.length),payload=JSON.parse(Buffer.from(access.split('.')[1],'base64url').toString());
  const expired=await new SignJWT({username:'TEST-P5-ADMIN'}).setProtectedHeader({alg:'HS256'}).setSubject(payload.sub).setJti(payload.jti).setIssuedAt(Math.floor(Date.now()/1000)-120).setExpirationTime(Math.floor(Date.now()/1000)-60).sign(new TextEncoder().encode(s.jwtSecret));
  const rejected=await request('', 'me',undefined,{authorization:'Bearer '+expired});assert.equal(rejected.status,401);const renewed=await request(cookie,'refresh',{});assert.equal(renewed.status,200);const next=cookies(renewed);assert.equal((await request(next,'me')).status,200);await request(next,'logout',{});return{expired:401,refresh:200,recovered:200};
 });
 if(label!=='before')await check('bearer-only logout revokes its session without any cookie',async()=>{const cookie=await login(),access=cookie.split('; ').find(x=>x.startsWith('sms_access_token=')).slice('sms_access_token='.length);const logout=await request('', 'logout',{}, {authorization:'Bearer '+access});assert.equal(logout.status,200);const old=await request('', 'me',undefined,{authorization:'Bearer '+access});assert.equal(old.status,401);return{logout:200,oldAccess:401}});
 await request(b,'logout',{});
 out.completedAt=new Date().toISOString();out.totals={pass:out.checks.filter(c=>c.status==='PASS').length,fail:out.checks.filter(c=>c.status==='FAIL').length};
}
main().catch(e=>{out.fatal=e.message;process.exitCode=1}).finally(()=>{fs.writeFileSync(`${dir}/auth-${label}.json`,JSON.stringify(out,null,2));console.log(JSON.stringify(out));if(label!=='before'&&out.totals?.fail)process.exitCode=1});
