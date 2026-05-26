#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const invocationCwd = process.env.INIT_CWD ? path.resolve(process.env.INIT_CWD) : process.cwd();
const require = createRequire(import.meta.url);
const tsxLoader = pathToFileURL(require.resolve("tsx")).href;
const commandMap = new Map([
  ["unit", "tests"],
  ["install", "src/install.ts"],
  ["test", "src/test-connection.ts"],
  ["prepare-commit", "src/prepare-commit.ts"],
  ["find", "src/find-issue.ts"],
  ["create", "src/create-issue.ts"],
  ["comment", "src/add-comment.ts"],
  ["attach", "src/attach-file.ts"],
  ["use", "src/use-issue.ts"],
  ["current", "src/show-current-issue.ts"],
  ["commit", "src/commit-with-issue.ts"],
  ["import", "src/import-issues.ts"],
]);

function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    showGeneralHelp();
    process.exitCode = 1;
    return;
  }

  const [commandName, ...commandArgs] = args;

  if (!commandName) {
    showGeneralHelp();
    process.exitCode = 1;
    return;
  }

  if (commandName === "help" || commandName === "-h" || commandName === "--help") {
    showCommandHelp(commandArgs[0]);
    return;
  }

  if (!commandMap.has(commandName)) {
    console.error(`Unknown jira-dev-workflow command: ${commandName}`);
    process.exitCode = 1;
    return;
  }

  if (commandArgs[0] === "--help" || commandArgs[0] === "-h") {
    showCommandHelp(commandName);
    return;
  }

  runCommand(commandName, commandArgs);
}

function runCommand(commandName, commandArgs) {
  if (commandName === "unit") {
    const result = spawnSync(process.execPath, ["--import", tsxLoader, "--test", "tests/**/*.test.ts", ...commandArgs], {
      cwd: packageDir,
      stdio: "inherit",
    });
    process.exitCode = result.status ?? 1;
    return;
  }

  const entry = commandMap.get(commandName);

  if (!entry || entry === "tests") {
    process.exitCode = 1;
    return;
  }

  const result = spawnSync(process.execPath, ["--import", tsxLoader, path.join(packageDir, entry), ...commandArgs], {
    cwd: invocationCwd,
    stdio: "inherit",
  });

  process.exitCode = result.status ?? 1;
}

function showGeneralHelp() {
  console.log(`Usage: jira-dev-workflow <command> [args...]

Commands:
  help            Show all commands
  unit            Run package-local tests
  install         Scaffold repo-local config and Codex skill
  test            Check Jira auth and project permissions
  prepare-commit  Build a staged-diff Jira + commit plan
  find            Search Jira issues by text or diff
  create          Create a Jira issue
  comment         Add a comment to a Jira issue
  attach          Attach a local file to a Jira issue
  use             Save the current Jira issue locally
  current         Show the saved current Jira issue
  commit          Preview or create a git commit with Jira key
  import          Import issues from a CSV file

Use:
  jira-dev-workflow help <command>
  jira-dev-workflow <command> --help`);
}

function showCommandHelp(commandName) {
  switch (commandName) {
    case undefined:
    case "":
    case "help":
      showGeneralHelp();
      return;
    case "unit":
      console.log(`Usage:
  jira-dev-workflow unit

Description:
  Run package-local tests for the Jira workflow CLI.`);
      return;
    case "install":
      console.log(`Usage:
  jira-dev-workflow install [--project-key KEY] [--local | --preview | --version VERSION] [--force] [--json]

Description:
  Scaffold the current repo with .jira-dev-workflow config, a repo-local Codex skill,
  and recommended .gitignore entries.

Parameters:
  --project-key KEY  Optionally write the Jira project key into the generated config
  --local            Make the generated skill call this local checkout directly
  --preview          Make the generated skill call the npm preview dist-tag
  --version VERSION  Make the generated skill call an exact npm package version
  --force            Overwrite existing managed files
  --json             Print the created/updated paths as JSON`);
      return;
    case "test":
      console.log(`Usage:
  jira-dev-workflow test [--project-key KEY] [--env-file PATH] [--config PATH]

Description:
  Validate Jira authentication, project visibility, and CREATE_ISSUES permission.

Parameters:
  --project-key KEY  Override the configured Jira project key
  --env-file PATH    Load credentials from a different env file
  --config PATH      Load a different .jira-dev-workflow/config.json file`);
      return;
    case "prepare-commit":
      console.log(`Usage:
  jira-dev-workflow prepare-commit [--json] [--working-tree|--staged] [--limit N] [--project-key KEY] [--env-file PATH] [--config PATH]

Description:
  Build a non-destructive commit plan from the current diff. It returns Jira matches,
  a new issue draft, and commit-message previews.`);
      return;
    case "find":
      console.log(`Usage:
  jira-dev-workflow find (--text TEXT | --from-diff) [--json] [--working-tree|--staged] [--limit N] [--project-key KEY] [--env-file PATH] [--config PATH]

Description:
  Search Jira for matching issues by explicit text or by text extracted from the git diff.
  Closed issues are not reused; they are returned only as related references.`);
      return;
    case "create":
      console.log(`Usage:
  jira-dev-workflow create --summary TEXT [--description TEXT | --description-file PATH] [--related-issue KEY ...] [--issue-type NAME] [--project-key KEY] [--label NAME ...] [--json] [--no-save] [--env-file PATH] [--config PATH]

Description:
  Create a new Jira issue and optionally relate it to one or more existing issues.`);
      return;
    case "comment":
      console.log(`Usage:
  jira-dev-workflow comment [--issue KEY] [--file PATH ...] [--inline-file PATH ...] [--text TEXT | --text-file PATH] [--json] [--env-file PATH] [--config PATH]

Description:
  Add a Jira comment. Files are attached; inline files are embedded in the comment using
  the attachment redirect workaround. To place inline images between text sections,
  put placeholder paragraphs such as [[inline-file]] or [[inline-file:2]] inside the
  comment text or text file.`);
      return;
    case "attach":
      console.log(`Usage:
  jira-dev-workflow attach [--issue KEY] --file PATH [--file PATH ...] [--env-file PATH] [--config PATH]

Description:
  Attach one or more local files to a Jira issue.`);
      return;
    case "use":
      console.log(`Usage:
  jira-dev-workflow use --issue KEY [--env-file PATH] [--config PATH]

Description:
  Save an existing Jira issue as the current issue for later commands.`);
      return;
    case "current":
      console.log(`Usage:
  jira-dev-workflow current [--json] [--config PATH]

Description:
  Show the locally saved current Jira issue.`);
      return;
    case "commit":
      console.log(`Usage:
  jira-dev-workflow commit [-m TEXT | --message TEXT] [--issue KEY] [--dry-run] [--config PATH]

Description:
  Preview or create a git commit prefixed with the Jira issue key.`);
      return;
    case "import":
      console.log(`Usage:
  jira-dev-workflow import [--file PATH] [--dry-run] [--continue-on-error] [--limit N] [--project-key KEY] [--issue-type NAME] [--env-file PATH] [--config PATH]

Description:
  Import issues from a CSV file into Jira.`);
      return;
    default:
      console.error(`Unknown jira-dev-workflow command: ${commandName}`);
      process.exitCode = 1;
  }
}

main();
