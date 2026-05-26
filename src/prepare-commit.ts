import { loadToolEnv, loadWorkflowConfig, readEnv } from "./config";
import { formatCommitMessage } from "./commit-message";
import { getDiffContext } from "./git";
import { searchIssuesForText } from "./issue-search";
import { createJiraClient } from "./jira-client";
import { buildIssueDescriptionDraft, buildIssueSummaryDraft } from "./prepare-commit-draft";

type CliOptions = {
  configPath?: string;
  envFilePath?: string;
  json: boolean;
  limit?: number;
  projectKeyOverride?: string;
  staged: boolean;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);
  const projectKey = options.projectKeyOverride ?? config.projectKey ?? readEnv("JIRA_PROJECT_KEY");

  if (!projectKey) {
    throw new Error("Set projectKey in .jira-dev-workflow/config.json or pass --project-key.");
  }

  const diffContext = await getDiffContext({ staged: options.staged });
  const jira = createJiraClient();
  const searchLimit = options.limit ?? config.searchLimit;
  const searchResult = await searchIssuesForText({
    jira,
    limit: searchLimit,
    projectKey,
    searchText: diffContext.combinedText,
  });

  const issueSummaryDraft = buildIssueSummaryDraft({
    changedFiles: diffContext.changedFiles,
    openMatches: searchResult.openMatches,
    patchHighlights: diffContext.patchHighlights,
  });
  const issueDescriptionDraft = buildIssueDescriptionDraft({
    changedFiles: diffContext.changedFiles,
    patchHighlights: diffContext.patchHighlights,
  });

  const reuseOpenCommitMessageDraft = searchResult.recommendedOpenIssueKey
    ? formatCommitMessage(
        config.commitMessageFormat,
        searchResult.recommendedOpenIssueKey,
        searchResult.openMatches[0]?.summary || issueSummaryDraft,
      )
    : null;

  const createNewCommitMessageDraft = formatCommitMessage(config.commitMessageFormat, "<new-issue-key>", issueSummaryDraft);

  const response = {
    changedFiles: diffContext.changedFiles,
    closedMatches: searchResult.closedMatches,
    commitMessageDrafts: {
      createNew: createNewCommitMessageDraft,
      reuseOpen: reuseOpenCommitMessageDraft,
    },
    issueDraft: {
      description: issueDescriptionDraft,
      relatedClosedIssueKey: searchResult.recommendedClosedIssueKey,
      summary: issueSummaryDraft,
    },
    openMatches: searchResult.openMatches,
    projectKey,
    recommendedAction: searchResult.recommendedAction,
    recommendedClosedIssueKey: searchResult.recommendedClosedIssueKey,
    recommendedOpenIssueKey: searchResult.recommendedOpenIssueKey,
    searchTextPreview: diffContext.combinedText.split(/\r?\n/).slice(0, 20),
    staged: options.staged,
  };

  if (options.json) {
    console.log(JSON.stringify(response, null, 2));
    return;
  }

  console.log(`Prepared commit plan for project ${projectKey}.`);
  console.log(`Mode: ${options.staged ? "staged changes" : "working tree changes"}`);
  console.log("");
  console.log("Changed files:");

  for (const filePath of diffContext.changedFiles) {
    console.log(`- ${filePath}`);
  }

  console.log("");
  console.log(`Recommended action: ${response.recommendedAction}`);

  if (response.openMatches.length > 0) {
    console.log("");
    console.log("Open issue candidates:");

    for (const match of response.openMatches) {
      console.log(`- ${match.issueKey} [score ${match.score}] ${match.summary}`);
    }
  }

  if (response.closedMatches.length > 0) {
    console.log("");
    console.log("Closed related issues:");

    for (const match of response.closedMatches) {
      console.log(`- ${match.issueKey} [score ${match.score}] ${match.summary}`);
    }
  }

  console.log("");
  console.log("New issue draft:");
  console.log(`Summary: ${issueSummaryDraft}`);
  console.log("Description:");
  console.log(issueDescriptionDraft);

  console.log("");
  console.log("Commit message previews:");

  if (reuseOpenCommitMessageDraft) {
    console.log(`- reuse ${searchResult.recommendedOpenIssueKey}: ${reuseOpenCommitMessageDraft}`);
  }

  console.log(`- create new: ${createNewCommitMessageDraft}`);
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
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

    if (arg === "--working-tree") {
      options.staged = false;
      continue;
    }

    if (arg === "--staged") {
      options.staged = true;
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
