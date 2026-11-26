import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
const s=JSON.parse(fs.readFileSync(process.env.TEST_ENV_PRIVATE_FILE!,'utf8')),u=new URL(process.env.DATABASE_URL!);
assert.equal(s.marker,'SEWS-TEST-ONLY-v1');assert.equal(u.hostname,'127.0.0.1');assert.ok(['55432','54832'].includes(u.port));assert.equal(u.pathname,'/sews_system_test');
const db=new PrismaClient(),dir=path.resolve('docs/reports/evidence/part4'),label=process.argv[2];assert.match(label,/^[a-z0-9-]+$/);assert.ok(!fs.existsSync(path.join(dir,label+'-environment.json')));
const hash=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
async function main(){
 const identity=await db.$queryRaw<any[]>`SELECT current_database() AS db,inet_server_port() AS port,current_setting('data_directory') AS dir,current_setting('TimeZone') AS timezone`;
 assert.equal(identity[0].db,'sews_system_test');assert.equal(identity[0].port,Number(u.port));assert.equal(path.resolve(identity[0].dir).toLowerCase(),path.resolve('.codex-qa/system-test/pgdata').toLowerCase());
 const tables=await db.$queryRaw<Array<{tablename:string}>>`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
 const rows=[];for(const t of tables){assert.match(t.tablename,/^[a-z_][a-z0-9_]*$/);const [r]=await db.$queryRawUnsafe<any[]>(`SELECT count(*)::int AS count,md5(coalesce(string_agg(row_to_json(t)::text,'' ORDER BY row_to_json(t)::text),'')) AS content_hash FROM "${t.tablename}" t`);rows.push({table:t.tablename,...r});}
 const prior=JSON.parse(fs.readFileSync(path.join(dir,'entry-preservation.json'),'utf8'));const changed=prior.files.filter((f:any)=>hash(fs.readFileSync(f.path))!==f.sha256);assert.equal(changed.length,0);
 const original=fs.readFileSync(path.join(dir,'report-parts1-3-preserved.md')),report=fs.readFileSync('docs/reports/KET_QUA_KIEM_THU_HE_THONG.md');assert.ok(report.subarray(0,original.length).equals(original));
 const final=JSON.parse(fs.readFileSync(path.join(dir,fs.existsSync(path.join(dir,'release.json'))?'release.json':'final.json'),'utf8'));
 const result={at:new Date().toISOString(),identity:identity[0],tables:rows,students:await db.student.count(),part4Students:await db.student.count({where:{sStudentId:{startsWith:'TEST-P4-'}}}),previousEvidenceFiles:prior.files.length,previousEvidenceChanged:changed,previousReportPrefixPreserved:true,finalIntegration:final.totals};
 if(label.endsWith('after-restore')){const before=JSON.parse(fs.readFileSync(path.join(dir,label.replace(/after-restore$/,'before-restore')+'-environment.json'),'utf8'));assert.deepEqual(rows,before.tables,'All public table counts and content hashes must survive restoration');Object.assign(result,{restoreMatched:true});}
 fs.writeFileSync(path.join(dir,label+'-environment.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({label,tables:rows.length,students:result.students,part4Students:result.part4Students,previousEvidenceFiles:prior.files.length,previousEvidenceChanged:changed.length,restored:label.endsWith('after-restore')}));
}
main().catch(e=>{console.error(String(e.message).replace(/postgresql:\/\/\S+/g,'[redacted]'));process.exitCode=1;}).finally(()=>db.$disconnect());
