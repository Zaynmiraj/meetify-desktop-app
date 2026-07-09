import { useId, useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import type { Provider } from "../types";
import { TRANSCRIBE_PROVIDERS } from "../lib/providerCatalog";

interface ApiKeyFieldProps {
  provider: Provider;
  value: string;
  onChange: (value: string) => void;
}

const PLACEHOLDER: Record<Provider, string> = {
  openai: "sk-...",
  gemini: "AIza...",
  elevenlabs: "Paste your ElevenLabs API key",
};

const PROVIDER_LABEL: Record<Provider, string> =
  Object.fromEntries(TRANSCRIBE_PROVIDERS.map((p) => [p.value, p.label])) as Record<Provider, string>;

/** A password-style input for one provider's API key, with a show/hide toggle. */
export default function ApiKeyField({ provider, value, onChange }: ApiKeyFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const id = useId();

  return (
    <div className="api-key-field">
      <label className="api-key-field__label" htmlFor={id}>
        {PROVIDER_LABEL[provider]}
      </label>
      <div className="api-key-field__control">
        <input
          id={id}
          className="api-key-field__input"
          type={revealed ? "text" : "password"}
          value={value}
          placeholder={PLACEHOLDER[provider]}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="api-key-field__toggle"
          onClick={() => setRevealed((r) => !r)}
          aria-label={revealed ? `Hide ${PROVIDER_LABEL[provider]} API key` : `Show ${PROVIDER_LABEL[provider]} API key`}
          aria-pressed={revealed}
        >
          {revealed ? (
            <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Eye size={16} strokeWidth={2} aria-hidden="true" />
          )}
        </button>
      </div>
      <p className="api-key-field__hint">
        <Lock size={11} strokeWidth={2} aria-hidden="true" />
        Stored locally on this device for now — a future update will move keys to the OS keychain.
      </p>
    </div>
  );
}
