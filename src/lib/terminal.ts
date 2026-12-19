export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let escaped = false;

  const push = () => {
    if (current) tokens.push(current);
    current = "";
  };

  for (const character of input.trim()) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (character === "\\" && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) quote = null;
      else current += character;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (/\s/.test(character)) {
      push();
      continue;
    }
    current += character;
  }

  if (escaped) current += "\\";
  if (quote) throw new Error("Close the quote in your command and try again.");
  push();
  return tokens;
}

export function resolveWorkspacePath(cwd: string, input = ""): string {
  const absolute = input.startsWith("/");
  let path = input;
  if (path === "/workspace" || path === "/workspace/") return "";
  if (path.startsWith("/workspace/")) path = path.slice("/workspace/".length);
  else if (absolute) path = path.slice(1);

  const parts = absolute ? [] : cwd.split("/").filter(Boolean);
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) throw new Error("You cannot move above the workspace root.");
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

export function terminalPrompt(cwd: string): string {
  return `/workspace${cwd ? `/${cwd}` : ""}`;
}
