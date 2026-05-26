import test from "node:test";
import assert from "node:assert/strict";

import { parseCsvRows, textToAdf } from "../src/csv";

test("parseCsvRows handles multiline quoted fields in the workflow package", () => {
  const rows = parseCsvRows(`Project Key,Issue Type,Summary,Description,Comment
JDW,Task,Import banners,"Line one
Line two","Implemented in:
https://example.com/commit/123"
`);

  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.["Project Key"], "JDW");
  assert.equal(rows[0]?.Description, "Line one\nLine two");
  assert.equal(rows[0]?.Comment, "Implemented in:\nhttps://example.com/commit/123");
});

test("textToAdf converts urls into linked text nodes in the workflow package", () => {
  const adf = textToAdf("Implemented in:\nhttps://example.com/commit/123");

  assert.ok(adf);
  assert.equal(adf?.type, "doc");
  assert.equal(adf?.content.length, 1);

  const paragraph = adf?.content[0];
  assert.equal(paragraph?.type, "paragraph");
  assert.deepEqual(paragraph?.content[0], { type: "text", text: "Implemented in:" });
  assert.deepEqual(paragraph?.content[1], { type: "hardBreak" });
  assert.deepEqual(paragraph?.content[2], {
    type: "text",
    text: "https://example.com/commit/123",
    marks: [
      {
        type: "link",
        attrs: {
          href: "https://example.com/commit/123",
        },
      },
    ],
  });
});
