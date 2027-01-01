import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Check,
  Download,
  FileCode2,
  FilePenLine,
  Folder,
  FolderPlus,
  LoaderCircle,
  LogOut,
  PanelLeft,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { LocalPythonDialog } from "@/components/local-python-dialog";
import { LOCAL_PYTHON_SESSION_KEY, restoreLocalPythonConnection, type LocalPythonConnection } from "@/lib/local-python";
import { Brand } from "@/components/valley-mark";
import { FileSidebar } from "@/components/file-sidebar";
import { ConsolePanel, type DisplayChunk, type WorkspacePanel } from "@/components/console-panel";
import type { TerminalLine } from "@/components/terminal-panel";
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
import { PythonSession, type ConsoleChunk, type PythonRunResult } from "@/lib/python-session";
import { parseNotebook, updateNotebookCell, type NotebookCodeCell } from "@/lib/notebook";
import { resolveWorkspacePath, terminalPrompt, tokenizeCommand } from "@/lib/terminal";
import {
  baseWorkspaceName,
  fileNameSchema,
  folderPathSchema,
  initialFileContent,
  isWorkspaceDescendant,
  joinWorkspacePath,
  MAX_FILE_CHARACTERS,
  parentWorkspacePath,
  workspaceErrorMessage,
  type WorkspaceFile,
  type WorkspaceFolder,
} from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { prepareFileImports, type ImportedFile } from "@/lib/file-import";

const CodeEditor = lazy(() => import("@/components/code-editor"));
const NotebookEditor = lazy(() => import("@/components/notebook-editor").then((module) => ({ default: module.NotebookEditor })));

type DialogMode = "new-file" | "new-folder" | "rename-file" | "delete-file" | "delete-folder" | null;
type Snapshot = { content: string };
type OutputDestination = "console" | "terminal";

export function Workspace() {
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState("");
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [filesOpen, setFilesOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogMode>(null);
  const [dialogName, setDialogName] = useState("");
  const [dialogFolder, setDialogFolder] = useState<string | null>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFolder, setImportFolder] = useState("");
  const [importFiles, setImportFiles] = useState<ImportedFile[]>([]);
  const [importPending, setImportPending] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [chunks, setChunks] = useState<DisplayChunk[]>([]);
  const [programInput, setProgramInput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [runningCell, setRunningCell] = useState<number | null>(null);
  const [runtimeStatus, setRuntimeStatus] = useState<"idle" | "loading" | "running">("idle");
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [panel, setPanel] = useState<WorkspacePanel>("console");
  const [outputVisible, setOutputVisible] = useState(true);
  const [outputWidth, setOutputWidth] = useState(420);
  const [outputSettingsLoaded, setOutputSettingsLoaded] = useState(false);
  const [terminalCwd, setTerminalCwd] = useState("");
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([
    { id: 0, text: "Browser terminal ready. Type help to see available commands.", tone: "muted" },
  ]);
  const [localConnection, setLocalConnection] = useState<LocalPythonConnection | null>(null);
  const [pythonDialogOpen, setPythonDialogOpen] = useState(false);
  const sessionRef = useRef<PythonSession | null>(null);
  const chunkIdRef = useRef(0);
  const terminalIdRef = useRef(0);
  const executionCountRef = useRef(0);
  const initializedFilesRef = useRef(false);

  const filesQueryKey = ["workspace-files", user.id] as const;
  const foldersQueryKey = ["workspace-folders", user.id] as const;

  const {
    data: remoteFiles,
    isLoading: filesLoading,
    error: filesError,
  } = useQuery({
    queryKey: filesQueryKey,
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

  const {
    data: remoteFolders,
    isLoading: foldersLoading,
    error: foldersError,
  } = useQuery({
    queryKey: foldersQueryKey,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<WorkspaceFolder[]> => {
      const { data, error } = await supabase.from("workspace_folders").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

  const files = remoteFiles ?? [];
  const folders = remoteFolders ?? [];

  useEffect(() => {
    if (!remoteFiles || initializedFilesRef.current) return;
    initializedFilesRef.current = true;
    setSnapshots(Object.fromEntries(remoteFiles.map((file) => [file.id, { content: file.content }])));
    let savedActiveId: string | null = null;
    try {
      savedActiveId = window.localStorage.getItem(`solo-python-active-file:${user.id}`);
    } catch { /* Fall back to the default file when browser storage is unavailable. */ }
    setActiveId(
      (savedActiveId && remoteFiles.some((file) => file.id === savedActiveId) ? savedActiveId : null)
      ?? remoteFiles.find((file) => file.name === "main.py")?.id
      ?? remoteFiles[0]?.id
      ?? null,
    );
  }, [remoteFiles, user.id]);

  useEffect(() => {
    if (!initializedFilesRef.current) return;
    try {
      const key = `solo-python-active-file:${user.id}`;
      if (activeId) window.localStorage.setItem(key, activeId);
      else if (files.length === 0) window.localStorage.removeItem(key);
    } catch { /* Active-file restoration is best-effort when browser storage is unavailable. */ }
  }, [activeId, files.length, user.id]);

  useEffect(() => {
    let cancelled = false;
    void restoreLocalPythonConnection().then((connection) => {
      if (!cancelled && connection) setLocalConnection(connection);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => () => sessionRef.current?.stop(), []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("solo-python-output-layout");
      if (saved) {
        const settings = JSON.parse(saved) as { visible?: boolean; width?: number };
        if (typeof settings.visible === "boolean") setOutputVisible(settings.visible);
        if (typeof settings.width === "number" && Number.isFinite(settings.width)) {
          setOutputWidth(Math.min(640, Math.max(280, settings.width)));
        }
      }
    } catch { /* Keep the default layout when browser storage is unavailable. */ }
    setOutputSettingsLoaded(true);
  }, []);

  useEffect(() => {
    if (!outputSettingsLoaded) return;
    try {
      window.localStorage.setItem("solo-python-output-layout", JSON.stringify({ visible: outputVisible, width: outputWidth }));
    } catch { /* Layout controls still work for this session if storage is unavailable. */ }
  }, [outputSettingsLoaded, outputVisible, outputWidth]);

  const activeFile = files.find((file) => file.id === activeId) ?? null;
  const dirtyFiles = useMemo(
    () => files.filter((file) => snapshots[file.id]?.content !== file.content),
    [files, snapshots],
  );
  const dirtyIds = useMemo(() => new Set(dirtyFiles.map((file) => file.id)), [dirtyFiles]);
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
    queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, (current) =>
      current?.map((item) => (item.id === file.id ? { ...item, updated_at: data.updated_at } : item)) ?? [],
    );
    return true;
  }, [filesQueryKey, queryClient]);

  useEffect(() => {
    if (dirtyFiles.length === 0) return;
    const timer = window.setTimeout(() => {
      for (const file of dirtyFiles) void saveFile(file);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [dirtyFiles, saveFile]);

  const saveAllDirty = useCallback(async (): Promise<boolean> => {
    const results = await Promise.all(dirtyFiles.map((file) => saveFile(file)));
    return results.every(Boolean);
  }, [dirtyFiles, saveFile]);

  const updateFileContent = useCallback((fileId: string, update: string | ((content: string) => string)) => {
    queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, (current) =>
      current?.map((file) => {
        if (file.id !== fileId) return file;
        const content = typeof update === "function" ? update(file.content) : update;
        if (content.length > MAX_FILE_CHARACTERS) {
          toast.error("Keep each file under 1 MB.");
          return file;
        }
        return { ...file, content };
      }) ?? [],
    );
  }, [filesQueryKey, queryClient]);

  const appendOutput = useCallback((chunk: ConsoleChunk) => {
    chunkIdRef.current += 1;
    const id = chunkIdRef.current;
    setChunks((current) => [...current, { ...chunk, id }]);
  }, []);

  const appendTerminal = useCallback((text: string, tone: TerminalLine["tone"] = "stdout") => {
    terminalIdRef.current += 1;
    const id = terminalIdRef.current;
    setTerminalLines((current) => [...current, { id, text, tone }]);
  }, []);

  const ensureFolders = useCallback(async (path: string) => {
    const parts = path.split("/").filter(Boolean);
    let currentPath = "";
    for (const part of parts) {
      currentPath = joinWorkspacePath(currentPath, part);
      const cachedFolders = queryClient.getQueryData<WorkspaceFolder[]>(foldersQueryKey) ?? folders;
      if (cachedFolders.some((folder) => folder.name.toLowerCase() === currentPath.toLowerCase())) continue;
      const { data, error } = await supabase
        .from("workspace_folders")
        .insert({ name: currentPath, user_id: user.id })
        .select()
        .single();
      if (error) throw new Error(workspaceErrorMessage(error));
      queryClient.setQueryData<WorkspaceFolder[]>(foldersQueryKey, (current) => [...(current ?? []), data]);
    }
  }, [folders, foldersQueryKey, queryClient, user.id]);

  const createFileAtPath = useCallback(async (path: string, content?: string, activate = true): Promise<WorkspaceFile> => {
    const parsed = fileNameSchema.safeParse(path);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Enter a valid file path.");
    const name = parsed.data;
    if (files.some((file) => file.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("A file with that path already exists.");
    }
    const parent = parentWorkspacePath(name);
    await ensureFolders(parent);
    const { data, error } = await supabase
      .from("workspace_files")
      .insert({ name, content: content ?? initialFileContent(name), user_id: user.id })
      .select()
      .single();
    if (error) throw new Error(workspaceErrorMessage(error));
    queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, (current) => [data, ...(current ?? [])]);
    setSnapshots((current) => ({ ...current, [data.id]: { content: data.content } }));
    if (activate) setActiveId(data.id);
    setSelectedFolder(parent);
    return data;
  }, [ensureFolders, files, filesQueryKey, queryClient, user.id]);

  const createFolderAtPath = useCallback(async (path: string): Promise<WorkspaceFolder> => {
    const parsed = folderPathSchema.safeParse(path);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Enter a valid folder path.");
    const name = parsed.data;
    if (folders.some((folder) => folder.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("A folder with that path already exists.");
    }
    if (files.some((file) => file.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("A file already uses that path.");
    }
    await ensureFolders(parentWorkspacePath(name));
    const { data, error } = await supabase
      .from("workspace_folders")
      .insert({ name, user_id: user.id })
      .select()
      .single();
    if (error) throw new Error(workspaceErrorMessage(error));
    queryClient.setQueryData<WorkspaceFolder[]>(foldersQueryKey, (current) => [...(current ?? []), data]);
    setSelectedFolder(name);
    return data;
  }, [ensureFolders, files, folders, foldersQueryKey, queryClient, user.id]);

  const openImport = (parent: string) => {
    setImportFolder(parent);
    setImportFiles([]);
    setImportError(null);
    setImportOpen(true);
  };

  const submitImport = async () => {
    setImportPending(true);
    setImportError(null);
    try {
      const currentFiles = queryClient.getQueryData<WorkspaceFile[]>(filesQueryKey) ?? files;
      const prepared = prepareFileImports(importFiles, importFolder, currentFiles.map((file) => file.name));
      if (prepared.some((file) => folders.some((folder) => folder.name.toLowerCase() === file.name.toLowerCase()))) throw new Error("A folder already uses one of these file paths.");
      for (const file of prepared) await ensureFolders(parentWorkspacePath(file.name));
      const { data, error } = await supabase.from("workspace_files").insert(prepared.map((file) => ({ ...file, user_id: user.id }))).select();
      if (error) throw new Error(workspaceErrorMessage(error));
      queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, (current) => [...data, ...(current ?? [])]);
      setSnapshots((current) => ({ ...current, ...Object.fromEntries(data.map((file) => [file.id, { content: file.content }])) }));
      if (data[0]) setActiveId(data[0].id);
      setSelectedFolder(importFolder.trim());
      setFilesOpen(false);
      setImportOpen(false);
      toast.success(`Imported ${data.length} ${data.length === 1 ? "file" : "files"}.`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Files could not be imported.");
    } finally { setImportPending(false); }
  };

  const deleteFileById = useCallback(async (id: string) => {
    const file = files.find((item) => item.id === id);
    if (!file) throw new Error("That file no longer exists.");
    const { error } = await supabase.from("workspace_files").delete().eq("id", id).eq("user_id", user.id);
    if (error) throw new Error(workspaceErrorMessage(error));
    const remaining = files.filter((item) => item.id !== id);
    queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, remaining);
    setSnapshots((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    if (activeId === id) {
      setActiveId(remaining[0]?.id ?? null);
      setChunks([]);
      setResultMessage(null);
    }
  }, [activeId, files, filesQueryKey, queryClient, user.id]);

  const deleteFolderTree = useCallback(async (path: string) => {
    const folderIds = folders.filter((folder) => folder.name === path || isWorkspaceDescendant(folder.name, path)).map((folder) => folder.id);
    const fileIds = files.filter((file) => isWorkspaceDescendant(file.name, path)).map((file) => file.id);
    if (fileIds.length) {
      const { error } = await supabase.from("workspace_files").delete().in("id", fileIds).eq("user_id", user.id);
      if (error) throw new Error(workspaceErrorMessage(error));
    }
    if (folderIds.length) {
      const { error } = await supabase.from("workspace_folders").delete().in("id", folderIds).eq("user_id", user.id);
      if (error) throw new Error(workspaceErrorMessage(error));
    }
    const remainingFiles = files.filter((file) => !fileIds.includes(file.id));
    queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, remainingFiles);
    queryClient.setQueryData<WorkspaceFolder[]>(foldersQueryKey, (current) => (current ?? []).filter((folder) => !folderIds.includes(folder.id)));
    setSnapshots((current) => {
      const next = { ...current };
      for (const id of fileIds) delete next[id];
      return next;
    });
    if (activeFile && fileIds.includes(activeFile.id)) setActiveId(remainingFiles[0]?.id ?? null);
    if (selectedFolder === path || isWorkspaceDescendant(selectedFolder, path)) setSelectedFolder(parentWorkspacePath(path));
    if (terminalCwd === path || isWorkspaceDescendant(terminalCwd, path)) setTerminalCwd("");
  }, [activeFile, files, filesQueryKey, folders, foldersQueryKey, queryClient, selectedFolder, terminalCwd, user.id]);

  const suggestedFilePath = (parent: string) => {
    const candidates = ["main.py", "notebook.ipynb"];
    for (const candidate of candidates) {
      const path = joinWorkspacePath(parent, candidate);
      if (!files.some((file) => file.name === path)) return path;
    }
    let index = files.length + 1;
    while (files.some((file) => file.name === joinWorkspacePath(parent, `script-${index}.py`))) index += 1;
    return joinWorkspacePath(parent, `script-${index}.py`);
  };

  const suggestedFolderPath = (parent: string) => {
    let index = 1;
    let path = joinWorkspacePath(parent, "new-folder");
    while (folders.some((folder) => folder.name.toLowerCase() === path.toLowerCase())) {
      index += 1;
      path = joinWorkspacePath(parent, `new-folder-${index}`);
    }
    return path;
  };

  const openDialog = (mode: Exclude<DialogMode, null>, path?: string) => {
    setDialogError(null);
    setDialogFolder(null);
    if (mode === "new-file") {
      const parent = path ?? selectedFolder;
      setSelectedFolder(parent);
      setDialogName(suggestedFilePath(parent));
    } else if (mode === "new-folder") {
      const parent = path ?? selectedFolder;
      setSelectedFolder(parent);
      setDialogName(suggestedFolderPath(parent));
    } else if (mode === "delete-folder") {
      setDialogFolder(path ?? null);
      setDialogName(path ?? "");
    } else {
      setDialogName(path ?? activeFile?.name ?? "");
    }
    setDialog(mode);
  };

  const submitDialog = async () => {
    setDialogPending(true);
    setDialogError(null);
    try {
      if (dialog === "new-file") {
        const file = await createFileAtPath(dialogName);
        toast.success(`${file.name} created`);
      } else if (dialog === "new-folder") {
        const folder = await createFolderAtPath(dialogName);
        toast.success(`${folder.name} created`);
      } else if (dialog === "rename-file" && activeFile) {
        const parsed = fileNameSchema.safeParse(dialogName);
        if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Enter a valid file path.");
        const name = parsed.data;
        if (files.some((file) => file.id !== activeFile.id && file.name.toLowerCase() === name.toLowerCase())) {
          throw new Error("A file with that path already exists.");
        }
        await ensureFolders(parentWorkspacePath(name));
        const { data, error } = await supabase
          .from("workspace_files")
          .update({ name })
          .eq("id", activeFile.id)
          .eq("user_id", activeFile.user_id)
          .select()
          .single();
        if (error) throw new Error(workspaceErrorMessage(error));
        queryClient.setQueryData<WorkspaceFile[]>(filesQueryKey, (current) => current?.map((file) => file.id === data.id ? { ...file, name: data.name, updated_at: data.updated_at } : file) ?? []);
        setSelectedFolder(parentWorkspacePath(name));
        toast.success(`Renamed to ${name}`);
      } else if (dialog === "delete-file" && activeFile) {
        await deleteFileById(activeFile.id);
        toast.success("File deleted");
      } else if (dialog === "delete-folder" && dialogFolder) {
        await deleteFolderTree(dialogFolder);
        toast.success("Folder and its contents deleted");
      }
      setDialog(null);
      setFilesOpen(false);
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : "The change could not be saved.");
    } finally {
      setDialogPending(false);
    }
  };

  const downloadFile = () => {
    if (!activeFile) return;
    const url = URL.createObjectURL(new Blob([activeFile.content], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = baseWorkspaceName(activeFile.name);
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleSignOut = async () => {
    await saveAllDirty();
    await signOut();
  };

  const finishRun = useCallback((result: PythonRunResult, startedAt: number, destination: OutputDestination) => {
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    const message = result === "success"
      ? `Finished successfully · ${elapsed}s`
      : result === "error"
        ? `Stopped with an error · ${elapsed}s`
        : result === "stopped"
          ? "Execution stopped by you."
          : "Execution timed out.";
    if (destination === "console") setResultMessage(message);
    else appendTerminal(message, result === "success" ? "muted" : "stderr");
  }, [appendTerminal]);

  const executeFile = async (file: WorkspaceFile, destination: OutputDestination) => {
    if (isRunning || !file.name.endsWith(".py")) return;
    const saved = await saveAllDirty();
    if (!saved) {
      if (destination === "console") setResultMessage("Save your changes successfully before running.");
      else appendTerminal("Save your changes successfully before running.", "stderr");
      return;
    }
    const session = sessionRef.current ?? new PythonSession(localConnection ?? undefined);
    sessionRef.current = session;
    const startedAt = performance.now();
    if (destination === "console") {
      setChunks([]);
      setResultMessage(null);
    }
    setIsRunning(true);
    setRuntimeStatus("loading");
    const result = await session.run(
      {
        mode: "file",
        entry: file.name,
        input: programInput,
        files: files.map(({ name, content }) => ({ name, content })),
        cwd: destination === "terminal" ? terminalCwd : parentWorkspacePath(file.name),
      },
      {
        onOutput: (chunk) => destination === "console" ? appendOutput(chunk) : appendTerminal(chunk.text, chunk.stream),
        onStatus: setRuntimeStatus,
      },
    );
    setIsRunning(false);
    setRuntimeStatus("idle");
    finishRun(result, startedAt, destination);
  };

  const runNotebookCells = async (indexes?: number[]) => {
    if (!activeFile || !activeFile.name.endsWith(".ipynb") || isRunning) return;
    let document;
    try {
      document = parseNotebook(activeFile.content);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "This notebook could not be read.");
      return;
    }
    const requested = indexes ?? document.cells.map((_, index) => index);
    const codeCells = requested.filter((index) => document.cells[index]?.cell_type === "code");
    if (codeCells.length === 0) return;
    const saved = await saveAllDirty();
    if (!saved) return setResultMessage("Save your changes successfully before running.");

    const notebookFileId = activeFile.id;
    const session = sessionRef.current ?? new PythonSession(localConnection ?? undefined);
    sessionRef.current = session;
    const startedAt = performance.now();
    const runAll = indexes === undefined;
    let lastResult: PythonRunResult = "success";
    setChunks([]);
    setResultMessage(null);
    setIsRunning(true);
    setRuntimeStatus("loading");

    for (const index of codeCells) {
      const cell = document.cells[index];
      if (!cell || cell.cell_type !== "code") continue;
      setRunningCell(index);
      const cellOutput: ConsoleChunk[] = [];
      lastResult = await session.run(
        {
          mode: "cell",
          code: cell.source,
          reset: runAll && index === codeCells[0],
          input: programInput,
          files: files.map(({ name, content }) => ({ name, content })),
          cwd: parentWorkspacePath(activeFile.name),
        },
        {
          onOutput: (chunk) => { cellOutput.push(chunk); appendOutput(chunk); },
          onStatus: setRuntimeStatus,
        },
      );
      executionCountRef.current += 1;
      const executionCount = executionCountRef.current;
      updateFileContent(notebookFileId, (content) => updateNotebookCell(content, index, (current) => {
        if (current.cell_type !== "code") return current;
        const outputs = cellOutput.map((chunk) => ({ output_type: "stream", name: chunk.stream, text: `${chunk.text}\n` }));
        return { ...current, outputs, execution_count: executionCount };
      }));
      if (lastResult !== "success") break;
    }

    setRunningCell(null);
    setIsRunning(false);
    setRuntimeStatus("idle");
    finishRun(lastResult, startedAt, "console");
  };

  const restartNotebook = () => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    executionCountRef.current = 0;
    toast.success("Notebook kernel restarted. Variables were cleared; installed packages remain available.");
  };

  const installPackages = async (packages: string[]) => {
    if (packages.length === 0) throw new Error("Name at least one package, for example: pip install requests");
    const saved = await saveAllDirty();
    if (!saved) throw new Error("Save your changes successfully before installing packages.");
    const session = sessionRef.current ?? new PythonSession(localConnection ?? undefined);
    sessionRef.current = session;
    setIsRunning(true);
    setRuntimeStatus("loading");
    const result = await session.run(
      {
        mode: "install",
        packages,
        input: "",
        files: files.map(({ name, content }) => ({ name, content })),
        cwd: terminalCwd,
      },
      {
        onOutput: (chunk) => appendTerminal(chunk.text, chunk.stream),
        onStatus: setRuntimeStatus,
      },
    );
    setIsRunning(false);
    setRuntimeStatus("idle");
    if (result !== "success") throw new Error(result === "stopped" ? "Package installation stopped." : (localConnection ? "Package installation failed. Check the pip error above; some packages need a different Python version or Windows build tools." : "Package installation failed. Browser Python only supports compatible packages. Use Windows Python for normal pip installation."));
  };

  const executeTerminalCommand = async (command: string) => {
    let tokens: string[];
    try {
      tokens = tokenizeCommand(command);
    } catch (error) {
      appendTerminal(error instanceof Error ? error.message : "That command could not be read.", "stderr");
      return;
    }
    const commandName = tokens[0];
    if (!commandName) return;
    if (commandName === "clear") {
      setTerminalLines([]);
      return;
    }
    appendTerminal(`${terminalPrompt(terminalCwd)} $ ${command}`, "command");

    try {
      if (commandName === "python" && tokens[1] === "-m" && tokens[2] === "pip") {
        tokens = ["pip", ...tokens.slice(3)];
      }
      const action = tokens[0];
      if (action === "help") {
        appendTerminal([
          "Available commands:",
          "  ls [path]              list files and folders",
          "  cd <path>              change folder (use .. for parent)",
          "  pwd                    show current folder",
          "  mkdir <path>           create a folder and missing parents",
          "  touch <path>           create an empty file",
          "  cat <path>             print a saved file",
          "  rm <path>              delete a file",
          "  rm -r <path>           delete a folder and its contents",
          "  python <file.py>       run a Python file",
          localConnection ? "  pip install <packages> install using Windows Python" : "  pip install <packages> install browser-compatible packages",
          "  pip install -r <file>  install from a requirements file",
          "  clear                  clear this terminal",
        ].join("\n"), "muted");
      } else if (action === "pwd") {
        appendTerminal(terminalPrompt(terminalCwd));
      } else if (action === "ls") {
        const path = resolveWorkspacePath(terminalCwd, tokens[1] ?? "");
        const fileAtPath = files.find((file) => file.name === path);
        if (fileAtPath) {
          appendTerminal(baseWorkspaceName(fileAtPath.name));
        } else {
          const knownFolders = new Set(folders.map((folder) => folder.name));
          for (const file of files) {
            let parent = parentWorkspacePath(file.name);
            while (parent) {
              knownFolders.add(parent);
              parent = parentWorkspacePath(parent);
            }
          }
          if (path && !knownFolders.has(path)) throw new Error(`ls: ${path}: folder not found`);
          const childFolders = [...knownFolders].filter((name) => parentWorkspacePath(name) === path).sort();
          const childFiles = files.filter((file) => parentWorkspacePath(file.name) === path).map((file) => baseWorkspaceName(file.name)).sort();
          const listing = [...childFolders.map((name) => `${baseWorkspaceName(name)}/`), ...childFiles];
          appendTerminal(listing.join("  ") || "(empty)", "muted");
        }
      } else if (action === "cd") {
        const path = resolveWorkspacePath(terminalCwd, tokens[1] ?? "");
        const exists = !path || folders.some((folder) => folder.name === path) || files.some((file) => isWorkspaceDescendant(file.name, path));
        if (!exists) throw new Error(`cd: ${path}: folder not found`);
        setTerminalCwd(path);
        setSelectedFolder(path);
      } else if (action === "mkdir") {
        if (!tokens[1]) throw new Error("mkdir: enter a folder path");
        const path = resolveWorkspacePath(terminalCwd, tokens[1]);
        const folder = await createFolderAtPath(path);
        appendTerminal(`Created ${folder.name}/`, "muted");
      } else if (action === "touch") {
        if (!tokens[1]) throw new Error("touch: enter a file path");
        const path = resolveWorkspacePath(terminalCwd, tokens[1]);
        if (!files.some((file) => file.name === path)) await createFileAtPath(path, "", false);
        appendTerminal(`Created ${path}`, "muted");
      } else if (action === "cat") {
        if (!tokens[1]) throw new Error("cat: enter a file path");
        const path = resolveWorkspacePath(terminalCwd, tokens[1]);
        const file = files.find((item) => item.name === path);
        if (!file) throw new Error(`cat: ${path}: file not found`);
        appendTerminal(file.content || "(empty file)");
      } else if (action === "rm") {
        const recursive = tokens[1] === "-r";
        const target = recursive ? tokens[2] : tokens[1];
        if (!target) throw new Error("rm: enter a file or folder path");
        const path = resolveWorkspacePath(terminalCwd, target);
        if (!path) throw new Error("rm: the workspace root cannot be deleted");
        const file = files.find((item) => item.name === path);
        if (file && !recursive) await deleteFileById(file.id);
        else if (recursive) await deleteFolderTree(path);
        else throw new Error(`rm: ${path}: file not found (use rm -r for folders)`);
        appendTerminal(`Removed ${path}`, "muted");
      } else if (action === "python") {
        if (!tokens[1]) throw new Error("python: enter a .py file to run");
        const path = resolveWorkspacePath(terminalCwd, tokens[1]);
        const file = files.find((item) => item.name === path);
        if (!file || !file.name.endsWith(".py")) throw new Error(`python: ${path}: Python file not found`);
        await executeFile(file, "terminal");
      } else if (action === "pip" && tokens[1] === "install") {
        const args = tokens.slice(2);
        let packages: string[];
        if (args[0] === "-r") {
          if (!args[1]) throw new Error("pip install -r: enter a requirements file");
          const path = resolveWorkspacePath(terminalCwd, args[1]);
          const requirements = files.find((file) => file.name === path);
          if (!requirements) throw new Error(`Requirements file not found: ${path}`);
          packages = requirements.content.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
        } else {
          packages = args.filter((argument) => !argument.startsWith("-"));
        }
        await installPackages(packages);
      } else {
        throw new Error(`${action}: command not found. Type help for browser-terminal commands.`);
      }
    } catch (error) {
      appendTerminal(error instanceof Error ? error.message : "The command failed.", "stderr");
    }
  };

  const runCode = async () => {
    if (!activeFile || isRunning) return;
    if (activeFile.name.endsWith(".ipynb")) await runNotebookCells();
    else if (activeFile.name.endsWith(".py")) await executeFile(activeFile, "console");
    else toast.error("Choose a .py file or .ipynb notebook to run.");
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

  if (filesLoading || foldersLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-workspace text-paper">
        <div className="text-center"><LoaderCircle className="mx-auto h-6 w-6 animate-spin text-lime" /><p className="mt-4 text-sm text-paper/55">Opening your private workspace…</p></div>
      </main>
    );
  }

  const loadError = filesError ?? foldersError;
  if (loadError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-5">
        <div className="max-w-md text-center"><h1 className="font-serif text-4xl">Your files couldn’t load.</h1><p className="mt-4 text-sm leading-6 text-muted-foreground">{workspaceErrorMessage(loadError)}</p><Button className="mt-6" onClick={() => window.location.reload()}>Try again</Button></div>
      </main>
    );
  }

  const isNotebook = activeFile?.name.endsWith(".ipynb") ?? false;
  const ActiveIcon = isNotebook ? BookOpen : FileCode2;
  const deleteTitle = dialog === "delete-folder" ? dialogFolder : activeFile?.name;

  return (
    <main className="flex h-[100dvh] min-h-[600px] flex-col overflow-hidden bg-paper">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-workspace/10 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button onClick={() => setFilesOpen((open) => !open)} className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground md:hidden" aria-label="Open file list"><PanelLeft className="h-4 w-4" /></button>
          <Brand inverse />
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="max-w-48 truncate text-xs font-medium">{user.email}</p>
            <p className="mt-0.5 flex items-center justify-end gap-1.5 text-[0.62rem] text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-moss" /> Private account</p>
          </div>
          <Button variant="outline" size="sm" disabled={isRunning} onClick={() => setPythonDialogOpen(true)}>{localConnection ? "Windows Python" : "Python environment"}</Button>
          <button onClick={() => void handleSignOut()} className="flex h-9 items-center gap-2 rounded-lg border border-workspace/10 px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" title="Sign out"><LogOut className="h-3.5 w-3.5" /><span className="hidden sm:inline">Sign out</span></button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {filesOpen && <button aria-label="Close file list overlay" onClick={() => setFilesOpen(false)} className="absolute inset-0 z-30 bg-workspace/35 md:hidden" />}
        <div className={cn("absolute inset-y-0 left-0 z-40 w-72 md:relative md:z-auto md:block md:w-64", filesOpen ? "block" : "hidden")}>
          <FileSidebar
            files={files}
            folders={folders}
            activeId={activeId}
            dirtyIds={dirtyIds}
            selectedFolder={selectedFolder}
            onSelect={(id) => {
              const file = files.find((item) => item.id === id);
              setActiveId(id);
              if (file) setSelectedFolder(parentWorkspacePath(file.name));
              setFilesOpen(false);
            }}
            onSelectFolder={setSelectedFolder}
            onRenameFile={(id) => {
              const file = files.find((item) => item.id === id);
              if (!file) return;
              setActiveId(id);
              openDialog("rename-file", file.name);
            }}
            onDeleteFile={(id) => {
              const file = files.find((item) => item.id === id);
              if (!file) return;
              setActiveId(id);
              openDialog("delete-file", file.name);
            }}
            onNewFile={(parent) => openDialog("new-file", parent)}
            onNewFolder={(parent) => openDialog("new-folder", parent)}
            onImportFiles={openImport}
            onDeleteFolder={(path) => openDialog("delete-folder", path)}
            onClose={() => setFilesOpen(false)}
          />
        </div>

        <section className="flex min-w-0 flex-1 flex-col bg-workspace">
          <div className="flex min-h-13 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-paper/10 px-3 py-2 text-paper sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <ActiveIcon className="h-4 w-4 shrink-0 text-lime" />
              <span className="truncate font-mono text-xs">{activeFile?.name ?? "No file selected"}</span>
              {activeFile && <span className={cn("hidden items-center gap-1.5 text-[0.62rem] sm:flex", activeDirty ? "text-clay" : "text-paper/40")}>
                {activeSaving ? <LoaderCircle className="h-3 w-3 animate-spin" /> : !activeDirty && <Check className="h-3 w-3" />}
                {activeSaving ? "Saving…" : activeDirty ? "Unsaved" : "Saved"}
              </span>}
            </div>
            <div className="flex items-center gap-1">
              {activeFile && <>
                <button onClick={() => void saveFile(activeFile)} disabled={!activeDirty || activeSaving} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper disabled:opacity-25" title="Save (Ctrl/Cmd+S)" aria-label="Save file"><Save className="h-3.5 w-3.5" /></button>
                <button onClick={downloadFile} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper" title="Download file" aria-label="Download file"><Download className="h-3.5 w-3.5" /></button>
                <button onClick={() => openDialog("rename-file")} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper" title="Rename or move file" aria-label="Rename file"><FilePenLine className="h-3.5 w-3.5" /></button>
                <button onClick={() => openDialog("delete-file")} className="rounded-lg p-2 text-paper/50 hover:bg-destructive/20 hover:text-console-error" title="Delete file" aria-label="Delete file"><Trash2 className="h-3.5 w-3.5" /></button>
                <div className="mx-1 h-5 w-px bg-paper/10" />
              </>}
              <button onClick={() => setOutputVisible((visible) => !visible)} className="rounded-lg p-2 text-paper/50 hover:bg-paper/10 hover:text-paper" title={outputVisible ? "Hide console and terminal" : "Show console and terminal"} aria-label={outputVisible ? "Hide console and terminal" : "Show console and terminal"}>
                {outputVisible ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
              </button>
              {isRunning ? (
                <Button onClick={() => sessionRef.current?.stop()} size="sm" variant="destructive" className="h-8 rounded-lg px-3 text-xs"><Square className="h-3 w-3 fill-current" /> Stop</Button>
              ) : (
                <Button onClick={() => void runCode()} disabled={!activeFile || (!activeFile.name.endsWith(".py") && !isNotebook)} size="sm" className="h-8 rounded-lg px-3.5 text-xs"><Play className="h-3 w-3 fill-current" /> {isNotebook ? "Run all" : "Run"} <span className="ml-1 hidden text-[0.58rem] font-normal opacity-55 xl:inline">⌘↵</span></Button>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="min-h-[360px] min-w-0 flex-1 lg:min-h-0">
              {activeFile ? (
                <ClientOnly>
                  <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-paper/40"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Loading editor…</div>}>
                    {isNotebook ? (
                      <NotebookEditor
                        key={activeFile.id}
                        value={activeFile.content}
                        onChange={(content) => updateFileContent(activeFile.id, content)}
                        fileName={activeFile.name}
                        onRunCell={(index) => void runNotebookCells([index])}
                        onRunAll={() => void runNotebookCells()}
                        onRestart={restartNotebook}
                        isRunning={isRunning}
                        runningCell={runningCell}
                      />
                    ) : (
                      <CodeEditor key={activeFile.id} value={activeFile.content} onChange={(content) => updateFileContent(activeFile.id, content)} fileName={activeFile.name} />
                    )}
                  </Suspense>
                </ClientOnly>
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center text-paper">
                  <div><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-paper/10 bg-paper/5"><Plus className="h-5 w-5 text-lime" /></div><h2 className="mt-5 font-serif text-3xl">Start with a blank canvas.</h2><p className="mt-2 text-xs text-paper/45">Create Python files, notebooks, and nested project folders.</p><div className="mt-6 flex justify-center gap-2"><Button onClick={() => openDialog("new-file", "")}><Plus className="h-4 w-4" /> Create a file</Button><Button variant="outline" onClick={() => openDialog("new-folder", "")} className="border-paper/15 bg-paper/5 text-paper hover:bg-paper/10 hover:text-paper"><FolderPlus className="h-4 w-4" /> Create a folder</Button></div></div>
                </div>
              )}
            </div>
            {outputVisible && <ConsolePanel
              chunks={chunks}
              input={programInput}
              onInputChange={setProgramInput}
              onClear={() => {
                if (panel === "console") { setChunks([]); setResultMessage(null); }
                else setTerminalLines([]);
              }}
              isRunning={isRunning}
              runtimeStatus={runtimeStatus}
              resultMessage={resultMessage}
              panel={panel}
              onPanelChange={setPanel}
              terminalLines={terminalLines}
              terminalCwd={terminalCwd}
              onTerminalCommand={executeTerminalCommand}
              width={outputWidth}
              onWidthChange={setOutputWidth}
            />}
          </div>
        </section>
      </div>

      <LocalPythonDialog open={pythonDialogOpen} onOpenChange={setPythonDialogOpen} connected={localConnection !== null}
        onConnect={(connection) => { try { window.localStorage.setItem(LOCAL_PYTHON_SESSION_KEY, connection.token); } catch { toast.error("Could not remember the Windows Python connection for page refreshes."); } sessionRef.current?.stop(); sessionRef.current = null; setLocalConnection(connection); executionCountRef.current = 0; appendTerminal("Windows Python connected. Your package environment will reconnect after refreshing this tab while the companion stays open.", "muted"); }}
        onDisconnect={() => { window.localStorage.removeItem(LOCAL_PYTHON_SESSION_KEY); sessionRef.current?.stop(); sessionRef.current = null; setLocalConnection(null); executionCountRef.current = 0; appendTerminal("Switched to browser Python. Only browser-compatible packages can be installed.", "muted"); }} />
      <Dialog open={importOpen} onOpenChange={(open) => { if (!importPending) setImportOpen(open); }}>
        <DialogContent className="border-workspace/10 bg-paper sm:rounded-2xl">
          <form onSubmit={(event) => { event.preventDefault(); void submitImport(); }}>
            <DialogHeader><DialogTitle className="font-serif text-2xl">Import Python files & notebooks</DialogTitle><DialogDescription>Choose Python files or a project folder. Folder imports preserve nested directories and include .py, .ipynb, .txt, .gitignore, and Dockerfile files. Existing files are never replaced.</DialogDescription></DialogHeader>
            <div className="my-6 space-y-4">
              <div className="space-y-2"><Label htmlFor="import-folder">Destination folder</Label><Input id="import-folder" value={importFolder} disabled={importPending} onChange={(event) => setImportFolder(event.target.value)} placeholder="Leave empty for workspace root" /><p className="text-xs text-muted-foreground">Use / for nested folders, such as projects/demo.</p></div>
              <input ref={importInputRef} type="file" accept=".py,.ipynb,.txt,.gitignore,Dockerfile" multiple className="hidden" aria-label="Choose Python files and notebooks" disabled={importPending} onChange={(event) => {
                const chosen = Array.from(event.target.files ?? []);
                event.target.value = "";
                setImportPending(true);
                setImportError(null);
                setImportFiles([]);
                void Promise.all(chosen.map(async (file) => {
                  if (file.size > MAX_FILE_CHARACTERS * 4) throw new Error(`${file.name}: file is too large.`);
                  return { name: file.name, content: await file.text() };
                })).then(setImportFiles).catch((error: unknown) => setImportError(error instanceof Error ? error.message : "Files could not be read.")).finally(() => setImportPending(false));
              }} />
              <input type="file" multiple className="hidden" aria-label="Choose a folder to import" disabled={importPending} id="import-folder-input" {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)} onChange={(event) => {
                const chosen = Array.from(event.target.files ?? []).filter((file) => {
                  const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
                  const baseName = relativePath.split("/").at(-1) ?? relativePath;
                  return /\.(py|ipynb|txt)$/i.test(baseName) || baseName.toLowerCase() === ".gitignore" || baseName.toLowerCase() === "dockerfile";
                });
                event.target.value = "";
                setImportPending(true);
                setImportError(null);
                setImportFiles([]);
                void Promise.all(chosen.map(async (file) => {
                  const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
                  if (file.size > MAX_FILE_CHARACTERS * 4) throw new Error(`${relativePath}: file is too large.`);
                  return { name: relativePath, content: await file.text() };
                })).then(setImportFiles).catch((error: unknown) => setImportError(error instanceof Error ? error.message : "Folder contents could not be read.")).finally(() => setImportPending(false));
              }} />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={importPending} onClick={() => importInputRef.current?.click()}><Upload className="h-4 w-4" /> Choose files</Button>
                <Button type="button" variant="outline" disabled={importPending} onClick={() => document.getElementById("import-folder-input")?.click()}><Folder className="h-4 w-4" /> Choose folder</Button>
              </div>
              <p className="text-xs text-muted-foreground">Folder import keeps the directory structure. Supported files: .py, .ipynb, .txt, .gitignore, and Dockerfile. Other folder contents are skipped.</p>
              <Button type="button" variant="outline" disabled={importPending} onClick={() => importInputRef.current?.click()}><Upload className="h-4 w-4" /> Choose files</Button>
              {importFiles.length > 0 && <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">{importFiles.map((file, index) => <li key={`${file.name}-${index}`} className="break-all font-mono">{file.name}</li>)}</ul>}
              {importError && <p role="alert" className="text-sm text-destructive">{importError}</p>}
            </div>
            <DialogFooter className="gap-2"><Button type="button" variant="outline" disabled={importPending} onClick={() => setImportOpen(false)}>Cancel</Button><Button type="submit" disabled={importPending || importFiles.length === 0}>{importPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Import selected files</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="border-workspace/10 bg-paper sm:rounded-2xl">
          {dialog === "delete-file" || dialog === "delete-folder" ? (
            <>
              <DialogHeader><DialogTitle className="font-serif text-2xl">Delete {deleteTitle}?</DialogTitle><DialogDescription className="leading-6">{dialog === "delete-folder" ? "This permanently removes the folder, every nested folder, and every file inside it. This cannot be undone." : "This permanently removes the file and its code. This cannot be undone."}</DialogDescription></DialogHeader>
              {dialogError && <p role="alert" className="text-sm text-destructive">{dialogError}</p>}
              <DialogFooter className="gap-2"><Button variant="outline" onClick={() => setDialog(null)}>Keep {dialog === "delete-folder" ? "folder" : "file"}</Button><Button variant="destructive" disabled={dialogPending} onClick={() => void submitDialog()}>{dialogPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : dialog === "delete-folder" ? <Folder className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />} Delete {dialog === "delete-folder" ? "folder" : "file"}</Button></DialogFooter>
            </>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); void submitDialog(); }}>
              <DialogHeader><DialogTitle className="font-serif text-2xl">{dialog === "new-file" ? "Create a new file" : dialog === "new-folder" ? "Create a nested folder" : "Rename or move file"}</DialogTitle><DialogDescription className="leading-6">{dialog === "new-file" ? "Choose any text-file name, such as notes.txt, data.csv, .env, config.yaml, or README. Keep the folder prefix to create it there, for example projects/demo/.env. Python uses .py and notebooks use .ipynb." : dialog === "new-folder" ? "Use / to create folders inside folders, such as projects/experiments." : "Change the name after the last / to keep it in this folder, or edit the folder path to move it. Any text-file extension or .env is allowed."}</DialogDescription></DialogHeader>
              <div className="my-6 space-y-2"><Label htmlFor="workspace-path">{dialog === "new-folder" ? "Folder path" : "File path"}</Label><Input id="workspace-path" value={dialogName} onChange={(event) => setDialogName(event.target.value)} autoFocus className="h-11 bg-card font-mono text-sm" />{dialogError && <p role="alert" className="text-sm leading-5 text-destructive">{dialogError}</p>}</div>
              <DialogFooter className="gap-2"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" disabled={dialogPending}>{dialogPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : dialog === "rename-file" ? <FilePenLine className="h-4 w-4" /> : dialog === "new-folder" ? <FolderPlus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{dialog === "new-file" ? "Create file" : dialog === "new-folder" ? "Create folder" : "Save path"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
