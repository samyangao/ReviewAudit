import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These packages ship assets or load native/CJS modules that should stay
  // outside the server bundle and be required directly by Node.
  serverExternalPackages: ["@react-pdf/renderer", "playwright-core"],
};

export default nextConfig;
