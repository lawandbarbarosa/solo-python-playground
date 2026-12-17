import { describe, expect, it } from "vitest";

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
  it("accepts Python and supporting text files", () => {
    for (const name of ["main.py", "script-2.py", "notes.txt", "data.json", "input.csv", "README.md"]) {
      expect(fileNameSchema.safeParse(name).success).toBe(true);
    }
  });

  it("rejects missing extensions, paths, and unsupported file types", () => {
    for (const name of ["main", "../secret.py", "folder/main.py", "program.exe", ".py"]) {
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
