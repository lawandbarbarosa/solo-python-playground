import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Braces,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileText,
  FilePenLine,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  baseWorkspaceName,
  buildWorkspaceTree,
  parentWorkspacePath,
  type FolderNode,
  type WorkspaceFile,
  type WorkspaceFolder,
} from "@/lib/workspace";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function FileSidebar({
  files,
  folders,
  activeId,
  dirtyIds,
  selectedFolder,
  onSelect,
  onSelectFolder,
  onRenameFile,
  onDeleteFile,
  onNewFile,
  onNewFolder,
  onImportFiles,
  onDeleteFolder,
  onClose,
}: {
  files: WorkspaceFile[];
  folders: WorkspaceFolder[];
  activeId: string | null;
  dirtyIds: Set<string>;
  selectedFolder: string;
  onSelect: (id: string) => void;
  onSelectFolder: (path: string) => void;
  onRenameFile: (id: string) => void;
  onDeleteFile: (id: string) => void;
  onNewFile: (parent: string) => void;
  onNewFolder: (parent: string) => void;
  onImportFiles: (parent: string) => void;
  onDeleteFolder: (path: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const tree = useMemo(() => buildWorkspaceTree(files, folders), [files, folders]);
  const visibleFiles = useMemo(
    () => files.filter((file) => file.name.toLowerCase().includes(search.trim().toLowerCase())),
    [files, search],
  );

  useEffect(() => {
    setExpanded((current) => {
      const next = new Set(current);
      for (const folder of folders) next.add(folder.name);
      for (const file of files) {
        const parts = parentWorkspacePath(file.name).split("/").filter(Boolean);
        let path = "";
        for (const part of parts) {
          path = path ? `${path}/${part}` : part;
          next.add(path);
        }
      }
      return next;
    });
  }, [files, folders]);

  const fileIcon = (name: string) => {
    if (name.endsWith(".py")) return FileCode2;
    if (name.endsWith(".ipynb")) return BookOpen;
    if (name.endsWith(".json")) return Braces;
    return FileText;
  };

  const renderFile = (file: WorkspaceFile, depth: number) => {
    const Icon = fileIcon(file.name);
    const active = file.id === activeId;
    return (
      <div
        key={file.id}
        className={cn(
          "group flex min-h-9 w-full items-center rounded-lg pr-1 text-left text-xs transition-colors",
          active ? "bg-paper text-foreground shadow-xs" : "text-muted-foreground hover:bg-paper/55 hover:text-foreground",
        )}
        style={{ paddingLeft: `${12 + depth * 16}px` }}
      >
        <button onClick={() => onSelect(file.id)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-2 text-left" aria-current={active ? "page" : undefined} aria-label={file.name} title={file.name}>
        <Icon className={cn("h-4 w-4 shrink-0", active ? "text-moss" : "text-muted-foreground/70")} />
        <span className="min-w-0 flex-1 truncate font-medium">{baseWorkspaceName(file.name)}</span>
        {dirtyIds.has(file.id) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-clay" aria-label="Unsaved changes" />}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-paper hover:text-foreground" aria-label={`File actions for ${file.name}`}><MoreHorizontal className="h-3.5 w-3.5" /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={() => onRenameFile(file.id)}><FilePenLine className="h-4 w-4" /> Rename file</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDeleteFile(file.id)} className="text-destructive focus:text-destructive"><Trash2 className="h-4 w-4" /> Delete file</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  const renderFolder = (folder: FolderNode, depth: number): React.ReactNode => {
    const open = expanded.has(folder.path) || search.length > 0;
    const selected = selectedFolder === folder.path;
    return (
      <div key={folder.path}>
        <div
          className={cn(
            "group flex min-h-9 items-center rounded-lg pr-1 transition-colors",
            selected ? "bg-paper/70 text-foreground" : "text-muted-foreground hover:bg-paper/45",
          )}
          style={{ paddingLeft: `${4 + depth * 16}px` }}
        >
          <button
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg py-2 text-left text-xs font-medium"
            onClick={() => {
              onSelectFolder(folder.path);
              setExpanded((current) => {
                const next = new Set(current);
                if (next.has(folder.path)) next.delete(folder.path);
                else next.add(folder.path);
                return next;
              });
            }}
            aria-label={`Open folder ${folder.path}`}
          >
            {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
            {open ? <FolderOpen className="h-4 w-4 shrink-0 text-moss" /> : <Folder className="h-4 w-4 shrink-0 text-moss" />}
            <span className="truncate">{folder.name}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="rounded-md p-1.5 text-muted-foreground hover:bg-paper hover:text-foreground" aria-label={`Folder actions for ${folder.path}`}>
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => onNewFile(folder.path)}><Plus className="h-4 w-4" /> New file here</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onNewFolder(folder.path)}><FolderPlus className="h-4 w-4" /> New folder here</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onImportFiles(folder.path)}><Upload className="h-4 w-4" /> Import files here</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onDeleteFolder(folder.path)} className="text-destructive focus:text-destructive"><X className="h-4 w-4" /> Delete folder</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {open && (
          <div>
            {folder.folders.map((child) => renderFolder(child, depth + 1))}
            {folder.files.map((file) => renderFile(file, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-workspace/10 bg-sidebar md:w-64">
      <div className="flex items-center justify-between px-4 pb-3 pt-4">
        <div>
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.18em] text-muted-foreground">Workspace</p>
          <p className="mt-1 text-xs text-muted-foreground">{files.length} {files.length === 1 ? "file" : "files"} · {folders.length} {folders.length === 1 ? "folder" : "folders"}</p>
        </div>
        <button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-accent md:hidden" aria-label="Close file list"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 pb-3">
        <button onClick={() => onNewFile(selectedFolder)} className="flex h-8 items-center justify-center gap-1.5 rounded-lg bg-workspace px-2 text-xs font-semibold text-paper transition-colors hover:bg-workspace-light"><Plus className="h-3.5 w-3.5" /> New file</button>
        <button onClick={() => onNewFolder(selectedFolder)} className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-workspace/10 bg-paper/60 px-2 text-xs font-semibold text-foreground transition-colors hover:bg-paper"><FolderPlus className="h-3.5 w-3.5" /> New folder</button>
      </div>
      <div className="px-4 pb-3">
        <button onClick={() => onImportFiles(selectedFolder)} className="mb-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-workspace/10 bg-paper/60 px-2 text-xs font-semibold text-foreground hover:bg-paper"><Upload className="h-3.5 w-3.5" /> Import files</button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Find a file…"
            aria-label="Find a file"
            className="h-9 w-full rounded-lg border border-transparent bg-paper/70 pl-9 pr-3 text-xs outline-hidden transition-colors placeholder:text-muted-foreground/70 focus:border-moss/30 focus:bg-paper"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {search.trim() ? (
          visibleFiles.length ? <div className="space-y-0.5">{visibleFiles.map((file) => renderFile(file, 0))}</div> : <p className="px-3 py-8 text-center text-xs text-muted-foreground">No files match your search.</p>
        ) : files.length === 0 && folders.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs leading-5 text-muted-foreground">No files yet. Create a Python file, notebook, or folder to begin.</div>
        ) : (
          <div className="space-y-0.5">
            {tree.folders.map((folder) => renderFolder(folder, 0))}
            {tree.files.map((file) => renderFile(file, 0))}
          </div>
        )}
      </div>
      <div className="border-t border-workspace/10 p-4">
        <div className="flex items-start gap-2.5 rounded-xl bg-moss/5 p-3">
          <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-moss" />
          <p className="text-[0.65rem] leading-4 text-muted-foreground"><span className="font-semibold text-foreground">Private & saved.</span><br />Only your approved account can read these files.</p>
        </div>
      </div>
    </aside>
  );
}
