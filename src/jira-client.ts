import fs from "node:fs/promises";
import path from "node:path";

import type { AdfDocument } from "./csv";
import { adfToPlainText } from "./csv";
import { readEnv } from "./config";

export type JiraCurrentUser = {
  accountId?: string;
  displayName?: string;
  emailAddress?: string;
  self?: string;
};

export type JiraIssueStatus = {
  name: string;
  statusCategory?: {
    key?: string;
    name?: string;
  };
};

export type JiraIssue = {
  key: string;
  self?: string;
  fields: {
    description?: unknown;
    issuetype?: { name?: string };
    status?: JiraIssueStatus;
    summary?: string;
    updated?: string;
  };
};

export type JiraProject = {
  id: string;
  key: string;
  name: string;
  projectTypeKey?: string;
  simplified?: boolean;
  style?: string;
};

type JiraCreateIssueResponse = {
  id: string;
  key: string;
};

type JiraErrorResponse = {
  errorMessages?: string[];
  errors?: Record<string, string>;
};

type JiraPermissionsResponse = {
  permissions?: Record<
    string,
    {
      havePermission: boolean;
      id: string;
      key: string;
      name: string;
      type: string;
    }
  >;
};

type JiraSearchResponse = {
  issues?: JiraIssue[];
};

export type JiraAttachment = {
  content?: string;
  created?: string;
  filename?: string;
  id?: number | string;
  mimeType?: string;
  self?: string;
  size?: number;
  thumbnail?: string;
};

export function createJiraClient() {
  const baseUrl = readEnv("JIRA_BASE_URL");

  if (!baseUrl) {
    throw new Error("Set JIRA_BASE_URL in .jira-dev-workflow/.env.local or in the environment before running jira-dev-workflow.");
  }

  const email = readEnv("JIRA_EMAIL");
  const apiToken = readEnv("JIRA_API_TOKEN");

  if (!email || !apiToken) {
    throw new Error("Set JIRA_EMAIL and JIRA_API_TOKEN in .jira-dev-workflow/.env.local or in the environment before running jira-dev-workflow.");
  }

  const authHeader = `Basic ${Buffer.from(`${email}:${apiToken}`).toString("base64")}`;
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");

  return {
    addComment(issueKey: string, comment: AdfDocument) {
      return jiraRequest<void>(normalizedBaseUrl, authHeader, `/rest/api/3/issue/${issueKey}/comment`, {
        body: JSON.stringify({ body: comment }),
        method: "POST",
      });
    },

    addIssueLink(inwardIssueKey: string, outwardIssueKey: string, linkTypeName: string) {
      return jiraRequest<void>(normalizedBaseUrl, authHeader, "/rest/api/3/issueLink", {
        body: JSON.stringify({
          inwardIssue: { key: inwardIssueKey },
          outwardIssue: { key: outwardIssueKey },
          type: { name: linkTypeName },
        }),
        method: "POST",
      });
    },

    async attachFile(issueKey: string, filePath: string): Promise<JiraAttachment[]> {
      const fileName = path.basename(filePath);
      const bytes = await fs.readFile(filePath);
      const formData = new FormData();
      formData.append("file", new Blob([bytes]), fileName);

      return fetch(`${normalizedBaseUrl}/rest/api/3/issue/${issueKey}/attachments`, {
        body: formData,
        headers: {
          Accept: "application/json",
          Authorization: authHeader,
          "X-Atlassian-Token": "no-check",
        },
        method: "POST",
      }).then(async (response) => {
        const rawBody = await response.text();
        const parsedBody = rawBody ? safeJsonParse(rawBody) : null;

        if (!response.ok) {
          const details = formatJiraError(parsedBody, rawBody);
          throw new Error(`${response.status} ${response.statusText}${details ? `: ${details}` : ""}`);
        }

        return Array.isArray(parsedBody) ? (parsedBody as JiraAttachment[]) : [];
      });
    },

    createIssue(input: {
      description?: AdfDocument | null;
      issueType: string;
      labels?: string[];
      projectKey: string;
      summary: string;
    }) {
      const fields: Record<string, unknown> = {
        issuetype: { name: input.issueType },
        project: { key: input.projectKey },
        summary: input.summary,
      };

      if (input.description) {
        fields.description = input.description;
      }

      if (input.labels?.length) {
        fields.labels = input.labels;
      }

      return jiraRequest<JiraCreateIssueResponse>(normalizedBaseUrl, authHeader, "/rest/api/3/issue", {
        body: JSON.stringify({ fields }),
        method: "POST",
      });
    },

    getCurrentUser() {
      return jiraRequest<JiraCurrentUser>(normalizedBaseUrl, authHeader, "/rest/api/3/myself", {
        method: "GET",
      });
    },

    getIssue(issueKey: string) {
      return jiraRequest<JiraIssue>(normalizedBaseUrl, authHeader, `/rest/api/3/issue/${issueKey}`, {
        method: "GET",
      });
    },

    getIssueBrowseUrl(issueKey: string) {
      return `${normalizedBaseUrl}/browse/${issueKey}`;
    },

    getMyPermissions(projectKey: string, permissionKeys: string[]) {
      const searchParams = new URLSearchParams({
        permissions: permissionKeys.join(","),
        projectKey,
      });

      return jiraRequest<JiraPermissionsResponse>(
        normalizedBaseUrl,
        authHeader,
        `/rest/api/3/mypermissions?${searchParams.toString()}`,
        { method: "GET" },
      );
    },

    getProject(projectKey: string) {
      return jiraRequest<JiraProject>(
        normalizedBaseUrl,
        authHeader,
        `/rest/api/3/project/${encodeURIComponent(projectKey)}`,
        { method: "GET" },
      );
    },

    async searchIssues(jql: string, maxResults: number, fields: string[]) {
      const response = await jiraRequest<JiraSearchResponse>(normalizedBaseUrl, authHeader, "/rest/api/3/search/jql", {
        body: JSON.stringify({
          fields,
          jql,
          maxResults,
        }),
        method: "POST",
      });

      return response.issues ?? [];
    },

    async resolveMediaIdFromAttachmentContentUrl(contentUrl: string) {
      const absoluteUrl = toAbsoluteUrl(normalizedBaseUrl, contentUrl);
      const response = await fetch(absoluteUrl, {
        headers: {
          Accept: "*/*",
          Authorization: authHeader,
        },
        method: "GET",
        redirect: "manual",
      });

      const location = response.headers.get("location");

      if (!location) {
        throw new Error(`Could not resolve media ID from attachment redirect for ${contentUrl}. No Location header returned.`);
      }

      const mediaId = extractMediaIdFromLocation(location);

      if (!mediaId) {
        throw new Error(`Could not extract media ID from attachment redirect location: ${location}`);
      }

      return mediaId;
    },
  };
}

export function getIssueStatusCategoryKey(issue: JiraIssue): string | undefined {
  return issue.fields.status?.statusCategory?.key;
}

export function getIssueSummary(issue: JiraIssue): string {
  return issue.fields.summary ?? "";
}

export function getIssueSearchText(issue: JiraIssue): string {
  return [issue.fields.summary ?? "", adfToPlainText(issue.fields.description)].join("\n");
}

async function jiraRequest<T>(
  baseUrl: string,
  authHeader: string,
  apiPath: string,
  init: RequestInit,
): Promise<T> {
  const response = await fetch(`${baseUrl}${apiPath}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: authHeader,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const rawBody = await response.text();
  const parsedBody = rawBody ? safeJsonParse(rawBody) : null;

  if (!response.ok) {
    const details = formatJiraError(parsedBody, rawBody);
    throw new Error(`${response.status} ${response.statusText}${details ? `: ${details}` : ""}`);
  }

  return (parsedBody ?? undefined) as T;
}

function safeJsonParse(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    return input;
  }
}

function formatJiraError(parsedBody: unknown, rawBody: string): string {
  if (parsedBody && typeof parsedBody === "object") {
    const body = parsedBody as JiraErrorResponse;
    const messages = body.errorMessages ?? [];
    const fieldErrors = Object.entries(body.errors ?? {}).map(([field, message]) => `${field}: ${message}`);
    return [...messages, ...fieldErrors].join("; ");
  }

  return rawBody.trim();
}

function toAbsoluteUrl(baseUrl: string, maybeRelativeUrl: string): string {
  if (/^https?:\/\//i.test(maybeRelativeUrl)) {
    return maybeRelativeUrl;
  }

  return `${baseUrl}${maybeRelativeUrl.startsWith("/") ? "" : "/"}${maybeRelativeUrl}`;
}

function extractMediaIdFromLocation(location: string): string | null {
  const match = location.match(/\/file\/([0-9a-fA-F-]{36})\//);
  return match?.[1] ?? null;
}
