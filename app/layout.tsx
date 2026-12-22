import type { Metadata, Viewport } from "next";
import PwaRegistrar from "@/components/PwaRegistrar";
import SiteHeader from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ReviewAudit — AI reputation teardown for local businesses",
    template: "%s · ReviewAudit",
  },
  description:
    "Turn customer reviews into a branded reputation teardown: reputation score, ranked complaint themes, real quotes, a fix-this-week action plan and drafted owner replies.",
  applicationName: "ReviewAudit",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "ReviewAudit",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#15352b",
};

/**
 * Dev-only inline cleanup: runs from the freshly served HTML before React hydrates.
 * If an older production PWA service worker still controls this origin (e.g. the
 * user ran `npm run start` earlier on the same localhost port), it unregisters it,
 * clears caches and reloads once so the dev bundle is never mixed with stale assets.
 */
const DEV_SW_CLEANUP_SCRIPT = `(function(){try{if(!("serviceWorker" in navigator))return;var hadController=!!navigator.serviceWorker.controller;navigator.serviceWorker.getRegistrations().then(function(regs){var work=regs.length?Promise.all(regs.map(function(r){return r.unregister();})):Promise.resolve();return work.then(function(){if(!("caches" in window))return;return caches.keys().then(function(keys){return Promise.all(keys.map(function(k){return caches.delete(k);}));});}).then(function(){if(hadController){location.reload();}});}).catch(function(){});}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const serverHasKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const isDev = process.env.NODE_ENV !== "production";
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        {isDev ? <script dangerouslySetInnerHTML={{ __html: DEV_SW_CLEANUP_SCRIPT }} /> : null}
        <SiteHeader serverHasKey={serverHasKey} />
        {children}
        <PwaRegistrar />
      </body>
    </html>
  );
}
