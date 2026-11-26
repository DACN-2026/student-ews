import assert from 'node:assert/strict';
import test from 'node:test';
import {signAccessToken} from '../lib/auth/jwt';
import {getActorFromHeaders} from '../lib/auth/get-actor';
import {prisma} from '../lib/prisma';

test('authenticated access is bound to a live session owned by its current user',async(context)=>{
 const prior=process.env.JWT_SECRET;process.env.JWT_SECRET='TEST-only-session-revocation-signing-secret';
 const user='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222';
 const actor={userId:user,username:'TEST-session',fullName:'TEST Session',grants:[]};let active=true;
 const target=prisma as unknown as Record<string,unknown>,original=target.$queryRaw;
 context.after(()=>{target.$queryRaw=original;});
 target.$queryRaw=async(strings:TemplateStringsArray,...values:unknown[])=>{
  const sql=strings.join('?');assert.match(sql,/session_record\.user_id = user_record\.id/);assert.match(sql,/session_record\.revoked_at IS NULL/);assert.match(sql,/session_record\.expires_at > NOW\(\)/);assert.ok(values.includes(session));
  return active?[{id:user,username:actor.username,full_name:actor.fullName,role_code:null,data_scope:null,permission_code:null}]:[];
 };
 try{
  const signed=await signAccessToken(user,actor.username,actor,'15m',session);
  const request=new Request('http://localhost/api/v1/auth/me',{headers:{authorization:'Bearer '+signed.token}});
  assert.equal((await getActorFromHeaders(request))?.userId,user);
  active=false;assert.equal(await getActorFromHeaders(request),null,'revoked session must reject the still cryptographically valid JWT');
 }finally{if(prior===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=prior;}
});
