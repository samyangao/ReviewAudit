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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const serverHasKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  return (
    <html lang="en">
      <body>
        <SiteHeader serverHasKey={serverHasKey} />
        {children}
        <PwaRegistrar />
      </body>
    </html>
  );
}
