import { describe, expect, it } from "vitest";
import { prepareFileImports } from "@/lib/file-import";
import { initialFileContent, MAX_FILE_CHARACTERS } from "@/lib/workspace";

describe("Python and notebook imports", () => {
  it("preserves scripts and notebook content inside a chosen nested folder", () => {
    const imports = [{ name: "script.py", content: "print(42)\n" }, { name: "analysis.ipynb", content: initialFileContent("analysis.ipynb") }];
    expect(prepareFileImports(imports, "projects/demo", [])).toEqual(imports.map((file) => ({ ...file, name: `projects/demo/${file.name}` })));
  });
  it("never overwrites an existing file", () => {
    expect(() => prepareFileImports([{ name: "script.py", content: "new" }], "projects", ["projects/script.py"])).toThrow("already exists");
  });
  it("rejects duplicate names in one selection", () => {
    expect(() => prepareFileImports([{ name: "script.py", content: "a" }, { name: "script.py", content: "b" }], "", [])).toThrow("already exists");
  });
  it("rejects invalid notebooks before saving", () => {
    expect(() => prepareFileImports([{ name: "broken.ipynb", content: "not json" }], "", [])).toThrow("not valid JSON");
  });
  it("rejects unsupported files, oversized content, and unsafe folders", () => {
    expect(() => prepareFileImports([{ name: "data.exe", content: "" }], "", [])).toThrow(".py or .ipynb");
    expect(() => prepareFileImports([{ name: "big.py", content: "x".repeat(MAX_FILE_CHARACTERS + 1) }], "", [])).toThrow("under 1 MB");
    expect(() => prepareFileImports([{ name: "safe.py", content: "" }], "../outside", [])).toThrow();
  });
  it("normalizes extensions so imported files use the existing editors and runners", () => {
    expect(prepareFileImports([{ name: "Script.PY", content: "" }], "", [])[0]?.name).toBe("Script.py");
  });
});