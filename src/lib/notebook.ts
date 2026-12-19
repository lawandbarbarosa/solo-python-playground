export type NotebookOutput = {
  output_type: string;
  name?: string;
  text?: string;
  ename?: string;
  evalue?: string;
  traceback?: string[];
  [key: string]: unknown;
};

type NotebookCellBase = {
  id: string;
  metadata: Record<string, unknown>;
  source: string;
};

export type NotebookCodeCell = NotebookCellBase & {
  cell_type: "code";
  outputs: NotebookOutput[];
  execution_count: number | null;
};

export type NotebookMarkdownCell = NotebookCellBase & {
  cell_type: "markdown";
};

export type NotebookCell = NotebookCodeCell | NotebookMarkdownCell;

export type NotebookDocument = {
  cells: NotebookCell[];
  metadata: Record<string, unknown>;
  nbformat: number;
  nbformat_minor: number;
};

function sourceText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((line) => typeof line === "string")) {
    return value.join("");
  }
  return "";
}

function outputText(value: unknown): string | undefined {
  return typeof value === "string" || Array.isArray(value) ? sourceText(value) : undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function createNotebookCell(type: "code" | "markdown" = "code"): NotebookCell {
  const base = {
    id: crypto.randomUUID(),
    metadata: {},
    source: "",
    cell_type: type,
  };
  if (type === "markdown") return base as NotebookMarkdownCell;
  return { ...base, cell_type: "code", outputs: [], execution_count: null };
}

export function parseNotebook(content: string): NotebookDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    throw new Error("This notebook is not valid JSON. Restore its .ipynb structure before editing cells.");
  }
  const document = asRecord(raw);
  if (!Array.isArray(document["cells"])) throw new Error("This .ipynb file has no notebook cells.");

  const cells = document["cells"].map((value, index): NotebookCell => {
    const cell = asRecord(value);
    const base = {
      id: typeof cell["id"] === "string" ? cell["id"] : `cell-${index + 1}`,
      metadata: asRecord(cell["metadata"]),
      source: sourceText(cell["source"]),
    };
    if (cell["cell_type"] === "markdown") {
      return { ...base, cell_type: "markdown" };
    }
    if (cell["cell_type"] !== "code") {
      throw new Error(`Cell ${index + 1} has an unsupported type.`);
    }
    const rawOutputs = Array.isArray(cell["outputs"]) ? cell["outputs"] : [];
    const outputs = rawOutputs.map((outputValue): NotebookOutput => {
      const output = asRecord(outputValue);
      const text = outputText(output["text"]);
      const traceback = Array.isArray(output["traceback"])
        ? output["traceback"].filter((line): line is string => typeof line === "string")
        : undefined;
      return {
        ...output,
        output_type: typeof output["output_type"] === "string" ? output["output_type"] : "stream",
        ...(typeof output["name"] === "string" ? { name: output["name"] } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(typeof output["ename"] === "string" ? { ename: output["ename"] } : {}),
        ...(typeof output["evalue"] === "string" ? { evalue: output["evalue"] } : {}),
        ...(traceback ? { traceback } : {}),
      };
    });
    return {
      ...base,
      cell_type: "code",
      outputs,
      execution_count: typeof cell["execution_count"] === "number" ? cell["execution_count"] : null,
    };
  });

  return {
    cells,
    metadata: asRecord(document["metadata"]),
    nbformat: typeof document["nbformat"] === "number" ? document["nbformat"] : 4,
    nbformat_minor: typeof document["nbformat_minor"] === "number" ? document["nbformat_minor"] : 5,
  };
}

export function serializeNotebook(document: NotebookDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function updateNotebookCell(
  content: string,
  index: number,
  update: (cell: NotebookCell) => NotebookCell,
): string {
  const document = parseNotebook(content);
  const cell = document.cells[index];
  if (!cell) throw new Error("That notebook cell no longer exists.");
  const cells = document.cells.map((item, itemIndex) => (itemIndex === index ? update(item) : item));
  return serializeNotebook({ ...document, cells });
}

export function notebookOutputText(output: NotebookOutput): string {
  if (output.text) return output.text;
  if (output.traceback?.length) return output.traceback.join("\n");
  return [output.ename, output.evalue].filter(Boolean).join(": ");
}
