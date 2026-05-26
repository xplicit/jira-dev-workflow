import { spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parsePackFilename } from "../scripts/test-install";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = path.join(packageDir, "scripts", "test-install.ts");

test("parsePackFilename returns the packed tarball name", () => {
  assert.equal(parsePackFilename("npm notice\nmock-package.tgz\n"), "mock-package.tgz");
});

test("dev test-install script packs the source repo and runs local npx install in the caller repo", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-test-install-"));
  const fakeBinDir = path.join(tempDir, "bin");
  const npmLogPath = path.join(tempDir, "npm-log.json");
  const npxLogPath = path.join(tempDir, "npx-log.json");

  await fs.mkdir(fakeBinDir, { recursive: true });

  const npmStub = `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
fs.writeFileSync(process.env.JDW_NPM_LOG, JSON.stringify({ cwd: process.cwd(), args }, null, 2));

const packDirIndex = args.indexOf("--pack-destination");
if (packDirIndex === -1) {
  process.exit(1);
}

const packDir = args[packDirIndex + 1];
fs.mkdirSync(packDir, { recursive: true });
fs.writeFileSync(path.join(packDir, "mock-package.tgz"), "mock");
process.stdout.write("mock-package.tgz\\n");
`;

  const npxStub = `#!/usr/bin/env node
import fs from "node:fs";

fs.writeFileSync(process.env.JDW_NPX_LOG, JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }, null, 2));
`;

  await fs.writeFile(path.join(fakeBinDir, "npm"), npmStub, { mode: 0o755 });
  await fs.writeFile(path.join(fakeBinDir, "npx"), npxStub, { mode: 0o755 });

  const result = spawnSync(process.execPath, ["--import", "tsx", scriptPath, "--force", "--project-key", "JDW"], {
    cwd: packageDir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fakeBinDir}:${process.env.PATH ?? ""}`,
      JDW_NPM_LOG: npmLogPath,
      JDW_NPX_LOG: npxLogPath,
    },
  });

  assert.equal(result.status, 0, result.stderr);

  const npmLog = JSON.parse(await fs.readFile(npmLogPath, "utf8")) as { cwd: string; args: string[] };
  const npxLog = JSON.parse(await fs.readFile(npxLogPath, "utf8")) as { cwd: string; args: string[] };

  assert.equal(npmLog.cwd, packageDir);
  assert.equal(npmLog.args[0], "pack");

  const npmCacheIndex = npmLog.args.indexOf("--cache");
  const npmPackDirIndex = npmLog.args.indexOf("--pack-destination");
  assert.notEqual(npmCacheIndex, -1);
  assert.notEqual(npmPackDirIndex, -1);

  const cacheDir = npmLog.args[npmCacheIndex + 1];
  const packDir = npmLog.args[npmPackDirIndex + 1];

  assert.equal(npxLog.cwd, packageDir);
  assert.equal(npxLog.args[0], "-y");
  assert.equal(npxLog.args[1], "--cache");
  assert.equal(npxLog.args[2], cacheDir);

  const packageArg = npxLog.args.find((arg) => arg.startsWith("--package="));
  assert.ok(packageArg);
  assert.match(packageArg, /^--package=file:/);
  assert.match(packageArg, /mock-package\.tgz/);
  assert.match(packageArg, new RegExp(packDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const commandIndex = npxLog.args.indexOf("jira-dev-workflow");
  assert.deepEqual(npxLog.args.slice(commandIndex), ["jira-dev-workflow", "install", "--force", "--project-key", "JDW"]);
});
