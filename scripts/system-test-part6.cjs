const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),base=path.join(root,'.codex-qa/system-test'),dir=path.join(base,'part6');
fs.mkdirSync(dir,{recursive:true});
const state=JSON.parse(fs.readFileSync(path.join(base,'private.json'),'utf8'));
const url=new URL(state.databaseUrl);
if(state.marker!=='SEWS-TEST-ONLY-v1'||url.hostname!=='127.0.0.1'||!['55432','54832'].includes(url.port)||url.pathname!=='/sews_system_test')throw new Error('Test DB guard refused');
const env={...process.env,DATABASE_URL:state.databaseUrl,TZ:'Asia/Bangkok',TEST_ENV_PRIVATE_FILE:path.join(base,'private.json'),TSX_TSCONFIG_PATH:path.join(root,'apps/backend/tsconfig.json'),PGHOST:'127.0.0.1',PGPORT:url.port,PGUSER:'sews_test_admin',PGDATABASE:'sews_system_test',PGPASSWORD:state.password};
function run(exe,args,options={}){const r=cp.spawnSync(exe,args,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:12*1024*1024,...options});if(r.status!==0)throw new Error(`${path.basename(exe)} exit ${r.status}: ${r.stderr?.slice(-1200)}`);return r.stdout;}
const bin=process.env.TEST_PG_BIN||'C:/Program Files/PostgreSQL/18/bin';
const identity=JSON.parse(run(path.join(bin,'psql.exe'),['-X','-At','-c',"SELECT json_build_object('db',current_database(),'port',inet_server_port(),'dir',current_setting('data_directory'),'timezone',current_setting('TimeZone'));"],{env:{...env,PGOPTIONS:'-c timezone=Asia/Bangkok'}}));
if(identity.db!=='sews_system_test'||identity.port!==Number(url.port)||path.resolve(identity.dir).toLowerCase()!==path.join(base,'pgdata').toLowerCase())throw new Error('Wrong physical test cluster');
const mode=process.argv[2]||'run';
if(mode==='baseline'){
  if(fs.existsSync(path.join(dir,'entry.dump')))throw new Error('Part 6 entry snapshot already exists; will not overwrite');
  run(path.join(bin,'pg_dump.exe'),['-Fc','-f',path.join(dir,'entry.dump')]);
  const evidence=path.join(root,'docs/reports/evidence/part6');fs.mkdirSync(evidence,{recursive:true});
  fs.copyFileSync(path.join(root,'docs/reports/KET_QUA_KIEM_THU_HE_THONG.md'),path.join(evidence,'report-parts1-5-preserved.md'));
  fs.writeFileSync(path.join(dir,'part1-file-hashes.json'),JSON.stringify(fs.readdirSync(path.join(root,'docs/reports/evidence/part1')).map(name=>({name,sha256:require('crypto').createHash('sha256').update(fs.readFileSync(path.join(root,'docs/reports/evidence/part1',name))).digest('hex')})),null,2));
  const crypto=require('crypto');const files=[];for(const part of ['part1','part2','part3','part4','part5'])for(const name of fs.readdirSync(path.join(root,'docs/reports/evidence',part))){const p=path.join('docs/reports/evidence',part,name);if(fs.statSync(path.join(root,p)).isFile())files.push({path:p,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')});}fs.writeFileSync(path.join(evidence,'entry-preservation.json'),JSON.stringify({at:new Date().toISOString(),head:run('git',['rev-parse','HEAD']).trim(),gitStatus:run('git',['status','--porcelain=v1']),files},null,2));console.log('Saved Part 6 entry dump, complete previous report and evidence hashes; identity verified.');
}else if(mode==='snapshot'){
  const name=process.argv[3]||'completed';if(!/^[a-z0-9-]+$/.test(name))throw new Error('Invalid snapshot label');
  if(fs.existsSync(path.join(dir,name+'.dump')))throw new Error('Snapshot exists; refusing overwrite');
  run(path.join(bin,'pg_dump.exe'),['-Fc','-f',path.join(dir,name+'.dump')]);console.log('Saved separate Part 6 '+name+'.dump.');
}else if(mode==='restore'||mode==='restore-final'){
  const name=process.argv[3]||(mode==='restore'?'entry':'completed');if(!/^[a-z0-9-]+$/.test(name))throw new Error('Invalid snapshot label');const dump=name+'.dump';
  if(!fs.existsSync(path.join(dir,dump)))throw new Error('Missing Part 6 '+dump);
  run(path.join(bin,'pg_restore.exe'),['--clean','--if-exists','--no-owner','-d','sews_system_test',path.join(dir,dump)]);
  console.log(`Restored test DB from Part 6 ${dump}; Part 1 baseline.dump untouched.`);
}else if(mode==='unit'){
  const unitEnv={...env};delete unitEnv.TSX_TSCONFIG_PATH;
  const fd=fs.openSync(path.join(dir,'unit-tests.log'),'w');
  const result=cp.spawnSync(process.execPath,[process.env.npm_execpath||path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),'test'],{cwd:root,env:unitEnv,stdio:['ignore',fd,fd],timeout:180000,windowsHide:true});
  fs.closeSync(fd);console.log(`Unit tests exit ${result.status}; log .codex-qa/system-test/part6/unit-tests.log; explicit isolated DATABASE_URL supplied.`);process.exitCode=result.status??1;
}else if(mode==='quality'){
  const results=[];const npm=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
  const qualityEnv={...env};delete qualityEnv.TSX_TSCONFIG_PATH;
  for(const task of ['typecheck','lint']){
    const fd=fs.openSync(path.join(dir,task+'.log'),'w');
    const r=cp.spawnSync(process.execPath,[npm,'run',task],{cwd:root,env:qualityEnv,stdio:['ignore',fd,fd],timeout:240000,windowsHide:true});fs.closeSync(fd);results.push({task,exitCode:r.status});
  }
  fs.writeFileSync(path.join(dir,'quality.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));if(results.some(r=>r.exitCode!==0))process.exitCode=1;
}else if(mode==='inspect'){
  console.log(run(process.execPath,['--require',path.join(root,'apps/backend/scripts/node-test-shim.cjs'),'--import','tsx',path.join(root,'apps/backend/scripts/verify-system-test-part6-state.ts'),process.argv[3]||'before-restore']));
}else if(mode==='run'){
  console.log(run(process.execPath,['--require',path.join(root,'apps/backend/scripts/node-test-shim.cjs'),'--import','tsx',path.join(root,'apps/backend/scripts/verify-system-test-part6.ts'),process.argv[3]||'before']));
}else throw new Error('Use baseline|snapshot|restore|restore-final|unit|run [new-label]');
