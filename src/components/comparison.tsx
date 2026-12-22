import { JsonView, type LineMark } from "@/components/json-view";
import type { JsonValue, ValidationMismatch } from "@/core/contracts/types";
import { counterpart, jsonLines } from "@/core/json/json-lines";

/** Rendering more would slow the page down without helping anyone read it. */
const MAX_LINES = 1_500;

function pointerOf(mismatch: ValidationMismatch): string {
  return mismatch.path === "/" ? "" : mismatch.path;
}

function noteFor(mismatch: ValidationMismatch): string {
  if (mismatch.keyword === "required") return "missing";
  if (mismatch.keyword === "type") return `should be ${mismatch.expected}`;
  return "not expected";
}

/** Shows the expected and the received response with the same fields marked. */
export function Comparison({
  expected,
  idPrefix = "received",
  mismatches,
  received,
}: {
  expected: JsonValue;
  idPrefix?: string;
  mismatches: ValidationMismatch[];
  received: JsonValue;
}) {
  const receivedMarks = new Map<string, LineMark>();
  const expectedMarks = new Map<string, LineMark>();
  for (const mismatch of mismatches) {
    const pointer = pointerOf(mismatch);
    receivedMarks.set(pointer, { tone: "fail", note: noteFor(mismatch) });
    expectedMarks.set(counterpart(expected, pointer), { tone: "expected" });
  }

  return (
    <div className="comparison">
      <section>
        <h3>Expected</h3>
        <JsonView
          label="Expected response"
          marks={expectedMarks}
          {...jsonLines(expected, { limit: MAX_LINES })}
        />
      </section>
      <section>
        <h3>Received</h3>
        <JsonView
          idPrefix={idPrefix}
          label="Received response"
          marks={receivedMarks}
          {...jsonLines(received, {
            limit: MAX_LINES,
            missing: mismatches
              .filter(({ keyword }) => keyword === "required")
              .map(pointerOf),
          })}
        />
      </section>
    </div>
  );
}
