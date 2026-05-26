import { loadToolEnv, loadWorkflowConfig } from "./config";
import { createJiraClient } from "./jira-client";
import { loadCurrentIssueState } from "./state";

type CliOptions = {
  configPath?: string;
  envFilePath?: string;
  filePaths: string[];
  issueKey?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);
  const jira = createJiraClient();
  const currentIssue = await loadCurrentIssueState(config);
  const issueKey = options.issueKey ?? currentIssue?.issueKey;

  if (!issueKey) {
    throw new Error("Pass --issue or set the current issue first with jira-dev-workflow use.");
  }

  if (options.filePaths.length === 0) {
    throw new Error("Pass at least one --file.");
  }

  for (const filePath of options.filePaths) {
    await jira.attachFile(issueKey, filePath);
    console.log(`Attached ${filePath} -> ${issueKey}`);
  }
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    filePaths: [],
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (!arg) {
      continue;
    }

    if (arg === "--config") {
      options.configPath = requireNextValue(args, ++index, "--config");
      continue;
    }

    if (arg === "--env-file") {
      options.envFilePath = requireNextValue(args, ++index, "--env-file");
      continue;
    }

    if (arg === "--file") {
      options.filePaths.push(requireNextValue(args, ++index, "--file"));
      continue;
    }

    if (arg === "--issue") {
      options.issueKey = requireNextValue(args, ++index, "--issue");
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function requireNextValue(args: string[], index: number, flagName: string): string {
  const value = args[index];

  if (!value) {
    throw new Error(`Missing value for ${flagName}.`);
  }

  return value;
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
