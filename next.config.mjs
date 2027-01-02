/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  typedRoutes: false,
  pageExtensions: ["ts", "tsx"],
  // Applies to every response, static assets included. frame-ancestors is the
  // only CSP directive on purpose: a full policy has to account for the inline
  // scripts Next.js and the theme switcher put in each page.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  // The Services views moved from ?report=services to their own paths so that
  // both reports are static pages. Old links and bookmarks keep working.
  async redirects() {
    return ["/heatmap", "/decompose"].map((source) => ({
      source,
      has: [{ type: "query", key: "report", value: "services" }],
      destination: `${source}/services`,
      permanent: true,
    }));
  },
};

export default nextConfig;
