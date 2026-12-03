import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Buffetr: Buffett Indicator",
    short_name: "Buffetr",
    description: "US stock market cap to GDP ratio (Buffett Indicator) with historical macro overlays.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#070b10",
    theme_color: "#070b10",
    lang: "en",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
