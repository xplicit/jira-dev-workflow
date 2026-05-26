import { loadToolEnv, loadWorkflowConfig, readEnv } from "./config";
import { createJiraClient } from "./jira-client";

type CliOptions = {
  configPath?: string;
  envFilePath?: string;
  projectKeyOverride?: string;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadToolEnv(options.envFilePath);
  const config = await loadWorkflowConfig(options.configPath);

  const projectKey = options.projectKeyOverride ?? config.projectKey ?? readEnv("JIRA_PROJECT_KEY");

  if (!projectKey) {
    throw new Error("Set projectKey in .jira-dev-workflow/config.json or pass --project-key.");
  }

  const jira = createJiraClient();
  const user = await jira.getCurrentUser();

  console.log("Authenticated user:");
  console.log(`- display name: ${user.displayName ?? "(unknown)"}`);
  console.log(`- email: ${user.emailAddress ?? "(hidden by Atlassian privacy settings)"}`);
  console.log(`- account id: ${user.accountId ?? "(unknown)"}`);

  const project = await jira.getProject(projectKey);

  console.log("");
  console.log("Project access:");
  console.log(`- key: ${project.key}`);
  console.log(`- name: ${project.name}`);
  console.log(`- id: ${project.id}`);
  console.log(`- type: ${project.projectTypeKey ?? "(unknown)"}`);
  console.log(`- style: ${project.style ?? "(unknown)"}`);

  const permissions = await jira.getMyPermissions(project.key, ["BROWSE_PROJECTS", "CREATE_ISSUES"]);
  const browseProjects = permissions.permissions?.BROWSE_PROJECTS?.havePermission ?? false;
  const createIssues = permissions.permissions?.CREATE_ISSUES?.havePermission ?? false;

  console.log("");
  console.log("Project permissions:");
  console.log(`- browse project: ${browseProjects ? "yes" : "no"}`);
  console.log(`- create issues: ${createIssues ? "yes" : "no"}`);

  if (!browseProjects || !createIssues) {
    throw new Error(
      `Jira connection works, but project permissions are insufficient for issue creation. browse=${browseProjects} createIssues=${createIssues}`,
    );
  }

  console.log("");
  console.log(`Connection OK. Ready to work in project ${project.key}.`);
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

    if (arg === "--project-key") {
      options.projectKeyOverride = requireNextValue(args, ++index, "--project-key");
      continue;
    }

    if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    }

    options.projectKeyOverride = arg;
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
