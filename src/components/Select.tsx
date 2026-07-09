import { useId } from "react";
import { ChevronDown } from "lucide-react";

interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** A styled `<select>` — native semantics/accessibility, custom chrome to match the app's controls. */
export default function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: SelectProps<T>) {
  const id = useId();

  return (
    <div className="settings-select">
      <label className="settings-select__label" htmlFor={id}>
        {label}
      </label>
      <div className="settings-select__control">
        <select
          id={id}
          className="settings-select__input"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="settings-select__chevron" size={16} strokeWidth={2} aria-hidden="true" />
      </div>
    </div>
  );
}
