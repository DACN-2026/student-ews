import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {signAccessToken} from '../lib/auth/jwt';
import {getActorFromHeaders} from '../lib/auth/get-actor';
import {prisma} from '../lib/prisma';
import {AuthService} from '../lib/services/auth';
import {RbacService} from '../lib/services/rbac';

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

// E28: ways an old session could stay alive.
const USER = '11111111-1111-4111-8111-111111111111';
const ago = (ms: number) => new Date(Date.now() - ms);

function stub(context: TestContext, delegate: object, method: string, value: unknown) {
 const target = delegate as Record<string, unknown>, original = target[method];
 context.after(() => { target[method] = original; });
 target[method] = value;
}

/** A store holding one chain: first -> second (live). Returns the ids the code ended. */
function sessionStore(context: TestContext, first: { revokedAt: Date; replacedBy: string | null }) {
 const ended: string[] = [];
 const next: Record<string, string | null> = { first: first.replacedBy, second: null };
 stub(context, prisma.refreshToken, 'findFirst', async ({ where }: { where: { revokedAt?: null } }) =>
  where.revokedAt === null ? null : { id: 'first', userId: USER, expiresAt: new Date(Date.now() + 60_000), ...first });
 stub(context, prisma, '$transaction', async (run: (tx: unknown) => unknown) => run({
  $queryRaw: async (_sql: TemplateStringsArray, id: string) => { ended.push(id); return [{ replacedBy: next[id] }]; },
 }));
 return ended;
}

test('a rotated refresh token used again ends the whole session', async (context) => {
 const ended = sessionStore(context, { revokedAt: ago(5 * 60_000), replacedBy: 'second' });
 assert.equal(await AuthService.refresh('old-token'), null);
 assert.deepEqual(ended, ['first', 'second']);
});

test('two tabs refreshing at the same moment do not sign the user out', async (context) => {
 const ended = sessionStore(context, { revokedAt: ago(1_000), replacedBy: 'second' });
 assert.equal(await AuthService.refresh('old-token'), null);
 assert.deepEqual(ended, []);
});

test('a token ended by signing out is refused without further changes', async (context) => {
 const ended = sessionStore(context, { revokedAt: ago(5 * 60_000), replacedBy: null });
 assert.equal(await AuthService.refresh('old-token'), null);
 assert.deepEqual(ended, []);
});

for (const isActive of [false, true]) {
 test(isActive ? 'saving an active account keeps its sessions' : 'locking an account ends its sessions, so unlocking does not revive them', async (context) => {
  const calls: Array<{ where: unknown; data: { revokedAt: unknown } }> = [];
  stub(context, prisma, '$transaction', async (run: (tx: unknown) => unknown) => run({
   user: { update: async () => ({ id: USER, username: 'TEST', fullName: 'TEST', email: null, isActive }) },
   userRole: { findMany: async () => [] },
   role: { findMany: async () => [] },
   refreshToken: { updateMany: async (query: { where: unknown; data: { revokedAt: unknown } }) => { calls.push(query); return { count: 1 }; } },
  }));
  await RbacService.updateUser(USER, { isActive });
  assert.equal(calls.length, isActive ? 0 : 1);
  if (!isActive) { assert.deepEqual(calls[0].where, { userId: USER, revokedAt: null }); assert.ok(calls[0].data.revokedAt instanceof Date); }
 });
}

for (const own of [false, true]) {
 test(own ? 'changing your own password keeps only the session you are using' : 'changing a password ends every session of that account', async (context) => {
  const calls: Array<{ where: unknown }> = [];
  stub(context, prisma, '$transaction', async (run: (tx: unknown) => unknown) => run({
   user: { update: async () => ({ id: USER, username: 'TEST', fullName: 'TEST', email: null, isActive: true }) },
   userRole: { findMany: async () => [] },
   role: { findMany: async () => [] },
   refreshToken: { updateMany: async (query: { where: unknown }) => { calls.push(query); return { count: 1 }; } },
  }));
  const session = '33333333-3333-4333-8333-333333333333';
  const other = '44444444-4444-4444-8444-444444444444';
  await RbacService.updateUser(USER, { password: 'TEST-new-password' }, { userId: own ? USER : other, sessionId: session });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].where, { userId: USER, revokedAt: null, ...(own ? { id: { not: session } } : {}) });
 });
}

test('the signed-in actor carries the session it came from', async (context) => {
 const prior = process.env.JWT_SECRET; process.env.JWT_SECRET = 'TEST-only-session-revocation-signing-secret';
 context.after(() => { if (prior === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = prior; });
 const session = '55555555-5555-4555-8555-555555555555';
 stub(context, prisma, '$queryRaw', async () => [{ id: USER, username: 'TEST', full_name: 'TEST', role_code: null, data_scope: null, permission_code: null }]);
 const signed = await signAccessToken(USER, 'TEST', { userId: USER, username: 'TEST', fullName: 'TEST', grants: [] }, '15m', session);
 const request = new Request('http://localhost/api/v1/auth/me', { headers: { authorization: 'Bearer ' + signed.token } });
 assert.equal((await getActorFromHeaders(request))?.sessionId, session);
});
