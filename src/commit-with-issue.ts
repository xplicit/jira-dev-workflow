import { commitWithMessage } from "./git";
import { loadWorkflowConfig } from "./config";
import { loadCurrentIssueState } from "./state";
import { formatCommitMessage } from "./commit-message";

type CliOptions = {
  configPath?: string;
  dryRun: boolean;
  issueKey?: string;
  message?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const config = await loadWorkflowConfig(options.configPath);
  const currentIssue = await loadCurrentIssueState(config);
  const issueKey = options.issueKey ?? currentIssue?.issueKey;
  const message = options.message?.trim();

  if (!issueKey) {
    throw new Error("Pass --issue or set the current issue first with jira-dev-workflow use.");
  }

  if (!message) {
    throw new Error("Pass -m or --message.");
  }

  const finalMessage = formatCommitMessage(config.commitMessageFormat, issueKey, message);

  if (options.dryRun) {
    console.log(finalMessage);
    return;
  }

  await commitWithMessage(finalMessage);
  console.log(finalMessage);
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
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

    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (arg === "--issue") {
      options.issueKey = requireNextValue(args, ++index, "--issue");
      continue;
    }

    if (arg === "-m" || arg === "--message") {
      options.message = requireNextValue(args, ++index, arg);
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
