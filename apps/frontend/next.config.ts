import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  turbopack: { root: path.resolve(__dirname, "../..") },
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  // Graduation is no longer a page of its own; old addresses and bookmarks open the progress page.
  redirects: async () => [{ source: "/graduation-forecast", destination: "/training-progress", permanent: false }],
};

export default nextConfig;
