import { useRef, useState } from "react";
import { CornerDownLeft, LoaderCircle } from "lucide-react";

import { terminalPrompt } from "@/lib/terminal";
import { cn } from "@/lib/utils";

export type TerminalLine = {
  id: number;
  text: string;
  tone: "command" | "stdout" | "stderr" | "muted";
};

export function TerminalPanel({
  lines,
  cwd,
  onCommand,
  isRunning,
  runtimeStatus,
}: {
  lines: TerminalLine[];
  cwd: string;
  onCommand: (command: string) => Promise<void>;
  isRunning: boolean;
  runtimeStatus: "idle" | "loading" | "running";
}) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    const command = input.trim();
    if (!command || isRunning) return;
    setInput("");
    setHistory((current) => [...current, command]);
    setHistoryIndex(null);
    await onCommand(command);
    inputRef.current?.focus();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 font-mono text-xs leading-5" aria-live="polite" aria-label="Terminal output" onClick={() => inputRef.current?.focus()}>
        {lines.map((line) => (
          <pre key={line.id} className={cn("whitespace-pre-wrap break-words", line.tone === "command" && "mt-2 text-lime", line.tone === "stderr" && "text-console-error", line.tone === "stdout" && "text-paper/85", line.tone === "muted" && "text-paper/40")}>{line.text}</pre>
        ))}
        {isRunning && <p className="mt-2 flex items-center gap-1.5 text-paper/45"><LoaderCircle className="h-3 w-3 animate-spin text-lime" /> {runtimeStatus === "loading" ? "Loading Python…" : "Working…"}</p>}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }} className="shrink-0 border-t border-paper/10 p-3">
        <label htmlFor="terminal-command" className="sr-only">Terminal command</label>
        <div className="flex items-center gap-2 rounded-lg border border-paper/10 bg-paper/5 px-3 focus-within:border-lime/40">
          <span className="shrink-0 font-mono text-[0.65rem] text-lime">{terminalPrompt(cwd)} $</span>
          <input
            ref={inputRef}
            id="terminal-command"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowUp") {
                event.preventDefault();
                const nextIndex = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
                const command = history[nextIndex];
                if (command !== undefined) { setHistoryIndex(nextIndex); setInput(command); }
              }
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (historyIndex === null) return;
                const nextIndex = historyIndex + 1;
                const command = history[nextIndex];
                if (command === undefined) { setHistoryIndex(null); setInput(""); }
                else { setHistoryIndex(nextIndex); setInput(command); }
              }
            }}
            disabled={isRunning}
            autoComplete="off"
            spellCheck={false}
            placeholder="pip install requests"
            className="h-10 min-w-0 flex-1 bg-transparent font-mono text-xs text-paper outline-hidden placeholder:text-paper/25 disabled:opacity-40"
          />
          <button type="submit" disabled={!input.trim() || isRunning} className="rounded-md p-1.5 text-paper/45 hover:bg-paper/10 hover:text-paper disabled:opacity-25" aria-label="Run command"><CornerDownLeft className="h-3.5 w-3.5" /></button>
        </div>
      </form>
    </div>
  );
}
