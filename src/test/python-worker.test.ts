import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it("leaves the previous working directory before refreshing files for another cell", async () => {
  let cwd = "/workspace/project";
  const messages: { type: string }[] = [];
  const scope = { importScripts: vi.fn(), postMessage: (message: { type: string }) => messages.push(message), onmessage: null as null | ((event: unknown) => void) };
  const fs = {
    chdir: vi.fn((path: string) => { cwd = path; }),
    mkdirTree: vi.fn(),
    readdir: (path: string) => path === "/workspace" ? ["project"] : [],
    stat: () => ({ mode: 1 }),
    isDir: () => true,
    rmdir: (path: string) => { if (cwd === path) throw new Error("Cannot remove the working directory"); },
    unlink: vi.fn(), writeFile: vi.fn(), filesystems: { IDBFS: {} }, mount: vi.fn(),
    syncfs: (_populate: boolean, callback: () => void) => callback(),
  };
  const runtime = { FS: fs, runPythonAsync: vi.fn(async (code: string) => code.includes("get_path") ? "/packages" : undefined), setStdout: vi.fn(), setStderr: vi.fn(), setStdin: vi.fn() };
  const database = { close: vi.fn(), transaction: () => ({ objectStore: () => ({ get: () => {
    const request = { result: [], onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  } }) }) };
  vi.stubGlobal("self", scope);
  vi.stubGlobal("loadPyodide", async () => runtime);
  vi.stubGlobal("indexedDB", { open: () => {
    const request = { result: database, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  } });
  // Keep this classic worker a script: exporting would break importScripts.
  const workerPath = "../lib/python.worker.ts";
  await import(workerPath);
  scope.onmessage?.({ data: { type: "run", mode: "cell", code: "print(42)", reset: false, input: "", cwd: "project", files: [{ name: "project/main.py", content: "" }] } });
  await vi.waitFor(() => expect(messages).toContainEqual({ type: "done" }));
  expect(fs.chdir).toHaveBeenCalledWith("/");
  expect(fs.writeFile).toHaveBeenCalledWith("/workspace/project/main.py", "");
});