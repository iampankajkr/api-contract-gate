import {
  listFields,
  updateField,
  type ScalarChoice,
  type SchemaField,
} from "@/core/contracts/schema-fields";
import type { JsonSchema } from "@/core/contracts/types";
import { countLabel } from "@/components/format";

/** Rendering thousands of inputs would freeze the page. */
const MAX_EDITABLE_FIELDS = 400;

const CHOICES: ScalarChoice[] = ["string", "number", "integer", "boolean"];

function typeName(field: SchemaField): string {
  return field.types.join(" or ");
}

export function FieldRules({
  schema,
  onChange,
}: {
  schema: JsonSchema;
  onChange: (schema: JsonSchema) => void;
}) {
  const fields = listFields(schema);
  const nullOnly = fields.filter(
    (field) => field.types.length === 0 && !field.acceptsAnything,
  );

  return (
    <section aria-labelledby="field-rules-title" className="card">
      <div className="section-heading-row">
        <h2 id="field-rules-title">Check the rules</h2>
        <span className="chip">{countLabel(fields.length, "field")}</span>
      </div>
      <p className="section-copy">
        One example cannot show which fields are optional. Untick{" "}
        <strong>Required</strong> for fields the API may leave out, and tick{" "}
        <strong>Can be null</strong> where null is allowed. A round number such
        as 50 is read as integer, so choose number if decimals are possible.
        Extra fields in a response are always accepted.
      </p>

      {nullOnly.length > 0 ? (
        <p className="notice" role="note">
          The example has null for {nullOnly.map(({ label }) => label).join(", ")}.
          Choose a type, or only null will pass.
        </p>
      ) : null}

      {fields.length === 0 ? (
        <p className="section-copy">
          This example has no named fields, so only the overall type is checked.
        </p>
      ) : fields.length > MAX_EDITABLE_FIELDS ? (
        <p className="notice" role="note">
          This example has too many fields to edit here. Every field will be
          required, with the type found in the example.
        </p>
      ) : (
        <div className="table-scroll">
          <table className="rules-table">
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Type</th>
                <th scope="col">Required</th>
                <th scope="col">Can be null</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((field) => (
                <tr key={field.pointer.join("\u0000")}>
                  <th scope="row">
                    <code>{field.label}</code>
                  </th>
                  <td>
                    {field.canChangeType ? (
                      <select
                        aria-label={`Type of ${field.label}`}
                        onChange={(event) =>
                          onChange(
                            updateField(schema, field.pointer, {
                              type: event.target.value as ScalarChoice,
                            }),
                          )
                        }
                        value={
                          field.acceptsAnything
                            ? "any"
                            : (field.types[0] ?? "null")
                        }
                      >
                        {field.types.length === 0 && !field.acceptsAnything ? (
                          <option disabled value="null">only null</option>
                        ) : null}
                        {CHOICES.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice}
                          </option>
                        ))}
                        <option value="any">any</option>
                      </select>
                    ) : (
                      <span className="fixed-type">{typeName(field)}</span>
                    )}
                  </td>
                  <td>
                    {field.required === null ? (
                      <span className="muted">each item</span>
                    ) : (
                      <input
                        aria-label={`${field.label} is required`}
                        checked={field.required}
                        onChange={(event) =>
                          onChange(
                            updateField(schema, field.pointer, {
                              required: event.target.checked,
                            }),
                          )
                        }
                        type="checkbox"
                      />
                    )}
                  </td>
                  <td>
                    <input
                      aria-label={`${field.label} can be null`}
                      checked={field.nullable || field.acceptsAnything}
                      disabled={
                        field.acceptsAnything || field.types.length === 0
                      }
                      onChange={(event) =>
                        onChange(
                          updateField(schema, field.pointer, {
                            nullable: event.target.checked,
                          }),
                        )
                      }
                      type="checkbox"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="schema-details">
        <summary>View as JSON Schema</summary>
        <pre className="code-panel" tabIndex={0}>
          {JSON.stringify(schema, null, 2)}
        </pre>
      </details>
    </section>
  );
}
