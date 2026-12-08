import { useId } from "react";

interface SwitchFieldProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function SwitchField({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: SwitchFieldProps) {
  const id = useId();
  const descId = description ? `${id}-desc` : undefined;

  return (
    <div className="switch-row">
      <div className="switch-copy">
        <label htmlFor={id} className="switch-label">
          {label}
        </label>
        {description && (
          <p id={descId} className="field-hint">
            {description}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descId}
        disabled={disabled}
        className={`switch-control ${checked ? "is-on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
