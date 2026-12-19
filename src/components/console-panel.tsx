import { LoaderCircle, SquareTerminal, Terminal, Trash2 } from "lucide-react";

import type { ConsoleChunk } from "@/lib/python-session";
import { TerminalPanel, type TerminalLine } from "@/components/terminal-panel";
import { cn } from "@/lib/utils";

export type DisplayChunk = ConsoleChunk & { id: number };
export type WorkspacePanel = "console" | "terminal";

export function ConsolePanel({
  chunks,
  input,
  onInputChange,
  onClear,
  isRunning,
  runtimeStatus,
  resultMessage,
  panel,
  onPanelChange,
  terminalLines,
  terminalCwd,
  onTerminalCommand,
  width,
  onWidthChange,
}: {
  chunks: DisplayChunk[];
  input: string;
  onInputChange: (value: string) => void;
  onClear: () => void;
  isRunning: boolean;
  runtimeStatus: "idle" | "loading" | "running";
  resultMessage: string | null;
  panel: WorkspacePanel;
  onPanelChange: (panel: WorkspacePanel) => void;
  terminalLines: TerminalLine[];
  terminalCwd: string;
  onTerminalCommand: (command: string) => Promise<void>;
  width: number;
  onWidthChange: (width: number) => void;
}) {
  return (
    <section style={{ "--output-panel-width": `${width}px` } as React.CSSProperties} className="flex min-h-[360px] w-full shrink-0 flex-col border-t border-paper/10 bg-console text-paper lg:min-h-0 lg:w-[var(--output-panel-width)] lg:min-w-[280px] lg:max-w-[640px] lg:border-l lg:border-t-0" aria-label="Python output and terminal">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-paper/10 px-3">
        <div className="flex items-center gap-1" role="tablist" aria-label="Output panel">
          <button role="tab" aria-selected={panel === "console"} onClick={() => onPanelChange("console")} className={cn("flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold", panel === "console" ? "bg-paper/10 text-paper" : "text-paper/45 hover:text-paper")}><SquareTerminal className="h-3.5 w-3.5" /> Console</button>
          <button role="tab" aria-selected={panel === "terminal"} onClick={() => onPanelChange("terminal")} className={cn("flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold", panel === "terminal" ? "bg-paper/10 text-paper" : "text-paper/45 hover:text-paper")}><Terminal className="h-3.5 w-3.5" /> Terminal</button>
          {isRunning && <LoaderCircle className="ml-1 h-3.5 w-3.5 animate-spin text-lime" aria-label="Python is running" />}
        </div>
        <div className="flex items-center gap-2">
          <label className="hidden items-center gap-2 text-[0.6rem] text-paper/40 lg:flex" title="Adjust output panel width">
            <span>Width</span>
            <input type="range" min={280} max={640} step={10} value={width} onChange={(event) => onWidthChange(Number(event.target.value))} aria-label="Output panel width" className="h-1 w-20 cursor-ew-resize accent-lime" />
            <span className="w-8 text-right font-mono tabular-nums">{width}px</span>
          </label>
          <button onClick={onClear} disabled={panel === "console" ? chunks.length === 0 : terminalLines.length === 0} className="rounded-md p-2 text-paper/45 transition-colors hover:bg-paper/10 hover:text-paper disabled:opacity-30" aria-label={panel === "console" ? "Clear console" : "Clear terminal"} title={panel === "console" ? "Clear console" : "Clear terminal"}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {panel === "terminal" ? (
        <TerminalPanel lines={terminalLines} cwd={terminalCwd} onCommand={onTerminalCommand} isRunning={isRunning} runtimeStatus={runtimeStatus} />
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-live="polite" aria-label="Program output">
            {chunks.length === 0 ? (
              <div className="flex h-full min-h-32 flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-paper/10 bg-paper/5"><SquareTerminal className="h-4 w-4 text-paper/35" /></div>
                <p className="text-xs font-medium text-paper/55">Your output will appear here</p>
                <p className="mt-1.5 max-w-[220px] text-[0.65rem] leading-4 text-paper/30">Run a Python file or notebook cell to see printed text, results, and error details.</p>
              </div>
            ) : (
              <div className="font-mono text-xs leading-5">
                {chunks.map((chunk) => <pre key={chunk.id} className={cn("whitespace-pre-wrap break-words", chunk.stream === "stderr" ? "text-console-error" : "text-paper/85")}>{chunk.text}</pre>)}
              </div>
            )}
          </div>
          {resultMessage && <div className="shrink-0 border-t border-paper/10 px-4 py-2 text-[0.65rem] text-paper/45">{resultMessage}</div>}
          <div className="shrink-0 border-t border-paper/10 p-4">
            <label htmlFor="program-input" className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-paper/45">Program input <span className="font-normal normal-case tracking-normal text-paper/25">(optional)</span></label>
            <textarea
              id="program-input"
              value={input}
              onChange={(event) => onInputChange(event.target.value)}
              placeholder="One value per line for input()"
              rows={2}
              className="mt-2 w-full resize-none rounded-lg border border-paper/10 bg-paper/5 p-3 font-mono text-xs text-paper outline-hidden placeholder:text-paper/25 focus:border-lime/40"
            />
          </div>
        </>
      )}
    </section>
  );
}
