import type { JsonValue } from "@/core/contracts/types";
import { escapeJsonPointer } from "@/core/json/pointer";

export type JsonTokenKind = "string" | "number" | "literal" | "punctuation";

export interface JsonLine {
  /** JSON Pointer of the value on this line. Empty for the whole document. */
  pointer: string;
  depth: number;
  name?: string;
  text: string;
  kind: JsonTokenKind;
  comma: boolean;
  /** A field that should be here but is not. */
  missing?: true;
}

const MAX_DEPTH = 60;

function kindOf(value: JsonValue): JsonTokenKind {
  if (typeof value === "string") return "string";
  if (typeof value === "number") return "number";
  return "literal";
}

/**
 * Formats JSON as lines that know which value they show, so a problem can be
 * marked on the right line. Missing fields get a line of their own.
 */
export function jsonLines(
  root: JsonValue,
  {
    missing = [],
    limit = Infinity,
  }: { missing?: string[]; limit?: number } = {},
): { lines: JsonLine[]; truncated: boolean } {
  const lines: JsonLine[] = [];
  let truncated = false;

  const missingByParent = new Map<string, string[]>();
  for (const pointer of missing) {
    const parent = pointer.slice(0, pointer.lastIndexOf("/"));
    missingByParent.set(parent, [
      ...(missingByParent.get(parent) ?? []),
      pointer,
    ]);
  }

  function push(line: JsonLine) {
    if (lines.length < limit) lines.push(line);
    else truncated = true;
  }

  function visit(
    value: JsonValue,
    pointer: string,
    depth: number,
    comma: boolean,
    name?: string,
  ) {
    if (truncated) return;
    if (value === null || typeof value !== "object") {
      push({
        pointer,
        depth,
        name,
        text: JSON.stringify(value),
        kind: kindOf(value),
        comma,
      });
      return;
    }

    const isList = Array.isArray(value);
    const [open, close] = isList ? ["[", "]"] : ["{", "}"];
    const children: [string, JsonValue][] = Object.entries(value);
    const absent = missingByParent.get(pointer) ?? [];

    if ((children.length === 0 && absent.length === 0) || depth >= MAX_DEPTH) {
      const inside = children.length > 0 ? "…" : "";
      push({ pointer, depth, name, text: open + inside + close, kind: "punctuation", comma });
      return;
    }

    push({ pointer, depth, name, text: open, kind: "punctuation", comma: false });
    children.forEach(([key, child], index) => {
      visit(
        child,
        `${pointer}/${escapeJsonPointer(key)}`,
        depth + 1,
        index < children.length - 1,
        isList ? undefined : key,
      );
    });
    for (const absentPointer of absent) {
      push({
        pointer: absentPointer,
        depth: depth + 1,
        name: absentPointer
          .slice(absentPointer.lastIndexOf("/") + 1)
          .replaceAll("~1", "/")
          .replaceAll("~0", "~"),
        text: "",
        kind: "literal",
        comma: false,
        missing: true,
      });
    }
    push({ pointer, depth, text: close, kind: "punctuation", comma });
  }

  visit(root, "", 0, false);
  return { lines, truncated };
}

/**
 * Finds the field of the example that a response field is compared with. The
 * response can hold more list items than the example, so an item without a
 * counterpart points at the first one.
 */
export function counterpart(example: JsonValue, pointer: string): string {
  let node: JsonValue | undefined = example;
  let result = "";
  for (const segment of pointer.split("/").slice(1)) {
    let key = segment;
    if (Array.isArray(node)) {
      if (!(Number(key) < node.length)) key = "0";
      node = node[Number(key)];
    } else if (node !== null && typeof node === "object") {
      node = node[key.replaceAll("~1", "/").replaceAll("~0", "~")];
    } else {
      break;
    }
    result += `/${key}`;
  }
  return result;
}
