"use client";

import { useEffect, useState } from "react";
import {
  clearLlmConfig,
  DEFAULT_BASE_URL,
  DEFAULT_LLM_MODEL,
  isLocalBaseUrl,
  LLM_PRESETS,
  loadLlmConfig,
  normalizeBaseUrl,
  saveLlmConfig,
} from "@/lib/llm-config";

type InitialSettings = {
  presetId: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  hasSaved: boolean;
};

/** Read saved settings once when the dialog mounts (the dialog only mounts while open). */
function loadInitialSettings(): InitialSettings {
  const cfg = loadLlmConfig();
  if (!cfg) {
    return {
      presetId: "openai",
      baseUrl: DEFAULT_BASE_URL,
      model: DEFAULT_LLM_MODEL,
      apiKey: "",
      hasSaved: false,
    };
  }
  const match = LLM_PRESETS.find((p) => p.baseUrl === cfg.baseUrl);
  return {
    presetId: match?.id ?? "custom",
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    apiKey: cfg.apiKey,
    hasSaved: true,
  };
}

export default function SettingsModal({
  open,
  onClose,
  serverHasKey,
}: {
  open: boolean;
  onClose: () => void;
  serverHasKey: boolean;
}) {
  if (!open) return null;
  return <SettingsDialog onClose={onClose} serverHasKey={serverHasKey} />;
}

function SettingsDialog({ onClose, serverHasKey }: { onClose: () => void; serverHasKey: boolean }) {
  const [initial] = useState<InitialSettings>(loadInitialSettings);
  const [presetId, setPresetId] = useState(initial.presetId);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [model, setModel] = useState(initial.model);
  const [apiKey, setApiKey] = useState(initial.apiKey);
  const [hasSaved, setHasSaved] = useState(initial.hasSaved);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const selectedPreset = LLM_PRESETS.find((p) => p.id === presetId);

  const applyPreset = (id: string) => {
    setPresetId(id);
    const preset = LLM_PRESETS.find((p) => p.id === id);
    if (preset) {
      setBaseUrl(preset.baseUrl);
      setModel(preset.model);
      if (!preset.needsKey) setApiKey("ollama");
    }
    setError("");
    setSaved(false);
  };

  const handleSave = () => {
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      new URL(cleanBase);
    } catch {
      setError("Base URL must be a valid URL, for example https://api.openai.com/v1");
      return;
    }
    const cleanModel = model.trim();
    if (!cleanModel) {
      setError("Enter a model name.");
      return;
    }
    let key = apiKey.trim();
    if (!key) {
      if (isLocalBaseUrl(cleanBase)) {
        key = "ollama";
      } else {
        setError("Enter your API key. (For Ollama on localhost, no key is needed — just leave it blank.)");
        return;
      }
    }
    saveLlmConfig({ apiKey: key, baseUrl: cleanBase, model: cleanModel });
    setSaved(true);
    setHasSaved(true);
    setError("");
    window.setTimeout(() => onClose(), 500);
  };

  const handleClear = () => {
    clearLlmConfig();
    setApiKey("");
    setHasSaved(false);
    setSaved(false);
    setError("");
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">AI provider</p>
            <h2 id="settings-title">Bring your own AI key</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            ×
          </button>
        </div>

        <p className="modal-lede">
          ReviewAudit works with any OpenAI-compatible API. Your key is stored only in this browser (localStorage) and is sent
          only to this app&apos;s local server when you run an AI analysis.
        </p>

        <div className="preset-grid">
          {LLM_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`preset-btn ${presetId === preset.id ? "active" : ""}`}
              onClick={() => applyPreset(preset.id)}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className={`preset-btn ${presetId === "custom" ? "active" : ""}`}
            onClick={() => {
              setPresetId("custom");
              setSaved(false);
            }}
          >
            Custom
          </button>
        </div>

        <label className="field">
          <span>Base URL</span>
          <input
            type="url"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setPresetId("custom");
              setSaved(false);
            }}
            placeholder="https://api.openai.com/v1"
            spellCheck={false}
          />
        </label>

        <div className="field-row">
          <label className="field">
            <span>Model</span>
            <input
              type="text"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setSaved(false);
              }}
              placeholder="gpt-4o-mini"
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span>API key</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setSaved(false);
              }}
              placeholder={isLocalBaseUrl(baseUrl) ? "Not needed for localhost" : "sk-…"}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        </div>

        <p className="modal-hint">
          {selectedPreset
            ? selectedPreset.hint
            : "Any OpenAI-compatible endpoint works: OpenAI, OpenRouter, Groq, Together, Ollama, LM Studio and others."}
        </p>

        {serverHasKey ? (
          <div className="alert alert-info">
            A server environment key (<code>OPENAI_API_KEY</code>) is detected. It is used automatically whenever no browser
            key is saved here.
          </div>
        ) : (
          <div className="alert alert-info">
            No server key found. Add one here in the browser, or copy <code>.env.example</code> to <code>.env.local</code>{" "}
            and restart the dev server.
          </div>
        )}

        {error ? (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        ) : null}
        {saved ? <div className="alert alert-ok">Saved. AI analysis is ready.</div> : null}

        <div className="modal-actions">
          {hasSaved ? (
            <button type="button" className="btn btn-text danger" onClick={handleClear}>
              Remove saved key
            </button>
          ) : null}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave}>
            Save settings
          </button>
        </div>
      </div>
    </div>
  );
}
