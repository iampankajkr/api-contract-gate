import type { JsonSchema } from "@/core/contracts/types";

interface SchemaPreviewProps {
  schema: JsonSchema;
}

export function SchemaPreview({ schema }: SchemaPreviewProps) {
  return (
    <section className="preview-card" aria-live="polite">
      <div className="section-heading-row">
        <div>
          <p className="eyebrow">Generated contract</p>
          <h2>Schema preview</h2>
        </div>
        <span className="revision-chip">Revision 1</span>
      </div>
      <p className="section-copy">
        Every observed field is required. Empty arrays remain intentionally
        unconstrained in this MVP.
      </p>
      <pre className="code-panel">{JSON.stringify(schema, null, 2)}</pre>
    </section>
  );
}
