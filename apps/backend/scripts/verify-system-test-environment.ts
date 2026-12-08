import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const s=JSON.parse(fs.readFileSync(process.env.TEST_ENV_PRIVATE_FILE!,'utf8'));
const url=new URL(process.env.DATABASE_URL!);
if(s.marker!=='SEWS-TEST-ONLY-v1'||url.host!=='127.0.0.1:55432'||url.pathname!=='/sews_system_test')throw new Error('Test target guard refused');
const db=new PrismaClient();
const report: any={checkedAt:new Date().toISOString(),fixtureVersion:s.fixtureVersion,checks:[],accountLogins:[],scope:'Environment/fixture preflight only; not execution of NV/BI/CN acceptance cases'};
async function stateHash(){
  const tables=await db.$queryRaw<Array<{tablename:string}>>`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
  const state=[];
  for(const {tablename} of tables){
    assert.match(tablename,/^[a-z_]+$/);
    const rows=await db.$queryRawUnsafe<Array<{count:bigint;hash:string}>>(`SELECT count(*) AS count,md5(string_agg(row_to_json(t)::text,'' ORDER BY row_to_json(t)::text)) AS hash FROM "${tablename}" t`);
    state.push({table:tablename,count:Number(rows[0].count),hash:rows[0].hash});
  }
  return state;
}
function command(mode:string){const r=spawnSync(process.execPath,['scripts/system-test-env.cjs',mode],{cwd:process.cwd(),env:process.env,encoding:'utf8',timeout:60000,windowsHide:true});assert.equal(r.status,0,`${mode} failed (no credentials printed)`);}
async function main(){
  assert.equal(await db.student.count(),22);assert.equal(await db.user.count(),7);
  assert.equal(await db.trainingProgressPlan.count(),9);assert.equal(await db.trainingProgressPlanCourse.count(),63);
  assert.equal(await db.class.count(),2);assert.equal(await db.cohort.count(),2);assert.equal(await db.trainingProgram.count(),2);assert.equal(await db.academicTerm.count(),4);
  const manifest=JSON.parse(fs.readFileSync('docs/reports/evidence/part1/fixture-manifest.json','utf8'));
  for(const account of manifest.accounts){
    const user=await db.user.findUniqueOrThrow({where:{username:account.username}});
    assert.equal(await db.userRole.count({where:{userId:user.id}}),1);
    const assignments=await db.classAdvisorAssignment.count({where:{userId:user.id,status:'active'}});
    assert.equal(assignments,account.username==='TEST-advisor-A'||account.username==='TEST-advisor-B'?4:0);
    const response=await fetch('http://127.0.0.1:3101/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:3100'},body:JSON.stringify({username:account.username,password:s.accounts[account.username]}),signal:AbortSignal.timeout(30000)});
    assert.equal(response.status,account.active?200:401);
    report.accountLogins.push({username:account.username,status:response.status,scope:account.scope,singleRole:true,activeAssignments:assignments});
  }
  for(let i=1;i<=12;i++)assert.ok(manifest.datasets['D'+String(i).padStart(2,'0')]?.length);
  const leave=await db.studentTermSummary.findFirstOrThrow({where:{studentId:s.studentIds['TEST-D04'],academicTermId:s.fixtureIds.terms[1]}});
  assert.equal(Number(leave.registeredCredits),0);assert.equal(leave.gpa4,null);
  assert.equal(await db.studentTermSummary.count({where:{studentId:s.studentIds['TEST-D05'],academicTermId:s.fixtureIds.terms[0]}}),0);
  for(const code of ['TEST-D06-UNKNOWN','TEST-D06-PASS','TEST-D06-FAIL']) {
    const offering=await db.studentCourseOffering.findFirstOrThrow({where:{studentId:s.studentIds[code]}});
    const grade=await db.studentCourseGrade.findUniqueOrThrow({where:{offeringId:offering.id}});
    assert.equal(grade.specialCode,'VT');assert.equal(grade.score4,null);
    if(code.endsWith('UNKNOWN'))assert.equal('IsPass' in (grade.sourcePayload as object),false);
  }
  assert.equal(await db.studentCourseOffering.count({where:{studentId:s.studentIds['TEST-D07']}}),20);
  for(const key of ['TEST-D09','TEST-D09-PASS','TEST-D09-FAIL'])assert.equal(await db.studentCourseOffering.count({where:{studentId:s.studentIds[key]}}),50);
  const warningDates=await db.studentDecision.findMany({where:{studentId:s.studentIds['TEST-D08-SUMMER'],isAcademicWarning:true},select:{academicTermId:true}});
  assert.deepEqual(warningDates.map(d=>d.academicTermId).sort(),[s.fixtureIds.terms[1],s.fixtureIds.terms[3]].sort());
  assert.ok(await db.academicWarningStudentResult.count({where:{studentId:s.studentIds['TEST-D12']}})>0);
  report.checks.push({check:'D01-D12 fixtures, encoded outcomes, single-role accounts, scope and calendar invariants',result:'PASS'});
  const before=await stateHash();command('snapshot');
  await db.student.create({data:{sStudentId:'TEST-RESTORE-PROBE',sFirstName:'TEST',sLastName:'RESTORE-PROBE',sFullName:'TEST-RESTORE-PROBE',sBirthDate:new Date('2000-01-01')}});
  await db.$disconnect();command('restore');
  const after=await stateHash();assert.deepEqual(after,before);
  assert.equal(await db.student.count({where:{sStudentId:'TEST-RESTORE-PROBE'}}),0);
  report.checks.push({check:'pg_dump/pg_restore roundtrip after synthetic write',result:'PASS',tableCount:before.length,probeRemoved:true,before,after});
  report.status='PASS environment preflight; P0 sign-off still BLOCKED';
  console.log(JSON.stringify({status:report.status,checks:report.checks.map((c:any)=>({check:c.check,result:c.result})),accountLogins:report.accountLogins.length}));
}
main().catch(e=>{report.status='FAIL';report.error={name:e.name,message:String(e.message).replace(/postgresql:\/\/\S+/g,'[redacted]')};console.error('Environment verification failed:',report.error);process.exitCode=1;}).finally(async()=>{fs.writeFileSync(path.resolve('docs/reports/evidence/part1/environment.json'),JSON.stringify(report,null,2));await db.$disconnect();});
