import fs from "node:fs/promises";

import { textToAdf } from "./csv";
import { loadToolEnv, loadWorkflowConfig, readEnv } from "./config";
import { createJiraClient } from "./jira-client";
import { saveCurrentIssueState } from "./state";

type CliOptions = {
  configPath?: string;
  description?: string;
  descriptionFilePath?: string;
  envFilePath?: string;
  issueTypeOverride?: string;
  json: boolean;
  labels: string[];
  projectKeyOverride?: string;
  relatedIssues: string[];
  save: boolean;
  summary?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);
  const jira = createJiraClient();

  const projectKey = options.projectKeyOverride ?? config.projectKey ?? readEnv("JIRA_PROJECT_KEY");
  const issueType = options.issueTypeOverride ?? config.defaultIssueType;
  const summary = options.summary?.trim();
  const descriptionText = await resolveDescription(options);

  if (!projectKey) {
    throw new Error("Set projectKey in .jira-dev-workflow/config.json or pass --project-key.");
  }

  if (!summary) {
    throw new Error("Provide --summary.");
  }

  const createdIssue = await jira.createIssue({
    description: textToAdf(descriptionText),
    issueType,
    labels: options.labels,
    projectKey,
    summary,
  });

  for (const relatedIssue of options.relatedIssues) {
    await jira.addIssueLink(createdIssue.key, relatedIssue, config.issueLinkType);
  }

  const browseUrl = jira.getIssueBrowseUrl(createdIssue.key);

  if (options.save) {
    await saveCurrentIssueState(config, {
      issueKey: createdIssue.key,
      summary,
      url: browseUrl,
    });
  }

  const response = {
    issueKey: createdIssue.key,
    projectKey,
    relatedIssues: options.relatedIssues,
    summary,
    url: browseUrl,
  };

  if (options.json) {
    console.log(JSON.stringify(response, null, 2));
    return;
  }

  console.log(`Created ${createdIssue.key}: ${summary}`);
  console.log(browseUrl);

  if (options.relatedIssues.length > 0) {
    console.log(`Linked related issues: ${options.relatedIssues.join(", ")}`);
  }
}

async function resolveDescription(options: CliOptions): Promise<string> {
  if (options.descriptionFilePath) {
    return fs.readFile(options.descriptionFilePath, "utf8");
  }

  return options.description ?? "";
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    json: false,
    labels: [],
    relatedIssues: [],
    save: true,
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

    if (arg === "--description") {
      options.description = requireNextValue(args, ++index, "--description");
      continue;
    }

    if (arg === "--description-file") {
      options.descriptionFilePath = requireNextValue(args, ++index, "--description-file");
      continue;
    }

    if (arg === "--env-file") {
      options.envFilePath = requireNextValue(args, ++index, "--env-file");
      continue;
    }

    if (arg === "--issue-type") {
      options.issueTypeOverride = requireNextValue(args, ++index, "--issue-type");
      continue;
    }

    if (arg === "--json") {
      options.json = true;
      continue;
    }

    if (arg === "--label") {
      options.labels.push(requireNextValue(args, ++index, "--label"));
      continue;
    }

    if (arg === "--no-save") {
      options.save = false;
      continue;
    }

    if (arg === "--project-key") {
      options.projectKeyOverride = requireNextValue(args, ++index, "--project-key");
      continue;
    }

    if (arg === "--related-issue") {
      options.relatedIssues.push(requireNextValue(args, ++index, "--related-issue"));
      continue;
    }

    if (arg === "--summary") {
      options.summary = requireNextValue(args, ++index, "--summary");
      continue;
    }

    if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    }

    if (!options.summary) {
      options.summary = arg;
      continue;
    }

    throw new Error(`Unexpected positional argument: ${arg}`);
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
