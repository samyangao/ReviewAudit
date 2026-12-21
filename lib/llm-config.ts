export type LlmConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

export const LLM_STORAGE_KEY = "reviewaudit.llm.v1";
export const LLM_CHANGED_EVENT = "reviewaudit:llm-changed";
export const OPEN_SETTINGS_EVENT = "reviewaudit:open-settings";
export const DEFAULT_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_LLM_MODEL = "gpt-4o-mini";

export type LlmPreset = {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  hint: string;
  needsKey: boolean;
};

export const LLM_PRESETS: LlmPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    hint: "Fast and cheap for this task. Create a key at platform.openai.com.",
    needsKey: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    hint: "One key for many models. Pick any model slug you have access to.",
    needsKey: true,
  },
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    hint: "Very fast and has a generous free tier.",
    needsKey: true,
  },
  {
    id: "ollama",
    label: "Ollama (local)",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.1",
    hint: "Runs on your Mac or PC. No API key needed — make sure `ollama serve` is running.",
    needsKey: false,
  },
];

export function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1" || host === "[::1]" || host.endsWith(".local");
  } catch {
    return false;
  }
}

export function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = (baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  return trimmed || DEFAULT_BASE_URL;
}

export function loadLlmConfig(): LlmConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LLM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LlmConfig>;
    if (!parsed || typeof parsed.apiKey !== "string" || !parsed.apiKey.trim()) return null;
    return {
      apiKey: parsed.apiKey.trim(),
      baseUrl: normalizeBaseUrl(typeof parsed.baseUrl === "string" ? parsed.baseUrl : DEFAULT_BASE_URL),
      model: (typeof parsed.model === "string" && parsed.model.trim()) || DEFAULT_LLM_MODEL,
    };
  } catch {
    return null;
  }
}

export function saveLlmConfig(config: LlmConfig): LlmConfig {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  let apiKey = config.apiKey.trim();
  if (!apiKey && isLocalBaseUrl(baseUrl)) apiKey = "ollama";
  const clean: LlmConfig = {
    apiKey,
    baseUrl,
    model: config.model.trim() || DEFAULT_LLM_MODEL,
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new Event(LLM_CHANGED_EVENT));
  }
  return clean;
}

export function clearLlmConfig(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LLM_STORAGE_KEY);
  window.dispatchEvent(new Event(LLM_CHANGED_EVENT));
}
