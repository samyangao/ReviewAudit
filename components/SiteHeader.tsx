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

  let statusLabel = "AI settings";
  let shortLabel = "AI";
  let tone: "on" | "off" | "neutral" = "neutral";
  if (loaded) {
    if (config?.apiKey) {
      statusLabel = `AI key: ${config.model}`;
      shortLabel = "AI";
      tone = "on";
    } else if (serverHasKey) {
      statusLabel = "AI key: server";
      shortLabel = "AI";
      tone = "on";
    } else {
      statusLabel = "Demo mode · add AI key";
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
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="M20.5 20.5l-4.2-4.2" />
                <path d="M10.8 7.3l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="currentColor" stroke="none" />
              </svg>
            </span>
            <span className="brand-name">
              Review<span>Audit</span>
            </span>
          </Link>

          <nav className="header-nav" aria-label="Main">
            {pathname === "/" ? (
              <a href="#how-it-works" className="nav-link hide-sm">
                How it works
              </a>
            ) : null}
            <Link
              href="/kit"
              className={`nav-link ${pathname === "/kit" ? "active" : ""}`}
              aria-current={pathname === "/kit" ? "page" : undefined}
            >
              Sales kit
            </Link>
            {pathname !== "/" ? (
              <Link href="/" className="nav-link hide-sm">
                + New audit
              </Link>
            ) : null}
            <button
              type="button"
              className={`key-pill ${tone}`}
              onClick={() => setOpen(true)}
              title={`AI provider settings — ${statusLabel}`}
              aria-label={`AI provider settings — ${statusLabel}`}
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
