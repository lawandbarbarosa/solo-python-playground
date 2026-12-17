import { LoaderCircle, SquareTerminal, Trash2 } from "lucide-react";

import type { ConsoleChunk } from "@/lib/python-session";
import { cn } from "@/lib/utils";

export type DisplayChunk = ConsoleChunk & { id: number };

export function ConsolePanel({
  chunks,
  input,
  onInputChange,
  onClear,
  isRunning,
  runtimeStatus,
  resultMessage,
}: {
  chunks: DisplayChunk[];
  input: string;
  onInputChange: (value: string) => void;
  onClear: () => void;
  isRunning: boolean;
  runtimeStatus: "idle" | "loading" | "running";
  resultMessage: string | null;
}) {
  return (
    <section className="flex min-h-[320px] w-full flex-col border-t border-paper/10 bg-console text-paper lg:min-h-0 lg:w-[35%] lg:min-w-[320px] lg:max-w-[440px] lg:border-l lg:border-t-0" aria-label="Python console">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-paper/10 px-4">
        <div className="flex items-center gap-2">
          <SquareTerminal className="h-4 w-4 text-lime" />
          <h2 className="text-xs font-semibold">Console</h2>
          {isRunning && (
            <span className="ml-1 flex items-center gap-1.5 text-[0.65rem] text-paper/50">
              <LoaderCircle className="h-3 w-3 animate-spin text-lime" />
              {runtimeStatus === "loading" ? "Loading Python…" : "Running…"}
            </span>
          )}
        </div>
        <button onClick={onClear} disabled={chunks.length === 0} className="rounded-md p-2 text-paper/45 transition-colors hover:bg-paper/10 hover:text-paper disabled:opacity-30" aria-label="Clear console" title="Clear console">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-live="polite" aria-label="Program output">
        {chunks.length === 0 ? (
          <div className="flex h-full min-h-32 flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-paper/10 bg-paper/5">
              <SquareTerminal className="h-4 w-4 text-paper/35" />
            </div>
            <p className="text-xs font-medium text-paper/55">Your output will appear here</p>
            <p className="mt-1.5 max-w-[220px] text-[0.65rem] leading-4 text-paper/30">Run a Python file to see printed text, results, and error details.</p>
          </div>
        ) : (
          <div className="font-mono text-xs leading-5">
            {chunks.map((chunk) => (
              <pre key={chunk.id} className={cn("whitespace-pre-wrap break-words", chunk.stream === "stderr" ? "text-console-error" : "text-paper/85")}>{chunk.text}</pre>
            ))}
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
    </section>
  );
}
