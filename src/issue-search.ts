import { createJiraClient, getIssueSearchText, getIssueStatusCategoryKey, getIssueSummary, type JiraIssue } from "./jira-client";

export type RankedIssue = {
  issueKey: string;
  score: number;
  status: string;
  statusCategory: string;
  summary: string;
  updated?: string;
  url: string;
};

export type IssueSearchResult = {
  closedMatches: RankedIssue[];
  openMatches: RankedIssue[];
  recommendedAction: "reuse-open" | "create-related-to-closed" | "create-new";
  recommendedClosedIssueKey: string | null;
  recommendedOpenIssueKey: string | null;
};

export function buildSearchJql(projectKey: string, searchText: string): string {
  const tokens = tokenizeSearchText(searchText).slice(0, 8);
  const queryTokens = tokens.length > 0 ? tokens : searchText.split(/\s+/).map((token) => token.trim()).filter(Boolean);

  if (queryTokens.length === 0) {
    throw new Error("Could not build a Jira query from empty search text.");
  }

  const tokenClauses = queryTokens.slice(0, 8).map((token) => `text ~ "${escapeJqlValue(token)}"`);
  const query = tokenClauses.join(" OR ");
  return `project = "${escapeJqlValue(projectKey)}" AND (${query}) ORDER BY updated DESC`;
}

export function tokenizeSearchText(searchText: string): string[] {
  const stopWords = new Set([
    "the",
    "and",
    "for",
    "with",
    "from",
    "into",
    "that",
    "this",
    "have",
    "your",
    "will",
    "make",
    "add",
    "use",
  ]);

  const seen = new Set<string>();
  const tokens: string[] = [];

  for (const token of searchText.toLowerCase().split(/[^a-z0-9]+/)) {
    if (token.length < 3 || stopWords.has(token) || seen.has(token)) {
      continue;
    }

    seen.add(token);
    tokens.push(token);
  }

  return tokens;
}

export function rankIssues(
  issues: JiraIssue[],
  searchText: string,
  jira: Pick<ReturnType<typeof createJiraClient>, "getIssueBrowseUrl">,
): RankedIssue[] {
  const tokens = tokenizeSearchText(searchText);

  return issues
    .map((issue) => {
      const haystack = getIssueSearchText(issue).toLowerCase();
      const score = tokens.reduce((count, token) => count + (haystack.includes(token) ? 1 : 0), 0);
      const statusCategory = getIssueStatusCategoryKey(issue) ?? "unknown";

      return {
        issueKey: issue.key,
        score,
        status: issue.fields.status?.name ?? "Unknown",
        statusCategory,
        summary: getIssueSummary(issue),
        updated: issue.fields.updated,
        url: jira.getIssueBrowseUrl(issue.key),
      };
    })
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      return (right.updated ?? "").localeCompare(left.updated ?? "");
    });
}

export async function searchIssuesForText(input: {
  jira: ReturnType<typeof createJiraClient>;
  limit: number;
  projectKey: string;
  searchText: string;
}): Promise<IssueSearchResult> {
  const { jira, limit, projectKey, searchText } = input;
  const jql = buildSearchJql(projectKey, searchText);
  const issues = await jira.searchIssues(jql, Math.max(limit * 3, 15), [
    "summary",
    "status",
    "description",
    "updated",
  ]);

  const ranked = rankIssues(issues, searchText, jira);
  const openMatches = ranked.filter((issue) => issue.statusCategory !== "done").slice(0, limit);
  const closedMatches = ranked.filter((issue) => issue.statusCategory === "done").slice(0, limit);

  return {
    closedMatches,
    openMatches,
    recommendedAction: openMatches.length > 0 ? "reuse-open" : closedMatches.length > 0 ? "create-related-to-closed" : "create-new",
    recommendedClosedIssueKey: openMatches.length === 0 ? closedMatches[0]?.issueKey ?? null : null,
    recommendedOpenIssueKey: openMatches[0]?.issueKey ?? null,
  };
}

function escapeJqlValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
