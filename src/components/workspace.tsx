import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Download,
  FileCode2,
  FilePenLine,
  LoaderCircle,
  LogOut,
  PanelLeft,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Brand } from "@/components/valley-mark";
import { FileSidebar } from "@/components/file-sidebar";
import { ConsolePanel, type DisplayChunk } from "@/components/console-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { PythonSession } from "@/lib/python-session";
import {
  fileNameSchema,
  initialFileContent,
  MAX_FILE_CHARACTERS,
  workspaceErrorMessage,
  type WorkspaceFile,
} from "@/lib/workspace";
import { cn } from "@/lib/utils";

const CodeEditor = lazy(() => import("@/components/code-editor"));

type DialogMode = "new" | "rename" | "delete" | null;
type Snapshot = { content: string };

export function Workspace() {
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [filesOpen, setFilesOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogMode>(null);
  const [dialogName, setDialogName] = useState("");
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [chunks, setChunks] = useState<DisplayChunk[]>([]);
  const [programInput, setProgramInput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [runtimeStatus, setRuntimeStatus] = useState<"idle" | "loading" | "running">("idle");
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const sessionRef = useRef<PythonSession | null>(null);
  const chunkIdRef = useRef(0);
  const initializedFilesRef = useRef(false);

  const {
    data: remoteFiles,
    isLoading,
    error: loadError,
  } = useQuery({
    queryKey: ["workspace-files", user.id],
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<WorkspaceFile[]> => {
      const { data, error } = await supabase
        .from("workspace_files")
        .select("*")
        .order("updated_at", { ascending: false })
        .order("id");
      if (error) throw error;
      return data;
    },
  });

  const files = remoteFiles ?? [];

  useEffect(() => {
    if (!remoteFiles || initializedFilesRef.current) return;
    initializedFilesRef.current = true;
    setSnapshots(Object.fromEntries(remoteFiles.map((file) => [file.id, { content: file.content }])));
    setActiveId((current) => {
      if (current && remoteFiles.some((file) => file.id === current)) return current;
      return remoteFiles.find((file) => file.name === "main.py")?.id ?? remoteFiles[0]?.id ?? null;
    });
  }, [remoteFiles]);

  useEffect(() => () => sessionRef.current?.stop(), []);

  const activeFile = files.find((file) => file.id === activeId) ?? null;
  const dirtyIds = useMemo(
    () => new Set(files.filter((file) => snapshots[file.id]?.content !== file.content).map((file) => file.id)),
    [files, snapshots],
  );
  const activeDirty = activeFile ? dirtyIds.has(activeFile.id) : false;
  const activeSaving = activeFile ? savingIds.has(activeFile.id) : false;

  const saveFile = useCallback(async (file: WorkspaceFile): Promise<boolean> => {
    setSavingIds((current) => new Set(current).add(file.id));
    const { data, error } = await supabase
      .from("workspace_files")
      .update({ content: file.content })
      .eq("id", file.id)
      .eq("user_id", file.user_id)
      .select()
      .single();
    setSavingIds((current) => {
      const next = new Set(current);
      next.delete(file.id);
      return next;
    });
    if (error) {
      toast.error(workspaceErrorMessage(error));
      return false;
    }
    setSnapshots((current) => ({ ...current, [file.id]: { content: file.content } }));
    queryClient.setQueryData<WorkspaceFile[]>(["workspace-files", user.id], (current) =>
      current?.map((item) => (item.id === file.id ? { ...item, updated_at: data.updated_at } : item)) ?? [],
    );
    return true;
  }, [queryClient, user.id]);

  useEffect(() => {
    if (!activeFile || !activeDirty) return;
    const fileToSave = activeFile;
    const timer = window.setTimeout(() => void saveFile(fileToSave), 800);
    return () => window.clearTimeout(timer);
  }, [activeDirty, activeFile, saveFile]);

  const saveAllDirty = useCallback(async (): Promise<boolean> => {
    const dirtyFiles = files.filter((file) => snapshots[file.id]?.content !== file.content);
    const results = await Promise.all(dirtyFiles.map((file) => saveFile(file)));
    return results.every(Boolean);
  }, [files, saveFile, snapshots]);

  const updateActiveContent = (content: string) => {
    if (!activeFile) return;
    if (content.length > MAX_FILE_CHARACTERS) {
      toast.error("Keep each file under 1 MB.");
      return;
    }
    queryClient.setQueryData<WorkspaceFile[]>(["workspace-files", user.id], (current) =>
      current?.map((file) => (file.id === activeFile.id ? { ...file, content } : file)) ?? [],
    );
  };

  const suggestedName = () => {
    if (!files.some((file) => file.name === "main.py")) return "main.py";
    let index = files.length + 1;
    while (files.some((file) => file.name === `script-${index}.py`)) index += 1;
    return `script-${index}.py`;
  };

  const openDialog = (mode: Exclude<DialogMode, null>) => {
    setDialogError(null);
    setDialogName(mode === "new" ? suggestedName() : activeFile?.name ?? "");
    setDialog(mode);
  };

  const createFile = async () => {
    if (!user) return;
    const parsed = fileNameSchema.safeParse(dialogName);
    if (!parsed.success) return setDialogError(parsed.error.issues[0]?.message ?? "Enter a valid file name.");
    const name = parsed.data;
    if (files.some((file) => file.name.toLowerCase() === name.toLowerCase())) {
      return setDialogError("A file with that name already exists.");
    }
    setDialogPending(true);
    const { data, error } = await supabase
      .from("workspace_files")
      .insert({ name, content: initialFileContent(name), user_id: user.id })
      .select()
      .single();
    setDialogPending(false);
    if (error) return setDialogError(workspaceErrorMessage(error));
    queryClient.setQueryData<WorkspaceFile[]>(["workspace-files", user.id], (current) => [data, ...(current ?? [])]);
    setSnapshots((current) => ({ ...current, [data.id]: { content: data.content } }));
    setActiveId(data.id);
    setDialog(null);
    setFilesOpen(false);
    toast.success(`${name} created`);
  };

  const renameFile = async () => {
    if (!activeFile) return;
    const parsed = fileNameSchema.safeParse(dialogName);
    if (!parsed.success) return setDialogError(parsed.error.issues[0]?.message ?? "Enter a valid file name.");
    const name = parsed.data;
    if (files.some((file) => file.id !== activeFile.id && file.name.toLowerCase() === name.toLowerCase())) {
      return setDialogError("A file with that name already exists.");
    }
    setDialogPending(true);
    const { data, error } = await supabase
      .from("workspace_files")
      .update({ name })
      .eq("id", activeFile.id)
      .eq("user_id", activeFile.user_id)
      .select()
      .single();
    setDialogPending(false);
    if (error) return setDialogError(workspaceErrorMessage(error));
    queryClient.setQueryData<WorkspaceFile[]>(["workspace-files", user.id], (current) =>
      current?.map((file) => (file.id === data.id ? data : file)) ?? [],
    );
    setDialog(null);
    toast.success(`Renamed to ${name}`);
  };

  const deleteFile = async () => {
    if (!activeFile) return;
    setDialogPending(true);
    const { error } = await supabase
      .from("workspace_files")
      .delete()
      .eq("id", activeFile.id)
      .eq("user_id", activeFile.user_id);
    setDialogPending(false);
    if (error) return setDialogError(workspaceErrorMessage(error));
    const deletedId = activeFile.id;
    const remaining = files.filter((file) => file.id !== deletedId);
    queryClient.setQueryData<WorkspaceFile[]>(["workspace-files", user.id], remaining);
    setSnapshots((current) => {
      const next = { ...current };
      delete next[deletedId];
      return next;
    });
    setActiveId(remaining[0]?.id ?? null);
    setDialog(null);
    setChunks([]);
    setResultMessage(null);
    toast.success("File deleted");
  };

  const downloadFile = () => {
    if (!activeFile) return;
    const url = URL.createObjectURL(new Blob([activeFile.content], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = activeFile.name;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const appendOutput = useCallback((chunk: { stream: "stdout" | "stderr"; text: string }) => {
    chunkIdRef.current += 1;
    const id = chunkIdRef.current;
    setChunks((current) => [...current, { ...chunk, id }]);
  }, []);

  const handleSignOut = async () => {
    await saveAllDirty();
    await signOut();
  };

  const runCode = async () => {
    if (!activeFile || isRunning) return;
    if (!activeFile.name.endsWith(".py")) {
      toast.error("Choose a .py file to run.");
      return;
    }
    setResultMessage(null);
    const saved = await saveAllDirty();
    if (!saved) {
      setResultMessage("Save your changes successfully before running.");
      return;
    }

    const session = sessionRef.current ?? new PythonSession();
    sessionRef.current = session;
    const startedAt = performance.now();
    setChunks([]);
    setIsRunning(true);
    setRuntimeStatus("loading");
    const result = await session.run(
      {
        entry: activeFile.name,
        input: programInput,
        files: files.map(({ name, content }) => ({ name, content })),
      },
      {
        onOutput: appendOutput,
        onStatus: setRuntimeStatus,
      },
    );
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    setIsRunning(false);
    setRuntimeStatus("idle");
    if (result === "success") setResultMessage(`Finished successfully · ${elapsed}s`);
    if (result === "error") setResultMessage(`Stopped with an error · ${elapsed}s`);
    if (result === "stopped") setResultMessage("Execution stopped by you.");
    if (result === "timeout") {
      appendOutput({ stream: "stderr", text: "Execution stopped after 60 seconds." });
      setResultMessage("Execution timed out · 60s limit");
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (activeFile) void saveFile(activeFile).then((saved) => saved && toast.success("File saved"));
      }
      if (event.key === "Enter") {
        event.preventDefault();
        void runCode();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-workspace text-paper">
        <div className="text-center"><LoaderCircle className="mx-auto h-6 w-6 animate-spin text-lime" /><p className="mt-4 text-sm text-paper/55">Opening your private workspace…</p></div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-5">
        <div className="max-w-md text-center"><h1 className="font-serif text-4xl">Your files couldn’t load.</h1><p className="mt-4 text-sm leading-6 text-muted-foreground">{workspaceErrorMessage(loadError)}</p><Button className="mt-6" onClick={() => window.location.reload()}>Try again</Button></div>
      </main>
    );
  }

  return (
    <main className="flex h-[100dvh] min-h-[600px] flex-col overflow-hidden bg-paper">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-workspace/10 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button onClick={() => setFilesOpen((open) => !open)} className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground md:hidden" aria-label="Open file list"><PanelLeft className="h-4 w-4" /></button>
          <Brand inverse />
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="max-w-48 truncate text-xs font-medium">{user?.email}</p>
            <p className="mt-0.5 flex items-center justify-end gap-1.5 text-[0.62rem] text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-moss" /> Private account</p>
          </div>
          <button onClick={() => void handleSignOut()} className="flex h-9 items-center gap-2 rounded-lg border border-workspace/10 px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" title="Sign out">
            <LogOut className="h-3.5 w-3.5" /><span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {filesOpen && <button aria-label="Close file list overlay" onClick={() => setFilesOpen(false)} className="absolute inset-0 z-30 bg-workspace/35 md:hidden" />}
        <div className={cn("absolute inset-y-0 left-0 z-40 w-72 md:relative md:z-auto md:block md:w-64", filesOpen ? "block" : "hidden")}>
          <FileSidebar files={files} activeId={activeId} dirtyIds={dirtyIds} onSelect={(id) => { setActiveId(id); setFilesOpen(false); }} onNew={() => openDialog("new")} onClose={() => setFilesOpen(false)} />
        </div>

        <section className="flex min-w-0 flex-1 flex-col bg-workspace">
          <div className="flex min-h-13 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-paper/10 px-3 py-2 text-paper sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileCode2 className="h-4 w-4 shrink-0 text-lime" />
              <span className="truncate font-mono text-xs">{activeFile?.name ?? "No file selected"}</span>
              {activeFile && (
                <span className={cn("hidden items-center gap-1.5 text-[0.62rem] sm:flex", activeDirty ? "text-clay" : "text-paper/40")}>
                  {activeSaving ? <LoaderCircle className="h-3 w-3 animate-spin" /> : !activeDirty && <Check className="h-3 w-3" />}
                  {activeSaving ? "Saving…" : activeDirty ? "Unsaved" : "Saved"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {activeFile && (
                <>
                  <button onClick={() => activeFile && void saveFile(activeFile)} disabled={!activeDirty || activeSaving} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper disabled:opacity-25" title="Save (Ctrl/Cmd+S)" aria-label="Save file"><Save className="h-3.5 w-3.5" /></button>
                  <button onClick={downloadFile} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper" title="Download file" aria-label="Download file"><Download className="h-3.5 w-3.5" /></button>
                  <button onClick={() => openDialog("rename")} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper" title="Rename file" aria-label="Rename file"><FilePenLine className="h-3.5 w-3.5" /></button>
                  <button onClick={() => openDialog("delete")} className="rounded-lg p-2 text-paper/50 hover:bg-destructive/20 hover:text-console-error" title="Delete file" aria-label="Delete file"><Trash2 className="h-3.5 w-3.5" /></button>
                  <div className="mx-1 h-5 w-px bg-paper/10" />
                </>
              )}
              {isRunning ? (
                <Button onClick={() => sessionRef.current?.stop()} size="sm" variant="destructive" className="h-8 rounded-lg px-3 text-xs"><Square className="h-3 w-3 fill-current" /> Stop</Button>
              ) : (
                <Button onClick={() => void runCode()} disabled={!activeFile || !activeFile.name.endsWith(".py")} size="sm" className="h-8 rounded-lg px-3.5 text-xs"><Play className="h-3 w-3 fill-current" /> Run <span className="ml-1 hidden text-[0.58rem] font-normal opacity-55 xl:inline">⌘↵</span></Button>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="min-h-[360px] min-w-0 flex-1 lg:min-h-0">
              {activeFile ? (
                <ClientOnly>
                  <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-paper/40"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Loading editor…</div>}>
                    <CodeEditor key={activeFile.id} value={activeFile.content} onChange={updateActiveContent} fileName={activeFile.name} />
                  </Suspense>
                </ClientOnly>
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center text-paper">
                  <div><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-paper/10 bg-paper/5"><Plus className="h-5 w-5 text-lime" /></div><h2 className="mt-5 font-serif text-3xl">Start with a blank canvas.</h2><p className="mt-2 text-xs text-paper/45">Create as many Python files as you need.</p><Button onClick={() => openDialog("new")} className="mt-6"><Plus className="h-4 w-4" /> Create your first file</Button></div>
                </div>
              )}
            </div>
            <ConsolePanel chunks={chunks} input={programInput} onInputChange={setProgramInput} onClear={() => { setChunks([]); setResultMessage(null); }} isRunning={isRunning} runtimeStatus={runtimeStatus} resultMessage={resultMessage} />
          </div>
        </section>
      </div>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="border-workspace/10 bg-paper sm:rounded-2xl">
          {dialog === "delete" ? (
            <>
              <DialogHeader><DialogTitle className="font-serif text-2xl">Delete {activeFile?.name}?</DialogTitle><DialogDescription className="leading-6">This permanently removes the file and its code. This cannot be undone.</DialogDescription></DialogHeader>
              {dialogError && <p role="alert" className="text-sm text-destructive">{dialogError}</p>}
              <DialogFooter className="gap-2"><Button variant="outline" onClick={() => setDialog(null)}>Keep file</Button><Button variant="destructive" disabled={dialogPending} onClick={() => void deleteFile()}>{dialogPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete file</Button></DialogFooter>
            </>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); void (dialog === "new" ? createFile() : renameFile()); }}>
              <DialogHeader><DialogTitle className="font-serif text-2xl">{dialog === "new" ? "Create a new file" : "Rename file"}</DialogTitle><DialogDescription className="leading-6">{dialog === "new" ? "Use .py for Python, or add .txt, .md, .json and .csv files to your project." : "Choose a unique name with the same supported file extensions."}</DialogDescription></DialogHeader>
              <div className="my-6 space-y-2"><Label htmlFor="file-name">File name</Label><Input id="file-name" value={dialogName} onChange={(event) => setDialogName(event.target.value)} autoFocus className="h-11 bg-card font-mono text-sm" />{dialogError && <p role="alert" className="text-sm leading-5 text-destructive">{dialogError}</p>}</div>
              <DialogFooter className="gap-2"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" disabled={dialogPending}>{dialogPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : dialog === "new" ? <Plus className="h-4 w-4" /> : <FilePenLine className="h-4 w-4" />}{dialog === "new" ? "Create file" : "Save name"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
