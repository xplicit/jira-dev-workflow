import { spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  installWorkflowRepo,
  loadSkillTemplate,
  mergeGitignore,
  resolveCommandPrefix,
  resolvePackageSpecifier,
} from "../src/install";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const binPath = path.join(packageDir, "bin", "jira-dev-workflow.mjs");

test("mergeGitignore appends workflow-local ignore entries without duplication", () => {
  const merged = mergeGitignore(["node_modules/", ".jira-dev-workflow/.env.local"].join("\n"));

  assert.deepEqual(merged.addedEntries, [
    ".codex/skills/jira-dev-workflow/",
    ".jira-dev-workflow/config.json",
    ".jira-dev-workflow/state/",
  ]);
  assert.equal(
    merged.content,
    [
      "node_modules/",
      ".jira-dev-workflow/.env.local",
      ".codex/skills/jira-dev-workflow/",
      ".jira-dev-workflow/config.json",
      ".jira-dev-workflow/state/",
      "",
    ].join("\n"),
  );
});

test("resolvePackageSpecifier supports latest, preview, and exact versions", () => {
  assert.equal(resolvePackageSpecifier({ preview: false, version: undefined }), "@greeana/jira-dev-workflow");
  assert.equal(resolvePackageSpecifier({ preview: true, version: undefined }), "@greeana/jira-dev-workflow@preview");
  assert.equal(resolvePackageSpecifier({ preview: false, version: "0.1.0-preview.3" }), "@greeana/jira-dev-workflow@0.1.0-preview.3");
});

test("loadSkillTemplate rewrites the package reference for preview installs", async () => {
  const skillTemplate = await loadSkillTemplate({ local: false, preview: true, version: undefined });
  assert.match(skillTemplate, /npx -y @greeana\/jira-dev-workflow@preview/);
  assert.doesNotMatch(skillTemplate, /npx -y @greeana\/jira-dev-workflow`/);
});

test("resolveCommandPrefix supports latest, preview, exact versions, and local source", () => {
  assert.equal(resolveCommandPrefix({ local: false, preview: false, version: undefined }), "npx -y @greeana/jira-dev-workflow");
  assert.equal(resolveCommandPrefix({ local: false, preview: true, version: undefined }), "npx -y @greeana/jira-dev-workflow@preview");
  assert.equal(
    resolveCommandPrefix({ local: false, preview: false, version: "0.1.0-preview.3" }),
    "npx -y @greeana/jira-dev-workflow@0.1.0-preview.3",
  );
  assert.match(resolveCommandPrefix({ local: true, preview: false, version: undefined }), /^node '.+\/bin\/jira-dev-workflow\.mjs'$/);
  assert.throws(
    () => resolveCommandPrefix({ local: true, preview: true, version: undefined }),
    /at most one of --local, --preview, or --version/,
  );
});

test("installWorkflowRepo scaffolds the current repo layout", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-"));
  const result = await installWorkflowRepo(tempDir, { force: false, local: false, preview: false, projectKey: "JDW", version: undefined });

  assert.deepEqual(result.overwritten, []);
  assert.deepEqual(result.skipped, []);
  assert.ok(result.created.includes(".jira-dev-workflow/config.json"));
  assert.ok(result.created.includes(".jira-dev-workflow/.env.local"));
  assert.ok(result.created.includes(".codex/skills/jira-dev-workflow/SKILL.md"));
  assert.ok(result.created.includes(".gitignore"));

  const config = await fs.readFile(path.join(tempDir, ".jira-dev-workflow", "config.json"), "utf8");
  const envFile = await fs.readFile(path.join(tempDir, ".jira-dev-workflow", ".env.local"), "utf8");
  const skillFile = await fs.readFile(path.join(tempDir, ".codex", "skills", "jira-dev-workflow", "SKILL.md"), "utf8");
  const gitignore = await fs.readFile(path.join(tempDir, ".gitignore"), "utf8");

  assert.match(config, /"projectKey": "JDW"/);
  assert.match(envFile, /JIRA_BASE_URL=/);
  assert.match(skillFile, /@greeana\/jira-dev-workflow/);
  assert.match(gitignore, /\.codex\/skills\/jira-dev-workflow\//);
  assert.match(gitignore, /\.jira-dev-workflow\/config\.json/);
  assert.match(gitignore, /\.jira-dev-workflow\/\.env\.local/);
  assert.match(gitignore, /\.jira-dev-workflow\/state\//);
});

test("installWorkflowRepo preserves existing managed files without force", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-"));
  const configPath = path.join(tempDir, ".jira-dev-workflow", "config.json");

  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, "{\n  \"projectKey\": \"KEEP\"\n}\n", "utf8");

  const result = await installWorkflowRepo(tempDir, { force: false, local: false, preview: false, projectKey: "JDW", version: undefined });
  const config = await fs.readFile(configPath, "utf8");

  assert.ok(result.skipped.includes(".jira-dev-workflow/config.json"));
  assert.equal(config, "{\n  \"projectKey\": \"KEEP\"\n}\n");
});

test("installWorkflowRepo can scaffold a preview-pinned skill", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-"));
  await installWorkflowRepo(tempDir, { force: false, local: false, projectKey: "JDW", preview: true, version: undefined });

  const skillFile = await fs.readFile(path.join(tempDir, ".codex", "skills", "jira-dev-workflow", "SKILL.md"), "utf8");
  assert.match(skillFile, /npx -y @greeana\/jira-dev-workflow@preview/);
});

test("installWorkflowRepo can scaffold a local-source skill", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-"));
  await installWorkflowRepo(tempDir, { force: false, local: true, projectKey: "JDW", preview: false, version: undefined });

  const skillFile = await fs.readFile(path.join(tempDir, ".codex", "skills", "jira-dev-workflow", "SKILL.md"), "utf8");
  assert.match(skillFile, /node '.+\/bin\/jira-dev-workflow\.mjs' test/);
});

test("bin install uses INIT_CWD so npx-style installs scaffold the caller repo", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-bin-"));
  const runnerDir = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-runner-"));
  const result = spawnSync(process.execPath, [binPath, "install"], {
    cwd: runnerDir,
    encoding: "utf8",
    env: { ...process.env, INIT_CWD: tempDir },
  });

  assert.equal(result.status, 0, result.stderr);
  await assert.doesNotReject(() => fs.readFile(path.join(tempDir, ".gitignore"), "utf8"));
  await assert.doesNotReject(() => fs.readFile(path.join(tempDir, ".jira-dev-workflow", "config.json"), "utf8"));
  await assert.doesNotReject(() => fs.readFile(path.join(tempDir, ".codex", "skills", "jira-dev-workflow", "SKILL.md"), "utf8"));
  await assert.rejects(() => fs.readFile(path.join(runnerDir, ".gitignore"), "utf8"));
});
