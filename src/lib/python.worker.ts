/// <reference lib="webworker" />

const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";

type PythonRuntime = {
  FS: {
    mkdirTree: (path: string) => void;
    readdir: (path: string) => string[];
    unlink: (path: string) => void;
    rmdir: (path: string) => void;
    writeFile: (path: string, content: string) => void;
    stat: (path: string) => { mode: number };
    isDir: (mode: number) => boolean;
  };
  loadPackage: (packages: string | string[]) => Promise<void>;
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout: (options: { batched: (text: string) => void }) => void;
  setStderr: (options: { batched: (text: string) => void }) => void;
  setStdin: (options: { stdin: () => string | null }) => void;
};

type RuntimeFile = { name: string; content: string };
type SharedRunMessage = {
  type: "run";
  input: string;
  files: RuntimeFile[];
  cwd: string;
};
type RunMessage = SharedRunMessage &
  (
    | { mode: "file"; entry: string }
    | { mode: "cell"; code: string; reset: boolean }
    | { mode: "install"; packages: string[] }
  );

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

function parentPath(path: string): string {
  const parts = path.split("/");
  parts.pop();
  return parts.join("/");
}

function clearDirectory(pyodide: PythonRuntime, path: string): void {
  for (const name of pyodide.FS.readdir(path)) {
    if (name === "." || name === "..") continue;
    const child = `${path}/${name}`;
    if (pyodide.FS.isDir(pyodide.FS.stat(child).mode)) {
      clearDirectory(pyodide, child);
      pyodide.FS.rmdir(child);
    } else {
      pyodide.FS.unlink(child);
    }
  }
}

function syncWorkspace(pyodide: PythonRuntime, files: RuntimeFile[]): void {
  pyodide.FS.mkdirTree("/workspace");
  clearDirectory(pyodide, "/workspace");
  for (const file of files) {
    const path = `/workspace/${file.name}`;
    const parent = parentPath(path);
    if (parent) pyodide.FS.mkdirTree(parent);
    pyodide.FS.writeFile(path, file.content);
  }
}

function configureStreams(pyodide: PythonRuntime, input: string): void {
  pyodide.setStdout({
    batched: (text) => scope.postMessage({ type: "output", stream: "stdout", text }),
  });
  pyodide.setStderr({
    batched: (text) => scope.postMessage({ type: "output", stream: "stderr", text }),
  });
  const inputLines = input.length > 0 ? input.replace(/\r/g, "").split("\n") : [];
  let inputIndex = 0;
  pyodide.setStdin({
    stdin: () => {
      const line = inputLines[inputIndex];
      inputIndex += 1;
      return line ?? null;
    },
  });
}

async function runPython(data: RunMessage): Promise<void> {
  scope.postMessage({ type: "status", status: "loading" });
  const pyodide = await getRuntime();
  configureStreams(pyodide, data.input);
  syncWorkspace(pyodide, data.files);
  scope.postMessage({ type: "status", status: "running" });

  const setup = `
import os
import sys

if "/workspace" not in sys.path:
    sys.path.insert(0, "/workspace")
os.chdir(${JSON.stringify(`/workspace${data.cwd ? `/${data.cwd}` : ""}`)})
`;
  await pyodide.runPythonAsync(setup);

  if (data.mode === "install") {
    await pyodide.loadPackage("micropip");
    const install = `
import micropip
await micropip.install(${JSON.stringify(data.packages)})
print(${JSON.stringify(`Installed: ${data.packages.join(", ")}`)})
`;
    await pyodide.runPythonAsync(install);
  } else if (data.mode === "cell") {
    const executeCell = `
import ast
import builtins

if ${data.reset ? "True" : "False"} or not hasattr(builtins, "_batlis_notebook_globals"):
    builtins._batlis_notebook_globals = {"__name__": "__main__"}

_namespace = builtins._batlis_notebook_globals
_source = ${JSON.stringify(data.code)}
_tree = ast.parse(_source, filename="<notebook-cell>")
if _tree.body and isinstance(_tree.body[-1], ast.Expr):
    if len(_tree.body) > 1:
        _prefix = ast.Module(body=_tree.body[:-1], type_ignores=[])
        exec(compile(_prefix, "<notebook-cell>", "exec"), _namespace)
    _value = eval(compile(ast.Expression(_tree.body[-1].value), "<notebook-cell>", "eval"), _namespace)
    if _value is not None:
        print(repr(_value))
else:
    exec(compile(_tree, "<notebook-cell>", "exec"), _namespace)
`;
    await pyodide.runPythonAsync(executeCell);
  } else {
    const executeFile = `
import runpy

for module_name, module in list(sys.modules.items()):
    module_file = getattr(module, "__file__", "") or ""
    if module_file.startswith("/workspace/"):
        del sys.modules[module_name]

runpy.run_path(${JSON.stringify(`/workspace/${data.entry}`)}, run_name="__main__")
`;
    await pyodide.runPythonAsync(executeFile);
  }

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
