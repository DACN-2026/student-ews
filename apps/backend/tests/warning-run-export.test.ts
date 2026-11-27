import assert from 'node:assert/strict';
import test from 'node:test';
import type {AcademicWarningRun,AcademicWarningStudentResult} from '@prisma/client';
import {warningRunExportTable} from '../lib/services/warning-run-export';

test('historical export uses saved policy, source GPA, name and rule evidence without recalculation',()=>{
 const run={id:'R1',assessmentAcademicTermId:'TERM1',policyVersion:3,sourceSnapshotHash:'HASH1',sourceSnapshot:{policy:{name:'Saved policy'},engineVersion:'ENGINE1'}} as unknown as AcademicWarningRun;
 const result={sStudentId:'TEST-R1',sStudentName:'Tên đã lưu',sClassName:'Lớp đã lưu',sProgramCode:'CTDT1',termGpa4:null,cumulativeGpa4:1.37,businessStatus:'HIGH_RISK',ruleResults:[{ruleCode:'GPA',evaluationStatus:'NOT_EVALUATED',observedValue:null,thresholdValue:1.4,isThresholdBreached:false}]} as unknown as AcademicWarningStudentResult;
 const before=JSON.stringify({run,result});const table=warningRunExportTable(run,[result]);
 assert.ok(table.subtitle?.includes('Saved policy v3'));assert.ok(table.subtitle?.includes('ENGINE1'));assert.equal(table.rows[0].termGpa4,null);assert.equal(table.rows[0].cumulativeGpa4,1.37);assert.equal(table.rows[0].studentName,'Tên đã lưu');assert.ok(String(table.rows[0].criteria).includes('Chưa đánh giá'));assert.equal(JSON.stringify({run,result}),before);
});

test('empty authorized historical scope exports zero results without substituting other students',()=>{
 const run={id:'R1',assessmentAcademicTermId:'T1',policyVersion:1,sourceSnapshotHash:'H',sourceSnapshot:{}} as unknown as AcademicWarningRun;
 assert.equal(warningRunExportTable(run,[]).rows.length,0);
});

test('E16: the saved run file reads in Vietnamese, without internal codes',()=>{
 const run={id:'R1',assessmentAcademicTermId:'T1',policyVersion:1,sourceSnapshotHash:'H',sourceSnapshot:{}} as unknown as AcademicWarningRun;
 const result={sStudentId:'TEST-R2',sStudentName:'A',sClassName:'L',sProgramCode:'C',termGpa4:0.5,cumulativeGpa4:1,businessStatus:'MONITORING',ruleResults:[
  {ruleCode:'QD600_TERM_GPA',evaluationStatus:'EVALUATED',observedValue:0.5,thresholdValue:0.8,isThresholdBreached:true,explanation:'GPA học kỳ thấp hơn ngưỡng.'},
  {ruleCode:'QD600_CUMULATIVE_GPA',evaluationStatus:'NOT_EVALUATED',observedValue:null,thresholdValue:null,isThresholdBreached:false,reasonCode:'NO_GPA',explanation:'Không có GPA tích lũy.'},
  {ruleCode:'X',evaluationStatus:'NOT_APPLICABLE',observedValue:null,thresholdValue:null,isThresholdBreached:false}]} as unknown as AcademicWarningStudentResult;
 const row=warningRunExportTable(run,[result]).rows[0];
 assert.equal(row.businessStatus,'Cần chú ý');
 assert.equal(row.criteria,['Vượt ngưỡng: GPA học kỳ thấp hơn ngưỡng. (giá trị 0.5, ngưỡng 0.8)','Chưa đánh giá: Không có GPA tích lũy.','Không áp dụng: Không ghi diễn giải.'].join('\n'));
});
