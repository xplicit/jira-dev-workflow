import path from "node:path";

import { textToAdf, type AdfDocument } from "./csv";
import type { ImageDimensions } from "./image-dimensions";

export type InlineMediaItem = {
  collection?: string;
  dimensions: ImageDimensions;
  fileName: string;
  mediaId: string;
};

export function buildCommentAdf(input: {
  attachmentFileNames?: string[];
  inlineMedia?: InlineMediaItem[];
  text?: string;
}): AdfDocument | null {
  const baseText = buildCommentBody(input.text ?? "", input.attachmentFileNames ?? []);
  const inlineMedia = input.inlineMedia ?? [];

  const content = buildCommentContent(baseText, inlineMedia);

  if (content.length === 0) {
    return null;
  }

  return {
    version: 1,
    type: "doc",
    content,
  };
}

export function buildCommentBody(text: string, filePaths: string[]): string {
  const normalizedText = text.trim();
  const fileNames = filePaths.map((filePath) => path.basename(filePath)).filter(Boolean);

  if (fileNames.length === 0) {
    return normalizedText;
  }

  const attachmentSection = ["Attached files:", ...fileNames.map((fileName) => `- ${fileName}`)].join("\n");

  if (!normalizedText) {
    return attachmentSection;
  }

  return `${normalizedText}\n\n${attachmentSection}`;
}

function buildCommentContent(text: string, inlineMedia: InlineMediaItem[]) {
  if (inlineMedia.length === 0) {
    return textToAdf(text)?.content ?? [];
  }

  const normalized = text.replace(/\r\n/g, "\n").trim();

  if (!normalized) {
    return inlineMedia.map((item) => inlineMediaToNode(item));
  }

  const usedIndexes = new Set<number>();
  const blocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);
  const content: NonNullable<AdfDocument["content"]> = [];
  let nextSequentialInlineIndex = 0;

  blocks.forEach((block) => {
    const inlineReference = parseInlineMediaPlaceholder(block);

    if (!inlineReference) {
      const blockDocument = textToAdf(block);

      if (blockDocument?.content?.length) {
        content.push(...blockDocument.content);
      }

      return;
    }

    const inlineIndex = inlineReference.sequential ? nextSequentialInlineIndex++ : inlineReference.index;

    if (inlineIndex >= 0 && inlineIndex < inlineMedia.length) {
      content.push(inlineMediaToNode(inlineMedia[inlineIndex]));
      usedIndexes.add(inlineIndex);
      return;
    }

    content.push(...(textToAdf(block)?.content ?? []));
  });

  if (usedIndexes.size === 0) {
    return [...content, ...inlineMedia.map((item) => inlineMediaToNode(item))];
  }

  inlineMedia.forEach((item, index) => {
    if (!usedIndexes.has(index)) {
      content.push(inlineMediaToNode(item));
    }
  });

  return content;
}

function parseInlineMediaPlaceholder(block: string): { index: number; sequential: boolean } | null {
  const match = block.match(/^\[\[inline-file(?::(\d+))?\]\]$/);

  if (!match) {
    return null;
  }

  const rawIndex = match[1];

  if (!rawIndex) {
    return { index: 0, sequential: true };
  }

  const parsedIndex = Number.parseInt(rawIndex, 10);

  if (!Number.isFinite(parsedIndex) || parsedIndex <= 0) {
    return null;
  }

  return { index: parsedIndex - 1, sequential: false };
}

function inlineMediaToNode(item: InlineMediaItem) {
  return {
    type: "mediaSingle" as const,
    attrs: {
      layout: "center" as const,
      width: 100,
      widthType: "percentage" as const,
    },
    content: [
      {
        type: "media" as const,
        attrs: {
          alt: item.fileName,
          collection: item.collection ?? "",
          height: item.dimensions.height,
          id: item.mediaId,
          type: "file" as const,
          width: item.dimensions.width,
        },
      },
    ],
  };
}
