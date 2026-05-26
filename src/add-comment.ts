import fs from "node:fs/promises";
import path from "node:path";

import { loadToolEnv, loadWorkflowConfig } from "./config";
import { createJiraClient } from "./jira-client";
import { loadCurrentIssueState } from "./state";
import { buildCommentAdf, type InlineMediaItem } from "./comment-adf";
import { getImageDimensions } from "./image-dimensions";

type CliOptions = {
  configPath?: string;
  envFilePath?: string;
  filePaths: string[];
  inlineFilePaths: string[];
  issueKey?: string;
  json: boolean;
  text?: string;
  textFilePath?: string;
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

  const baseText = await resolveCommentText(options);
  const inlineMedia = await uploadInlineMedia(jira, issueKey, options.inlineFilePaths);
  const comment = buildCommentAdf({
    attachmentFileNames: options.filePaths,
    inlineMedia,
    text: baseText,
  });

  if (!comment) {
    throw new Error("Pass --text, --text-file, --file, or --inline-file.");
  }

  for (const filePath of options.filePaths) {
    await jira.attachFile(issueKey, filePath);
  }

  await jira.addComment(issueKey, comment);

  const response = {
    attachedFiles: options.filePaths,
    inlineFiles: options.inlineFilePaths,
    issueKey,
    text: baseText,
  };

  if (options.json) {
    console.log(JSON.stringify(response, null, 2));
    return;
  }

  console.log(`Added comment to ${issueKey}`);
}

async function resolveCommentText(options: CliOptions): Promise<string> {
  if (options.textFilePath) {
    return fs.readFile(options.textFilePath, "utf8");
  }

  return options.text ?? "";
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    filePaths: [],
    inlineFilePaths: [],
    json: false,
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

    if (arg === "--issue") {
      options.issueKey = requireNextValue(args, ++index, "--issue");
      continue;
    }

    if (arg === "--file") {
      options.filePaths.push(requireNextValue(args, ++index, "--file"));
      continue;
    }

    if (arg === "--inline-file") {
      options.inlineFilePaths.push(requireNextValue(args, ++index, "--inline-file"));
      continue;
    }

    if (arg === "--json") {
      options.json = true;
      continue;
    }

    if (arg === "--text") {
      options.text = requireNextValue(args, ++index, "--text");
      continue;
    }

    if (arg === "--text-file") {
      options.textFilePath = requireNextValue(args, ++index, "--text-file");
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

async function uploadInlineMedia(
  jira: ReturnType<typeof createJiraClient>,
  issueKey: string,
  inlineFilePaths: string[],
): Promise<InlineMediaItem[]> {
  const inlineMedia: InlineMediaItem[] = [];

  for (const filePath of inlineFilePaths) {
    const uploaded = await jira.attachFile(issueKey, filePath);
    const attachment = uploaded[0];

    if (!attachment?.content) {
      throw new Error(`Jira did not return an attachment content URL for inline file ${filePath}.`);
    }

    const mediaId = await jira.resolveMediaIdFromAttachmentContentUrl(attachment.content);
    const dimensions = await getImageDimensions(filePath);

    inlineMedia.push({
      collection: "",
      dimensions,
      fileName: attachment.filename ?? path.basename(filePath),
      mediaId,
    });
  }

  return inlineMedia;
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
