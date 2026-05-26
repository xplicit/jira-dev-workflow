import fs from "node:fs/promises";
import path from "node:path";

import type { WorkflowConfig } from "./config";
import { resolveStateFilePath } from "./config";

export type CurrentIssueState = {
  issueKey: string;
  summary?: string;
  url?: string;
};

export async function loadCurrentIssueState(config: WorkflowConfig): Promise<CurrentIssueState | null> {
  const filePath = resolveStateFilePath(config);

  try {
    const content = await fs.readFile(filePath, "utf8");
    return JSON.parse(content) as CurrentIssueState;
  } catch (error) {
    if (isFileMissingError(error)) {
      return null;
    }

    throw error;
  }
}

export async function saveCurrentIssueState(config: WorkflowConfig, state: CurrentIssueState) {
  const filePath = resolveStateFilePath(config);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function isFileMissingError(error: unknown): error is NodeJS.ErrnoException {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}
