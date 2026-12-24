import path from "node:path";
import type { NextConfig } from "next";
import { FIXED_HEADERS } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: [...FIXED_HEADERS] }],
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@assay/ui"],
  turbopack: {
    root: path.join(import.meta.dirname, "../.."),
  },
};

export default nextConfig;
