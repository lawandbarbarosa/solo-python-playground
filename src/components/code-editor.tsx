import { useEffect } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { python } from "@codemirror/lang-python";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

const editorTheme = EditorView.theme(
  {
    "&": {
      height: "100%",
      backgroundColor: "oklch(0.235 0.032 155)",
      color: "oklch(0.94 0.015 95)",
      fontSize: "14px",
    },
    ".cm-content": {
      caretColor: "oklch(0.9 0.18 125)",
      fontFamily: "var(--font-mono)",
      padding: "20px 0 40vh",
    },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "oklch(0.9 0.18 125)" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "oklch(0.42 0.06 155 / 65%)",
    },
    ".cm-panels": { backgroundColor: "oklch(0.21 0.03 155)", color: "oklch(0.94 0.015 95)" },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid oklch(0.4 0.04 155)" },
    ".cm-searchMatch": { backgroundColor: "oklch(0.72 0.12 90 / 35%)" },
    ".cm-gutters": {
      backgroundColor: "oklch(0.235 0.032 155)",
      color: "oklch(0.63 0.025 155)",
      border: "none",
      paddingLeft: "8px",
      fontFamily: "var(--font-mono)",
    },
    ".cm-activeLineGutter": { backgroundColor: "oklch(0.29 0.035 155)", color: "oklch(0.9 0.18 125)" },
    ".cm-activeLine": { backgroundColor: "oklch(0.3 0.03 155 / 35%)" },
    ".cm-foldPlaceholder": { backgroundColor: "oklch(0.34 0.04 155)", border: "none", color: "oklch(0.85 0.02 95)" },
    ".cm-tooltip": { backgroundColor: "oklch(0.28 0.035 155)", border: "1px solid oklch(0.4 0.04 155)" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "oklch(0.4 0.06 155)", color: "oklch(0.98 0.01 95)" },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: "oklch(0.8 0.17 40)" },
  { tag: [tags.string, tags.special(tags.string)], color: "oklch(0.86 0.16 125)" },
  { tag: [tags.number, tags.bool, tags.null], color: "oklch(0.78 0.14 75)" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "oklch(0.82 0.13 210)" },
  { tag: [tags.className, tags.typeName], color: "oklch(0.84 0.12 85)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "oklch(0.61 0.03 155)", fontStyle: "italic" },
  { tag: [tags.operator, tags.punctuation], color: "oklch(0.78 0.025 155)" },
  { tag: [tags.variableName, tags.propertyName], color: "oklch(0.94 0.015 95)" },
  { tag: tags.invalid, color: "oklch(0.72 0.2 25)" },
]);

export default function CodeEditor({
  value,
  onChange,
  fileName,
}: {
  value: string;
  onChange: (value: string) => void;
  fileName: string;
}) {
  useEffect(() => {
    console.log("EDITOR_MOUNT", fileName, value.includes("from helper"));
    return () => console.log("EDITOR_UNMOUNT", fileName);
  }, []);
  useEffect(() => {
    console.log("EDITOR_VALUE", fileName, value.includes("from helper"));
  }, [fileName, value]);

  return (
    <CodeMirror
      aria-label={`Code editor for ${fileName}`}
      value={value}
      onChange={onChange}
      height="100%"
      theme={editorTheme}
      extensions={[python(), syntaxHighlighting(highlight)]}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLineGutter: true,
        highlightActiveLine: true,
        foldGutter: true,
        autocompletion: true,
        closeBrackets: true,
        indentOnInput: true,
        bracketMatching: true,
        highlightSelectionMatches: true,
      }}
      className="h-full overflow-hidden text-left"
    />
  );
}
