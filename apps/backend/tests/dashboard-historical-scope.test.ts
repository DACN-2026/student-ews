import assert from 'node:assert/strict';
import test from 'node:test';
import {prisma} from '../lib/prisma';
import {DashboardService} from '../lib/services/dashboard';

test('dashboard resolves a selected term before applying departure and leave membership',async(context)=>{
 const cleanup:Array<()=>void>=[];
 const mock=(target:object,key:string,value:unknown)=>{const record=target as Record<string,unknown>,old=record[key];record[key]=value;cleanup.push(()=>{record[key]=old})};
 context.after(()=>cleanup.reverse().forEach(fn=>fn()));
 mock(prisma.academicTerm,'findFirst',async()=>({id:'TEST-TERM',academicYearId:'TEST-YEAR',sTermOrder:2,sTermCode:'HK02'}));
 mock(prisma.academicYear,'findFirst',async()=>({id:'TEST-YEAR',sYearCode:'2025-2026'}));
 const stop=new Error('TEST_STOP_AFTER_STUDENT_SCOPE');
 let scope='';
 mock(prisma.class,'findMany',async()=>[]);
 mock(prisma.cohort,'findMany',async()=>[]);
 mock(prisma.student,'findMany',async(query:unknown)=>{scope=JSON.stringify(query);throw stop});
 await assert.rejects(DashboardService.getSummary({academicTermId:'TEST-TERM'}),error=>error===stop);
 assert.ok(scope.includes('leftClassFromYear'),'must use historical year/term rather than current departure date');
 assert.ok(scope.includes('2025-2026'));assert.ok(scope.includes('fromTerm'),'leave scope must use the selected semester');
 assert.equal(scope.includes('leftClassEffectiveAt'),false,'future materialized departure must not remove an earlier candidate');
});
