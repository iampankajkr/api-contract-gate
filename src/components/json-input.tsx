interface JsonInputProps {
  value: string;
  onChange: (value: string) => void;
}

export function JsonInput({ value, onChange }: JsonInputProps) {
  return (
    <div className="field-group">
      <label className="field-label" htmlFor="expected-json">
        Example response
      </label>
      <span className="field-help" id="expected-json-help">
        Paste the JSON body the API should return. Field names and types become
        the contract. The values themselves are not compared.
      </span>
      <textarea
        aria-describedby="expected-json-help"
        className="json-editor"
        id="expected-json"
        onChange={(event) => onChange(event.target.value)}
        placeholder={'{\n  "id": 1,\n  "name": "Example"\n}'}
        spellCheck={false}
        value={value}
      />
    </div>
  );
}
