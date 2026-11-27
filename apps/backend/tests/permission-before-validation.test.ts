// E28: a caller without the permission learns nothing about what the input should look like.
import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { signAccessToken } from "../lib/auth/jwt";
import { prisma } from "../lib/prisma";
import { POST as warningRun } from "../app/api/v1/academic-warnings/runs/route";
import { PATCH as warningAction } from "../app/api/v1/academic-warnings/actions/[id]/route";
import { GET as warningExport } from "../app/api/v1/academic-warnings/runs/[runId]/export/route";
import { POST as graduationRun } from "../app/api/v1/graduation-evaluations/route";
import { POST as graduationPreview } from "../app/api/v1/graduation-evaluations/preview/route";
import { POST as completionRun } from "../app/api/v1/training-progress/completion/runs/route";
import { POST as completionPreview } from "../app/api/v1/training-progress/completion-runs/preview/route";
import { POST as planCreate } from "../app/api/v1/training-progress/plans/route";
import { POST as planClone } from "../app/api/v1/training-progress/plans/clone/route";
import { POST as planClonePreview } from "../app/api/v1/training-progress/plans/clone-preview/route";
import { GET as conductDetail } from "../app/api/v1/students/[id]/conduct/[termId]/route";

const USER = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";
type Handler = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;
const params = { id: "bad", runId: "bad", termId: "bad" };

const cases: Array<[string, string, unknown]> = [
  ["warning run", "POST", warningRun],
  ["warning action", "PATCH", warningAction],
  ["warning export", "GET", warningExport],
  ["graduation run", "POST", graduationRun],
  ["graduation preview", "POST", graduationPreview],
  ["completion run", "POST", completionRun],
  ["completion preview", "POST", completionPreview],
  ["plan create", "POST", planCreate],
  ["plan clone", "POST", planClone],
  ["plan clone preview", "POST", planClonePreview],
  ["conduct detail", "GET", conductDetail],
];

test("every checked handler answers 401 or 403 before it looks at the input", async (context) => {
  const target = prisma as unknown as Record<string, unknown>;
  const original = target.$queryRaw;
  context.after(() => { target.$queryRaw = original; });
  // A signed-in account that holds no permission at all.
  target.$queryRaw = async () => [{ id: USER, username: "TEST", full_name: "TEST", role_code: null, data_scope: null, permission_code: null }];
  const token = (await signAccessToken(USER, "TEST", { userId: USER, username: "TEST", fullName: "TEST", grants: [] }, "15m", SESSION)).token;

  for (const [name, method, handler] of cases) {
    for (const [headers, status] of [[{}, 401], [{ authorization: `Bearer ${token}` }, 403]] as const) {
      const request = new NextRequest("http://localhost/api/v1/checked", { method, headers, ...(method === "GET" ? {} : { body: "{}" }) });
      const response = await (handler as Handler)(request, { params: Promise.resolve(params) as Promise<never> });
      assert.equal(response.status, status, `${name} (${status})`);
    }
  }
});
