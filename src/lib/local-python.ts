import type { ConsoleChunk, PythonRunRequest, PythonRunResult } from "./python-session";

export type LocalPythonConnection = { token: string };
const endpoint = "http://127.0.0.1:8765";
export const LOCAL_PYTHON_SESSION_KEY = "solo-python-companion-token";

/** Restore the paired companion after a page refresh in the same browser tab. */
export async function restoreLocalPythonConnection(): Promise<LocalPythonConnection | null> {
  // Migrate the previous tab-scoped token once, then keep it across browser restarts.
  const legacyToken = window.sessionStorage.getItem(LOCAL_PYTHON_SESSION_KEY);
  const token = window.localStorage.getItem(LOCAL_PYTHON_SESSION_KEY) ?? legacyToken;
  if (!token) return null;
  if (legacyToken && !window.localStorage.getItem(LOCAL_PYTHON_SESSION_KEY)) {
    window.localStorage.setItem(LOCAL_PYTHON_SESSION_KEY, legacyToken);
  }
  const connection = { token };
  try {
    const health = await localPythonRequest(connection, "/health");
    return health.ready === true && health.runtime === "local-python" ? connection : null;
  } catch {
    // Keep the token for a later reload if the companion is temporarily unavailable.
    return null;
  }
}

export async function localPythonRequest(connection: LocalPythonConnection, path: string, body?: unknown, signal?: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(`${endpoint}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${connection.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Cannot reach Windows Python. Keep the companion open, allow local-network access in your browser, and check the website origin in its startup command.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Windows Python rejected the request.");
  return data;
}

export class LocalPythonRunner {
  private controller: AbortController | null = null;
  constructor(private connection: LocalPythonConnection) {}

  async run(request: PythonRunRequest, callbacks: { onOutput: (chunk: ConsoleChunk) => void; onStatus: (status: "loading" | "running") => void }): Promise<PythonRunResult> {
    if (this.controller) return "error";
    const controller = new AbortController();
    this.controller = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; this.stop(); }, request.mode === "install" ? 600_000 : 120_000);
    try {
      callbacks.onStatus("loading");
      const started = await localPythonRequest(this.connection, "/run", request, controller.signal);
      if (typeof started.id !== "string") throw new Error("Invalid companion response. Download the latest companion.");
      callbacks.onStatus("running");
      const seen: Record<string, number> = {};
      while (!controller.signal.aborted) {
        const job = await localPythonRequest(this.connection, `/jobs/${started.id}`, undefined, controller.signal);
        for (const output of job.output as ConsoleChunk[]) {
          const previous = seen[output.stream] ?? 0;
          if (output.text.length > previous) callbacks.onOutput({ stream: output.stream, text: output.text.slice(previous) });
          seen[output.stream] = output.text.length;
        }
        if (["success", "error", "stopped"].includes(job.result)) return job.result as PythonRunResult;
        await new Promise<void>((resolve) => {
          const tick = setTimeout(done, 150);
          function done() { clearTimeout(tick); controller.signal.removeEventListener("abort", done); resolve(); }
          controller.signal.addEventListener("abort", done, { once: true });
        });
      }
      return timedOut ? "timeout" : "stopped";
    } catch (error) {
      if (controller.signal.aborted) return timedOut ? "timeout" : "stopped";
      callbacks.onOutput({ stream: "stderr", text: error instanceof Error ? error.message : "Local Python failed." });
      return "error";
    } finally {
      clearTimeout(timer);
      this.controller = null;
    }
  }

  stop() {
    if (!this.controller) return;
    this.controller.abort();
    void localPythonRequest(this.connection, "/stop", {}).catch(() => {});
  }
}
