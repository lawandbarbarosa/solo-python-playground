import { parseNotebook } from "./notebook";
import { fileNameSchema, folderPathSchema, joinWorkspacePath, MAX_FILE_CHARACTERS } from "./workspace";

export type ImportedFile = { name: string; content: string };

export function prepareFileImports(imports: ImportedFile[], folder: string, existingNames: string[]): ImportedFile[] {
  const parent = folder.trim();
  if (parent) folderPathSchema.parse(parent);
  if (!imports.length) throw new Error("Choose a folder or at least one Python file or notebook.");
  const usedNames = new Set(existingNames.map((name) => name.toLowerCase()));
  return imports.map((file) => {
    const relativeName = file.name.replace(/\\/g, "/").replace(/^\/+/, "");
    const baseName = relativeName.split("/").at(-1) ?? relativeName;
    const supported = /\.(py|ipynb|txt)$/i.test(baseName) || baseName.toLowerCase() === ".gitignore" || baseName.toLowerCase() === "dockerfile";
    if (!supported) throw new Error(`${relativeName}: supported files are .py, .ipynb, .txt, .gitignore, and Dockerfile.`);
    const normalizedName = relativeName.replace(/\.(py|ipynb|txt)$/i, (extension) => extension.toLowerCase());
    const parsed = fileNameSchema.safeParse(joinWorkspacePath(parent, normalizedName));
    if (!parsed.success) throw new Error(`${file.name}: ${parsed.error.issues[0]?.message ?? "Invalid file name."}`);
    if (file.content.length > MAX_FILE_CHARACTERS) throw new Error(`${file.name}: files must be under 1 MB of text.`);
    if (normalizedName.endsWith(".ipynb")) {
      try { parseNotebook(file.content); }
      catch (error) { throw new Error(`${file.name}: ${error instanceof Error ? error.message : "Invalid notebook."}`); }
    }
    if (usedNames.has(parsed.data.toLowerCase())) throw new Error(`${parsed.data} already exists. Choose another folder or rename the file before importing.`);
    usedNames.add(parsed.data.toLowerCase());
    return { name: parsed.data, content: file.content };
  });
}