import type { NextConfig } from "next";
import { ALIAS_HOSTS, SITE_URL } from "./src/lib/seo/site";

const nextConfig: NextConfig = {
  async redirects() {
    // API paths stay on every host so crons and old clients keep working.
    return ALIAS_HOSTS.flatMap((host) => [
      {
        source: "/",
        has: [{ type: "host" as const, value: host }],
        destination: `${SITE_URL}/`,
        permanent: true,
      },
      {
        source: "/:path((?!api/).*)",
        has: [{ type: "host" as const, value: host }],
        destination: `${SITE_URL}/:path`,
        permanent: true,
      },
    ]);
  },
};

export default nextConfig;
