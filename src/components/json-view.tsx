import type { JsonLine } from "@/core/json/json-lines";

export interface LineMark {
  tone: "fail" | "expected";
  note?: string;
}

export function JsonView({
  idPrefix,
  label,
  lines,
  marks = new Map(),
  truncated = false,
}: {
  /** Makes marked lines reachable by links such as #received-/total. */
  idPrefix?: string;
  label: string;
  lines: JsonLine[];
  marks?: Map<string, LineMark>;
  truncated?: boolean;
}) {
  const marked = new Set<string>();

  return (
    <div aria-label={label} className="json-view" role="region" tabIndex={0}>
      <pre>
        {lines.map((line, index) => {
          // Objects and lists share a pointer with their closing line. Only
          // the first of the two carries the mark.
          const mark = marked.has(line.pointer)
            ? undefined
            : marks.get(line.pointer);
          if (mark) marked.add(line.pointer);

          return (
            <span
              className={`json-line ${mark ? `mark-${mark.tone}` : ""}`}
              id={mark && idPrefix ? `${idPrefix}${line.pointer}` : undefined}
              key={index}
            >
              <span className="json-text">
                {"  ".repeat(line.depth)}
                {line.name === undefined ? null : (
                  <>
                    <span className="json-name">{JSON.stringify(line.name)}</span>
                    {line.missing ? " " : ": "}
                  </>
                )}
                {line.missing ? null : (
                  <span className={`json-${line.kind}`}>{line.text}</span>
                )}
                {line.comma ? "," : ""}
              </span>
              {mark?.note ? <span className="json-note">{mark.note}</span> : null}
              {"\n"}
            </span>
          );
        })}
      </pre>
      {truncated ? (
        <p className="json-more">Only the first {lines.length} lines are shown.</p>
      ) : null}
    </div>
  );
}
