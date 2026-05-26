export type CsvRow = Record<string, string>;

type AdfMark = {
  type: "link";
  attrs: {
    href: string;
  };
};

type AdfTextNode = {
  type: "text";
  text: string;
  marks?: AdfMark[];
};

type AdfHardBreakNode = {
  type: "hardBreak";
};

type AdfParagraphNode = {
  type: "paragraph";
  content: Array<AdfTextNode | AdfHardBreakNode>;
};

type AdfMediaNode = {
  type: "media";
  attrs: {
    alt?: string;
    collection: string;
    height?: number;
    id: string;
    type: "file";
    width?: number;
  };
};

type AdfMediaSingleNode = {
  type: "mediaSingle";
  attrs: {
    layout: "align-start" | "align-end" | "center" | "full-width" | "wide" | "wrap-left" | "wrap-right";
    width?: number;
    widthType?: "percentage" | "pixel";
  };
  content: [AdfMediaNode];
};

export type AdfDocument = {
  version: 1;
  type: "doc";
  content: Array<AdfParagraphNode | AdfMediaSingleNode>;
};

const urlPattern = /https?:\/\/[^\s]+/g;

export function parseCsvRows(text: string): CsvRow[] {
  const rows = parseCsv(text);

  if (rows.length === 0) {
    return [];
  }

  const [headerRow, ...dataRows] = rows;
  const headers = headerRow.map((header) => header.trim());

  return dataRows.map((dataRow, rowIndex) => {
    if (dataRow.length > headers.length) {
      throw new Error(
        `CSV parsing failed: row ${rowIndex + 2} has ${dataRow.length} fields but only ${headers.length} headers.`,
      );
    }

    const record: CsvRow = {};

    headers.forEach((header, columnIndex) => {
      record[header] = dataRow[columnIndex] ?? "";
    });

    return record;
  });
}

export function textToAdf(text: string): AdfDocument | null {
  const normalized = text.replace(/\r\n/g, "\n").trim();

  if (normalized.length === 0) {
    return null;
  }

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => ({
      type: "paragraph" as const,
      content: linesToParagraphContent(paragraph.split("\n")),
    }));

  if (paragraphs.length === 0) {
    return null;
  }

  return {
    version: 1,
    type: "doc",
    content: paragraphs,
  };
}

export function adfToPlainText(value: unknown): string {
  if (!value || typeof value !== "object") {
    return "";
  }

  const document = value as { content?: unknown[] };
  return extractAdfText(document.content ?? []).trim();
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const normalized = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];

    if (inQuotes) {
      if (char === "\"") {
        if (normalized[index + 1] === "\"") {
          field += "\"";
          index += 1;
          continue;
        }

        inQuotes = false;
        continue;
      }

      field += char;
      continue;
    }

    if (char === "\"") {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (char === "\r" || char === "\n") {
      if (char === "\r" && normalized[index + 1] === "\n") {
        index += 1;
      }

      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }

    field += char;
  }

  if (inQuotes) {
    throw new Error("CSV parsing failed: unterminated quoted field.");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  while (rows.length > 0 && rows[rows.length - 1]!.every((cell) => cell.trim() === "")) {
    rows.pop();
  }

  return rows;
}

function linesToParagraphContent(lines: string[]): Array<AdfTextNode | AdfHardBreakNode> {
  const content: Array<AdfTextNode | AdfHardBreakNode> = [];

  lines.forEach((line, lineIndex) => {
    if (lineIndex > 0) {
      content.push({ type: "hardBreak" });
    }

    const nodes = lineToTextNodes(line);

    if (nodes.length === 0) {
      content.push({ type: "text", text: "" });
      return;
    }

    content.push(...nodes);
  });

  return content;
}

function lineToTextNodes(line: string): AdfTextNode[] {
  const nodes: AdfTextNode[] = [];
  let lastIndex = 0;

  for (const match of line.matchAll(urlPattern)) {
    const startIndex = match.index ?? 0;
    const url = match[0];

    if (startIndex > lastIndex) {
      nodes.push({
        type: "text",
        text: line.slice(lastIndex, startIndex),
      });
    }

    nodes.push({
      type: "text",
      text: url,
      marks: [
        {
          type: "link",
          attrs: {
            href: url,
          },
        },
      ],
    });

    lastIndex = startIndex + url.length;
  }

  if (lastIndex < line.length) {
    nodes.push({
      type: "text",
      text: line.slice(lastIndex),
    });
  }

  return nodes;
}

function extractAdfText(nodes: unknown[]): string {
  return nodes
    .map((node) => {
      if (!node || typeof node !== "object") {
        return "";
      }

      const typedNode = node as { type?: string; text?: string; content?: unknown[] };

      if (typedNode.type === "text") {
        return typedNode.text ?? "";
      }

      if (typedNode.type === "hardBreak") {
        return "\n";
      }

      if (Array.isArray(typedNode.content)) {
        return extractAdfText(typedNode.content);
      }

      return "";
    })
    .join("");
}
