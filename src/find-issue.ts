import { getDiffSearchText } from "./git";
import { loadToolEnv, loadWorkflowConfig, readEnv } from "./config";
import { createJiraClient } from "./jira-client";
import { searchIssuesForText } from "./issue-search";

type CliOptions = {
  configPath?: string;
  envFilePath?: string;
  fromDiff: boolean;
  json: boolean;
  limit?: number;
  projectKeyOverride?: string;
  staged: boolean;
  text?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);
  const projectKey = options.projectKeyOverride ?? config.projectKey ?? readEnv("JIRA_PROJECT_KEY");

  if (!projectKey) {
    throw new Error("Set projectKey in .jira-dev-workflow/config.json or pass --project-key.");
  }

  const searchText = options.text?.trim() || (options.fromDiff ? await getDiffSearchText({ fromDiff: true, staged: options.staged }) : "");

  if (!searchText) {
    throw new Error("Provide --text or use --from-diff.");
  }

  const searchLimit = options.limit ?? config.searchLimit;
  const jira = createJiraClient();
  const searchResult = await searchIssuesForText({
    jira,
    limit: searchLimit,
    projectKey,
    searchText,
  });

  const response = {
    ...searchResult,
    projectKey,
    query: searchText,
  };

  if (options.json) {
    console.log(JSON.stringify(response, null, 2));
    return;
  }

  console.log(`Project: ${projectKey}`);
  console.log(`Query: ${searchText}`);
  console.log("");

  if (response.openMatches.length > 0) {
    console.log("Open matches:");
    for (const match of response.openMatches) {
      console.log(`- ${match.issueKey} [score ${match.score}] ${match.summary}`);
    }
  } else {
    console.log("Open matches: none");
  }

  console.log("");

  if (response.closedMatches.length > 0) {
    console.log("Closed matches:");
    for (const match of response.closedMatches) {
      console.log(`- ${match.issueKey} [score ${match.score}] ${match.summary}`);
    }
  } else {
    console.log("Closed matches: none");
  }

  console.log("");
  console.log(`Recommended action: ${response.recommendedAction}`);

  if (response.recommendedOpenIssueKey) {
    console.log(`Recommended open issue: ${response.recommendedOpenIssueKey}`);
  }

  if (response.recommendedClosedIssueKey) {
    console.log(`Recommended related closed issue: ${response.recommendedClosedIssueKey}`);
  }
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    fromDiff: false,
    json: false,
    staged: true,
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

    if (arg === "--from-diff") {
      options.fromDiff = true;
      continue;
    }

    if (arg === "--json") {
      options.json = true;
      continue;
    }

    if (arg === "--limit") {
      options.limit = Number.parseInt(requireNextValue(args, ++index, "--limit"), 10);
      continue;
    }

    if (arg === "--project-key") {
      options.projectKeyOverride = requireNextValue(args, ++index, "--project-key");
      continue;
    }

    if (arg === "--text") {
      options.text = requireNextValue(args, ++index, "--text");
      continue;
    }

    if (arg === "--working-tree") {
      options.staged = false;
      continue;
    }

    if (arg === "--staged") {
      options.staged = true;
      continue;
    }

    if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    }

    options.text = arg;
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
