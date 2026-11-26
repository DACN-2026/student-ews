import assert from 'node:assert/strict';
import test from 'node:test';
import type {AcademicWarningRun,AcademicWarningStudentResult} from '@prisma/client';
import {warningRunExportTable} from '../lib/services/warning-run-export';

test('historical export uses saved policy, source GPA, name and rule evidence without recalculation',()=>{
 const run={id:'R1',assessmentAcademicTermId:'TERM1',policyVersion:3,sourceSnapshotHash:'HASH1',sourceSnapshot:{policy:{name:'Saved policy'},engineVersion:'ENGINE1'}} as unknown as AcademicWarningRun;
 const result={sStudentId:'TEST-R1',sStudentName:'Tên đã lưu',sClassName:'Lớp đã lưu',sProgramCode:'CTDT1',termGpa4:null,cumulativeGpa4:1.37,businessStatus:'HIGH_RISK',ruleResults:[{ruleCode:'GPA',evaluationStatus:'NOT_EVALUATED',observedValue:null,thresholdValue:1.4,isThresholdBreached:false}]} as unknown as AcademicWarningStudentResult;
 const before=JSON.stringify({run,result});const table=warningRunExportTable(run,[result]);
 assert.ok(table.subtitle?.includes('Saved policy v3'));assert.ok(table.subtitle?.includes('ENGINE1'));assert.equal(table.rows[0].termGpa4,null);assert.equal(table.rows[0].cumulativeGpa4,1.37);assert.equal(table.rows[0].studentName,'Tên đã lưu');assert.ok(String(table.rows[0].criteria).includes('NOT_EVALUATED'));assert.equal(JSON.stringify({run,result}),before);
});

test('empty authorized historical scope exports zero results without substituting other students',()=>{
 const run={id:'R1',assessmentAcademicTermId:'T1',policyVersion:1,sourceSnapshotHash:'H',sourceSnapshot:{}} as unknown as AcademicWarningRun;
 assert.equal(warningRunExportTable(run,[]).rows.length,0);
});
