import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const sourceFilePath = fileURLToPath(import.meta.url);
const workflowPackageDir = path.resolve(path.dirname(sourceFilePath), "..");

export function parsePackFilename(stdout: string): string {
  const tarballName = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);

  if (!tarballName) {
    throw new Error("npm pack did not return a tarball filename.");
  }

  return tarballName;
}

export async function runTestInstall(targetDir: string, installArgs: string[]): Promise<number> {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "jira-dev-workflow-test-install-"));
  const cacheDir = path.join(tempRoot, "npm-cache");
  const packDir = path.join(tempRoot, "pack");

  await fs.mkdir(cacheDir, { recursive: true });
  await fs.mkdir(packDir, { recursive: true });

  try {
    console.log(`Packing ${workflowPackageDir}`);

    const packResult = spawnSync("npm", ["pack", "--cache", cacheDir, "--pack-destination", packDir], {
      cwd: workflowPackageDir,
      encoding: "utf8",
      stdio: ["inherit", "pipe", "inherit"],
    });

    if (packResult.status !== 0) {
      return packResult.status ?? 1;
    }

    const tarballName = parsePackFilename(packResult.stdout ?? "");
    const tarballPath = path.join(packDir, tarballName);

    console.log(`Installing ${tarballName} into ${targetDir}`);

    const installResult = spawnSync(
      "npx",
      [
        "-y",
        "--cache",
        cacheDir,
        `--package=${pathToFileURL(tarballPath).href}`,
        "jira-dev-workflow",
        "install",
        ...installArgs,
      ],
      {
        cwd: targetDir,
        stdio: "inherit",
      },
    );

    return installResult.status ?? 1;
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

async function main() {
  process.exitCode = await runTestInstall(process.cwd(), process.argv.slice(2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === sourceFilePath) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  });
}
