import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseSyncArgs } from "../scripts/sync-source";

test("the command previews unless told to apply", () => {
  assert.deepEqual(parseSyncArgs([]), { mode: "preview", confirmShrink: false });
  assert.deepEqual(parseSyncArgs(["--apply"]), { mode: "apply", confirmShrink: false });
  assert.deepEqual(parseSyncArgs(["--apply", "--confirm-shrink"]), { mode: "apply", confirmShrink: true });
  assert.throws(() => parseSyncArgs(["--confirm-shrink"]));
  assert.throws(() => parseSyncArgs(["--aply"]));
});

test("the root command hands its flags on to the script", () => {
  // Without the trailing "--" npm keeps --apply for itself and the script only previews.
  const { scripts } = JSON.parse(fs.readFileSync("../../package.json", "utf8")) as { scripts: Record<string, string> };
  assert.match(scripts["db:sync"], / --$/);
});

test("no destructive import remains", () => {
  assert.equal(fs.existsSync("scripts/import-apidog-data.cjs"), false);
  assert.doesNotMatch(fs.readFileSync("package.json", "utf8"), /db:import-apidog|db:check-apidog/);
  assert.doesNotMatch(fs.readFileSync("../../package.json", "utf8"), /db:import-apidog|db:check-apidog/);
  assert.doesNotMatch(fs.readFileSync("../../README.md", "utf8"), /db:import-apidog/);
  for (const file of fs.readdirSync("scripts")) {
    assert.ok(!fs.readFileSync(`scripts/${file}`, "utf8").includes("import-apidog-data"), `${file} still loads the old import`);
  }
});
