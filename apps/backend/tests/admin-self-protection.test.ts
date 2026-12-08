import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import { RbacService } from "../lib/services/rbac";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ADMIN = { id: "role-admin", code: "admin", isActive: true };
const ADVISOR = { id: "role-advisor", code: "class_advisor", isActive: true };

function stub(context: TestContext, target: object, key: string, value: unknown) {
  const record = target as Record<string, unknown>, old = record[key];
  record[key] = value;
  context.after(() => { record[key] = old; });
}

/** An account holding `held`; records whether anything was written. */
function database(context: TestContext, held: Array<typeof ADMIN>, taken: { id: string } | null = null) {
  const written: string[] = [];
  const all = [ADMIN, ADVISOR];
  const tx = {
    user: {
      findFirst: async () => taken,
      update: async () => { written.push("user"); return { id: ME, username: "TEST", fullName: "TEST", email: null, isActive: true }; },
      create: async () => { written.push("create"); return { id: OTHER, username: "TEST", fullName: "TEST", email: null, isActive: true }; },
    },
    userRole: {
      findMany: async () => held.map(role => ({ userId: ME, roleId: role.id })),
      deleteMany: async () => { written.push("roles"); return { count: 1 }; },
      createMany: async () => ({ count: 1 }),
    },
    role: {
      findMany: async (query: { where: { code?: { in: string[] }; id?: { in: string[] } } }) => query.where.code
        ? all.filter(role => query.where.code!.in.includes(role.code)) : all.filter(role => query.where.id!.in.includes(role.id)),
      findFirst: async () => ADMIN,
    },
    refreshToken: { updateMany: async () => ({ count: 0 }) },
    permission: { findMany: async (query: { where: { code: { in: string[] } } }) => query.where.code.in.map(code => ({ id: code, code })) },
    rolePermission: { deleteMany: async () => { written.push("permissions"); return { count: 1 }; }, createMany: async () => ({ count: 1 }) },
  };
  stub(context, prisma, "$transaction", async (run: (client: unknown) => unknown) => run(tx));
  stub(context, prisma.user, "findFirst", async () => ({ id: ME }));
  stub(context, prisma.role, "findFirst", async () => ADMIN);
  stub(context, prisma.userRole, "deleteMany", async () => { written.push("roles"); return { count: 1 }; });
  return written;
}

const refusal = (message: RegExp) => (error: unknown) => {
  assert.match((error as Error).message, message);
  assert.equal((error as { status: number }).status, 409);
  return true;
};

test("nobody can lock the account they are signed in with", async context => {
  const written = database(context, [ADMIN]);
  await assert.rejects(RbacService.updateUser(ME, { isActive: false }, { userId: ME }), refusal(/tự khóa tài khoản đang đăng nhập/));
  assert.deepEqual(written, []);
  await RbacService.updateUser(ME, { isActive: false }, { userId: OTHER });
  assert.deepEqual(written, ["user"]);
});

test("an administrator cannot take the administrator role away from themselves", async context => {
  const written = database(context, [ADMIN]);
  await assert.rejects(RbacService.updateUser(ME, { roleCodes: ["class_advisor"] }, { userId: ME }), refusal(/tự gỡ vai trò quản trị/));
  await assert.rejects(RbacService.removeUserRole(ME, "admin", { userId: ME }), refusal(/tự gỡ vai trò quản trị/));
  assert.deepEqual(written.filter(item => item === "roles"), []);
  await RbacService.updateUser(ME, { roleCodes: ["admin", "class_advisor"] }, { userId: ME });
  await RbacService.removeUserRole(ME, "admin", { userId: OTHER });
  assert.deepEqual(written.filter(item => item === "roles"), ["roles", "roles"]);
});

test("the administrator role keeps the permissions that manage accounts and roles", async context => {
  const written = database(context, [ADMIN]);
  await assert.rejects(RbacService.replaceRolePermissions(ADMIN.id, ["student.read", "user.manage"]), refusal(/quản lý tài khoản và phân quyền/));
  assert.deepEqual(written, []);
  await RbacService.replaceRolePermissions(ADMIN.id, ["user.manage", "role.manage"]);
  assert.deepEqual(written, ["permissions"]);
});

test("a username already in use is refused by name", async context => {
  const written = database(context, [], { id: OTHER });
  await assert.rejects(RbacService.createUser({ username: "TEST", fullName: "TEST", password: "TEST-password", roleCodes: [] }),
    refusal(/Tên đăng nhập đã được sử dụng/));
  assert.deepEqual(written, []);
});
