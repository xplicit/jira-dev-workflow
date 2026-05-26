import { loadToolEnv, loadWorkflowConfig } from "./config";
import { createJiraClient, getIssueSummary } from "./jira-client";
import { saveCurrentIssueState } from "./state";

type CliOptions = {
  configPath?: string;
  envFilePath?: string;
  issueKey?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);
  const issueKey = options.issueKey?.trim();

  if (!issueKey) {
    throw new Error("Pass --issue.");
  }

  const jira = createJiraClient();
  const issue = await jira.getIssue(issueKey);
  const summary = getIssueSummary(issue);
  const url = jira.getIssueBrowseUrl(issueKey);

  await saveCurrentIssueState(config, {
    issueKey,
    summary,
    url,
  });

  console.log(`Selected current issue ${issueKey}: ${summary}`);
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {};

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

    if (arg === "--issue") {
      options.issueKey = requireNextValue(args, ++index, "--issue");
      continue;
    }

    if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    }

    options.issueKey = arg;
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
