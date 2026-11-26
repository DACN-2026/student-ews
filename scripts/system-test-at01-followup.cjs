// Reports locations and SHA-256 fingerprints only, never candidate values.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'docs/reports/evidence/followup-20261103/at01.json');
if (fs.existsSync(output)) throw new Error('Refusing to overwrite evidence');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const git = args => execFileSync('git', args, { cwd: root, encoding:'utf8', maxBuffer: 64*1024*1024, windowsHide:true });
const candidates = new Map();
const findings = [];
function scan(label, content, scope) {
  const seen = new Set();
  function add(value, index, kind) {
    value = value.trim();
    if (value.length < 16 || /process\.env|YOUR_|your_|example|placeholder|redacted|<|\$\{|\{\{|\s/.test(value)) return;
    const fingerprint = sha(value);
    const key = `${fingerprint}:${index}`;
    if (seen.has(key)) return;
    seen.add(key); candidates.set(fingerprint, value);
    findings.push({ scope, location:label, line: content.slice(0,index).split('\n').length, kind, fingerprint, length:value.length, validity:'UNVERIFIED', ownershipApproval:'UNVERIFIED' });
  }
  const assignment = /["']?(?:X-API-KEY|API_KEY|APIDOG_API_KEY|apiKey)["']?\s*[:=]\s*["'`]([^"'`\r\n]+)["'`]/gi;
  for (const m of content.matchAll(assignment)) add(m[1],m.index,'literal credential candidate');
  // APIdog markdown and JSON examples may put the header name and value in separate cells/fields.
  for (const m of content.matchAll(/X-API-KEY[\s\S]{0,350}/gi)) {
    for (const token of m[0].matchAll(/\b(?:[a-f0-9]{32,128}|sk[_-][A-Za-z0-9_-]{20,})\b/g)) add(token[0],m.index+token.index,'token near API header');
    for (const token of m[0].matchAll(/(?:example|default|value):\s*["']?([^\s"'\r\n]+)/gi)) add(token[1],m.index+token.index,'OpenAPI header example candidate');
  }
}
async function main() {
  const files = git(['ls-files','-z']).split('\0').filter(Boolean);
  let scanned = 0;
  for (const f of files) if (/\.(?:[cm]?js|tsx?|json|md|ya?ml|txt|env|example|log|csv)$/i.test(f) && fs.existsSync(path.join(root,f))) { scan(f,fs.readFileSync(path.join(root,f),'utf8'),'tracked working tree'); scanned++; }
  const untracked=git(['ls-files','--others','--exclude-standard','-z']).split('\0').filter(Boolean);
  // Generated evidence contains hashes of candidates, not credentials; do not rediscover those hashes as keys.
  for(const f of untracked)if(!f.startsWith('docs/reports/evidence/part1/')&&f!=='docs/reports/KET_QUA_KIEM_THU_HE_THONG.md'&&/\.(?:[cm]?js|tsx?|json|md|ya?ml|txt|csv)$/i.test(f))scan(f,fs.readFileSync(path.join(root,f),'utf8'),'untracked nonignored working tree');
  const envFiles = ['apps/backend/.env','apps/backend/.env.local','apps/frontend/.env.local'];
  const envInventory = envFiles.filter(f=>fs.existsSync(path.join(root,f))).map(f=>({ path:f, ignored:!files.includes(f), secretVariableNames:[...fs.readFileSync(path.join(root,f),'utf8').matchAll(/^([A-Z_]*(?:KEY|SECRET|PASSWORD|TOKEN)[A-Z_]*)=/gm)].map(m=>m[1]) }));
  const revisions = git(['rev-list','--all']).trim().split('\n').filter(Boolean);
  let historyObjects = 0;
  const objects = git(['rev-list','--objects','--all']).trim().split('\n');
  const historical=objects.map(entry=>{const i=entry.indexOf(' ');return{oid:entry.slice(0,i),file:entry.slice(i+1),named:i>0};}).filter(o=>o.named&&/\.(?:[cm]?js|tsx?|json|md|ya?ml|txt|env|example|log|csv)$/i.test(o.file));
  const sizeLines=execFileSync('git',['cat-file','--batch-check'],{cwd:root,input:historical.map(o=>o.oid).join('\n')+'\n',maxBuffer:8*1024*1024,windowsHide:true}).toString('utf8').trim().split('\n');
  const groups=[];let group=[],bytes=0;
  historical.forEach((o,i)=>{const size=Number(sizeLines[i].split(' ')[2]);if(group.length&&bytes+size>32*1024*1024){groups.push(group);group=[];bytes=0;}group.push(o);bytes+=size;});if(group.length)groups.push(group);
  function eachHistory(visit){for(const group of groups){
    const batch=execFileSync('git',['cat-file','--batch'],{cwd:root,input:group.map(o=>o.oid).join('\n')+'\n',maxBuffer:36*1024*1024,windowsHide:true});let offset=0;
    for(const o of group){const end=batch.indexOf(10,offset),header=batch.subarray(offset,end).toString('utf8').split(' '),size=Number(header[2]);offset=end+1;if(header[1]==='blob')visit(`${o.file}@${o.oid}`,batch.subarray(offset,offset+size).toString('utf8'));offset+=size+1;}
  }}
  eachHistory((label,content)=>{scan(label,content,'reachable Git history');historyObjects++;});
  const publicPages = [];
  const indexUrl='https://kg8vuz7mh4.apidog.io/llms.txt';
  const queue=[indexUrl], visited=new Set();
  while(queue.length && visited.size<30) {
    const url=queue.shift(); if(visited.has(url))continue; visited.add(url);
    try {
      const res=await fetch(url,{signal:AbortSignal.timeout(20000)}), body=await res.text();
      publicPages.push({url,status:res.status,bytes:Buffer.byteLength(body),sha256:sha(body)});
      scan(url,body,'public APIdog anonymous GET');
      if(url===indexUrl) for(const m of body.matchAll(/https:\/\/kg8vuz7mh4\.apidog\.io\/[^\s)<>]+/g)) if(/\.(md|txt)(?:$|\?)/.test(m[0]))queue.push(m[0]);
    } catch(e) { publicPages.push({url,error:e.name}); }
  }
  function exactMatches(label,content,scope){
    for(const [fingerprint,value] of candidates){const index=content.indexOf(value);if(index<0)continue;
      if(!findings.some(f=>f.location===label&&f.fingerprint===fingerprint))findings.push({scope,location:label,line:content.slice(0,index).split('\n').length,kind:'exact fingerprint match after public-document discovery',fingerprint,length:value.length,validity:'UNVERIFIED',ownershipApproval:'UNVERIFIED'});
    }
  }
  for(const f of [...files,...untracked])if(/\.(?:[cm]?js|tsx?|json|md|ya?ml|txt|env|example|log|csv)$/i.test(f)&&fs.existsSync(path.join(root,f)))exactMatches(f,fs.readFileSync(path.join(root,f),'utf8'),'working tree exact match');
  eachHistory((label,content)=>exactMatches(label,content,'reachable Git history exact match'));
  // Match candidate fingerprints in existing local frontend bundles/logs/exports.
  const artifactRoots=['apps/frontend/.next/static','apps/frontend/.next/dev/static','.codex-qa/system-test/runtime/apps/frontend/.next/static','.codex-qa/system-test/runtime/apps/frontend/.next/dev/static','.codex-qa/system-test/backend.log','.codex-qa/system-test/frontend.log','logs','docs/reports'];
  let artifactFiles=0; const artifactMatches=[];
  function walk(dir) {
    if(!fs.existsSync(dir))return;
    if(fs.statSync(dir).isFile()){
      const b=fs.readFileSync(dir);artifactFiles++;
      for(const [fingerprint,value] of candidates)if(b.includes(Buffer.from(value)))artifactMatches.push({location:path.relative(root,dir).replaceAll('\\','/'),fingerprint});
      return;
    }
    for(const e of fs.readdirSync(dir,{withFileTypes:true})) {
      const p=path.join(dir,e.name);if(e.isSymbolicLink())continue;
      if(e.isDirectory()){walk(p);continue;}
      if(fs.statSync(p).size>20*1024*1024)continue;
      const b=fs.readFileSync(p); artifactFiles++;
      for(const [fingerprint,value] of candidates)if(b.includes(Buffer.from(value)))artifactMatches.push({location:path.relative(root,p).replaceAll('\\','/'),fingerprint});
    }
  }
  artifactRoots.forEach(p=>walk(path.join(root,p)));
  const browserChecks=[];
  try {
    const state=JSON.parse(fs.readFileSync(path.join(root,'.codex-qa/system-test/private.json'),'utf8'));
    if(state.marker!=='SEWS-TEST-ONLY-v1'||new URL(state.databaseUrl).host!=='127.0.0.1:54832')throw new Error('Wrong test target');
    const login=await fetch('http://127.0.0.1:3101/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:3100'},body:JSON.stringify({username:'TEST-admin',password:state.accounts['TEST-admin']}),signal:AbortSignal.timeout(30000)});
    const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
    const assetUrls=new Set();
    for(const route of ['/login','/dashboard','/api/v1/auth/me','/api/v1/academic-warnings/policies']) {
      const res=await fetch('http://127.0.0.1:3100'+route,{headers:{cookie},signal:AbortSignal.timeout(30000)}),body=await res.text();
      const matches=[...candidates].filter(([,value])=>body.includes(value)).map(([fingerprint])=>fingerprint);
      browserChecks.push({route,httpStatus:res.status,matches});
      for(const m of body.matchAll(/<script[^>]+src="([^\"]+)"/g))if(m[1].startsWith('/_next/'))assetUrls.add(m[1].replaceAll('&amp;','&'));
    }
    for(const route of assetUrls) {
      const res=await fetch('http://127.0.0.1:3100'+route,{signal:AbortSignal.timeout(30000)}),body=await res.text();
      browserChecks.push({route,httpStatus:res.status,matches:[...candidates].filter(([,value])=>body.includes(value)).map(([fingerprint])=>fingerprint)});
    }
  }catch(e){browserChecks.push({error:e.name,scope:'served frontend payloads'});}
  const report={checkedAt:new Date().toISOString(),scope:'AT01 only; no credential validity probes or rotation; no raw secrets retained',trackedFiles:scanned,untrackedFiles:untracked.length,reachableCommits:revisions.length,historyObjects,envInventory,publicPages,findings,artifactFiles,artifactMatches,browserChecks,limitations:['External key owner confirmation, public-sharing authorization and current validity unavailable.','No live source business API called with a discovered key.','Binary/compressed exports and inaccessible remote logs not exhaustively scanned.','Fingerprints identify candidates; heuristic search is not proof of absence.','Served JS/HTML inspection is HTTP evidence, not a visual browser test.']};
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2));
  console.log(JSON.stringify({trackedFiles:scanned,historyObjects,publicPages:publicPages.length,candidateLocations:findings.length,uniqueFingerprints:candidates.size,artifactFiles,artifactMatches:artifactMatches.length,report:path.relative(root,output)}));
}
main().catch(e=>{console.error('AT01 scan failed:',JSON.stringify({name:e.name,code:e.code,syscall:e.syscall,path:e.path,args:e.spawnargs,stdoutBytes:e.stdout?.length}));process.exitCode=1;});
