import {
  listFields,
  updateField,
  type ScalarChoice,
  type SchemaField,
} from "@/core/contracts/schema-fields";
import type { JsonSchema } from "@/core/contracts/types";

/** Rendering thousands of inputs would freeze the page. */
const MAX_EDITABLE_FIELDS = 300;

const CHOICES: ScalarChoice[] = ["string", "number", "integer", "boolean"];

function typeText({ acceptsAnything, types }: SchemaField): string {
  return acceptsAnything ? "any" : types.join(" or ") || "null";
}

/** Lists the fields of an expected response. Read-only without onChange. */
export function RulesTable({
  schema,
  onChange,
  received,
}: {
  /** What the API returned. Fields that differ from it are pointed out. */
  received?: JsonSchema;
  schema: JsonSchema;
  onChange?: (schema: JsonSchema) => void;
}) {
  const fields = listFields(schema);
  const receivedTypes = received
    ? new Map(listFields(received).map((field) => [field.label, typeText(field)]))
    : null;

  if (fields.length === 0) {
    return (
      <p className="hint">
        This response has no named fields, so only its overall type is checked.
      </p>
    );
  }
  if (fields.length > MAX_EDITABLE_FIELDS) {
    return (
      <p className="hint">
        This response has {fields.length.toLocaleString("en")} fields, too many
        to list here. All of them are checked.
      </p>
    );
  }

  return (
    <div className="table-scroll">
      <table className="rules-table">
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Type</th>
            <th className="center" scope="col">Required</th>
            <th className="center" scope="col">Can be null</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => {
            const nullOnly = field.types.length === 0 && !field.acceptsAnything;
            const types = typeText(field);
            const receivedType = receivedTypes?.get(field.label);

            return (
              <tr key={field.pointer.join("\u0000")}>
                <th scope="row"><code>{field.label}</code></th>
                <td>
                  {onChange && field.canChangeType ? (
                    <select
                      aria-label={`Type of ${field.label}`}
                      onChange={(event) =>
                        onChange(
                          updateField(schema, field.pointer, {
                            type: event.target.value as ScalarChoice,
                          }),
                        )
                      }
                      value={types}
                    >
                      {nullOnly ? <option disabled value="null">choose…</option> : null}
                      {CHOICES.map((choice) => (
                        <option key={choice} value={choice}>{choice}</option>
                      ))}
                      <option value="any">any</option>
                    </select>
                  ) : (
                    types
                  )}
                  {receivedTypes && receivedType !== types ? (
                    <span className="received-type">
                      {receivedType
                        ? `API returned ${receivedType}`
                        : "API did not return it"}
                    </span>
                  ) : null}
                </td>
                <td className="center">
                  {field.required === null ? (
                    <span className="hint">–</span>
                  ) : onChange ? (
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
                  ) : field.required ? (
                    "Yes"
                  ) : (
                    "No"
                  )}
                </td>
                <td className="center">
                  {onChange ? (
                    <input
                      aria-label={`${field.label} can be null`}
                      checked={field.nullable || field.acceptsAnything}
                      disabled={field.acceptsAnything || nullOnly}
                      onChange={(event) =>
                        onChange(
                          updateField(schema, field.pointer, {
                            nullable: event.target.checked,
                          }),
                        )
                      }
                      type="checkbox"
                    />
                  ) : field.nullable || field.acceptsAnything ? (
                    "Yes"
                  ) : (
                    "No"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
