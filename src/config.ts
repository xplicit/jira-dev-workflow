import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type WorkflowConfig = {
  commitMessageFormat: string;
  configBaseDir: string;
  defaultIssueType: string;
  issueLinkType: string;
  projectKey?: string;
  reuseClosedAsRelatedLink: boolean;
  searchLimit: number;
  stateFile: string;
};

export const localToolDirName = ".jira-dev-workflow";
export const configFileName = "config.json";

const defaultConfig: WorkflowConfig = {
  commitMessageFormat: "{issueKey} {message}",
  configBaseDir: process.env.INIT_CWD ? path.resolve(process.env.INIT_CWD) : process.cwd(),
  defaultIssueType: "Task",
  issueLinkType: "Relates",
  reuseClosedAsRelatedLink: true,
  searchLimit: 5,
  stateFile: "state/current-issue.json",
};

export const workflowPackageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export async function loadWorkflowConfig(configPath?: string): Promise<WorkflowConfig> {
  const resolvedConfigPath = configPath ? path.resolve(configPath) : await findConfigPath();

  try {
    const content = await fs.readFile(resolvedConfigPath, "utf8");
    const parsed = JSON.parse(content) as Partial<WorkflowConfig>;
    const configBaseDir = path.dirname(resolvedConfigPath);

    return {
      ...defaultConfig,
      configBaseDir,
      ...parsed,
    };
  } catch (error) {
    if (isFileMissingError(error)) {
      return { ...defaultConfig };
    }

    throw error;
  }
}

export function resolveStateFilePath(config: WorkflowConfig): string {
  return path.isAbsolute(config.stateFile) ? config.stateFile : path.resolve(config.configBaseDir, config.stateFile);
}

export async function loadToolEnv(envFilePath?: string) {
  const toolDir = envFilePath ? null : await findLocalToolDir();
  const candidates = envFilePath
    ? [path.resolve(envFilePath)]
    : [
        path.join(toolDir ?? path.resolve(process.cwd(), localToolDirName), ".env.local"),
        path.join(toolDir ?? path.resolve(process.cwd(), localToolDirName), ".env"),
      ];

  for (const candidate of candidates) {
    const parsed = await readEnvFile(candidate);

    if (!parsed) {
      continue;
    }

    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

export function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

async function readEnvFile(filePath: string): Promise<Record<string, string> | null> {
  try {
    const content = await fs.readFile(filePath, "utf8");
    return parseEnvFile(content);
  } catch (error) {
    if (isFileMissingError(error)) {
      return null;
    }

    throw error;
  }
}

function parseEnvFile(content: string): Record<string, string> {
  const values: Record<string, string> = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();

    if (!key) {
      continue;
    }

    values[key] = stripWrappingQuotes(rawValue);
  }

  return values;
}

function stripWrappingQuotes(value: string): string {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];

    if ((first === "\"" && last === "\"") || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }

  return value;
}

function isFileMissingError(error: unknown): error is NodeJS.ErrnoException {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

async function findConfigPath(): Promise<string> {
  const toolDir = await findLocalToolDir();
  return toolDir
    ? path.join(toolDir, configFileName)
    : path.resolve(process.env.INIT_CWD ? path.resolve(process.env.INIT_CWD) : process.cwd(), localToolDirName, configFileName);
}

async function findLocalToolDir(): Promise<string | null> {
  const searchRoots = [process.cwd(), process.env.INIT_CWD ? path.resolve(process.env.INIT_CWD) : ""].filter(Boolean);

  for (const startDir of searchRoots) {
    let currentDir = path.resolve(startDir);

    while (true) {
      const candidate = path.join(currentDir, localToolDirName);

      try {
        const stat = await fs.stat(candidate);

        if (stat.isDirectory()) {
          return candidate;
        }
      } catch (error) {
        if (!isFileMissingError(error)) {
          throw error;
        }
      }

      const parentDir = path.dirname(currentDir);

      if (parentDir === currentDir) {
        break;
      }

      currentDir = parentDir;
    }
  }

  return null;
}
