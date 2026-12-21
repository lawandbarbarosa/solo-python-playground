import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { render } from "@testing-library/react";
import CodeEditor from "@/components/code-editor";

import { fileNameSchema, initialFileContent, isOwnerEmail, OWNER_EMAIL, passwordSchema } from "@/lib/workspace";

describe("private workspace access", () => {
  it("allows only the owner's email, ignoring capitalization and surrounding spaces", () => {
    expect(isOwnerEmail(OWNER_EMAIL)).toBe(true);
    expect(isOwnerEmail(`  ${OWNER_EMAIL.toUpperCase()} `)).toBe(true);
    expect(isOwnerEmail("other@example.com")).toBe(false);
    expect(isOwnerEmail(null)).toBe(false);
  });
});

describe("workspace files", () => {
  it("keeps the latest text when an edited file is renamed", () => {
    const onChange = () => {};
    const editor = render(createElement(CodeEditor, { value: "", onChange, fileName: "folder/notes.txt" }));
    editor.rerender(createElement(CodeEditor, { value: "keep my text", onChange, fileName: "folder/notes.txt" }));
    editor.rerender(createElement(CodeEditor, { value: "keep my text", onChange, fileName: "folder/renamed.txt" }));
    expect(editor.getByRole("textbox", { name: "Code editor for folder/renamed.txt" }).textContent).toBe("keep my text");
    editor.unmount();
  });
  it("accepts Python and supporting text files", () => {
    for (const name of ["main.py", "script-2.py", "notes.txt", "data.json", "input.csv", "README.md"]) {
      expect(fileNameSchema.safeParse(name).success).toBe(true);
    }
  });

  it("accepts named text files and dotfiles inside nested folders", () => {
    for (const name of ["projects/demo/notes.txt", "projects/data.csv", "projects/.env", ".env", ".env.local", "config.yaml", "web/index.html", "README", "settings.ini"]) {
      expect(fileNameSchema.safeParse(name).success).toBe(true);
    }
  });

  it("rejects traversal, absolute paths, empty names, and invalid characters", () => {
    for (const name of ["", "../secret.py", "folder/../secret.txt", "/main.py", "folder/", ".", "..", "folder//data.csv", "bad\\name.txt", "bad:name.txt"]) {
      expect(fileNameSchema.safeParse(name).success).toBe(false);
    }
  });

  it("starts a Python file with a runnable program", () => {
    const content = initialFileContent("main.py");
    expect(content).toContain('if __name__ == "__main__":');
    expect(content).toContain("main()");
  });
});

describe("account passwords", () => {
  it("requires at least eight characters", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("eight-chars").success).toBe(true);
  });
});
