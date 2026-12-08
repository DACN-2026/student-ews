const fs=require('node:fs'),assert=require('node:assert/strict'),ExcelJS=require('exceljs');
const fixtureLabel=process.env.PART6_FIXTURE_LABEL||'verified';assert.match(fixtureLabel,/^[a-z0-9-]+$/);
const state=JSON.parse(fs.readFileSync('.codex-qa/system-test/private.json','utf8')),fixture=JSON.parse(fs.readFileSync(`docs/reports/evidence/part6/${fixtureLabel}.json`,'utf8'));
assert.equal(state.marker,'SEWS-TEST-ONLY-v1');assert.equal(new URL(state.databaseUrl).host,'127.0.0.1:54832');
const label=process.argv[2]||'before',dir='docs/reports/evidence/part6',out={label,startedAt:new Date().toISOString(),expected:{run:fixture.ids.r1,rows:125,gpa:.7,policy:'TEST-P6 R1 internal fixture',permission:'Admin allowed; P5 advisor outside P6 scope denied; viewer without report.export denied'},requests:[]};assert.ok(!fs.existsSync(`${dir}/history-${label}.json`));
async function login(username){const r=await fetch('http://127.0.0.1:3101/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:3100'},body:JSON.stringify({username,password:state.accounts[username]})});assert.equal(r.status,200);return r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')}
async function main(){
 fs.writeFileSync(`${dir}/history-${label}-expected.json`,JSON.stringify(out.expected,null,2));
 for(const who of ['TEST-admin','TEST-P5-REPLACEMENT','TEST-P5-VIEWER']){
  const cookie=await login(who);
  for(const format of who==='TEST-admin'?['xlsx','pdf']:['xlsx']){
   const route=`academic-warnings/runs/${fixture.ids.r1}/export?format=${format}`;
   const r=await fetch('http://127.0.0.1:3101/api/v1/'+route,{headers:{cookie}}),bytes=Buffer.from(await r.arrayBuffer());out.requests.push({who,route,status:r.status,bytes:bytes.length});
   if(label==='before')continue;
   if(who!=='TEST-admin'){assert.ok([403,404].includes(r.status));continue;}
   assert.equal(r.status,200);fs.writeFileSync(`${dir}/history-${label}-r1.${format}`,bytes);
   if(format==='xlsx'){const wb=new ExcelJS.Workbook();await wb.xlsx.load(bytes);const sheet=wb.worksheets[0];assert.equal(sheet.rowCount-4,125);assert.ok(String(sheet.getCell(2,1).value).includes(out.expected.policy));for(let i=5;i<=sheet.rowCount;i++)assert.equal(sheet.getCell(i,5).value,.7);out.excel={rows:125,sourceGpa:.7,policy:sheet.getCell(2,1).value};}
  }
 }
 if(label.startsWith('scope')){
  const prior=JSON.parse(fs.readFileSync('docs/reports/evidence/part5/release.json','utf8'));
  const cookie=await login('TEST-P5-REPLACEMENT');
  const route=`academic-warnings/runs/${prior.ids.r1}/export?format=xlsx`;
  const r=await fetch('http://127.0.0.1:3101/api/v1/'+route,{headers:{cookie}});assert.equal(r.status,200);
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(await r.arrayBuffer()));const sheet=wb.worksheets[0];
  const codes=Array.from({length:sheet.rowCount-4},(_,i)=>String(sheet.getCell(i+5,1).value));assert.deepEqual(codes.sort(),['TEST-P5-A1','TEST-P5-A2']);
  const admin=await login('TEST-admin');const bff=await fetch(`http://127.0.0.1:3100/api/v1/academic-warnings/runs/${fixture.ids.r1}/export?format=xlsx`,{headers:{cookie:admin}});assert.equal(bff.status,200);
  const bffWb=new ExcelJS.Workbook();await bffWb.xlsx.load(Buffer.from(await bff.arrayBuffer()));assert.equal(bffWb.worksheets[0].rowCount-4,125);
  out.sameCohortScope={account:'TEST-P5-REPLACEMENT',run:prior.ids.r1,codes,excludedClassB:true};out.frontendBff={status:200,rows:125};
 }
}
main().catch(e=>{out.error=e.message;process.exitCode=1}).finally(()=>{out.completedAt=new Date().toISOString();fs.writeFileSync(`${dir}/history-${label}.json`,JSON.stringify(out,null,2));console.log(JSON.stringify(out))});
