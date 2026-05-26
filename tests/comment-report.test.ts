import test from "node:test";
import assert from "node:assert/strict";

import { buildCommentBody } from "../src/comment-adf";

test("buildCommentBody appends attached file names to the report", () => {
  const body = buildCommentBody("Implemented in:\nhttps://example.com/commit/123", [
    "/tmp/screenshot-1.png",
    "/tmp/screenshot-2.png",
  ]);

  assert.equal(
    body,
    [
      "Implemented in:",
      "https://example.com/commit/123",
      "",
      "Attached files:",
      "- screenshot-1.png",
      "- screenshot-2.png",
    ].join("\n"),
  );
});

test("buildCommentBody can build an attachment-only comment", () => {
  const body = buildCommentBody("", ["/tmp/screenshot-1.png"]);

  assert.equal(body, ["Attached files:", "- screenshot-1.png"].join("\n"));
});
