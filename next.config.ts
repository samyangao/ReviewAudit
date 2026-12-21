import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @react-pdf/renderer ships CJS/ESM assets that should be loaded natively by Node
  // instead of being bundled into the server build.
  serverExternalPackages: ["@react-pdf/renderer"],
};

export default nextConfig;
