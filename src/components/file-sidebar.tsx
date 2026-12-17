import { useMemo, useState } from "react";
import { Braces, FileCode2, FileText, HardDrive, Plus, Search, X } from "lucide-react";

import type { WorkspaceFile } from "@/lib/workspace";
import { cn } from "@/lib/utils";

export function FileSidebar({
  files,
  activeId,
  dirtyIds,
  onSelect,
  onNew,
  onClose,
}: {
  files: WorkspaceFile[];
  activeId: string | null;
  dirtyIds: Set<string>;
  onSelect: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const visibleFiles = useMemo(
    () => files.filter((file) => file.name.toLowerCase().includes(search.trim().toLowerCase())),
    [files, search],
  );

  return (
    <aside className="flex h-full w-full flex-col border-r border-workspace/10 bg-sidebar md:w-64">
      <div className="flex items-center justify-between px-4 pb-3 pt-4">
        <div>
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.18em] text-muted-foreground">Workspace</p>
          <p className="mt-1 text-xs text-muted-foreground">{files.length} {files.length === 1 ? "file" : "files"}</p>
        </div>
        <button onClick={onNew} className="flex h-8 items-center gap-1.5 rounded-lg bg-workspace px-3 text-xs font-semibold text-paper transition-colors hover:bg-workspace-light" title="Create a new file">
          <Plus className="h-3.5 w-3.5" /> New file
        </button>
        <button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-accent md:hidden" aria-label="Close file list"><X className="h-4 w-4" /></button>
      </div>
      <div className="px-4 pb-3">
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
        {visibleFiles.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs leading-5 text-muted-foreground">
            {files.length === 0 ? "No files yet. Create your first Python file to begin." : "No files match your search."}
          </div>
        ) : (
          <div className="space-y-0.5">
            {visibleFiles.map((file) => {
              const Icon = file.name.endsWith(".py") ? FileCode2 : file.name.endsWith(".json") ? Braces : FileText;
              const active = file.id === activeId;
              return (
                <button
                  key={file.id}
                  onClick={() => onSelect(file.id)}
                  className={cn(
                    "group flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs transition-colors",
                    active ? "bg-paper text-foreground shadow-xs" : "text-muted-foreground hover:bg-paper/55 hover:text-foreground",
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", active ? "text-moss" : "text-muted-foreground/70")} />
                  <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
                  {dirtyIds.has(file.id) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-clay" aria-label="Unsaved changes" />}
                </button>
              );
            })}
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
