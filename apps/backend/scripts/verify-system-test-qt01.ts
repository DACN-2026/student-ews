import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { createQd600PolicyDefinition } from '../lib/services/academic-warning-policy';

const s = JSON.parse(fs.readFileSync(process.env.TEST_ENV_PRIVATE_FILE!, 'utf8'));
const u = new URL(process.env.DATABASE_URL!);
if(s.marker!=='SEWS-TEST-ONLY-v1'||u.host!=='127.0.0.1:55432'||u.pathname!=='/sews_system_test')throw new Error('Refusing non-test target');
const db = new PrismaClient();
const target='http://127.0.0.1:3101';
const evidence: any = { checkedAt:new Date().toISOString(), target, fixtureVersion:s.fixtureVersion, observations:[], schoolApproval:false, scope:'Synthetic HTTP integration for QT01; does not validate a school-authorized policy change' };
let cookie='';
async function request(route:string, method='GET', body?:unknown) {
  const res=await fetch(target+'/api/v1/'+route,{method,headers:{origin:'http://127.0.0.1:3100','content-type':'application/json',...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(90000)});
  const payload=await res.json();
  return {res,payload};
}
const hash=(v:unknown)=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function main(){
  const identity=await db.$queryRaw<Array<{db:string;port:number}>>`SELECT current_database() AS db,inet_server_port() AS port`;
  assert.equal(identity[0].db,'sews_system_test');assert.equal(identity[0].port,55432);
  const login=await request('auth/login','POST',{username:'TEST-admin',password:s.accounts['TEST-admin']});
  assert.equal(login.res.status,200);
  cookie=login.res.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const f=s.fixtureIds;
  const baseDefinition=createQd600PolicyDefinition({applicableCohortIds:[f.cohorts[1]]});
  let p=await request('academic-warnings/policies','POST',{name:'TEST-QT01-v1',policyDefinition:baseDefinition,status:'draft'});
  assert.equal(p.res.status,201);const p1=p.payload;
  const runBody=(policyId:string,term:number,cohort=1,program=1)=>({cohortId:f.cohorts[cohort],trainingProgramId:f.programs[program],assessmentAcademicTermId:f.terms[term],policyId,runMode:'OFFICIAL',executionProfile:'QD600_PARTIAL_REGULATORY'});
  const first=await request('academic-warnings/runs','POST',runBody(p1.id,0));
  evidence.observations.push({check:'two-period first run',httpStatus:first.res.status,errorCode:first.payload.error?.code,runId:first.payload.id,status:first.payload.status});
  assert.equal(first.res.status,201);
  const oldRun=await db.academicWarningRun.findUniqueOrThrow({where:{id:first.payload.id}});
  assert.equal(oldRun.status,'completed');
  const before=hash(oldRun.sourceSnapshot);
  const oldResults=await db.academicWarningStudentResult.findMany({where:{runId:oldRun.id},orderBy:{sStudentId:'asc'}});
  // A deliberately synthetic boundary; it is not represented as approved school policy.
  const later=structuredClone(baseDefinition);later.advisory.earlyWarningMarginGpa4=0.4;
  p=await request('academic-warnings/policies','POST',{name:'TEST-QT01-v2',policyDefinition:later,status:'draft'});
  assert.equal(p.res.status,201);const p2=p.payload;
  const second=await request('academic-warnings/runs','POST',runBody(p2.id,1));
  assert.equal(second.res.status,201);
  const reread=await request('academic-warnings/runs/'+oldRun.id);
  assert.equal(reread.res.status,200);
  const after=await db.academicWarningRun.findUniqueOrThrow({where:{id:oldRun.id}});
  const afterResults=await db.academicWarningStudentResult.findMany({where:{runId:oldRun.id},orderBy:{sStudentId:'asc'}});
  assert.equal(hash(after.sourceSnapshot),before);assert.equal(hash(afterResults),hash(oldResults));
  assert.equal(after.sourceSnapshotHash,oldRun.sourceSnapshotHash);
  const mutation=await request('academic-warnings/policies','PATCH',{id:p1.id,policyDefinition:later});
  assert.equal(mutation.res.status,422);assert.equal(mutation.payload.error?.code,'POLICY_VERSION_IMMUTABLE');
  evidence.observations.push({check:'historical policy and student results stable after v2 and reopen API',result:'PASS technical subcheck',runId:oldRun.id,newRunId:second.payload.id,policyId:p1.id,policyVersion:oldRun.policyVersion,nextPolicyId:p2.id,nextPolicyVersion:p2.version,beforeSnapshotHash:before,afterSnapshotHash:hash(after.sourceSnapshot),studentResultHash:hash(oldResults),reopenHttpStatus:reread.res.status,mutationHttpStatus:mutation.res.status,mutationErrorCode:mutation.payload.error?.code,storedPolicy:(after.sourceSnapshot as any).policy,executionProfile:oldRun.executionProfile});
  const outside=await request('academic-warnings/runs','POST',runBody(p1.id,1,0,0));
  evidence.observations.push({check:'unconfigured cohort rejected without legacy fallback',httpStatus:outside.res.status,errorCode:outside.payload.error?.code});
  assert.equal(outside.res.status,422);
  // Probe the temporal guard separately; preserve actual behavior even if it is a defect.
  const future=structuredClone(baseDefinition);future.regulatory.effectiveFromAcademicYear='2099-2100';future.regulatory.sourceVersion='TEST-future-not-school-policy';
  p=await request('academic-warnings/policies','POST',{name:'TEST-QT01-FUTURE-NEGATIVE',policyDefinition:future,status:'draft'});
  assert.equal(p.res.status,201);
  const runCountBefore=await db.academicWarningRun.count();
  const futureRun=await request('academic-warnings/runs','POST',runBody(p.payload.id,1));
  const runCountAfter=await db.academicWarningRun.count();
  const temporalGuardPassed=futureRun.res.status===422&&futureRun.payload.error?.code==='REGULATORY_POLICY_NOT_YET_EFFECTIVE'&&runCountAfter===runCountBefore;
  evidence.observations.push({check:'future-effective policy must not apply to 2025-2026',effectiveFrom:'2099-2100',assessmentYear:'2025-2026',httpStatus:futureRun.res.status,errorCode:futureRun.payload.error?.code,runId:futureRun.payload.id,runStatus:futureRun.payload.status,result:temporalGuardPassed?'PASS technical subcheck':'FAIL: temporal applicability not enforced',policyId:p.payload.id,runCountBefore,runCountAfter});
  evidence.status=temporalGuardPassed?'BLOCKED':'FAIL';
  assert.ok(temporalGuardPassed,'future-effective policy rejected without writing a run');
  evidence.blockers=['No school-approved policy applicability matrix or replacement/change boundary confirmed.','K44 legacy policy and summer source merge not school-confirmed.','Browser visual/history and export preservation not executed in Part 1; API/DB evidence only.'];
  s.qt01RunIds=[oldRun.id,second.payload.id];s.qt01PolicyIds=[p1.id,p2.id];fs.writeFileSync(process.env.TEST_ENV_PRIVATE_FILE!,JSON.stringify(s,null,2));
  console.log(JSON.stringify({status:evidence.status,observations:evidence.observations.map((o:any)=>({check:o.check,result:o.result,httpStatus:o.httpStatus})),report:'docs/reports/evidence/part1/qt01.json'}));
}
main().catch(e=>{evidence.executionError={name:e.name,code:e.code,message:String(e.message).replace(/postgresql:\/\/\S+/g,'[redacted]')};evidence.status='BLOCKED';console.error('QT01 execution interrupted:',evidence.executionError);process.exitCode=1;}).finally(async()=>{fs.mkdirSync(path.resolve('docs/reports/evidence/part1'),{recursive:true});fs.writeFileSync(path.resolve('docs/reports/evidence/part1/qt01.json'),JSON.stringify(evidence,null,2));await db.$disconnect();});
