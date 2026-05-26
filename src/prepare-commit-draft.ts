import type { RankedIssue } from "./issue-search";

type DraftInput = {
  changedFiles: string[];
  openMatches: RankedIssue[];
  patchHighlights: string[];
};

const genericTokens = new Set([
  "app",
  "apps",
  "component",
  "components",
  "const",
  "default",
  "export",
  "file",
  "files",
  "function",
  "import",
  "index",
  "json",
  "lib",
  "node",
  "page",
  "path",
  "return",
  "route",
  "src",
  "test",
  "tests",
  "ts",
  "tsx",
  "type",
  "types",
  "update",
  "use",
  "utils",
  "var",
]);

const acronyms = new Map([
  ["api", "API"],
  ["cta", "CTA"],
  ["html", "HTML"],
  ["jira", "Jira"],
  ["openai", "OpenAI"],
  ["qa", "QA"],
  ["ui", "UI"],
]);

export function buildIssueSummaryDraft(input: DraftInput): string {
  const areaPhrase = buildAreaPhrase(input.changedFiles, input.patchHighlights);

  if (!areaPhrase) {
    return input.changedFiles.length === 1
      ? `Update ${humanizeFileLabel(input.changedFiles[0])}`
      : "Update staged changes";
  }

  const topOpenMatch = input.openMatches[0];

  if (topOpenMatch && topOpenMatch.score >= 2) {
    return topOpenMatch.summary;
  }

  return `Update ${areaPhrase}`;
}

export function buildIssueDescriptionDraft(input: { changedFiles: string[]; patchHighlights: string[] }): string {
  const lines: string[] = ["Prepared from the current diff.", "", "Changed files:"];

  for (const filePath of input.changedFiles.slice(0, 12)) {
    lines.push(`- ${filePath}`);
  }

  if (input.changedFiles.length > 12) {
    lines.push(`- ...and ${input.changedFiles.length - 12} more files`);
  }

  if (input.patchHighlights.length > 0) {
    lines.push("", "Patch highlights:");

    for (const highlight of input.patchHighlights.slice(0, 12)) {
      lines.push(`- ${truncateLine(highlight, 140)}`);
    }
  }

  return lines.join("\n");
}

export function buildAreaPhrase(changedFiles: string[], patchHighlights: string[]): string {
  const tokenWeights = new Map<string, number>();

  for (const filePath of changedFiles) {
    for (const token of tokenize(filePath)) {
      tokenWeights.set(token, (tokenWeights.get(token) ?? 0) + 3);
    }
  }

  for (const highlight of patchHighlights) {
    for (const token of tokenize(highlight)) {
      tokenWeights.set(token, (tokenWeights.get(token) ?? 0) + 1);
    }
  }

  const tokens = [...tokenWeights.entries()]
    .filter(([token]) => !genericTokens.has(token))
    .sort((left, right) => {
      if (right[1] !== left[1]) {
        return right[1] - left[1];
      }

      return left[0].localeCompare(right[0]);
    })
    .map(([token]) => token)
    .slice(0, 4);

  if (tokens.length === 0) {
    return "";
  }

  return tokens.map(formatToken).join(" ");
}

function tokenize(input: string): string[] {
  const normalized = input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();

  return normalized
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function formatToken(token: string): string {
  const acronym = acronyms.get(token);

  if (acronym) {
    return acronym;
  }

  return token;
}

function humanizeFileLabel(filePath?: string): string {
  if (!filePath) {
    return "staged file";
  }

  const segments = filePath.split(/[\\/]/).filter(Boolean);
  const fileName = segments[segments.length - 1] ?? filePath;
  const withoutExtension = fileName.replace(/\.[^.]+$/, "");
  return withoutExtension.replace(/[-_]+/g, " ");
}

function truncateLine(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}
