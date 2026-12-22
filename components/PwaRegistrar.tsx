"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DISMISS_KEY = "reviewaudit.install.dismissed.v1";
const DISMISS_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

function isStandaloneMode(): boolean {
  const modes = ["standalone", "fullscreen", "minimal-ui"];
  const media = modes.some((m) => window.matchMedia(`(display-mode: ${m})`).matches);
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return media || iosStandalone;
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const iosDevice = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  return iosDevice && !otherBrowser;
}

function wasDismissedRecently(): boolean {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY) || "0");
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_WINDOW_MS;
  } catch {
    return false;
  }
}

function rememberDismiss(): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Storage can be unavailable in private mode; dismissing still works for this visit.
  }
}

/**
 * Registers the service worker (production builds) and shows a small install
 * banner: Chrome/Edge/Android use the native install prompt, iOS Safari gets
 * "Share -> Add to Home Screen" instructions.
 */
export default function PwaRegistrar() {
  const [mode, setMode] = useState<"chromium" | "ios" | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const pathname = usePathname();

  // Ask the service worker to snapshot each visited home/report page (plus its static
  // assets) for offline viewing. A short delay lets performance entries include late chunks.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    if (pathname !== "/" && !pathname.startsWith("/report/")) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      navigator.serviceWorker.ready
        .then((reg) => {
          if (cancelled) return;
          const worker = reg.active || navigator.serviceWorker.controller;
          const assets = performance
            .getEntriesByType("resource")
            .map((entry) => entry.name)
            .filter((name) => {
              try {
                const u = new URL(name);
                return (
                  u.origin === window.location.origin &&
                  (u.pathname.startsWith("/_next/static/") ||
                    u.pathname.startsWith("/icons/") ||
                    u.pathname === "/icon.svg")
                );
              } catch {
                return false;
              }
            });
          worker?.postMessage({ type: "CACHE_PAGE", url: window.location.href, assets });
        })
        .catch(() => undefined);
    }, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname]);

  useEffect(() => {
    let loadHandler: (() => void) | null = null;
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      loadHandler = () => {
        navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((err) => {
          console.warn("[ReviewAudit] Service worker registration failed:", err);
        });
      };
      if (document.readyState === "complete") loadHandler();
      else window.addEventListener("load", loadHandler, { once: true });
    } else if (process.env.NODE_ENV !== "production" && "serviceWorker" in navigator) {
      // Development: remove any service worker + caches left over from an earlier
      // production/PWA run on this origin. A stale worker serves old JS chunks
      // against fresh dev HTML, which causes React hydration mismatches.
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => undefined);
      }
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      const prompt = event as BeforeInstallPromptEvent;
      setPromptEvent(prompt);
      if (!isStandaloneMode() && !wasDismissedRecently()) {
        setMode("chromium");
        setShowBanner(true);
      }
    };

    const onInstalled = () => {
      setShowBanner(false);
      setPromptEvent(null);
      setMode(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    // iOS Safari does not fire beforeinstallprompt — show Add to Home Screen steps instead.
    const timer = window.setTimeout(() => {
      if (isIosSafari() && !isStandaloneMode() && !wasDismissedRecently()) {
        setMode("ios");
        setShowBanner(true);
      }
    }, 1200);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(timer);
      if (loadHandler) window.removeEventListener("load", loadHandler);
    };
  }, []);

  const handleInstall = async () => {
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setShowBanner(false);
        setMode(null);
      }
      setPromptEvent(null);
    } catch {
      setPromptEvent(null);
    }
  };

  const handleDismiss = () => {
    rememberDismiss();
    setShowBanner(false);
  };

  if (!showBanner || !mode) return null;

  return (
    <aside className="install-banner no-print" role="region" aria-label="Install ReviewAudit as an app">
      <div className="install-banner-inner">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="install-app-icon" src="/icons/icon-192.png" alt="" width={38} height={38} />
        <div className="install-copy">
          <strong>Use ReviewAudit as an app</strong>
          {mode === "chromium" ? (
            <span>Install it for one-tap access and offline report viewing.</span>
          ) : (
            <span>
              Tap the <b>Share</b> icon{" "}
              <span className="inline-share-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 15V3" />
                  <path d="M8 7l4-4 4 4" />
                  <path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
                </svg>
              </span>{" "}
              then <b>Add to Home Screen</b>.
            </span>
          )}
        </div>
        {mode === "chromium" ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleInstall()}>
            Install app
          </button>
        ) : null}
        <button type="button" className="btn btn-text btn-sm" onClick={handleDismiss}>
          {mode === "ios" ? "Got it" : "Not now"}
        </button>
      </div>
    </aside>
  );
}
