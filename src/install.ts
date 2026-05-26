import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { workflowPackageDir } from "./config";

const publishedPackageName = "@greeana/jira-dev-workflow";
const localSkillDir = path.join(".codex", "skills", "jira-dev-workflow");
const localSkillFile = path.join(localSkillDir, "SKILL.md");
const localWorkflowDir = ".jira-dev-workflow";
const localConfigFile = path.join(localWorkflowDir, "config.json");
const localEnvFile = path.join(localWorkflowDir, ".env.local");
const localStateDir = path.join(localWorkflowDir, "state");
const gitignoreEntries = [
  ".codex/skills/jira-dev-workflow/",
  ".jira-dev-workflow/config.json",
  ".jira-dev-workflow/.env.local",
  ".jira-dev-workflow/state/",
];

export type InstallOptions = {
  force: boolean;
  json: boolean;
  local: boolean;
  preview: boolean;
  projectKey?: string;
  version?: string;
};

export type InstallResult = {
  created: string[];
  overwritten: string[];
  skipped: string[];
  updated: string[];
  warnings: string[];
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = await installWorkflowRepo(process.cwd(), options);
  const commandPrefix = resolveCommandPrefix(options);

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(`Installed jira-dev-workflow in ${process.cwd()}`);
  console.log(`Skill command reference: ${commandPrefix}`);

  printSection("Created", result.created);
  printSection("Overwritten", result.overwritten);
  printSection("Updated", result.updated);
  printSection("Skipped existing", result.skipped);
  printSection("Warnings", result.warnings);

  console.log("");
  console.log("Edit these files before first use:");
  console.log(`- ${localConfigFile} : set projectKey if JDW is not your Jira project key, and review workflow defaults.`);
  console.log(`- ${localEnvFile} : set JIRA_BASE_URL, JIRA_EMAIL, and JIRA_API_TOKEN.`);
  console.log("");
  console.log("Then run:");
  console.log(`- \`${commandPrefix} test\``);
}

export async function installWorkflowRepo(
  targetDir: string,
  options: Pick<InstallOptions, "force" | "local" | "preview" | "projectKey" | "version">,
): Promise<InstallResult> {
  const result: InstallResult = {
    created: [],
    overwritten: [],
    skipped: [],
    updated: [],
    warnings: [],
  };
  const skillTemplate = await loadSkillTemplate({
    local: false,
    preview: false,
    version: undefined,
    ...options,
  });

  await fs.mkdir(path.join(targetDir, localWorkflowDir), { recursive: true });
  await fs.mkdir(path.join(targetDir, localStateDir), { recursive: true });
  await fs.mkdir(path.join(targetDir, localSkillDir), { recursive: true });

  await writeManagedFile(path.join(targetDir, localConfigFile), buildInitialConfig(options.projectKey), options.force, targetDir, result);
  await writeManagedFile(path.join(targetDir, localEnvFile), buildEnvTemplate(), options.force, targetDir, result);
  await writeManagedFile(path.join(targetDir, localSkillFile), skillTemplate, options.force, targetDir, result);
  await ensureGitignoreEntries(targetDir, result);

  if (!options.projectKey) {
    result.warnings.push(`Using example project key JDW in ${localConfigFile}. Change it if your Jira project uses a different key.`);
  }

  return result;
}

export function buildInitialConfig(projectKey?: string): string {
  const config = {
    projectKey: projectKey?.trim() || "JDW",
    defaultIssueType: "Task",
    issueLinkType: "Relates",
    commitMessageFormat: "{issueKey} {message}",
    searchLimit: 5,
    reuseClosedAsRelatedLink: true,
    stateFile: "state/current-issue.json",
  };

  return `${JSON.stringify(config, null, 2)}\n`;
}

export function buildEnvTemplate(): string {
  return [
    "JIRA_BASE_URL=https://your-company.atlassian.net",
    "JIRA_EMAIL=your.name@company.com",
    "JIRA_API_TOKEN=your_jira_api_token",
    "",
  ].join("\n");
}

export function resolvePackageSpecifier(options: Pick<InstallOptions, "preview" | "version">): string {
  if (options.version) {
    return `${publishedPackageName}@${options.version.trim()}`;
  }

  if (options.preview) {
    return `${publishedPackageName}@preview`;
  }

  return publishedPackageName;
}

export function resolveCommandPrefix(options: Pick<InstallOptions, "local" | "preview" | "version">): string {
  validateSourceSelection(options);

  if (options.local) {
    return `node ${shellQuote(path.join(workflowPackageDir, "bin", "jira-dev-workflow.mjs"))}`;
  }

  return `npx -y ${resolvePackageSpecifier(options)}`;
}

export async function loadSkillTemplate(options: Pick<InstallOptions, "local" | "preview" | "version">): Promise<string> {
  const skillTemplatePath = path.join(workflowPackageDir, "skill", "jira-dev-workflow", "SKILL.md");
  const skillTemplate = await fs.readFile(skillTemplatePath, "utf8");
  return skillTemplate.replaceAll(`npx -y ${publishedPackageName}`, resolveCommandPrefix(options));
}

export function mergeGitignore(existingContent: string): { addedEntries: string[]; content: string } {
  const trimmed = existingContent.trimEnd();
  const lines = trimmed ? trimmed.split(/\r?\n/) : [];
  const seen = new Set(lines);
  const addedEntries: string[] = [];

  for (const entry of gitignoreEntries) {
    if (seen.has(entry)) {
      continue;
    }

    lines.push(entry);
    seen.add(entry);
    addedEntries.push(entry);
  }

  return {
    addedEntries,
    content: lines.length > 0 ? `${lines.join("\n")}\n` : "",
  };
}

async function ensureGitignoreEntries(targetDir: string, result: InstallResult) {
  const gitignorePath = path.join(targetDir, ".gitignore");
  let existingContent = "";
  let existed = true;

  try {
    existingContent = await fs.readFile(gitignorePath, "utf8");
  } catch (error) {
    if (!isFileMissingError(error)) {
      throw error;
    }

    existed = false;
  }

  const merged = mergeGitignore(existingContent);

  if (merged.addedEntries.length === 0 && existed) {
    return;
  }

  await fs.writeFile(gitignorePath, merged.content, "utf8");

  if (existed) {
    result.updated.push(relativeDisplayPath(targetDir, gitignorePath));
    return;
  }

  result.created.push(relativeDisplayPath(targetDir, gitignorePath));
}

async function writeManagedFile(filePath: string, content: string, force: boolean, targetDir: string, result: InstallResult) {
  try {
    await fs.readFile(filePath, "utf8");

    if (!force) {
      result.skipped.push(relativeDisplayPath(targetDir, filePath));
      return;
    }

    await fs.writeFile(filePath, content, "utf8");
    result.overwritten.push(relativeDisplayPath(targetDir, filePath));
  } catch (error) {
    if (!isFileMissingError(error)) {
      throw error;
    }

    await fs.writeFile(filePath, content, "utf8");
    result.created.push(relativeDisplayPath(targetDir, filePath));
  }
}

function parseArgs(args: string[]): InstallOptions {
  const options: InstallOptions = {
    force: false,
    json: false,
    local: false,
    preview: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (!arg) {
      continue;
    }

    if (arg === "--force") {
      options.force = true;
      continue;
    }

    if (arg === "--json") {
      options.json = true;
      continue;
    }

    if (arg === "--project-key") {
      options.projectKey = requireNextValue(args, ++index, "--project-key");
      continue;
    }

    if (arg === "--local") {
      options.local = true;
      continue;
    }

    if (arg === "--preview") {
      options.preview = true;
      continue;
    }

    if (arg === "--version") {
      options.version = requireNextValue(args, ++index, "--version");
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  validateSourceSelection(options);

  return options;
}

function printSection(title: string, values: string[]) {
  if (values.length === 0) {
    return;
  }

  console.log("");
  console.log(`${title}:`);

  for (const value of values) {
    console.log(`- ${value}`);
  }
}

function relativeDisplayPath(targetDir: string, filePath: string): string {
  const relativePath = path.relative(targetDir, filePath) || ".";
  return relativePath.split(path.sep).join("/");
}

function validateSourceSelection(options: Pick<InstallOptions, "local" | "preview" | "version">) {
  const selectedModes = [options.local, options.preview, Boolean(options.version)].filter(Boolean).length;

  if (selectedModes > 1) {
    throw new Error("Pass at most one of --local, --preview, or --version.");
  }
}

function requireNextValue(args: string[], index: number, flagName: string): string {
  const value = args[index];

  if (!value) {
    throw new Error(`Missing value for ${flagName}.`);
  }

  return value;
}

function isFileMissingError(error: unknown): error is NodeJS.ErrnoException {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  });
}
