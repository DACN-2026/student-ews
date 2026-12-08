// Local-only test cluster. Never loads the operational .env files.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const base = path.join(root, '.codex-qa', 'system-test');
const bin = process.env.TEST_PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
const stateFile = path.join(base, 'private.json');
const mode = process.argv[2];
fs.mkdirSync(base, { recursive: true });
const secret = () => crypto.randomBytes(32).toString('hex');
function run(exe, args, env = {}, input, cwd = root) {
  const r = spawnSync(exe, args, { cwd, env: { ...process.env, ...env }, input, encoding: 'utf8', windowsHide: true, timeout: 180000, maxBuffer: 8 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${path.basename(exe)} failed (exit ${r.status}); ${String(r.stderr || '').replace(/postgresql:\/\/\S+/g, '[DATABASE_URL redacted]').slice(-1500)}`);
  return r.stdout;
}
function pg(name, args, s, input) {
  const testPort = new URL(s.databaseUrl).port;
  if (name === 'pg_ctl') {
    const r = spawnSync(path.join(bin, name + '.exe'), args, { env: { ...process.env, PGPASSWORD: s.password }, stdio: 'ignore', timeout: 15000, windowsHide: true });
    if (r.status !== 0) {
      const ready=spawnSync(path.join(bin,'pg_isready.exe'),['-h','127.0.0.1','-p',testPort],{stdio:'ignore',timeout:5000,windowsHide:true}).status===0;
      if(!((args.includes('start')&&ready)||(args.includes('stop')&&!ready)))throw new Error('pg_ctl did not finish and requested server state was not reached');
    }
    return 'PostgreSQL test cluster command completed';
  }
  return run(path.join(bin, name + '.exe'), args, { PGPASSWORD: s.password, PGHOST: '127.0.0.1', PGPORT: testPort, PGUSER: 'sews_test_admin', PGDATABASE: 'sews_system_test', PGOPTIONS: '-c timezone=Asia/Bangkok' }, input);
}
function state() {
  const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const u = new URL(s.databaseUrl);
  if (s.marker !== 'SEWS-TEST-ONLY-v1' || u.hostname !== '127.0.0.1' || !['55432','54832'].includes(u.port) || u.pathname !== '/sews_system_test') throw new Error('Refusing non-test database');
  return s;
}
function env(s) {
  return { DATABASE_URL: s.databaseUrl, JWT_SECRET: s.jwtSecret, TZ: 'Asia/Bangkok', ALLOWED_ORIGINS: 'http://127.0.0.1:3100,http://localhost:3100', BACKEND_URL: 'http://127.0.0.1:3101', SUMMER_TERM_CODES: 'HK03', TEST_ENV_PRIVATE_FILE: stateFile, TSX_TSCONFIG_PATH: path.join(root, 'apps/backend/tsconfig.json') };
}
function assertCluster(s) {
  const actual=JSON.parse(pg('psql',['-X','-A','-t','-c',"SELECT json_build_object('database',current_database(),'port',inet_server_port(),'dir',current_setting('data_directory'));"],s));
  if(actual.database!=='sews_system_test'||actual.port!==Number(new URL(s.databaseUrl).port)||path.resolve(actual.dir).toLowerCase()!==path.resolve(base,'pgdata').toLowerCase())throw new Error('Cluster identity guard refused mutation');
}
function stage(directory = 'runtime') {
  if(!['runtime','build-runtime'].includes(directory))throw new Error('Invalid staging directory');
  const target = path.join(base, directory);
  fs.mkdirSync(path.join(target, 'apps'), { recursive: true });
  for (const name of ['backend', 'frontend']) fs.cpSync(path.join(root, 'apps', name), path.join(target, 'apps', name), { recursive: true, filter: p => !/^(node_modules|\.next.*|\.env.*|.*\.tsbuildinfo)$/.test(path.basename(p)) });
  if (!fs.existsSync(path.join(target, 'node_modules'))) fs.symlinkSync(path.join(root, 'node_modules'), path.join(target, 'node_modules'), 'junction');
  return target;
}
async function main() {
  if (mode === 'init') {
    if (fs.existsSync(stateFile)) { console.log('Existing isolated cluster; use start-db if stopped.'); return; }
    const s = { marker: 'SEWS-TEST-ONLY-v1', password: secret(), jwtSecret: secret(), accounts: {} };
    s.databaseUrl = `postgresql://sews_test_admin:${s.password}@127.0.0.1:55432/sews_system_test?schema=public`;
    fs.writeFileSync(path.join(base, 'pg-password'), s.password);
    run(path.join(bin, 'initdb.exe'), ['-D', path.join(base, 'pgdata'), '-U', 'sews_test_admin', '--pwfile', path.join(base, 'pg-password'), '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C']);
    fs.appendFileSync(path.join(base, 'pgdata', 'postgresql.conf'), "\nlisten_addresses = '127.0.0.1'\nport = 55432\ntimezone = 'Asia/Bangkok'\nlog_timezone = 'Asia/Bangkok'\n");
    fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));
    fs.unlinkSync(path.join(base, 'pg-password'));
    pg('pg_ctl', ['-D', path.join(base, 'pgdata'), '-l', path.join(base, 'postgres.log'), '-w', 'start'], s);
    pg('createdb', ['sews_system_test'], s);
    console.log('Created isolated SCRAM cluster: 127.0.0.1:55432/sews_system_test');
    return;
  }
  const s = state();
  if (mode === 'start-db' || mode === 'stop-db') {
    if(mode==='stop-db')assertCluster(s);
    if(mode==='start-db'){
      const ready=spawnSync(path.join(bin,'pg_isready.exe'),['-h','127.0.0.1','-p',new URL(s.databaseUrl).port],{stdio:'ignore',timeout:5000,windowsHide:true}).status===0;
      if(ready){assertCluster(s);console.log('Isolated test cluster is already running.');return;}
    }
    console.log(pg('pg_ctl', ['-D', path.join(base, 'pgdata'), ...(mode === 'start-db' ? ['-l', path.join(base, 'postgres.log'), '-w', 'start'] : ['-m', 'fast', '-w', 'stop'])], s)); return;
  }
  if (mode === 'migrate') {
    assertCluster(s);
    console.log(run(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', path.join(root, 'apps/backend/prisma/schema.prisma')], env(s)));
  } else if(mode==='reset') {
    assertCluster(s);
    pg('dropdb',['--force','sews_system_test'],s);
    pg('createdb',['sews_system_test'],s);
    delete s.fixtureVersion; delete s.fixtureIds; delete s.studentIds; delete s.qt01RunIds; delete s.qt01PolicyIds;
    fs.writeFileSync(stateFile,JSON.stringify(s,null,2));
    console.log('Recreated exact guarded test DB; run migrate then seed.');
  } else if (mode === 'seed' || mode === 'qt01' || mode === 'verify') {
    assertCluster(s);
    const script = mode === 'seed' ? 'prepare-system-test.ts' : mode === 'qt01' ? 'verify-system-test-qt01.ts' : 'verify-system-test-environment.ts';
    console.log(run(process.execPath, ['--require', path.join(root, 'apps/backend/scripts/node-test-shim.cjs'), '--import', 'tsx', path.join(root, 'apps/backend/scripts', script)], env(s)));
  } else if (mode === 'snapshot' || mode === 'restore') {
    assertCluster(s);
    const snapshot = path.join(base, 'baseline.dump');
    if (mode === 'snapshot') pg('pg_dump', ['-Fc', '-f', snapshot], s);
    else {
      if (!fs.existsSync(snapshot)) throw new Error('No baseline dump');
      // This exact database is guarded above; never accepts a caller-supplied URL.
      pg('pg_restore', ['--clean', '--if-exists', '--no-owner', '-d', 'sews_system_test', snapshot], s);
    }
    console.log(`${mode} complete (test DB only)`);
  } else if (mode === 'sync') {
    stage(); console.log('Staged source refreshed; active Next dev watches this isolated copy.');
  } else if (mode === 'build') {
    const runtime=stage('build-runtime');
    for(const name of ['backend','frontend']) {
      const out=run(process.execPath,[require.resolve('next/dist/bin/next'),'build','--webpack'],{...env(s),NODE_ENV:'production'},undefined,path.join(runtime,'apps',name));
      fs.writeFileSync(path.join(base,name+'-build.log'),out);
      console.log(`${name} build completed\n${out.split('\n').slice(-8).join('\n')}`);
    }
  } else if(mode==='stop') {
    const pids=JSON.parse(fs.readFileSync(path.join(base,'pids.json'),'utf8'));
    for(const p of pids){
      if(!['backend','frontend'].includes(p.name)||!Number.isSafeInteger(p.pid)||p.pid<1)throw new Error('Invalid launcher PID inventory');
      const stopped=spawnSync('taskkill',['/pid',String(p.pid),'/t','/f'],{encoding:'utf8',windowsHide:true});
      if(stopped.status!==0)throw new Error(`Could not stop recorded ${p.name} process; inspect local PID inventory before retrying`);
    }
    fs.unlinkSync(path.join(base,'pids.json'));console.log('Stopped application trees recorded by this test launcher.');
  } else if (mode === 'start') {
    const net=require('node:net');
    const occupied=await Promise.all([3100,3101].map(port=>new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port});socket.setTimeout(1000);socket.once('connect',()=>{socket.destroy();resolve(true);});socket.once('error',()=>resolve(false));socket.once('timeout',()=>{socket.destroy();resolve(false);});})));
    if(occupied.some(Boolean))throw new Error('Test port 3100 or 3101 is occupied; no duplicate process launched. Use check/smoke for the existing environment and sync after source edits.');
    const runtime = stage();
    const pids = [];
    for (const [name, port] of [['backend', '3101'], ['frontend', '3100']]) {
      const fd = fs.openSync(path.join(base, name + '.log'), 'a');
      const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', port], { cwd: path.join(runtime, 'apps', name), env: { ...process.env, ...env(s) }, detached: true, windowsHide: true, stdio: ['ignore', fd, fd] });
      child.unref(); fs.closeSync(fd); pids.push({ name, pid: child.pid });
    }
    fs.writeFileSync(path.join(base, 'pids.json'), JSON.stringify(pids));
    console.log('Test frontend http://127.0.0.1:3100; backend http://127.0.0.1:3101 (staged source, separate .next)');
  } else if (mode === 'check') {
    console.log(pg('psql', ['-X', '-A', '-t', '-c', "SELECT json_build_object('database',current_database(),'port',inet_server_port(),'timezone',current_setting('TimeZone'),'version',version(),'migrations',(SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL),'students',(SELECT count(*) FROM students),'users',(SELECT count(*) FROM users));"], s));
  } else if (mode === 'smoke') {
    const login = await fetch('http://127.0.0.1:3101/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:3100' }, body: JSON.stringify({ username: 'TEST-admin', password: s.accounts['TEST-admin'] }) });
    const token = login.headers.getSetCookie().map(c => c.match(/^sms_access_token=([^;]+)/)?.[1]).find(Boolean);
    if (!token) throw new Error(`Test login failed (HTTP ${login.status}); no token printed`);
    console.log(run(process.execPath, [path.join(root, 'scripts/smoke-test.cjs')], { ...env(s), SMOKE_FRONTEND_URL: 'http://127.0.0.1:3100', SMOKE_BACKEND_URL: 'http://127.0.0.1:3101', SMOKE_ACCESS_TOKEN: token, SMOKE_STUDENT_ID: s.studentIds['TEST-D01'], SMOKE_EXPORTS: '0' }));
  } else throw new Error('Usage: node scripts/system-test-env.cjs init|start-db|migrate|seed|reset|snapshot|restore|start|stop|sync|build|check|smoke|qt01|verify|stop-db');
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
