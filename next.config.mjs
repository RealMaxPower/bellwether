/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  typedRoutes: false,
  pageExtensions: ["ts", "tsx", "mdx"],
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
