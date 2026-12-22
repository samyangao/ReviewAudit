"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LLM_CHANGED_EVENT, loadLlmConfig, OPEN_SETTINGS_EVENT, type LlmConfig } from "@/lib/llm-config";
import SettingsModal from "./SettingsModal";

export default function SiteHeader({ serverHasKey }: { serverHasKey: boolean }) {
  const [config, setConfig] = useState<LlmConfig | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const refresh = () => {
      setConfig(loadLlmConfig());
      setLoaded(true);
    };
    refresh();
    const openSettings = () => setOpen(true);
    window.addEventListener(LLM_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener(OPEN_SETTINGS_EVENT, openSettings);
    return () => {
      window.removeEventListener(LLM_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener(OPEN_SETTINGS_EVENT, openSettings);
    };
  }, []);

  let statusLabel = "Settings";
  let shortLabel = "AI";
  let tone: "on" | "off" | "neutral" = "neutral";
  if (loaded) {
    if (config?.apiKey) {
      statusLabel = `AI · ${config.model}`;
      shortLabel = "AI";
      tone = "on";
    } else if (serverHasKey) {
      statusLabel = "AI · server";
      shortLabel = "AI";
      tone = "on";
    } else {
      statusLabel = "Demo mode";
      shortLabel = "Demo";
      tone = "off";
    }
  }

  return (
    <>
      <header className="site-header no-print">
        <div className="header-inner">
          <Link href="/" className="brand" aria-label="ReviewAudit home">
            <span className="brand-mark" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="10.8" cy="10.8" r="6.6" />
                <path d="M20.4 20.4l-4.1-4.1" />
              </svg>
            </span>
            <span className="brand-name">ReviewAudit</span>
          </Link>

          <nav className="header-nav" aria-label="Main">
            {pathname !== "/" ? (
              <Link href="/" className="nav-link">
                New audit
              </Link>
            ) : null}
            <Link
              href="/kit"
              className={`nav-link nav-kit ${pathname === "/kit" ? "active" : ""} ${
                pathname !== "/" ? "hide-sm" : ""
              }`}
              aria-current={pathname === "/kit" ? "page" : undefined}
            >
              Sales kit
            </Link>
            <button
              type="button"
              className={`key-pill ${tone}`}
              onClick={() => setOpen(true)}
              title={`AI settings — ${statusLabel}`}
              aria-label={`AI settings — ${statusLabel}`}
            >
              <span className="key-dot" aria-hidden="true" />
              <span className="key-label key-label-full">{statusLabel}</span>
              <span className="key-label key-label-short" aria-hidden="true">
                {shortLabel}
              </span>
            </button>
          </nav>
        </div>
      </header>
      <SettingsModal open={open} onClose={() => setOpen(false)} serverHasKey={serverHasKey} />
    </>
  );
}
