import { CrossIcon, PlusIcon } from "@/components/icons";
import type { NameValue } from "@/core/http/api-request";
import { NOT_SAVED } from "@/core/http/secrets";

const EMPTY_ROW: NameValue = { name: "", value: "" };

/** Hides the stand-in for a secret and asks for the real value instead. */
export function secretProps(value: string, placeholder?: string) {
  return value === NOT_SAVED
    ? { value: "", placeholder: "Not saved. Enter it again." }
    : { value, placeholder };
}

export function NameValueRows({
  label,
  namePlaceholder,
  onChange,
  rows,
  valuePlaceholder,
}: {
  /** What one row is, such as "Header". */
  label: string;
  namePlaceholder: string;
  onChange: (rows: NameValue[]) => void;
  rows: NameValue[];
  valuePlaceholder: string;
}) {
  const shown = rows.length > 0 ? rows : [EMPTY_ROW];

  function update(index: number, change: Partial<NameValue>) {
    onChange(shown.map((row, at) => (at === index ? { ...row, ...change } : row)));
  }

  return (
    <div className="name-value-rows">
      {shown.map((row, index) => (
        <div className="name-value-row" key={index}>
          <input
            aria-label={`${label} ${index + 1} name`}
            autoComplete="off"
            onChange={(event) => update(index, { name: event.target.value })}
            placeholder={namePlaceholder}
            spellCheck={false}
            value={row.name}
          />
          <input
            aria-label={`${label} ${index + 1} value`}
            autoComplete="off"
            onChange={(event) => update(index, { value: event.target.value })}
            spellCheck={false}
            {...secretProps(row.value, valuePlaceholder)}
          />
          <button
            aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
            className="button button-icon"
            onClick={() => onChange(rows.filter((_, at) => at !== index))}
            type="button"
          >
            <CrossIcon />
          </button>
        </div>
      ))}
      <button
        className="button button-text"
        onClick={() => onChange([...shown, EMPTY_ROW])}
        type="button"
      >
        <PlusIcon /> Add {label.toLowerCase()}
      </button>
    </div>
  );
}
