interface JsonInputProps {
  value: string;
  onChange: (value: string) => void;
}

export function JsonInput({ value, onChange }: JsonInputProps) {
  return (
    <label className="field-group">
      <span className="field-label">Expected JSON</span>
      <span className="field-help">
        Paste the exact response shape the frontend has agreed to consume.
      </span>
      <textarea
        aria-label="Expected JSON"
        className="json-editor"
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        value={value}
      />
    </label>
  );
}
