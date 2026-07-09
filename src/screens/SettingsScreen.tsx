import { useEffect, useRef, useState } from "react";
import { ArrowRight, Captions, KeyRound, Languages, Sparkles } from "lucide-react";
import { useStore } from "../store";
import Select from "../components/Select";
import ApiKeyField from "../components/ApiKeyField";
import { useToast } from "../components/Toast";
import {
  LANGUAGES,
  SUMMARY_PROVIDERS,
  TRANSCRIBE_PROVIDERS,
  modelsFor,
} from "../lib/providerCatalog";
import type { Language, Provider, Settings } from "../types";
import "./SettingsScreen.css";

const TRANSCRIBE_PROVIDER_OPTIONS = TRANSCRIBE_PROVIDERS.map(({ value, label }) => ({ value, label }));
const SUMMARY_PROVIDER_OPTIONS = SUMMARY_PROVIDERS.map(({ value, label }) => ({ value, label }));
const API_KEY_PROVIDERS = TRANSCRIBE_PROVIDERS.map((p) => p.value);

function toModelOptions(models: string[]): { value: string; label: string }[] {
  return models.map((m) => ({ value: m, label: m }));
}

export default function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const [form, setForm] = useState<Settings | null>(settings);
  const toast = useToast();
  const saveToastTimer = useRef<number | null>(null);

  // Sync local form state whenever the store's settings change — covers the
  // initial async load, and stays a no-op once this screen is the only writer.
  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (saveToastTimer.current) window.clearTimeout(saveToastTimer.current);
    };
  }, []);

  function persist(next: Settings) {
    setForm(next);
    void updateSettings(next);

    // Debounced so rapid-fire changes (e.g. typing in an API key field)
    // collapse into a single "Saved" toast once things settle, instead of
    // one per keystroke.
    if (saveToastTimer.current) window.clearTimeout(saveToastTimer.current);
    saveToastTimer.current = window.setTimeout(() => {
      toast.show("Settings saved");
    }, 500);
  }

  if (!form) {
    return (
      <div className="settings-screen">
        <div className="settings-screen__loading" role="status" aria-live="polite">
          <span className="settings-screen__spinner" aria-hidden="true" />
          <span>Loading settings…</span>
        </div>
      </div>
    );
  }

  function handleTranscribeProvider(provider: Provider) {
    const models = modelsFor(TRANSCRIBE_PROVIDERS, provider);
    const transcribeModel = models.includes(form!.transcribeModel) ? form!.transcribeModel : models[0];
    persist({ ...form!, transcribeProvider: provider, transcribeModel });
  }

  function handleTranscribeModel(model: string) {
    persist({ ...form!, transcribeModel: model });
  }

  function handleSummaryProvider(provider: Exclude<Provider, "elevenlabs">) {
    const models = modelsFor(SUMMARY_PROVIDERS, provider);
    const summaryModel = models.includes(form!.summaryModel) ? form!.summaryModel : models[0];
    persist({ ...form!, summaryProvider: provider, summaryModel });
  }

  function handleSummaryModel(model: string) {
    persist({ ...form!, summaryModel: model });
  }

  function handleLanguage(language: Language) {
    persist({ ...form!, defaultLanguage: language });
  }

  function handleApiKey(provider: Provider, value: string) {
    persist({ ...form!, apiKeys: { ...form!.apiKeys, [provider]: value } });
  }

  return (
    <div className="settings-screen">
      <header className="settings-screen__header">
        <h1>Settings</h1>
        <p className="settings-screen__subtitle">
          Configure how meetify transcribes and summarizes your recordings.
        </p>
      </header>

      <section className="settings-section">
        <header className="settings-section__header">
          <span className="settings-section__icon" aria-hidden="true">
            <Captions size={18} strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="settings-section__title">Transcription</h2>
            <p className="settings-section__desc">The engine that turns your recordings into text.</p>
          </div>
        </header>
        <div className="settings-section__row">
          <Select
            label="Provider"
            value={form.transcribeProvider}
            options={TRANSCRIBE_PROVIDER_OPTIONS}
            onChange={handleTranscribeProvider}
          />
          <ArrowRight className="settings-section__connector" size={16} strokeWidth={2} aria-hidden="true" />
          <Select
            label="Model"
            value={form.transcribeModel}
            options={toModelOptions(modelsFor(TRANSCRIBE_PROVIDERS, form.transcribeProvider))}
            onChange={handleTranscribeModel}
          />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-section__header">
          <span className="settings-section__icon" aria-hidden="true">
            <Sparkles size={18} strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="settings-section__title">Summary</h2>
            <p className="settings-section__desc">The model that writes each meeting's summary.</p>
          </div>
        </header>
        <div className="settings-section__row">
          <Select
            label="Provider"
            value={form.summaryProvider}
            options={SUMMARY_PROVIDER_OPTIONS}
            onChange={handleSummaryProvider}
          />
          <ArrowRight className="settings-section__connector" size={16} strokeWidth={2} aria-hidden="true" />
          <Select
            label="Model"
            value={form.summaryModel}
            options={toModelOptions(modelsFor(SUMMARY_PROVIDERS, form.summaryProvider))}
            onChange={handleSummaryModel}
          />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-section__header">
          <span className="settings-section__icon" aria-hidden="true">
            <Languages size={18} strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="settings-section__title">Language</h2>
            <p className="settings-section__desc">The default spoken language for new recordings.</p>
          </div>
        </header>
        <div className="settings-section__row">
          <Select label="Default language" value={form.defaultLanguage} options={LANGUAGES} onChange={handleLanguage} />
        </div>
      </section>

      <section className="settings-section">
        <header className="settings-section__header">
          <span className="settings-section__icon" aria-hidden="true">
            <KeyRound size={18} strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="settings-section__title">API keys</h2>
            <p className="settings-section__desc">Needed to reach each provider from your own account.</p>
          </div>
        </header>
        <div className="settings-section__keys">
          {API_KEY_PROVIDERS.map((provider) => (
            <ApiKeyField
              key={provider}
              provider={provider}
              value={form.apiKeys[provider]}
              onChange={(value) => handleApiKey(provider, value)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
