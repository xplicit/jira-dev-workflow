import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type DiffContext = {
  changedFiles: string[];
  combinedText: string;
  patchHighlights: string[];
};

export async function getDiffContext({ staged }: { staged: boolean }): Promise<DiffContext> {
  const nameArgs = staged ? ["diff", "--staged", "--name-only"] : ["diff", "--name-only"];
  const patchArgs = staged
    ? ["diff", "--staged", "--unified=0", "--no-color"]
    : ["diff", "--unified=0", "--no-color"];

  const [{ stdout: fileNames }, { stdout: patch }] = await Promise.all([
    execFileAsync("git", nameArgs, { cwd: process.cwd() }),
    execFileAsync("git", patchArgs, { cwd: process.cwd(), maxBuffer: 1024 * 1024 * 4 }),
  ]);

  const changedFiles = fileNames
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const patchHighlights = patch
    .split(/\r?\n/)
    .filter((line) => line.startsWith("+") || line.startsWith("@@"))
    .map((line) => line.replace(/^[+@ -]+/, "").trim())
    .filter(Boolean)
    .slice(0, 80);

  const combinedText = [...changedFiles, ...patchHighlights].join("\n").trim();

  if (!combinedText) {
    throw new Error(staged ? "No staged changes found." : "No working tree changes found.");
  }

  return {
    changedFiles,
    combinedText,
    patchHighlights,
  };
}

export async function getDiffSearchText({ fromDiff, staged }: { fromDiff: boolean; staged: boolean }): Promise<string> {
  if (!fromDiff) {
    throw new Error("Diff extraction requires --from-diff.");
  }

  const context = await getDiffContext({ staged });
  return context.combinedText;
}

export async function commitWithMessage(message: string) {
  await execFileAsync("git", ["commit", "-m", message], { cwd: process.cwd(), maxBuffer: 1024 * 1024 * 4 });
}
