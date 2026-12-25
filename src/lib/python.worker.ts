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
    filesystems: { IDBFS: unknown };
    mount: (filesystem: unknown, options: Record<string, never>, mountpoint: string) => void;
    syncfs: (populate: boolean, callback: (error?: Error | null) => void) => void;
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
let packageStoragePromise: Promise<void> | null = null;
let packageRestorePromise: Promise<void> | null = null;

const PACKAGE_DATABASE = "batlis-python-packages";
const PACKAGE_STORE = "settings";
const PACKAGE_KEY = "installed-requirements";

function openPackageDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PACKAGE_DATABASE, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PACKAGE_STORE)) {
        database.createObjectStore(PACKAGE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open browser package storage."));
    request.onblocked = () => reject(new Error("Browser package storage is blocked by another tab."));
  });
}

async function readSavedPackageRequirements(): Promise<string[]> {
  const database = await openPackageDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(PACKAGE_STORE, "readonly");
      const request = transaction.objectStore(PACKAGE_STORE).get(PACKAGE_KEY);
      request.onsuccess = () => {
        const value: unknown = request.result;
        resolve(Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not read saved Python packages."));
    });
  } finally {
    database.close();
  }
}

async function savePackageRequirements(packages: string[]): Promise<void> {
  const database = await openPackageDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(PACKAGE_STORE, "readwrite");
      transaction.objectStore(PACKAGE_STORE).put(packages, PACKAGE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save installed Python packages."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Saving installed Python packages was cancelled."));
    });
  } finally {
    database.close();
  }
}

async function restoreSavedPackages(pyodide: PythonRuntime): Promise<void> {
  if (!packageRestorePromise) {
    packageRestorePromise = (async () => {
      const packages = await readSavedPackageRequirements();
      if (packages.length === 0) return;

      await pyodide.loadPackage("micropip");
      try {
        await pyodide.runPythonAsync(`
import micropip
await micropip.install(${JSON.stringify(packages)}, reinstall=True)
`);
      } catch (error) {
        // A saved package may have acquired a dependency that has no
        // Pyodide/WebAssembly wheel (for example, a native Rust extension).
        // Keep that failure from preventing the entire Python workspace
        // from starting after a refresh.
        scope.postMessage({
          type: "output",
          stream: "stderr",
          text: `Some saved packages could not be restored in browser Python: ${error instanceof Error ? error.message : String(error)}\\nThe Python workspace will still start. Use the Windows Python companion for packages that require native binaries.`,
        });
      }
    })().catch((error: unknown) => {
      // Storage or micropip initialization problems must not brick the editor.
      scope.postMessage({
        type: "output",
        stream: "stderr",
        text: `Could not restore saved Python packages: ${error instanceof Error ? error.message : String(error)}\\nThe Python workspace will still start.`,
      });
    });
  }
  return packageRestorePromise;
}

function getRuntime(): Promise<PythonRuntime> {
  if (!runtimePromise) {
    scope.importScripts(`${PYODIDE_BASE}pyodide.js`);
    runtimePromise = loadPyodide({ indexURL: PYODIDE_BASE });
  }
  return runtimePromise;
}

function syncPersistentFilesystem(pyodide: PythonRuntime, populate: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    pyodide.FS.syncfs(populate, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

/**
 * Keep micropip-installed packages in IndexedDB instead of Pyodide's
 * default in-memory filesystem. Stage the bundled site-packages directory
 * before mounting so the first-time IndexedDB initialization doesn't hide
 * packages that ship with Pyodide.
 */
function initializePersistentPackages(pyodide: PythonRuntime): Promise<void> {
  if (!packageStoragePromise) {
    packageStoragePromise = (async () => {
      const packagePath = await pyodide.runPythonAsync(
        "import sysconfig\nsysconfig.get_path('purelib')",
      );
      if (typeof packagePath !== "string" || !packagePath.startsWith("/")) {
        throw new Error("Could not locate Python's package installation directory.");
      }

      const seedPath = "/__batlis_site_packages_seed";
      await pyodide.runPythonAsync(
        `import os, shutil
os.makedirs(${JSON.stringify(packagePath)}, exist_ok=True)
shutil.rmtree(${JSON.stringify(seedPath)}, ignore_errors=True)
shutil.copytree(${JSON.stringify(packagePath)}, ${JSON.stringify(seedPath)}, dirs_exist_ok=True)`,
      );

      pyodide.FS.mkdirTree(packagePath);
      pyodide.FS.mount(pyodide.FS.filesystems.IDBFS, {}, packagePath);
      await syncPersistentFilesystem(pyodide, true);

      const persistedEntries = pyodide.FS.readdir(packagePath).filter(
        (name) => name !== "." && name !== "..",
      );
      if (persistedEntries.length === 0) {
        await pyodide.runPythonAsync(
          `import shutil
shutil.copytree(${JSON.stringify(seedPath)}, ${JSON.stringify(packagePath)}, dirs_exist_ok=True)`,
        );
        await syncPersistentFilesystem(pyodide, false);
      }

      await pyodide.runPythonAsync(
        `import shutil
shutil.rmtree(${JSON.stringify(seedPath)}, ignore_errors=True)`,
      );
    })().catch((error: unknown) => {
      // The package manifest below is the durable fallback. Do not block
      // Python startup just because the optional IDBFS cache is unavailable.
      scope.postMessage({
        type: "output",
        stream: "stderr",
        text: `Persistent package cache unavailable; saved packages will be reinstalled when Python starts: ${error instanceof Error ? error.message : String(error)}`,
      });
      packageStoragePromise = Promise.resolve();
    });
  }
  return packageStoragePromise;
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
  await initializePersistentPackages(pyodide);
  await restoreSavedPackages(pyodide);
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
await micropip.install(${JSON.stringify(data.packages)}, reinstall=True)
print(${JSON.stringify(`Installed: ${data.packages.join(", ")}`)})
`;
    await pyodide.runPythonAsync(install);
    // Save the requested package specifications independently of the
    // filesystem. If IDBFS is unavailable or fails, the next worker can
    // reinstall these packages from PyPI/Pyodide instead of losing them.
    const savedPackages = await readSavedPackageRequirements();
    await savePackageRequirements([...new Set([...savedPackages, ...data.packages])]);

    try {
      // IDBFS writes are asynchronous; flush installed wheels for fast reloads.
      await syncPersistentFilesystem(pyodide, false);
    } catch (error) {
      scope.postMessage({
        type: "output",
        stream: "stderr",
        text: `Package names were saved. Package files will be downloaded again next time: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
    packageRestorePromise = Promise.resolve();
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
