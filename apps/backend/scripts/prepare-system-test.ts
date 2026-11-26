import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PrismaClient, type Cohort, type TrainingProgram, type Class, type AcademicYear, type AcademicTerm, type Course } from '@prisma/client';
import { hashPassword } from '../lib/auth/password';

const privateFile = process.env.TEST_ENV_PRIVATE_FILE!;
const privateState = JSON.parse(fs.readFileSync(privateFile, 'utf8'));
const url = new URL(process.env.DATABASE_URL!);
if (privateState.marker !== 'SEWS-TEST-ONLY-v1' || url.host !== '127.0.0.1:55432' || url.pathname !== '/sews_system_test') throw new Error('Test database guard refused');
const db = new PrismaClient();
const evidenceDir = path.resolve('docs/reports/evidence/part1');
const date = (v: string) => new Date(v);

async function main() {
  const identity = await db.$queryRaw<Array<{ db: string; port: number }>>`SELECT current_database() AS db, inet_server_port() AS port`;
  if (identity[0].db !== 'sews_system_test' || identity[0].port !== 55432) throw new Error('Connection identity mismatch');
  if (await db.user.count()) {
    if (!privateState.fixtureVersion || !fs.existsSync(path.join(evidenceDir, 'fixture-manifest.json'))) throw new Error('Nonempty DB without completed fixture; restore baseline or recreate isolated DB');
    console.log('Fixture already initialized; seed is a no-op. Use restore for baseline.'); return;
  }
  const accountNames = ['TEST-admin','TEST-faculty','TEST-advisor-A','TEST-advisor-B','TEST-viewer','TEST-unassigned','TEST-inactive'];
  for (const name of accountNames) privateState.accounts[name] ||= crypto.randomBytes(24).toString('base64url');
  // Persist passwords locally before the transaction; never include them in evidence.
  fs.writeFileSync(privateFile, JSON.stringify(privateState, null, 2));
  const hashes = Object.fromEntries(await Promise.all(accountNames.map(async n => [n, await hashPassword(privateState.accounts[n])])));
  const manifest: any = { fixtureVersion: 'part1-v2', syntheticOnly: true, policyApproval: 'BLOCKED: academic owner confirmation required', accounts: [], datasets: {}, assumptions: ['Calendar dates and summer-main relation are TEST fixture choices, not school approval.', 'Synthetic payloads are not live source parity evidence.'] };
  await db.$transaction(async tx => {
    const permissionCodes = [...fs.readFileSync(path.resolve('apps/backend/prisma/seed.ts'), 'utf8').matchAll(/^\s+\["([a-z_.]+)",/gm)].map(m => m[1]);
    const perms: any[] = [];
    for (const code of new Set(permissionCodes)) perms.push(await tx.permission.upsert({ where: { code }, update: {}, create: { code, name: 'TEST '+code, resource: code.split('.')[0], action: code.split('.').at(-1)! } }));
    const scopes = ['system','faculty','assigned_classes','assigned_classes','all_students','assigned_classes','assigned_classes'];
    const users: Record<string, string> = {};
    for (const [i, username] of accountNames.entries()) {
      const role = await tx.role.create({ data: { code: username, name: username, dataScope: scopes[i] } });
      const user = await tx.user.create({ data: { username, fullName: username, passwordHash: hashes[username], isActive: username !== 'TEST-inactive' } });
      users[username] = user.id;
      const selected = i === 0 ? perms : perms.filter(p => p.code.endsWith('.read') || (i !== 4 && (p.code.startsWith('academic_warning.action.') || p.code === 'academic_warning.calculate')));
      for (const p of selected) await tx.rolePermission.create({ data: { roleId: role.id, permissionId: p.id } });
      await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
      if (i === 1) await tx.lecturerProfile.create({ data: { userId: user.id, staffCode: 'TEST-FACULTY', facultyCode: 'TEST-IT' } });
      manifest.accounts.push({ username, role: role.code, scope: scopes[i], active: user.isActive, permissionCodes: selected.map(p => p.code), assignedClasses: i === 2 ? ['TEST-A'] : i === 3 ? ['TEST-B'] : [] });
    }
    const cohorts: Cohort[] = [];
    for (const code of ['TEST-K44','TEST-K45']) cohorts.push(await tx.cohort.create({ data: { sCohortCode: code, sCohortName: code } }));
    const programs: TrainingProgram[] = [];
    for (const code of ['TEST-X','TEST-Y']) programs.push(await tx.trainingProgram.create({ data: { sProgramCode: code, sProgramName: code, sDegreeLevel: 'TEST-Đại học', sMajor: 'TEST-CNTT', sStudyType: 'TEST-Chính quy', s_faculty_code: 'TEST-IT' } }));
    const classes: Class[] = [];
    for (const [i, code] of ['TEST-A','TEST-B'].entries()) classes.push(await tx.class.create({ data: { classId: code, className: code, cohortId: cohorts[i].id } }));
    const years: AcademicYear[] = [];
    for (const code of ['2025-2026','2026-2027']) years.push(await tx.academicYear.create({ data: { sYearCode: code, status: 'active', isCurrent: code === '2026-2027' } }));
    const terms: AcademicTerm[] = [];
    const calendar = [[0,'HK01',1,'2025-09-01','2026-01-15'],[0,'HK02',2,'2026-01-16','2026-06-15'],[0,'HK03',3,'2026-06-16','2026-08-15'],[1,'HK01',1,'2026-09-01','2027-01-15']] as const;
    for (const [yi, code, order, start, end] of calendar) terms.push(await tx.academicTerm.create({ data: { academicYearId: years[yi].id, sTermCode: code, sTermName: 'TEST-'+years[yi].sYearCode+'-'+code, sTermOrder: order, sIsSummer: code === 'HK03', startDate: date(start), endDate: date(end), isCurrent: yi === 1, status: 'active', gradesFinalizedAt: yi === 0 ? date(end+'T16:00:00+07:00') : null } }));
    for(const [ci,pi] of [[0,0],[0,1],[1,1]]) for(const ti of [0,1,3]) {
      const plan=await tx.trainingProgressPlan.create({data:{cohortId:cohorts[ci].id,trainingProgramId:programs[pi].id,academicYearId:years[ti===3?1:0].id,academicTermId:terms[ti].id,curriculumSemesterNo:ti===3?3:ti+1,version:1,status:'locked',isCurrent:true}});
      manifest.plans ||= []; manifest.plans.push({id:plan.id,cohortId:cohorts[ci].id,trainingProgramId:programs[pi].id,termId:terms[ti].id,version:1,status:'locked',approval:'TEST ONLY'});
    }
    for (const [username, ci] of [['TEST-advisor-A',0],['TEST-advisor-B',1]] as const) for (const t of terms) await tx.classAdvisorAssignment.create({ data: { userId: users[username], classId: classes[ci].id, academicTermId: t.id, assignedById: users['TEST-admin'] } });
    const courses: Course[] = [];
    for (let i=0;i<50;i++) {
      const course = await tx.course.create({ data: { sCourseCode: i === 0 ? 'TEST-A' : `TEST-C${String(i).padStart(2,'0')}`, sCourseName: i === 0 ? 'TEST-Môn A' : `TEST-Môn ${i}` } });
      courses.push(course);
      for (const p of programs) await tx.trainingProgramCourse.create({ data: { trainingProgramId: p.id, courseId: course.id, sSemesterNo: Math.floor(i/7)+1, sCredits: 3, sRequirementType: 'compulsory' } });
    }
    const unmatched = await tx.course.create({ data: { sCourseCode: 'TEST-A-OTHER', sCourseName: 'TEST-Môn A' } });
    for(const plan of await tx.trainingProgressPlan.findMany()) for(const [i,course] of courses.entries()) if(Math.floor(i/7)+1===plan.curriculumSemesterNo) await tx.trainingProgressPlanCourse.create({data:{planId:plan.id,courseId:course.id,sCourseCode:course.sCourseCode,sCourseName:course.sCourseName,sCredits:3,requirementType:'compulsory',isRegistrationRequired:true}});
    const students: Record<string, any> = {};
    const variants = ['D01','D02','D02-PENDING','D03','D04','D04-RETURN','D05','D06-UNKNOWN','D06-PASS','D06-FAIL','D07','D08','D08-SUMMER','D08-REPRIEVE','D08-LATE','D09','D09-PASS','D09-FAIL','D10','D11','D12','QT01'];
    for (const key of variants) {
      const ci = key === 'D12' || key === 'QT01' ? 1 : 0;
      const p = key === 'D03' || ci === 1 ? programs[1] : programs[0];
      students[key] = await tx.student.create({ data: { sStudentId: 'TEST-'+key, sFirstName: 'TEST', sLastName: key, sFullName: 'TEST-'+key, sBirthDate: date('2003-01-01'), sClassStudentId: classes[ci].classId, sStudyProgramId: p.sProgramCode } });
      for (const ti of [0,1]) {
        if((key==='D05'&&ti===0)||(key.startsWith('D09')&&ti===0))continue;
        const leave=key.startsWith('D04')&&ti===1;
        const failed=(key.startsWith('D02')&&ti===0)||(key==='D02-PENDING'&&ti===1)||(key==='D11'&&ti===1)||key==='D06-FAIL';
        const earned=leave||failed?0:key==='D06-UNKNOWN'?null:key.startsWith('D09')?150:key==='D07'?60:3;
        await tx.studentTermSummary.create({ data: { studentId: students[key].id, academicTermId: terms[ti].id, sProgramCode: p.sProgramCode, registeredCredits: leave?0:key.startsWith('D09')?150:key==='D07'?60:3, creditsEarned: earned, gpa4: key==='D01'||leave?null:key==='QT01'?0.9:2.5, cumulativeGpa4: key==='D07'?1.5:2.5, cumulativeCredits: key.startsWith('D09')?150:key==='D07'?60:failed?0:3, conductScore:80, sourcePayload:{fixture:'TEST-'+key,GPA:key==='D01'||leave?'':'source synthetic value',provenance:'SYNTHETIC'} } });
      }
      (manifest.datasets[key.split('-')[0]] ||= []).push({ studentCode: 'TEST-'+key, studentId: students[key].id, class: classes[ci].classId, program: p.sProgramCode });
    }
    async function attempt(key: string, ti: number, ci: number, outcome: 'pass'|'fail'|'pending'|'vt-unknown'|'vt-pass'|'vt-fail', special?: string) {
      const student = students[key], course = ci === 50 ? unmatched : courses[ci];
      const unknown = outcome === 'vt-unknown', vt = outcome.startsWith('vt'), pending = outcome === 'pending', pass = outcome === 'pass' || outcome === 'vt-pass';
      const payload = { CurriculumID: course.sCourseCode, StudyUnitID: 'TEST-'+key+'-'+ti, YearStudy: years[ti === 3 ? 1 : 0].sYearCode, TermID: terms[ti].sTermCode, Credits: '3', ProgramID:key==='D03'&&ti===0?'TEST-X':student.sStudyProgramId, DiemChu: special || (vt ? 'VT' : pass ? 'B' : pending ? '' : 'F'), NotScore: pending ? 'x' : '', ...(unknown ? {} : { IsPass: pass ? 'x' : '' }), DiemChuyenMien: special === 'R' ? 'x' : '', provenance: 'TEST-SYNTHETIC' };
      const offering = await tx.studentCourseOffering.create({ data: { studentId: student.id, academicYearId: years[ti === 3 ? 1 : 0].id, academicTermId: terms[ti].id, courseId: course.id, sStudentId: student.sStudentId, sProgramCode: student.sStudyProgramId, sCurriculumId: course.sCourseCode, sStudyUnitId: payload.StudyUnitID, sCourseName: course.sCourseName, sCredits: 3, sourcePayload: payload } });
      await tx.studentCourseGrade.create({ data: { offeringId: offering.id, isPass: pass, notScore: pending, letterCode: payload.DiemChu || null, specialCode: special || (vt ? 'VT' : null), score4: vt || pending || special ? null : pass ? 3 : 0, scoreStatus: pending ? 'pending' : vt || special ? 'special' : 'graded', sourcePayload: payload } });
    }
    await attempt('D01',1,0,'fail');
    for (const key of ['D02','D02-PENDING']) { await attempt(key,0,0,'fail'); await attempt(key,1,0,key.endsWith('PENDING')?'pending':'pass'); }
    await attempt('D03',0,0,'pass','R'); await attempt('D03',0,50,'pass');
    await attempt('D05',1,0,'pass','R');
    for(let ci=0;ci<20;ci++)await attempt('D07',0,ci,'pass');
    for (const [key,outcome] of [['D06-UNKNOWN','vt-unknown'],['D06-PASS','vt-pass'],['D06-FAIL','vt-fail']] as const) await attempt(key,1,0,outcome);
    await attempt('D11',1,0,'fail'); await attempt('D11',2,0,'pass'); await attempt('D12',1,0,'pass'); await attempt('QT01',0,0,'pass'); await attempt('QT01',1,0,'pass');
    for (const key of ['D09','D09-PASS','D09-FAIL']) {
      for (let ci=0;ci<50;ci++) await attempt(key,1,ci,'pass');
      await tx.studentGraduationRequirement.create({ data: { studentId: students[key].id, physicalEducationStatus: 'PASSED', nationalDefenseStatus: 'PASSED', foreignLanguageStatus: key === 'D09' ? 'NOT_AVAILABLE' : key === 'D09-PASS' ? 'PASSED' : 'NOT_PASSED', disciplineStatus: 'CLEAR', legalStatus: 'CLEAR', sourceSystem: 'TEST-SYNTHETIC', sourcePayload: { fixture: key, approvedForSchoolUse: false } } });
    }
    const types = [[1,'TEST-Cảnh báo học tập','academic'],[2,'TEST-Nghỉ học tạm thời','other'],[3,'TEST-Trở lại học','other'],[4,'TEST-Tiếp nhận chuyển trường','other'],[5,'TEST-Chuyển ngành công nhận tín chỉ','other'],[6,'TEST-Thôi học','other'],[7,'TEST-Thu hồi quyết định thôi học','other'],[8,'TEST-Cứu xét','other']] as const;
    for (const [decisionTypeId,decisionName,category] of types) await tx.decisionType.create({ data: { decisionTypeId, decisionName, category } });
    async function decision(key: string, ti: number, type: number, text: string, signed?: string) {
      return tx.studentDecision.create({ data: { studentId: students[key].id, academicYearId: years[ti===3?1:0].id, academicTermId: terms[ti].id, decisionTypeId: type, sStudentId: students[key].sStudentId, sYearStudy: years[ti===3?1:0].sYearCode, sTermId: terms[ti].sTermCode, sDecisionNumber: `TEST-${key}-${ti}-${type}`, sDecisionName: types.find(t=>t[0]===type)![1], sFullText: text, sSignDate: date(signed || (ti===0?'2025-09-01':'2026-01-16')), isAcademicWarning: type===1, sourcePayload: { fixture: key, approvedForSchoolUse: false, effectiveYear: years[ti===3?1:0].sYearCode, effectiveTerm: terms[ti].sTermCode } } });
    }
    await decision('D03',1,5,'TEST: Chuyển từ TEST-X sang TEST-Y từ HK02 2025-2026; công nhận TEST-A 3 TC; không công nhận TEST-A-OTHER.');
    await decision('D05',1,4,'TEST: Tiếp nhận chuyển trường đến từ HK02 2025-2026; công nhận TEST-A 3 TC.');
    for (const key of ['D04','D04-RETURN']) {
      const leave = await decision(key,1,2,'TEST: Nghỉ học tạm thời từ HK02 2025-2026.');
      const ret = key === 'D04-RETURN' ? await decision(key,3,3,'TEST: Trở lại học từ HK01 2026-2027.','2026-09-01') : null;
      await tx.studentStudySuspension.create({ data: { studentId: students[key].id, decisionId: leave.id, decisionNumber: leave.sDecisionNumber, fromYear: '2025-2026', fromTerm: 2, effectiveAt: date('2026-01-16'), fromCalendarActive: true, ...(ret ? { returnDecisionId: ret.id, returnYear: '2026-2027', returnTerm: 1, returnEffectiveAt: date('2026-09-01'), returnCalendarActive: true } : {}) } });
    }
    for (const key of ['D08','D08-REPRIEVE','D08-LATE']) { await decision(key,0,1,'TEST: Cảnh báo HK01 2025-2026.'); await decision(key,1,1,'TEST: Cảnh báo HK02 2025-2026.',key==='D08-LATE'?'2026-10-01':undefined); }
    await decision('D08-SUMMER',1,1,'TEST: Cảnh báo HK02 2025-2026.');await decision('D08-SUMMER',3,1,'TEST: Cảnh báo HK01 2026-2027.','2026-09-01');
    await attempt('D08-SUMMER',2,0,'pass'); await decision('D08-REPRIEVE',3,8,'TEST: Chấp thuận cứu xét, tiếp tục học HK01 2026-2027.','2026-09-01');
    const departure = await decision('D10',0,6,'TEST: Thôi học từ HK01 2025-2026.');
    await decision('D10',1,7,'TEST: Thu hồi toàn bộ quyết định '+departure.sDecisionNumber+'; tiếp tục học từ HK02 2025-2026.');
    await tx.warningAction.create({ data: { studentId: students.D12.id, actionType: 'TEST-CONSULTATION', note: 'TEST-D12 hồ sơ hỗ trợ lớp B', actorId: users['TEST-admin'], assignedUserId: users['TEST-advisor-B'], status: 'OPEN' } });
    privateState.studentIds = Object.fromEntries(Object.values(students).map((s:any)=>[s.sStudentId,s.id]));
    privateState.fixtureIds = { cohorts: cohorts.map(c=>c.id), programs: programs.map(p=>p.id), terms: terms.map(t=>t.id), users };
    manifest.calendar = terms.map(t=>({ id:t.id, name:t.sTermName, start:t.startDate, end:t.endDate, current:t.isCurrent }));
    manifest.summerRelation = { summer: terms[2].id, previousMain: terms[1].id, nextMain: terms[3].id, sourceMergeStatus:'UNVERIFIED', confirmedBySchool:false };
    manifest.cohorts = cohorts; manifest.programs = programs.map(p=>({id:p.id,code:p.sProgramCode}));
    manifest.expected = { D01: 'GPA null; failed TEST-A independently evaluable', D02: '3 TC debt before pass; 0 after pass; pending retains debt; 3 credits counted once', D03: 'Only TEST-A recognized at HK02; same-name TEST-A-OTHER not equivalent', D04: 'Pause from HK02; return only for RETURN variant at HK01 2026-2027', D05:'No pre-entry registration absence; 3 recognized credits', D06:'UNKNOWN does not imply F/0; PASS/FAIL follow explicit source IsPass', D07:'60 TC; synthetic GPA 1.5 between year2 1.4 and year4 1.8; thresholds pending approval', D08:'Two main terms; preserve late signing, summer and reprieve separately; no automatic dismissal', D09:'150 academic TC; FL NOT_AVAILABLE/PASSED/FAILED remain distinct; school standard approval pending', D10:'Keep pre-revocation history; cease applying revoked decision after HK02', D11:'3 TC debt before summer pass; cleared after; school summer merge unverified', D12:'Advisor A only TEST-A; target TEST-D12 in TEST-B; profile, grades, support seeded; warning run prepared by QT01' };
  }, { timeout: 120000 });
  privateState.fixtureVersion = 'part1-v2';
  fs.writeFileSync(privateFile, JSON.stringify(privateState, null, 2));
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(path.join(evidenceDir,'fixture-manifest.json'),JSON.stringify(manifest,null,2));
  console.log(`Prepared ${Object.keys(privateState.studentIds).length} synthetic students; ${manifest.accounts.length} single-role accounts; D01-D12. No operational DB accessed.`);
}
main().catch((e)=>{ console.error('Fixture preparation failed:', e.code || e.name, String(e.message).replace(/postgresql:\/\/\S+/g,'[DATABASE_URL redacted]')); process.exitCode=1; }).finally(()=>db.$disconnect());

