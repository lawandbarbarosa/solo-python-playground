import { LocalPythonRunner, type LocalPythonConnection } from "./local-python";

export type ConsoleChunk = {
  stream: "stdout" | "stderr";
  text: string;
};

export type PythonRunResult = "success" | "error" | "stopped" | "timeout";

type RuntimeFile = { name: string; content: string };
type SharedRunRequest = {
  input: string;
  files: RuntimeFile[];
  cwd: string;
};

export type PythonRunRequest = SharedRunRequest &
  (
    | { mode: "file"; entry: string }
    | { mode: "cell"; code: string; reset: boolean }
    | { mode: "install"; packages: string[] }
  );

type RunCallbacks = {
  onOutput: (chunk: ConsoleChunk) => void;
  onStatus: (status: "loading" | "running") => void;
};

type WorkerMessage =
  | { type: "status"; status: "loading" | "running" }
  | { type: "output"; stream: "stdout" | "stderr"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

export class PythonSession {
  private local: LocalPythonRunner | null;
  constructor(connection?: LocalPythonConnection) {
    this.local = connection ? new LocalPythonRunner(connection) : null;
  }

  private worker: Worker | null = null;
  private stopPending: ((result: PythonRunResult) => void) | null = null;

  run(request: PythonRunRequest, callbacks: RunCallbacks): Promise<PythonRunResult> {
    if (this.local) return this.local.run(request, callbacks);
    if (this.stopPending) return Promise.resolve("error");

    return new Promise<PythonRunResult>((resolve) => {
      const worker = this.worker ?? new Worker(new URL("./python.worker.ts", import.meta.url));
      this.worker = worker;
      let settled = false;
      const timeout = window.setTimeout(() => finish("timeout"), request.mode === "install" ? 120_000 : 60_000);

      const finish = (result: PythonRunResult) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (result === "stopped" || result === "timeout") {
          worker.terminate();
          this.worker = null;
        }
        this.stopPending = null;
        resolve(result);
      };

      this.stopPending = finish;
      worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const message = event.data;
        if (message.type === "status") callbacks.onStatus(message.status);
        if (message.type === "output") callbacks.onOutput(message);
        if (message.type === "done") finish("success");
        if (message.type === "error") {
          callbacks.onOutput({ stream: "stderr", text: message.message });
          finish("error");
        }
      };
      worker.onerror = () => {
        callbacks.onOutput({
          stream: "stderr",
          text: "The Python runner could not start. Check your connection and try again.",
        });
        finish("error");
      };
      worker.postMessage({ type: "run", ...request });
    });
  }

  stop(): void {
    if (this.local) { this.local.stop(); return; }
    if (this.stopPending) {
      this.stopPending("stopped");
      return;
    }
    this.worker?.terminate();
    this.worker = null;
  }
}
