import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The API, under this site's own address: the sign-in cookie then belongs to it.
  // API_URL is where the API runs (no trailing slash); locally, port 4000.
  rewrites: async () => [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:4000"}/:path*` }],
  // Next passes on only the first 10 MB of a request otherwise, and the API waits
  // forever for the rest. A bit over the API's own photo limit (16 MB), so the API decides.
  experimental: { proxyClientMaxBodySize: "17mb" },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
