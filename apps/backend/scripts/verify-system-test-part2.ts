import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const s=JSON.parse(fs.readFileSync(process.env.TEST_ENV_PRIVATE_FILE!,'utf8'));
const u=new URL(process.env.DATABASE_URL!);
if(s.marker!=='SEWS-TEST-ONLY-v1'||u.host!=='127.0.0.1:55432'||u.pathname!=='/sews_system_test')throw new Error('Test guard refused');
const db=new PrismaClient();const dir=path.resolve('docs/reports/evidence/part2');fs.mkdirSync(dir,{recursive:true});
const label=process.argv[2]||'before';if(!/^[a-z0-9-]+$/.test(label))throw new Error('Invalid evidence label');
if(fs.existsSync(path.join(dir,`${label}.json`)))throw new Error('Evidence label exists; use a new label to preserve prior results');
const report:any={label,startedAt:new Date().toISOString(),baseCommit:'b62d37ce61f886f6dd846087669b8ad0df5fdc7c',target:'http://127.0.0.1:3101',checks:[],requests:[],sourceKind:'SYNTHETIC fixtures, not live school parity',ui:{status:'BLOCKED',reason:'Browser host unavailable; Computer Use stopped because Chrome URL could not be established for policy enforcement'},blockers:['AT01 external credential status unconfirmed; no live school source called','QT01 scope/curriculum/equivalence and summer merge approval unavailable']};
let cookie='';const ids:any={};let last:any;
const hash=(v:any)=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const expected={preparedBeforeExecution:new Date().toISOString(),source:'User acceptance criteria + published field mapping + fixed synthetic curriculum; not computed by app under test',cases:{CN03:'125 TEST-P2-L* students: 5 pages of 25, unique IDs, filters intersect correctly, diacritic search, create/update/duplicate/soft-delete and no-write read-only checks',CN04:'Preserve synthetic source payload/unknown fields; numeric strings and x/1/true/yes flags; blank numeric stays null; school GPA 1.37 retained even if individual scores differ; source dates explicit',CN05:'Empty study/schedule IDs do not collapse distinct course codes; repeated identical imports no extra attempts; conflicting identity rejected atomically',NV02:'A=3 credits: fail then pass => A passed once, one course/3 credits; pending retake retains unresolved A; pending improvement retains past pass; old run unchanged',NV03:'Transfer X to Y at HK02; only explicitly recognized A counts; same-name B does not satisfy Y; no future recognition in HK01 snapshot',NV11:'Summer result remains HK03; fail at HK02 remains unresolved in HK02 run even after summer success; at HK03 A passes once; summer-main merge remains UNVERIFIED',CN06:'X requires A+B (6 TC); Y requires A+Y (6 TC); locked plans immutable; new version explicit; old run retains plan/result hash',CN07:'Distinct academic codes with identical names are not equivalents; recognized R only valid target/scope/moment; approved alias scope still needs academic owner',CN11:'Conduct self=90,class=80,department=70,last=null,status=0 => no recognized/final score, summary not 90; last=72,status=1 => recognized72. Fee HK02/2025-2026 50% stored under matching year/term IDs; duplicate imports do not grow; coefficient remains source, not money paid'}};
if(!fs.existsSync(path.join(dir,'expected.json')))fs.writeFileSync(path.join(dir,'expected.json'),JSON.stringify(expected,null,2));
async function req(route:string,method='GET',body?:any,extra:any={}){
  const res=await fetch(report.target+'/api/v1/'+route,{method,headers:{origin:'http://127.0.0.1:3100','content-type':'application/json',...(cookie?{cookie}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(90000)});
  const text=await res.text();let payload:any;try{payload=JSON.parse(text)}catch{payload={nonJson:true,bytes:text.length};}
  report.requests.push({route,method,status:res.status,...(route==='auth/login'?{}:{request:body,response:payload})});
  last={res,payload};return last;
}
async function check(caseId:string,name:string,fn:()=>Promise<any>){try{const detail=await fn();report.checks.push({caseId,name,status:'PASS technical subcheck',detail});}catch(e:any){report.checks.push({caseId,name,status:'FAIL',error:{name:e.name,message:String(e.message).slice(0,1800)},lastRequest:report.requests.length-1});}fs.writeFileSync(path.join(dir,`${label}.json`),JSON.stringify(report,null,2));}
async function post(route:string,body:any,status=200){const r=await req(route,'POST',body);assert.equal(r.res.status,status,`${route}: ${r.payload.error?.code||JSON.stringify(r.payload).slice(0,220)}`);return r.payload;}
const studentBody=(code:string,program='TEST-P2-X')=>({studentId:code,firstName:'Ánh',lastName:'TEST-P2 Nguyễn Thị',fullName:code+' Nguyễn Thị Ánh',birthDate:'2003-02-28',gender:'Nữ',classStudentId:'TEST-P2-A',studyProgramId:program,isInClass:true});
const grade=(code:string,term:string,course='TEST-P2-A',outcome='pass',program='TEST-P2-X',unit='')=>({StudentID:code,StudyProgramID:program,CurriculumID:course,StudyUnitID:unit,ScheduleStudyUnitID:'',CurriculumName:course==='TEST-P2-Y'?'TEST-P2 Môn Y':'TEST-P2 Môn trùng tên',Credits:'3',DiemTK_10:outcome==='pending'?'':outcome==='fail'?'3.5':'8.0',DiemTK_4:outcome==='pending'?'':outcome==='fail'?'0':'3',DiemTK_Chu:outcome==='pending'?'':outcome==='fail'?'F':'B',IsPass:outcome==='pass'?'x':'',IsGather:'1',NotScore:outcome==='pending'?'true':'',NotComputeAverageScore:false,Dat_HK:outcome==='pass'?'3':'0',Dat_TL_HK:outcome==='fail'?'0':'3',TB_HK_4:'1.37',TB_HK_10:'5.81',TB_TL_HK_4:'1.37',TB_TL_HK_10:'5.81',DiemRenLuyenHK:'',TenXepLoai:'TEST',TermID:term,YearStudy:'2025-2026',TEST_UNKNOWN_FIELD:{keep:['x','',null],source:'TEST-P2'}});
async function importGrades(rows:any[],key?:string){const terms=[...new Set(rows.map(r=>r.TermID))];const body=[{NamHoc:'2025-2026',DanhSachDiem:terms.map(HocKy=>({HocKy,DanhSachDiemHK:rows.filter(r=>r.TermID===HocKy)}))}];const r=await req('grades/import','POST',body,key?{'Idempotency-Key':key}:{});assert.equal(r.res.status,200,JSON.stringify(r.payload));return r.payload;}
async function completion(program:string,term:number){return post('training-progress/completion-runs',{cohortId:ids.cohort,trainingProgramId:ids[program],assessmentAcademicTermId:s.fixtureIds.terms[term]},201);}
async function detail(run:any,student:string){const r=await req(`training-progress/completion-runs/${run.id}/students/${student}`);assert.equal(r.res.status,200);return r.payload;}
const courseRows=(d:any)=>d.plans.flatMap((p:any)=>p.courses||[]);
const passed=(d:any,code:string)=>courseRows(d).find((c:any)=>(c.courseCode||c.s_course_code)===code)?.passed;
async function main(){
  const identity=await db.$queryRaw<any[]>`SELECT current_database() AS db,inet_server_port() AS port,current_setting('data_directory') AS dir`;
  assert.equal(identity[0].db,'sews_system_test');assert.equal(identity[0].port,55432);assert.equal(path.resolve(identity[0].dir).toLowerCase(),path.resolve('.codex-qa/system-test/pgdata').toLowerCase());report.environment=identity[0];
  assert.equal(await db.student.count({where:{sStudentId:{startsWith:'TEST-P2-'}}}),0,'Restore Part 2 entry snapshot before rerunning');
  const login=await req('auth/login','POST',{username:'TEST-admin',password:s.accounts['TEST-admin']});assert.equal(login.res.status,200);cookie=login.res.headers.getSetCookie().map((c:string)=>c.split(';')[0]).join('; ');
  const cohort=await db.cohort.create({data:{sCohortCode:'TEST-P2',sCohortName:'TEST-P2'}});ids.cohort=cohort.id;
  await db.class.create({data:{classId:'TEST-P2-A',className:'TEST-P2 Lớp A',cohortId:cohort.id}});
  const curricula=['X','Y'].flatMap(p=>['TEST-P2-A',p==='X'?'TEST-P2-B':'TEST-P2-Y'].map(MaHP=>({MaCTDT:'TEST-P2-'+p,TenCTDT:'TEST-P2 CTĐT '+p,TrinhDoDaoTao:'Đại học',ChuyenNganhDaoTao:'TEST',HinhThucDaoTao:'Chính quy',HocKy:'1',BatBuoc:'Bắt Buộc',YearStudy:'2025-2026',TermID:'HK01',MaHP,TenHP:MaHP==='TEST-P2-Y'?'TEST-P2 Môn Y':'TEST-P2 Môn trùng tên',STC:'3',LT:'30',TH:'15',GhiChu:'TEST synthetic curriculum',Khoa:'TEST-IT'})));
  await check('CN04','source-shaped curriculum import',async()=>post('training-programs/import',curricula));
  for(const p of ['X','Y'])ids[p]=(await db.trainingProgram.findUniqueOrThrow({where:{sProgramCode:'TEST-P2-'+p}})).id;
  const catalog=await db.course.findMany({where:{sCourseCode:{startsWith:'TEST-P2-'}}});ids.courses=Object.fromEntries(catalog.map(c=>[c.sCourseCode,c.id]));
  for(const p of ['X','Y']){
    const courseIds=['TEST-P2-A',p==='X'?'TEST-P2-B':'TEST-P2-Y'].map(code=>({courseId:ids.courses[code],courseCode:code,credits:3,requirementType:'mandatory',isRegistrationRequired:true}));
    const plan=await post('training-progress/plans',{cohortId:ids.cohort,trainingProgramId:ids[p],academicTermId:s.fixtureIds.terms[0],curriculumSemesterNo:1,courseIds},201);
    await post(`training-progress/plans/${plan.id}/lock`,{});await post(`training-progress/plans/${plan.id}/activate`,{});ids['plan'+p]=plan.id;
  }
  const list=Array.from({length:125},(_,i)=>studentBody(`TEST-P2-L${String(i+1).padStart(3,'0')}`));
  await post('students/import',list);
  const scenario=['RETAKE','PENDING','IMPROVE','SUMMER','TRANSFER','SAME','DUP','FLAGS','CONDUCT','CONDUCT-APPROVED','CONDUCT-SUPPLIED'];
  for(const name of scenario)ids[name]=(await post('students',studentBody('TEST-P2-'+name),201)).id;
  await check('CN03','125 students, diacritics, intersecting filters and page boundary',async()=>{
    const seen=[];
    for(let page=1;page<=5;page++){const r=await req(`students?q=TEST-P2-L&classStudentId=TEST-P2-A&studyProgramId=TEST-P2-X&page=${page}&pageSize=25`);assert.equal(r.res.status,200);assert.equal(r.payload.total,125);assert.equal(r.payload.items.length,25);seen.push(...r.payload.items.map((x:any)=>x.id));}
    assert.equal(new Set(seen).size,125);
    const accent=await req('students?q='+encodeURIComponent('Nguyễn Thị Ánh')+'&classStudentId=TEST-P2-A&pageSize=200');assert.equal(accent.res.status,200);assert.ok(accent.payload.total>=125);
    const empty=await req('students?q=TEST-P2-L&classStudentId=TEST-B');assert.equal(empty.payload.total,0);
    const end=await req('students/TEST-P2-L125');assert.equal(end.res.status,200);return{unique:125,pages:5,lastStudent:end.payload.studentCode||end.payload.studentId};
  });
  await check('CN03','create/update/duplicate, read-only denied, soft delete',async()=>{
    const created=await post('students',studentBody('TEST-P2-CRUD'),201);
    const dup=await req('students','POST',studentBody('TEST-P2-CRUD'));assert.equal(dup.res.status,409);
    const upd=await req(`students/${created.id}`,'PATCH',{firstName:'Bình',birthPlace:'TEST-Đà Lạt'});assert.equal(upd.res.status,200);
    const viewer=await req('auth/login','POST',{username:'TEST-viewer',password:s.accounts['TEST-viewer']});const vc=viewer.res.headers.getSetCookie().map((c:string)=>c.split(';')[0]).join('; ');
    const denied=await req(`students/${created.id}`,'PATCH',{firstName:'UNAUTHORIZED'},{cookie:vc});assert.equal(denied.res.status,403);
    assert.equal((await db.student.findUniqueOrThrow({where:{id:created.id}})).sFirstName,'Bình');
    const del=await req(`students/${created.id}`,'DELETE');assert.equal(del.res.status,204);assert.ok((await db.student.findUniqueOrThrow({where:{id:created.id}})).deletedAt);return{duplicate:409,viewerWrite:403,delete:204};
  });
  await check('CN03','concurrent duplicate creation and rename collision are rejected',async()=>{
    const body=studentBody('TEST-P2-RACE');
    const statuses=await Promise.all([1,2].map(async()=>{const r=await fetch(report.target+'/api/v1/students',{method:'POST',headers:{cookie,'content-type':'application/json',origin:'http://127.0.0.1:3100'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});return r.status;}));
    assert.deepEqual(statuses.sort(),[201,409]);assert.equal(await db.student.count({where:{sStudentId:body.studentId}}),1);
    const rename=await req('students/TEST-P2-RACE','PATCH',{studentId:'TEST-P2-L001'});assert.equal(rename.res.status,409);
    assert.equal(await db.student.count({where:{sStudentId:'TEST-P2-RACE'}}),1);
    const invalid=await req('students','POST',{...studentBody('TEST-P2-BAD-DATE'),birthDate:'2003-02-30'});assert.equal(invalid.res.status,400);assert.equal(await db.student.count({where:{sStudentId:'TEST-P2-BAD-DATE'}}),0);
    return{statuses,renameStatus:rename.res.status,invalidCalendarDate:invalid.res.status};
  });
  const source=[grade('TEST-P2-RETAKE','HK01','TEST-P2-A','fail'),grade('TEST-P2-RETAKE','HK02'),grade('TEST-P2-PENDING','HK01','TEST-P2-A','fail'),grade('TEST-P2-PENDING','HK02','TEST-P2-A','pending'),grade('TEST-P2-IMPROVE','HK01'),grade('TEST-P2-IMPROVE','HK02','TEST-P2-A','pending'),grade('TEST-P2-SUMMER','HK02','TEST-P2-A','fail'),grade('TEST-P2-SAME','HK02','TEST-P2-A','fail'),grade('TEST-P2-SAME','HK02','TEST-P2-B'),grade('TEST-P2-TRANSFER','HK01'),grade('TEST-P2-TRANSFER','HK01','TEST-P2-B'),grade('TEST-P2-DUP','HK01'),grade('TEST-P2-DUP','HK01','TEST-P2-B')];
  fs.writeFileSync(path.join(dir,`${label}-source-grades.json`),JSON.stringify(source,null,2));
  await importGrades(source,'TEST-P2-main');
  await check('CN04','raw payload, strings, GPA and blank numeric preserved',async()=>{
    const original=source.find(r=>r.StudentID==='TEST-P2-IMPROVE'&&r.TermID==='HK02')!;
    const o=await db.studentCourseOffering.findFirstOrThrow({where:{studentId:ids.IMPROVE,academicTermId:s.fixtureIds.terms[1]}});const g=await db.studentCourseGrade.findUniqueOrThrow({where:{offeringId:o.id}});assert.deepEqual(g.sourcePayload,original);assert.deepEqual(o.sourcePayload,original);assert.equal(g.score4,null);assert.equal(g.notScore,true);
    const summary=await db.studentTermSummary.findFirstOrThrow({where:{studentId:ids.RETAKE,academicTermId:s.fixtureIds.terms[1]}});assert.equal(Number(summary.gpa4),1.37);
    const api=await req('students/TEST-P2-RETAKE/grades/summary');assert.equal(api.res.status,200);assert.ok(JSON.stringify(api.payload).includes('1.37'));return{sourceHash:hash(original),storedHash:hash(g.sourcePayload),gpa4:1.37,score4:null};
  });
  await check('CN05','empty offering IDs, duplicate import and conflicts',async()=>{
    const before=await db.studentCourseOffering.count({where:{studentId:ids.DUP}});assert.equal(before,2);
    await importGrades(source,'TEST-P2-main');await importGrades(source);
    assert.equal(await db.studentCourseOffering.count({where:{studentId:ids.DUP}}),2);
    const a=grade('TEST-P2-DUP','HK01');const bad=[{NamHoc:'2025-2026',DanhSachDiem:[{HocKy:'HK01',DanhSachDiemHK:[a,{...a,DiemTK_4:'1'}]}]}];
    const r=await req('grades/import','POST',bad);assert.equal(r.res.status,422);assert.equal(r.payload.error.code,'AMBIGUOUS_GRADE_ATTEMPT');assert.equal(await db.studentCourseOffering.count({where:{studentId:ids.DUP}}),2);
    return{emptyIdsDistinct:2,afterRepeated:2,conflictStatus:r.res.status};
  });
  await check('CN05','idempotency payload conflict and program conflict cannot overwrite attempts',async()=>{
    const row=grade('TEST-P2-DUP','HK01');const conflicting=[{NamHoc:'2025-2026',DanhSachDiem:[{HocKy:'HK01',DanhSachDiemHK:[row]}]}];
    const key=await req('grades/import','POST',conflicting,{'Idempotency-Key':'TEST-P2-main'});assert.equal(key.res.status,409);assert.equal(key.payload.error.code,'IDEMPOTENCY_CONFLICT');
    const other=[{NamHoc:'2025-2026',DanhSachDiem:[{HocKy:'HK01',DanhSachDiemHK:[{...row,StudyProgramID:'TEST-P2-Y'}]}]}];
    const program=await req('grades/import','POST',other);assert.equal(program.res.status,422);assert.equal(program.payload.error.code,'AMBIGUOUS_GRADE_ATTEMPT');
    assert.equal(await db.studentCourseOffering.count({where:{studentId:ids.DUP}}),2);assert.equal((await db.studentCourseOffering.findFirstOrThrow({where:{studentId:ids.DUP,sCurriculumId:'TEST-P2-A'}})).sProgramCode,'TEST-P2-X');
    return{keyConflict:key.res.status,programConflict:program.res.status,preservedAttempts:2};
  });
  await check('CN04','source checkbox encodings x/1/true/yes',async()=>{
    const observations=[];
    for(const value of ['x','1','true','yes']){await importGrades([{...grade('TEST-P2-FLAGS','HK01','TEST-P2-A','pass','TEST-P2-X',value),IsPass:value,IsGather:value,NotScore:''}]);const o=await db.studentCourseOffering.findFirstOrThrow({where:{studentId:ids.FLAGS,sStudyUnitId:value}});const g=await db.studentCourseGrade.findUniqueOrThrow({where:{offeringId:o.id}});observations.push({value,isPass:g.isPass,isGather:g.isGather});}
    assert.ok(observations.every(v=>v.isPass&&v.isGather),JSON.stringify(observations));return observations;
  });
  ids.r1=await completion('X',0);ids.r2=await completion('X',1);
  await check('NV02','3-credit retake, pending retake and pending improvement at cutoff',async()=>{
    const before=await detail(ids.r1,'TEST-P2-RETAKE'),after=await detail(ids.r2,'TEST-P2-RETAKE'),pending=await detail(ids.r2,'TEST-P2-PENDING'),improve=await detail(ids.r2,'TEST-P2-IMPROVE');
    assert.equal(passed(before,'TEST-P2-A'),false);assert.equal(passed(after,'TEST-P2-A'),true);assert.equal(passed(pending,'TEST-P2-A'),false);assert.equal(passed(improve,'TEST-P2-A'),true);
    const matched=courseRows(after).filter((c:any)=>(c.courseCode||c.s_course_code)==='TEST-P2-A');assert.equal(matched.length,1);assert.equal(matched[0].credits??matched[0].s_credits,3);return{before,after,pending,improve};
  });
  await check('NV02','grade views retain prior pass and expose all attempts without changing source GPA',async()=>{
    const best=await req('students/TEST-P2-IMPROVE/grades?view=best');assert.equal(best.res.status,200);assert.equal(best.payload.items.length,1);assert.equal(best.payload.items[0].isPassed,true);
    const attempts=await req('students/TEST-P2-IMPROVE/grades?view=attempts');assert.equal(attempts.payload.items.length,2);assert.ok(attempts.payload.items.some((g:any)=>g.notScore));
    const historical=await req('students/TEST-P2-RETAKE/grades?academicYear=2025-2026&termCode=HK01');assert.equal(historical.payload.items.length,1);assert.equal(historical.payload.items[0].isPassed,false);
    return{best:best.payload,attempts:attempts.payload,historical:historical.payload};
  });
  await check('CN07','same-name distinct codes do not fulfill each other',async()=>{const d=await detail(ids.r2,'TEST-P2-SAME');assert.equal(passed(d,'TEST-P2-A'),false);assert.equal(passed(d,'TEST-P2-B'),true);return d;});
  await check('NV11','summer pass does not revise historical cutoff or stored result',async()=>{
    const before=await detail(ids.r2,'TEST-P2-SUMMER'),beforeHash=hash(before);assert.equal(passed(before,'TEST-P2-A'),false);
    await importGrades([grade('TEST-P2-SUMMER','HK03')]);const summer=await completion('X',2),summerD=await detail(summer,'TEST-P2-SUMMER');assert.equal(passed(summerD,'TEST-P2-A'),true);
    const old=await detail(ids.r2,'TEST-P2-SUMMER');assert.equal(hash(old),beforeHash);
    const rerun=await completion('X',1),rerunD=await detail(rerun,'TEST-P2-SUMMER');assert.equal(passed(rerunD,'TEST-P2-A'),false);
    const api=await req('students/TEST-P2-SUMMER/grades?view=attempts');assert.ok(JSON.stringify(api.payload).includes('HK03'));return{beforeHash,afterHash:hash(old),before,summer:summerD,rerun:rerunD};
  });
  await check('CN06','locked plan rejects edit, creates explicit version, history stable',async()=>{
    const old=await detail(ids.r2,'TEST-P2-RETAKE'),oldHash=hash(old);const rejected=await req(`training-progress/plans/${ids.planX}`,'PUT',{curriculumSemesterNo:2});assert.equal(rejected.res.status,422);
    const version=await post(`training-progress/plans/${ids.planX}/versions`,{},201);assert.equal(version.version,2);
    const updated=await req(`training-progress/plans/${version.id}`,'PUT',{courseIds:[{courseId:ids.courses['TEST-P2-A'],credits:3,requirementType:'mandatory',isRegistrationRequired:true}]});assert.equal(updated.res.status,200);
    const invalidLock=await req(`training-progress/plans/${version.id}/lock`,'POST',{});assert.equal(invalidLock.res.status,422);assert.equal(invalidLock.payload.error.code,'PLAN_INVALID');
    const corrected=await req(`training-progress/plans/${version.id}`,'PUT',{isProgramFinal:true,courseIds:['TEST-P2-A','TEST-P2-B'].map(code=>({courseId:ids.courses[code],credits:3,requirementType:'mandatory',isRegistrationRequired:true}))});assert.equal(corrected.res.status,200);
    await post(`training-progress/plans/${version.id}/lock`,{});await post(`training-progress/plans/${version.id}/activate`,{});
    assert.equal(hash(await detail(ids.r2,'TEST-P2-RETAKE')),oldHash);const y=await req(`training-progress/plans/${ids.planY}`);assert.equal(y.payload.courses.length,2);return{oldPlan:ids.planX,newPlan:version.id,version:version.version,historyHash:oldHash,otherProgramCourses:2};
  });
  await check('NV03','transfer recognition constrained by target program and effective term',async()=>{
    const old=await detail(ids.r1,'TEST-P2-TRANSFER'),oldHash=hash(old);
    assert.equal((await req('students/TEST-P2-TRANSFER','PATCH',{studyProgramId:'TEST-P2-Y'})).res.status,200);
    await db.studentDecision.create({data:{studentId:ids.TRANSFER,academicYearId:(await db.academicTerm.findUniqueOrThrow({where:{id:s.fixtureIds.terms[1]}})).academicYearId,academicTermId:s.fixtureIds.terms[1],decisionTypeId:5,sStudentId:'TEST-P2-TRANSFER',sYearStudy:'2025-2026',sTermId:'HK02',sDecisionNumber:'TEST-P2-TRANSFER',sDecisionName:'TEST chuyển ngành',sFullText:'TEST chuyển ngành X sang Y từ HK02 2025-2026, công nhận TEST-P2-A 3 TC, không công nhận B chỉ vì cùng tên.',sSignDate:new Date('2026-01-16'),sourcePayload:{synthetic:true}}});
    const recognition={StudentID:'TEST-P2-TRANSFER',StudyProgramID:'TEST-P2-Y',CurriculumID:'TEST-P2-A',CurriculumName:'TEST-P2 Môn trùng tên',Credits:'3',IsPass:'x',NotScore:'',DiemChuyenMien:'R',YearStudy:'',TermID:''};
    const recognitionImporter=await import('./import-apidog-data.cjs');
    await recognitionImporter.supplementMonitoringData(db,{unscopedGradeRows:[{studentId:'TEST-P2-TRANSFER',reason:'API_UNSCOPED_TERM',grade:recognition}],conductRows:[]});
    assert.deepEqual((await db.unscopedGradeRecord.findFirstOrThrow({where:{studentId:ids.TRANSFER}})).sourcePayload,recognition);
    const yr1=await completion('Y',0),yr2=await completion('Y',1),prior=await detail(yr1,'TEST-P2-TRANSFER'),current=await detail(yr2,'TEST-P2-TRANSFER');
    assert.equal(passed(prior,'TEST-P2-A'),false);assert.equal(passed(current,'TEST-P2-A'),true);assert.equal(passed(current,'TEST-P2-Y'),false);assert.equal(hash(await detail(ids.r1,'TEST-P2-TRANSFER')),oldHash);return{prior,current,oldProgramSnapshotHash:oldHash,recognition};
  });
  await db.feePolicyType.create({data:{feeObjectDicId:'TEST-P2-FEE',feeObjectDicName:'TEST-P2 Miễn giảm'}});
  await check('CN11','fee import preserves declared year and term, percent and idempotency',async()=>{
    const row={studentId:'TEST-P2-CONDUCT',feeObjectDicId:'TEST-P2-FEE',decisionNumber:'TEST-P2-FEE-OLD',yearStudy:'2025-2026',termId:'HK02',reductionPercent:'50',policyName:'TEST-P2 Miễn giảm 50%'};
    await post('fee-policies/import',[row]);const stored=await db.studentFeePolicy.findFirstOrThrow({where:{sDecisionNumber:row.decisionNumber}});
    report.feeBefore={academicYearId:stored.academicYearId,academicTermId:stored.academicTermId,sourceYear:stored.sYearStudy,sourceTerm:stored.sTermId,coefficient:stored.sCoefficient,percent:Number(stored.coefficientPercent)};
    assert.equal(stored.academicTermId,s.fixtureIds.terms[1]);assert.equal(Number(stored.coefficientPercent),50);
    await post('fee-policies/import',[row]);assert.equal(await db.studentFeePolicy.count({where:{sDecisionNumber:row.decisionNumber}}),1);
    const api=await req('students/TEST-P2-CONDUCT/fee-policies?academicYear=2025-2026&termCode=HK02');assert.equal(api.payload.total,1);assert.equal(api.payload.items[0].coefficientPercent,50);return{stored:report.feeBefore,api:api.payload};
  });
  await check('CN11','same fee decision in distinct terms, invalid period no-write, preserve request payload',async()=>{
    const same={studentId:'TEST-P2-CONDUCT',feeObjectDicId:'TEST-P2-FEE',decisionNumber:'TEST-P2-FEE-OLD',yearStudy:'2025-2026',termId:'HK01',reductionPercent:'50'};
    await post('fee-policies/import',[same]);assert.equal(await db.studentFeePolicy.count({where:{sDecisionNumber:same.decisionNumber}}),2);
    const stored=await db.studentFeePolicy.findFirstOrThrow({where:{sDecisionNumber:same.decisionNumber,academicTermId:s.fixtureIds.terms[0]}});assert.deepEqual(stored.sourcePayload,same);
    const count=await db.studentFeePolicy.count();const invalid=await post('fee-policies/import',[{...same,yearStudy:'2099-2100'}]);assert.equal(invalid.imported,0);assert.equal(invalid.errors.length,1);assert.equal(await db.studentFeePolicy.count(),count);return{distinctTerms:2,invalid,sourcePayload:stored.sourcePayload};
  });
  await check('CN11','source conduct stages: self score cannot become final score',async()=>{
    const importer=await import('./import-apidog-data.cjs');const item={classCode:'TEST-P2-A',yearCode:'2025-2026',termCode:'HK02',record:{StudentID:'TEST-P2-CONDUCT',ClassStudentID:'TEST-P2-A',StudentScore:'90',ClassScore:'80',DepartmentScore:'70',LastScore:'',StatusID:'0',UpdateDay:'16/01/2026',UpdateStaff:'TEST-P2'}};
    fs.writeFileSync(path.join(dir,`${label}-source-conduct.json`),JSON.stringify(item,null,2));
    await db.studentTermSummary.create({data:{studentId:ids.CONDUCT,academicTermId:s.fixtureIds.terms[1],sProgramCode:'TEST-P2-X',conductScore:null}});
    const approved={...item,record:{...item.record,StudentID:'TEST-P2-CONDUCT-APPROVED',LastScore:'72',StatusID:'1'}};
    await db.studentTermSummary.create({data:{studentId:ids['CONDUCT-APPROVED'],academicTermId:s.fixtureIds.terms[1],sProgramCode:'TEST-P2-X',conductScore:null}});
    const supplied={...item,record:{...item.record,StudentID:'TEST-P2-CONDUCT-SUPPLIED'}};
    await db.studentTermSummary.create({data:{studentId:ids['CONDUCT-SUPPLIED'],academicTermId:s.fixtureIds.terms[1],sProgramCode:'TEST-P2-X',conductScore:55,sourcePayload:{DiemRenLuyenHK:'55',synthetic:true}}});
    await importer.supplementMonitoringData(db,{unscopedGradeRows:[],conductRows:[item,approved,supplied]});
    const row=await db.studentTermSummary.findFirstOrThrow({where:{studentId:ids.CONDUCT}}),api=await req('students/TEST-P2-CONDUCT/conduct');report.conductBefore={summary:row.conductScore==null?null:Number(row.conductScore),api:api.payload};
    assert.equal(row.conductScore,null);assert.equal(api.payload.items[0].scores.recognized,null);assert.deepEqual((await db.studentConductRecord.findFirstOrThrow({where:{studentId:ids.CONDUCT}})).sourcePayload,item.record);
    const approvedApi=await req('students/TEST-P2-CONDUCT-APPROVED/conduct');assert.equal(approvedApi.payload.items[0].scores.recognized,72);assert.equal(Number((await db.studentTermSummary.findFirstOrThrow({where:{studentId:ids['CONDUCT-APPROVED']}})).conductScore),72);
    assert.equal(importer.parseDate('28/02/2003')!.toISOString().slice(0,10),'2003-02-28');assert.equal(importer.parseDate('29/02/2024')!.toISOString().slice(0,10),'2024-02-29');
    const kept=await db.studentTermSummary.findFirstOrThrow({where:{studentId:ids['CONDUCT-SUPPLIED']}});assert.equal(Number(kept.conductScore),55);
    return{pending:report.conductBefore,approved:approvedApi.payload,existingSchoolSummaryPreserved:55,validSourceDates:['2003-02-28','2024-02-29']};
  });
  report.ids=ids;report.finishedAt=new Date().toISOString();report.summary={pass:report.checks.filter((c:any)=>c.status.startsWith('PASS')).length,fail:report.checks.filter((c:any)=>c.status==='FAIL').length};
  console.log(JSON.stringify({label,summary:report.summary,failures:report.checks.filter((c:any)=>c.status==='FAIL').map((c:any)=>({caseId:c.caseId,name:c.name,error:c.error})),fullCaseStatus:'BLOCKED: visual UI and stated academic/source confirmations remain unexecuted'}));
}
main().catch(e=>{report.fatal={name:e.name,message:String(e.message).replace(/postgresql:\/\/\S+/g,'[redacted]')};console.error('Part 2 harness interrupted:',report.fatal);process.exitCode=1;}).finally(async()=>{fs.writeFileSync(path.join(dir,`${label}.json`),JSON.stringify(report,null,2));await db.$disconnect();});
