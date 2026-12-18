/// <reference lib="webworker" />

const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";

type PythonRuntime = {
  FS: {
    mkdirTree: (path: string) => void;
    readdir: (path: string) => string[];
    unlink: (path: string) => void;
    writeFile: (path: string, content: string) => void;
  };
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout: (options: { batched: (text: string) => void }) => void;
  setStderr: (options: { batched: (text: string) => void }) => void;
  setStdin: (options: { stdin: () => string | null }) => void;
};

type RunMessage = {
  type: "run";
  entry: string;
  input: string;
  files: Array<{ name: string; content: string }>;
};

type WorkerResponse =
  | { type: "status"; status: "loading" | "running" }
  | { type: "output"; stream: "stdout" | "stderr"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

declare function loadPyodide(options: { indexURL: string }): Promise<PythonRuntime>;

const scope = self as unknown as {
  importScripts: (...urls: string[]) => void;
  postMessage: (message: WorkerResponse) => void;
  onmessage: ((event: MessageEvent<RunMessage>) => void) | null;
};

let runtimePromise: Promise<PythonRuntime> | null = null;

function getRuntime(): Promise<PythonRuntime> {
  if (!runtimePromise) {
    scope.importScripts(`${PYODIDE_BASE}pyodide.js`);
    runtimePromise = loadPyodide({ indexURL: PYODIDE_BASE });
  }
  return runtimePromise;
}

async function runPython(data: RunMessage): Promise<void> {
  scope.postMessage({ type: "status", status: "loading" });
  const pyodide = await getRuntime();

  pyodide.setStdout({
    batched: (text) => scope.postMessage({ type: "output", stream: "stdout", text }),
  });
  pyodide.setStderr({
    batched: (text) => scope.postMessage({ type: "output", stream: "stderr", text }),
  });

  const inputLines = data.input.length > 0 ? data.input.replace(/\r/g, "").split("\n") : [];
  let inputIndex = 0;
  pyodide.setStdin({
    stdin: () => {
      const line = inputLines[inputIndex];
      inputIndex += 1;
      return line ?? null;
    },
  });

  pyodide.FS.mkdirTree("/workspace");
  for (const existingName of pyodide.FS.readdir("/workspace")) {
    if (existingName !== "." && existingName !== "..") {
      pyodide.FS.unlink(`/workspace/${existingName}`);
    }
  }
  for (const file of data.files) {
    pyodide.FS.writeFile(`/workspace/${file.name}`, file.content);
  }

  scope.postMessage({ type: "status", status: "running" });
  const bootstrap = `
import runpy
import sys

if "/workspace" not in sys.path:
    sys.path.insert(0, "/workspace")

for module_name, module in list(sys.modules.items()):
    module_file = getattr(module, "__file__", "") or ""
    if module_file.startswith("/workspace/"):
        del sys.modules[module_name]

runpy.run_path(${JSON.stringify(`/workspace/${data.entry}`)}, run_name="__main__")
`;

  await pyodide.runPythonAsync(bootstrap);
  scope.postMessage({ type: "done" });
}

scope.onmessage = (event) => {
  if (event.data.type !== "run") return;
  void runPython(event.data).catch((error: unknown) => {
    scope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  });
};
