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

export const fileNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a file name.")
  .max(80, "Keep the file name under 80 characters.")
  .regex(
    /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.(py|txt|md|json|csv)$/,
    "Use letters, numbers, dots, dashes or underscores, ending in .py, .txt, .md, .json or .csv.",
  );

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use no more than 72 characters.");

export function isOwnerEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === OWNER_EMAIL;
}

export function initialFileContent(name: string): string {
  if (name.endsWith(".py")) {
    return `def main():\n    print("Hello from Batlis valley!")\n\n\nif __name__ == "__main__":\n    main()\n`;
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
  if (code === "23505") return "A file with that name already exists.";
  if (code === "23514") return "Check the file name and make sure the file is under 1 MB.";
  return error instanceof Error ? error.message : "The change could not be saved. Please try again.";
}
