import fs from "node:fs/promises";
import path from "node:path";

import { parseCsvRows, textToAdf } from "./csv";
import { loadToolEnv, loadWorkflowConfig, localToolDirName, readEnv } from "./config";
import { createJiraClient } from "./jira-client";

type CliOptions = {
  configPath?: string;
  continueOnError: boolean;
  dryRun: boolean;
  envFilePath?: string;
  filePath: string;
  issueTypeOverride?: string;
  limit?: number;
  projectKeyOverride?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);
  const absoluteCsvPath = path.resolve(options.filePath);
  const csv = await fs.readFile(absoluteCsvPath, "utf8");
  const rows = parseCsvRows(csv);
  const selectedRows = typeof options.limit === "number" ? rows.slice(0, options.limit) : rows;

  if (selectedRows.length === 0) {
    console.log(`No rows found in ${absoluteCsvPath}.`);
    return;
  }

  if (options.dryRun) {
    for (const [index, row] of selectedRows.entries()) {
      const projectKey = resolveProjectKey(row, options, config.projectKey);
      const issueType = resolveIssueType(row, options, config.defaultIssueType);
      const summary = requireValue(row, "Summary", index);
      const comment = row.Comment?.trim();

      console.log(`[dry-run] Row ${index + 2}: would create ${projectKey} ${issueType} "${summary}"`);

      if (comment) {
        console.log(`[dry-run] Row ${index + 2}: would add comment with ${comment.split("\n").length} line(s)`);
      }
    }

    return;
  }

  const jira = createJiraClient();

  for (const [index, row] of selectedRows.entries()) {
    try {
      const projectKey = resolveProjectKey(row, options, config.projectKey);
      const issueType = resolveIssueType(row, options, config.defaultIssueType);
      const summary = requireValue(row, "Summary", index);
      const description = row.Description?.trim() ?? "";
      const comment = row.Comment?.trim() ?? "";

      const issue = await jira.createIssue({
        description: textToAdf(description),
        issueType,
        projectKey,
        summary,
      });

      console.log(`Created ${issue.key}: ${summary}`);

      if (comment) {
        const adfComment = textToAdf(comment);
        if (adfComment) {
          await jira.addComment(issue.key, adfComment);
          console.log(`Added comment to ${issue.key}`);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Failed to import row ${index + 2}: ${message}`);

      if (!options.continueOnError) {
        process.exitCode = 1;
        return;
      }

      process.exitCode = 1;
    }
  }
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    continueOnError: false,
    dryRun: false,
    filePath: path.resolve(process.cwd(), localToolDirName, "import.csv"),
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

    if (arg === "--continue-on-error") {
      options.continueOnError = true;
      continue;
    }

    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (arg === "--env-file") {
      options.envFilePath = requireNextValue(args, ++index, "--env-file");
      continue;
    }

    if (arg === "--file") {
      options.filePath = requireNextValue(args, ++index, "--file");
      continue;
    }

    if (arg === "--issue-type") {
      options.issueTypeOverride = requireNextValue(args, ++index, "--issue-type");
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

    if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    }

    options.filePath = arg;
  }

  return options;
}

function resolveProjectKey(row: Record<string, string>, options: CliOptions, configProjectKey?: string): string {
  return (
    options.projectKeyOverride ??
    row["Project Key"]?.trim() ??
    configProjectKey ??
    readEnv("JIRA_PROJECT_KEY") ??
    missingField("Project Key")
  );
}

function resolveIssueType(row: Record<string, string>, options: CliOptions, configDefaultIssueType: string): string {
  return options.issueTypeOverride ?? row["Issue Type"]?.trim() ?? configDefaultIssueType;
}

function requireValue(row: Record<string, string>, fieldName: string, rowIndex: number): string {
  const value = row[fieldName]?.trim();

  if (!value) {
    throw new Error(`Row ${rowIndex + 2} is missing required field "${fieldName}".`);
  }

  return value;
}

function missingField(fieldName: string): never {
  throw new Error(`Missing required value for "${fieldName}". Provide it in the CSV or via config.`);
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
