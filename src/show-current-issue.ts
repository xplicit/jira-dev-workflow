import { loadWorkflowConfig } from "./config";
import { loadCurrentIssueState } from "./state";

type CliOptions = {
  configPath?: string;
  json: boolean;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const config = await loadWorkflowConfig(options.configPath);
  const state = await loadCurrentIssueState(config);

  if (!state) {
    throw new Error("No current issue is stored.");
  }

  if (options.json) {
    console.log(JSON.stringify(state, null, 2));
    return;
  }

  console.log(`${state.issueKey}: ${state.summary ?? "(no summary stored)"}`);

  if (state.url) {
    console.log(state.url);
  }
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = { json: false };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--config") {
      options.configPath = requireNextValue(args, ++index, "--config");
      continue;
    }

    if (arg === "--json") {
      options.json = true;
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
