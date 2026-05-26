import test from "node:test";
import assert from "node:assert/strict";

import { buildIssueDescriptionDraft, buildIssueSummaryDraft } from "../src/prepare-commit-draft";

test("buildIssueSummaryDraft prefers a strong open match", () => {
  const summary = buildIssueSummaryDraft({
    changedFiles: ["lib/qa/agent.ts", "tests/qa-agent-v4.test.ts"],
    openMatches: [
      {
        issueKey: "JDW-19",
        score: 3,
        status: "To Do",
        statusCategory: "new",
        summary: "Improve QA agent isolation and visual decision quality",
        updated: "2026-05-25T18:18:07.315+0800",
        url: "https://example.atlassian.net/browse/JDW-19",
      },
    ],
    patchHighlights: ["Improve QA agent isolation for visual checks"],
  });

  assert.equal(summary, "Improve QA agent isolation and visual decision quality");
});

test("buildIssueDescriptionDraft lists files and highlights", () => {
  const description = buildIssueDescriptionDraft({
    changedFiles: ["lib/qa/agent.ts", "tests/qa-agent-v4.test.ts"],
    patchHighlights: ["Improve QA agent isolation for visual checks", "Split QA versions into isolated modules"],
  });

  assert.match(description, /Changed files:/);
  assert.match(description, /lib\/qa\/agent\.ts/);
  assert.match(description, /Patch highlights:/);
  assert.match(description, /Split QA versions into isolated modules/);
});
