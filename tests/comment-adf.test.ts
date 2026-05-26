import test from "node:test";
import assert from "node:assert/strict";

import { buildCommentAdf } from "../src/comment-adf";

function makeInlineMedia(fileName: string, mediaId: string) {
  return {
    collection: "",
    dimensions: { width: 1200, height: 630 },
    fileName,
    mediaId,
  };
}

test("buildCommentAdf appends inline media after text paragraphs", () => {
  const adf = buildCommentAdf({
    inlineMedia: [makeInlineMedia("screenshot.png", "123e4567-e89b-12d3-a456-426614174000")],
    text: "Implemented in:\nhttps://example.com/commit/123",
  });

  assert.ok(adf);
  assert.equal(adf?.content.length, 2);
  assert.equal(adf?.content[0]?.type, "paragraph");
  assert.equal(adf?.content[1]?.type, "mediaSingle");

  const mediaSingle = adf?.content[1];

  assert.deepEqual(mediaSingle, {
    type: "mediaSingle",
    attrs: {
      layout: "center",
      width: 100,
      widthType: "percentage",
    },
    content: [
      {
        type: "media",
        attrs: {
          alt: "screenshot.png",
          collection: "",
          height: 630,
          id: "123e4567-e89b-12d3-a456-426614174000",
          type: "file",
          width: 1200,
        },
      },
    ],
  });
});

test("buildCommentAdf places inline media at sequential placeholder positions", () => {
  const adf = buildCommentAdf({
    inlineMedia: [
      makeInlineMedia("first.png", "11111111-e89b-12d3-a456-426614174000"),
      makeInlineMedia("second.png", "22222222-e89b-12d3-a456-426614174000"),
    ],
    text: ["Intro paragraph", "[[inline-file]]", "Follow-up paragraph", "[[inline-file]]"].join("\n\n"),
  });

  assert.ok(adf);
  assert.equal(adf?.content.length, 4);
  assert.equal(adf?.content[0]?.type, "paragraph");
  assert.equal(adf?.content[1]?.type, "mediaSingle");
  assert.equal(adf?.content[2]?.type, "paragraph");
  assert.equal(adf?.content[3]?.type, "mediaSingle");
  assert.equal(adf?.content[1]?.content[0]?.attrs?.alt, "first.png");
  assert.equal(adf?.content[3]?.content[0]?.attrs?.alt, "second.png");
});

test("buildCommentAdf places inline media at explicit placeholder positions", () => {
  const adf = buildCommentAdf({
    inlineMedia: [
      makeInlineMedia("first.png", "11111111-e89b-12d3-a456-426614174000"),
      makeInlineMedia("second.png", "22222222-e89b-12d3-a456-426614174000"),
    ],
    text: ["Summary", "[[inline-file:2]]", "Details", "[[inline-file:1]]"].join("\n\n"),
  });

  assert.ok(adf);
  assert.equal(adf?.content[1]?.type, "mediaSingle");
  assert.equal(adf?.content[3]?.type, "mediaSingle");
  assert.equal(adf?.content[1]?.content[0]?.attrs?.alt, "second.png");
  assert.equal(adf?.content[3]?.content[0]?.attrs?.alt, "first.png");
});
