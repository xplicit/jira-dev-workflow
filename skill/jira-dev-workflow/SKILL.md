---
name: jira-dev-workflow
description: Use when the user wants to find or create Jira issues for code changes, prepare Jira-linked commits, add implementation reports or screenshots to Jira, or import Jira issues from CSV. This skill orchestrates the published @greeana/jira-dev-workflow CLI through npx, prefers reusing open issues, and when only closed issues match it creates a new issue linked to the closed match.
---

# Jira Dev Workflow

Use this skill for Jira-aware development workflows.

## Package

This skill expects the published npm CLI to be available through:

`npx -y @greeana/jira-dev-workflow`

If you publish under a different package name or npm scope, update the commands in this file.

## Atomic commands

- `npx -y @greeana/jira-dev-workflow test`
  Check Jira auth, project access, and issue-creation permission.
- `npx -y @greeana/jira-dev-workflow prepare-commit --json`
  Build a commit plan from the current diff: open matches, closed matches, issue draft, and commit-message drafts.
- `npx -y @greeana/jira-dev-workflow find --text "..." --json`
  Search Jira directly by text or diff and return ranked issue candidates.
- `npx -y @greeana/jira-dev-workflow create --summary "..." --description-file <file>`
  Create a new Jira issue. Add `--related-issue JDW-123` to link a closed related issue.
- `npx -y @greeana/jira-dev-workflow comment --issue JDW-123 --text "..."`
  Add a Jira comment, optionally with `--file` attachments or inline screenshots via `--inline-file`.
- `npx -y @greeana/jira-dev-workflow use --issue JDW-123`
  Save the selected Jira issue as the current issue for later commands.
- `npx -y @greeana/jira-dev-workflow current`
  Show the saved current issue.
- `npx -y @greeana/jira-dev-workflow attach --issue JDW-123 --file <path>`
  Attach a local file such as a screenshot to a Jira issue.
- `npx -y @greeana/jira-dev-workflow commit --issue JDW-123 -m "Short message" --dry-run`
  Preview the final commit message with Jira key prefixing.
- `npx -y @greeana/jira-dev-workflow commit --issue JDW-123 -m "Short message"`
  Create the git commit.
- `npx -y @greeana/jira-dev-workflow import --file .jira-dev-workflow/import.csv`
  Import issues from a CSV file.

## Default flow

1. Run `npx -y @greeana/jira-dev-workflow test` if Jira connectivity or permissions are uncertain.
2. For a commit workflow, start with:

```bash
npx -y @greeana/jira-dev-workflow prepare-commit --json
```

3. Use the `openMatches`, `closedMatches`, `issueDraft`, and `commitMessageDrafts` fields to ask the user which issue to use.
4. If a strong open issue exists and the user picks it, reuse it:

```bash
npx -y @greeana/jira-dev-workflow use --issue JDW-123
```

5. If there are no open matches and only closed matches exist, create a new issue and pass the best closed match as `--related-issue`.
6. If UI or preview evidence is useful, attach screenshots or add an implementation report comment.
7. Before previewing the commit message, inspect the actual staged diff and derive a concise human message that matches the implementation, not just the Jira issue summary or the draft returned by `prepare-commit`.
8. Preview the commit message with:

```bash
npx -y @greeana/jira-dev-workflow commit --issue JDW-123 -m "Short commit message" --dry-run
```

9. After the user confirms, commit with:

```bash
npx -y @greeana/jira-dev-workflow commit -m "Short commit message"
```

## Interaction contract for `prepare commit`

When the user asks to prepare a Jira commit, the agent must treat `prepare-commit` as a planning step, not an execution step.

1. Assume the user has already staged the intended files unless they say otherwise.
2. Run `npx -y @greeana/jira-dev-workflow prepare-commit --json`.
3. If `openMatches` contains candidates, present them and ask the user which issue to use, or whether to create a new one instead.
4. If there are no reusable open matches, present the drafted new-issue summary and description and ask the user whether to create that issue.
5. Do not create a Jira issue, do not save a current issue, do not commit, and do not post comments while still in the `prepare commit` step.
6. After the user selects an issue or approves creating a new one, inspect `git diff --cached --stat` and, if needed, `git diff --cached` to understand the actual change set before proposing a commit title.
7. Treat `commitMessageDrafts` as hints only. Do not blindly reuse the Jira issue summary or the draft from `prepare-commit` when the staged diff is narrower or more specific.
8. Preview the final commit message with `commit --dry-run` and ask for confirmation.
9. Only create the git commit after explicit user confirmation.
10. Only post an implementation comment or attach files after the user explicitly asks for that, or clearly confirms a workflow that includes posting after commit.

The intended conversation shape is:
- User stages changes and asks to prepare a Jira commit.
- Agent runs `prepare-commit`, shows candidate issues or a new-issue draft, and asks the user to choose.
- User selects an existing issue or approves creating a new one.
- Agent inspects the staged diff, proposes a commit message that matches the actual implementation, then shows the final commit message preview and asks for confirmation.
- User confirms.
- Agent commits, and only then posts back to Jira if the user asked for posting.

## Important rules

- Do not reuse closed Jira issues.
- If only closed issues match, create a new issue and relate it to the best closed match.
- Prefer `npx -y @greeana/jira-dev-workflow prepare-commit --json` for commit workflows because it includes both Jira matches and draft commit text.
- Use `npx -y @greeana/jira-dev-workflow current` if you need to confirm the selected issue before commit.
- Read the staged diff before proposing the final commit title.
- Treat `commitMessageDrafts` as a starting point, not the final message.
- For commit messages, keep the human part short because the Jira key is prefixed automatically by the workflow.
- For implementation reports with screenshots, prefer `comment --text-file ... --inline-file ...` and place screenshot markers as standalone paragraphs inside the text:
  - `[[inline-file]]` inserts the next screenshot in order
  - `[[inline-file:2]]` inserts a specific screenshot by 1-based index
  - if no markers are present, inline screenshots are appended after the text

## Local repo setup

This CLI expects repo-local config under:

```text
.jira-dev-workflow/config.json
.jira-dev-workflow/.env.local
```
