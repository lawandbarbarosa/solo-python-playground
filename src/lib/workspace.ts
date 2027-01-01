import { z } from "zod";

export const OWNER_EMAIL = "lawandata14@gmail.com";
export const MAX_FILE_CHARACTERS = 1_000_000;

export type WorkspaceFile = {
  id: string;
  user_id: string;
  name: string;
  content: string;
  created_at: string;
  updated_at: string;
};

export type WorkspaceFolder = {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type FolderNode = {
  name: string;
  path: string;
  folders: FolderNode[];
  files: WorkspaceFile[];
};

const segment = "[A-Za-z0-9_][A-Za-z0-9_. -]*";
const nestedPath = `${segment}(/${segment})*`;

export const fileNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a file name.")
  .max(240, "Keep the file path under 240 characters.")
  .regex(
    new RegExp(`^(${segment}/)*(${segment}|\\.${segment})$`),
    "Use letters, numbers, spaces, dots, dashes or underscores. Any text-file extension or a name like .env is allowed; use / between folders.",
  );

export const folderPathSchema = z
  .string()
  .trim()
  .min(1, "Enter a folder name.")
  .max(240, "Keep the folder path under 240 characters.")
  .regex(
    new RegExp(`^${nestedPath}$`),
    "Use letters, numbers, spaces, dots, dashes or underscores, with / between folders.",
  );

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use no more than 72 characters.");

export function isOwnerEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === OWNER_EMAIL;
}

export function joinWorkspacePath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

export function parentWorkspacePath(path: string): string {
  const parts = path.split("/");
  parts.pop();
  return parts.join("/");
}

export function baseWorkspaceName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

export function isWorkspaceDescendant(path: string, folder: string): boolean {
  return folder.length > 0 && path.startsWith(`${folder}/`);
}

export function buildWorkspaceTree(files: WorkspaceFile[], folders: WorkspaceFolder[]): FolderNode {
  const root: FolderNode = { name: "", path: "", folders: [], files: [] };
  const nodes = new Map<string, FolderNode>([["", root]]);

  const ensureFolder = (path: string) => {
    if (!path || nodes.has(path)) return;
    const parts = path.split("/");
    let currentPath = "";
    let parent = root;
    for (const part of parts) {
      currentPath = joinWorkspacePath(currentPath, part);
      let node = nodes.get(currentPath);
      if (!node) {
        node = { name: part, path: currentPath, folders: [], files: [] };
        nodes.set(currentPath, node);
        parent.folders.push(node);
      }
      parent = node;
    }
  };

  for (const folder of folders) ensureFolder(folder.name);
  for (const file of files) {
    const parentPath = parentWorkspacePath(file.name);
    ensureFolder(parentPath);
    const parent = nodes.get(parentPath) ?? root;
    parent.files.push(file);
  }

  const sortNode = (node: FolderNode) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name));
    node.files.sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of node.folders) sortNode(folder);
  };
  sortNode(root);
  return root;
}

export function initialFileContent(name: string): string {
  if (name.endsWith(".py")) {
    return `def main():\n    print("Hello from Batlis valley!")\n\n\nif __name__ == "__main__":\n    main()\n`;
  }
  if (name.endsWith(".ipynb")) {
    return `${JSON.stringify(
      {
        cells: [
          {
            id: "cell-1",
            cell_type: "code",
            metadata: {},
            source: 'print("Hello from your notebook!")',
            outputs: [],
            execution_count: null,
          },
        ],
        metadata: {
          kernelspec: { display_name: "Python 3", language: "python", name: "python3" },
          language_info: { name: "python" },
        },
        nbformat: 4,
        nbformat_minor: 5,
      },
      null,
      2,
    )}\n`;
  }
  if (name.endsWith(".json")) return '{\n  "name": "Batlis valley"\n}\n';
  return "";
}

export function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const normalized = message.toLowerCase();
  if (normalized.includes("invalid login")) return "That email or password is not correct.";
  if (normalized.includes("email not confirmed")) {
    return "Confirm your email first, then sign in.";
  }
  if (normalized.includes("private workspace") || normalized.includes("not authorized")) {
    return "This workspace is private to its approved email address.";
  }
  if (normalized.includes("password")) return message;
  if (normalized.includes("rate limit")) return "Too many attempts. Please wait a moment and try again.";
  return message || "Something went wrong. Please try again.";
}

export function workspaceErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : undefined;
  if (code === "23505") return "A file or folder with that name already exists.";
  if (code === "23514") return "Check the path and make sure each file is under 1 MB.";
  return error instanceof Error ? error.message : "The change could not be saved. Please try again.";
}
