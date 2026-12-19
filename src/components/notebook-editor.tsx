import { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Code2,
  FileText,
  LoaderCircle,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";

import CodeEditor from "@/components/code-editor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createNotebookCell,
  notebookOutputText,
  parseNotebook,
  serializeNotebook,
  type NotebookCell,
  type NotebookDocument,
} from "@/lib/notebook";
import { cn } from "@/lib/utils";

export function NotebookEditor({
  value,
  onChange,
  fileName,
  onRunCell,
  onRunAll,
  onRestart,
  isRunning,
  runningCell,
}: {
  value: string;
  onChange: (value: string) => void;
  fileName: string;
  onRunCell: (index: number) => void;
  onRunAll: () => void;
  onRestart: () => void;
  isRunning: boolean;
  runningCell: number | null;
}) {
  const parsed = useMemo<{ document: NotebookDocument | null; error: string | null }>(() => {
    try {
      return { document: parseNotebook(value), error: null };
    } catch (error) {
      return { document: null, error: error instanceof Error ? error.message : "This notebook could not be read." };
    }
  }, [value]);

  if (!parsed.document) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-paper">
        <div className="max-w-md"><BookOpen className="mx-auto h-8 w-8 text-console-error" /><h2 className="mt-4 font-serif text-2xl">Notebook structure needs repair</h2><p className="mt-2 text-xs leading-5 text-paper/50">{parsed.error}</p></div>
      </div>
    );
  }

  const document = parsed.document;
  const commit = (cells: NotebookCell[]) => onChange(serializeNotebook({ ...document, cells }));
  const updateCell = (index: number, cell: NotebookCell) => {
    commit(document.cells.map((current, cellIndex) => (cellIndex === index ? cell : current)));
  };
  const addCell = (type: "code" | "markdown", index?: number) => {
    const cells = [...document.cells];
    const insertAt = index === undefined ? cells.length : index + 1;
    cells.splice(insertAt, 0, createNotebookCell(type));
    commit(cells);
  };
  const convertCell = (index: number) => {
    const cell = document.cells[index];
    if (!cell) return;
    const base = { id: cell.id, metadata: cell.metadata, source: cell.source };
    updateCell(index, cell.cell_type === "code"
      ? { ...base, cell_type: "markdown" }
      : { ...base, cell_type: "code", outputs: [], execution_count: null });
  };
  const moveCell = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    if (destination < 0 || destination >= document.cells.length) return;
    const cells = [...document.cells];
    const [cell] = cells.splice(index, 1);
    if (!cell) return;
    cells.splice(destination, 0, cell);
    commit(cells);
  };
  const deleteCell = (index: number) => {
    if (document.cells.length === 1) {
      const cell = document.cells[index];
      if (cell) updateCell(index, cell.cell_type === "code" ? { ...cell, source: "", outputs: [], execution_count: null } : { ...cell, source: "" });
      return;
    }
    commit(document.cells.filter((_, cellIndex) => cellIndex !== index));
  };

  return (
    <div className="h-full overflow-y-auto bg-workspace">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-paper/10 bg-workspace/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex items-center gap-2 text-paper"><BookOpen className="h-4 w-4 text-lime" /><span className="text-xs font-semibold">Notebook</span><span className="text-[0.65rem] text-paper/40">{document.cells.length} {document.cells.length === 1 ? "cell" : "cells"}</span></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={onRestart} disabled={isRunning} className="h-8 border-paper/15 bg-paper/5 text-paper hover:bg-paper/10 hover:text-paper"><RotateCcw className="h-3.5 w-3.5" /> Restart kernel</Button>
          <Button size="sm" onClick={onRunAll} disabled={isRunning || document.cells.every((cell) => cell.cell_type !== "code")} className="h-8"><Play className="h-3.5 w-3.5 fill-current" /> Run all</Button>
        </div>
      </div>

      <div className="mx-auto max-w-5xl space-y-4 p-4 pb-24 sm:p-6">
        {document.cells.map((cell, index) => (
          <article key={cell.id} className="overflow-hidden rounded-xl border border-paper/10 bg-console/45" aria-label={`${cell.cell_type === "code" ? "Code" : "Markdown"} cell ${index + 1}`}>
            <div className="flex min-h-10 items-center justify-between gap-2 border-b border-paper/10 px-3 py-1.5">
              <div className="flex items-center gap-2 text-[0.65rem] text-paper/45">
                {cell.cell_type === "code" ? <Code2 className="h-3.5 w-3.5 text-lime" /> : <FileText className="h-3.5 w-3.5 text-lime" />}
                <span className="font-mono">{cell.cell_type === "code" ? `[${cell.execution_count ?? " "}]` : "Markdown"}</span>
                {runningCell === index && <span className="flex items-center gap-1 text-lime"><LoaderCircle className="h-3 w-3 animate-spin" /> Running</span>}
              </div>
              <div className="flex items-center gap-1">
                {cell.cell_type === "code" && <button onClick={() => onRunCell(index)} disabled={isRunning} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[0.65rem] font-semibold text-paper/65 hover:bg-paper/10 hover:text-paper disabled:opacity-35" aria-label={`Run cell ${index + 1}`}><Play className="h-3 w-3 fill-current" /> Run cell</button>}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><button className="rounded-md p-1.5 text-paper/45 hover:bg-paper/10 hover:text-paper" aria-label={`Cell ${index + 1} actions`}><MoreHorizontal className="h-4 w-4" /></button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onSelect={() => addCell("code", index)}><Code2 className="h-4 w-4" /> Add code below</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => addCell("markdown", index)}><FileText className="h-4 w-4" /> Add Markdown below</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => convertCell(index)}>{cell.cell_type === "code" ? <FileText className="h-4 w-4" /> : <Code2 className="h-4 w-4" />} Convert to {cell.cell_type === "code" ? "Markdown" : "code"}</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={index === 0} onSelect={() => moveCell(index, -1)}><ArrowUp className="h-4 w-4" /> Move up</DropdownMenuItem>
                    <DropdownMenuItem disabled={index === document.cells.length - 1} onSelect={() => moveCell(index, 1)}><ArrowDown className="h-4 w-4" /> Move down</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => deleteCell(index)} className="text-destructive focus:text-destructive"><Trash2 className="h-4 w-4" /> Delete cell</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {cell.cell_type === "code" ? (
              <div className="notebook-cell-editor min-h-28">
                <CodeEditor
                  key={`${fileName}-${cell.id}`}
                  value={cell.source}
                  onChange={(source) => updateCell(index, { ...cell, source })}
                  fileName={`${fileName}, cell ${index + 1}`}
                />
              </div>
            ) : (
              <textarea
                value={cell.source}
                onChange={(event) => updateCell(index, { ...cell, source: event.target.value })}
                aria-label={`Markdown cell ${index + 1}`}
                placeholder="Write notes in Markdown…"
                className="min-h-28 w-full resize-y bg-transparent p-5 font-mono text-sm leading-6 text-paper outline-hidden placeholder:text-paper/25"
              />
            )}

            {cell.cell_type === "code" && cell.outputs.length > 0 && (
              <div className="border-t border-paper/10 bg-console px-4 py-3" aria-label={`Output for cell ${index + 1}`}>
                {cell.outputs.map((output, outputIndex) => (
                  <pre key={outputIndex} className={cn("whitespace-pre-wrap break-words font-mono text-xs leading-5", output.name === "stderr" || output.output_type === "error" ? "text-console-error" : "text-paper/85")}>{notebookOutputText(output)}</pre>
                ))}
              </div>
            )}
          </article>
        ))}

        <div className="flex justify-center gap-2 pt-2">
          <Button variant="outline" onClick={() => addCell("code")} className="border-paper/15 bg-paper/5 text-paper hover:bg-paper/10 hover:text-paper"><Plus className="h-4 w-4" /> Code cell</Button>
          <Button variant="outline" onClick={() => addCell("markdown")} className="border-paper/15 bg-paper/5 text-paper hover:bg-paper/10 hover:text-paper"><Plus className="h-4 w-4" /> Markdown cell</Button>
        </div>
      </div>
    </div>
  );
}
