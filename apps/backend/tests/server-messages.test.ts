// E17: whatever the server refuses, it says why in Vietnamese.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import { TrainingProgressService } from "../lib/services/training-progress";
import { ApiError } from "../lib/utils/api-error";

const VIETNAMESE = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i;
const STRING = String.raw`(?:"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|` + "`((?:[^`\\\\]|\\\\.)*)`)";
// A message reaches the user when it is given a 4xx status, or is a policy definition problem (answered as 422).
const REFUSALS = [
  new RegExp(String.raw`(?:new\s+ApiError|errorResponse)\s*\(\s*` + STRING + String.raw`\s*,\s*["'][A-Z_0-9]+["']\s*,\s*4\d\d`, "g"),
  new RegExp(String.raw`new\s+PolicyDefinitionError\s*\(\s*` + STRING, "g"),
  // Refusals for records outside the caller's classes.
  new RegExp(String.raw`scopedNotFound\(\s*` + STRING, "g"),
  // Thrown errors surface too: in the data update panel and in export refusals.
  new RegExp(String.raw`new\s+Error\s*\(\s*` + STRING, "g"),
];

const sources = ["app", "lib"].flatMap((root) =>
  fs.readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".ts"))
    .map((name) => path.join(root, name)));

test("no refusal is written in English", () => {
  const english: string[] = [];
  for (const file of sources) {
    const text = fs.readFileSync(file, "utf8");
    for (const pattern of REFUSALS) {
      for (const match of text.matchAll(pattern)) {
        const message = match.slice(1).find((group) => group !== undefined)!;
        // Placeholders are code, so only the words around them are judged.
        if (!VIETNAMESE.test(message) && /[a-z]{2,}/.test(message.replace(/\$\{[^}]*\}/g, ""))) english.push(`${file}: ${message}`);
      }
    }
  }
  assert.deepEqual(english, []);
});

test("routes pass errors on instead of recognising them by their wording", () => {
  for (const file of sources.filter((name) => name.startsWith("app"))) {
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /\.message\??\.includes\(|\.message === /, file);
  }
});

function planIs(context: TestContext, plan: unknown) {
  const target = prisma.trainingProgressPlan as unknown as Record<string, unknown>, original = target.findUnique;
  context.after(() => { target.findUnique = original; });
  target.findUnique = async () => plan;
}

const lifecycle: Array<[string, (id: string) => Promise<unknown>, string]> = [
  ["update", (id) => TrainingProgressService.updatePlan(id, {}), "locked"],
  ["lock", (id) => TrainingProgressService.lockPlan(id), "locked"],
  ["activate", (id) => TrainingProgressService.activatePlan(id), "draft"],
  ["archive", (id) => TrainingProgressService.archivePlan(id), "archived"],
  ["calculate", (id) => TrainingProgressService.triggerCalculate(id), "draft"],
];

for (const [name, action, wrongStatus] of lifecycle) {
  test(`plan ${name}: a missing plan is 404 and a plan in the wrong state is 422`, async (context) => {
    for (const [plan, status] of [[null, 404], [{ id: "plan", status: wrongStatus }, 422]] as const) {
      planIs(context, plan);
      await assert.rejects(action("plan"), (error: unknown) => {
        assert.ok(error instanceof ApiError, String(error));
        assert.equal(error.status, status);
        assert.match(error.message, VIETNAMESE);
        return true;
      });
    }
  });
}
